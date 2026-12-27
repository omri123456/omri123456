using System;
using Unity.Cinemachine;
using UnityEngine;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>
    /// Runs the tested camera rig and hands its pose to a Cinemachine camera, so later shots (vehicles, cutscenes)
    /// can take over and blend through the Cinemachine brain.
    /// </summary>
    [DefaultExecutionOrder(50)]
    public sealed class CameraDirector : MonoBehaviour, IPlayerView
    {
        const float LensRadius = .16f;

        CameraRig rig;
        PlayerInputReader input;
        PlayerController player;
        CinemachineCamera shot;
        CinemachineBrain brain;
        Camera output;
        Func<System.Numerics.Vector3, System.Numerics.Vector3, float, float> clear;

        public event Action<bool> PerspectiveChanged;
        public float Yaw => rig.Yaw;
        public float Pitch => rig.Pitch;
        public bool FirstPerson => rig.FirstPerson;
        public bool HideHead => rig.HideHead;

        public void Initialise(GameConfig config, PlayerInputReader reader, PlayerController p, Camera cam, PlayerSettingsData settings)
        {
            input = reader; player = p; output = cam;
            rig = new CameraRig(config.Camera) { Yaw = p.transform.eulerAngles.y };
            if (!cam.TryGetComponent(out brain)) brain = cam.gameObject.AddComponent<CinemachineBrain>();
            brain.UpdateMethod = CinemachineBrain.UpdateMethods.ManualUpdate; // updated below, so the view is never a frame late
            cam.nearClipPlane = .06f;
            cam.farClipPlane = 600;
            shot = new GameObject("Player shot").AddComponent<CinemachineCamera>();
            shot.transform.SetParent(transform, false);
            shot.Priority = 10;
            clear = Clear;
        }

        /// <summary>How far a lens-sized sphere can move before something is in the way.</summary>
        static float Clear(System.Numerics.Vector3 from, System.Numerics.Vector3 direction, float length) =>
            Physics.SphereCast(from.ToUnity(), LensRadius, direction.ToUnity(), out var hit, length, Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore) ? hit.distance : length;

        void LateUpdate()
        {
            if (rig == null) return;
            var f = input.Current;
            rig.Look(f.Look.x, -f.Look.y);
            if (f.Zoom != 0 && !rig.FirstPerson) rig.Zoom(f.Zoom);
            if (f.Shoulder && !rig.FirstPerson) rig.SwitchShoulder();
            if (f.Perspective) { rig.SwitchPerspective(); PerspectiveChanged?.Invoke(rig.FirstPerson); }
            float height = player.Seated ? .78f : player.Motor.Crouching ? .72f : 1;
            rig.Update(player.transform.position.ToSim(), height, player.Body.Eyes.ToSim(), player.Motor.Sprinting ? 1 : 0, clear, Mathf.Min(Time.deltaTime, .05f), out var position, out float fov);
            shot.transform.SetPositionAndRotation(position.ToUnity(), rig.Rotation.ToUnity());
            var lens = shot.Lens;
            lens.FieldOfView = Vertical(fov);
            lens.NearClipPlane = output.nearClipPlane;
            lens.FarClipPlane = output.farClipPlane;
            shot.Lens = lens;
            brain.ManualUpdate();
        }

        /// <summary>Settings are tuned for 16:9; wide phones keep the vertical view and narrow tablets gain a little.</summary>
        float Vertical(float fov) => output.aspect >= 1.7f ? fov : Mathf.Min(fov * Mathf.Lerp(1.15f, 1, Mathf.InverseLerp(1.3f, 1.7f, output.aspect)), 85);
    }
}
