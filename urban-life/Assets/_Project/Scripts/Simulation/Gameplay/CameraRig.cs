using System;
using System.Numerics;

namespace UrbanLife.Simulation
{
    [Serializable]
    public sealed class CameraSettings
    {
        public float Distance = 3.1f, MinDistance = 1.4f, MaxDistance = 6, ShoulderOffset = .48f, PivotHeight = 1.52f;
        public float MinPitch = -55, MaxPitch = 72, FirstPersonMinPitch = -80, FirstPersonMaxPitch = 80;
        public float ThirdPersonFov = 58, FirstPersonFov = 70, SprintFovKick = 6;
        public float FollowSharpness = 14, RotationSharpness = 28, SwitchSeconds = .38f, HeadMotion = .55f;
    }

    /// <summary>
    /// Look angles, shoulder, zoom and the first/third-person blend. The engine supplies how far the camera can move
    /// back before hitting something and the head position; this returns where the camera goes.
    /// </summary>
    public sealed class CameraRig
    {
        public readonly CameraSettings Settings;
        public float Yaw, Pitch = 8;            // where the player is looking
        public bool FirstPerson { get; private set; }
        public bool RightShoulder { get; private set; } = true;
        /// <summary>0 is third person, 1 is first person.</summary>
        public float Blend { get; private set; }
        float smoothYaw, smoothPitch, shoulder = 1, distance, zoom, fovKick;
        Vector3 pivot, steadyHead;
        bool started;

        public CameraRig(CameraSettings s) { Settings = s; distance = zoom = s.Distance; }

        public void Look(float yaw, float pitch)
        {
            Yaw = PlayerMotor.Wrap(Yaw + yaw);
            Pitch = FirstPerson ? Math.Clamp(Pitch + pitch, Settings.FirstPersonMinPitch, Settings.FirstPersonMaxPitch) : Math.Clamp(Pitch + pitch, Settings.MinPitch, Settings.MaxPitch);
        }
        public void Zoom(float metres) => zoom = Math.Clamp(zoom + metres, Settings.MinDistance, Settings.MaxDistance);
        public void SwitchShoulder() => RightShoulder = !RightShoulder;
        public void SwitchPerspective() { FirstPerson = !FirstPerson; Look(0, 0); }

        public float SmoothYaw => smoothYaw;
        public float SmoothPitch => smoothPitch;
        public Quaternion Rotation => Quaternion.CreateFromYawPitchRoll(smoothYaw * MathF.PI / 180, smoothPitch * MathF.PI / 180, 0);

        /// <summary>Hide the head once the camera is inside it, not before.</summary>
        public bool HideHead => Blend > .82f;

        /// <param name="clear">Given a start, a unit direction and a length, how far a camera-sized sphere can travel.</param>
        public void Update(Vector3 feet, float height, Vector3 head, float sprint, Func<Vector3, Vector3, float, float> clear, float dt, out Vector3 position, out float fov)
        {
            var s = Settings;
            if (!started) { smoothYaw = Yaw; smoothPitch = Pitch; pivot = feet + Vector3.UnitY * s.PivotHeight; steadyHead = head - feet; started = true; }
            float r = 1 - MathF.Exp(-s.RotationSharpness * dt);
            smoothYaw = PlayerMotor.Wrap(smoothYaw + PlayerMotor.DeltaAngle(smoothYaw, Yaw) * r);
            smoothPitch += (Pitch - smoothPitch) * r;
            float dir = FirstPerson ? 1 : 0, step = dt / s.SwitchSeconds;
            Blend = Blend < dir ? MathF.Min(dir, Blend + step) : MathF.Max(dir, Blend - step);
            float t = Blend * Blend * (3 - 2 * Blend);

            // third person: a lagging pivot over the shoulder, then back along the view
            var want = feet + Vector3.UnitY * (s.PivotHeight * height);
            pivot = Vector3.Lerp(pivot, want, 1 - MathF.Exp(-s.FollowSharpness * dt));
            if (Vector3.Distance(pivot, want) > 2) pivot = want;
            var rot = Rotation;
            Vector3 right = Vector3.Transform(Vector3.UnitX, rot), back = Vector3.Transform(-Vector3.UnitZ, rot);
            shoulder += ((RightShoulder ? 1 : -1) - shoulder) * (1 - MathF.Exp(-9 * dt));
            float offset = shoulder * s.ShoulderOffset;
            float sideRoom = clear(pivot, right * MathF.Sign(offset), MathF.Abs(offset));
            var origin = pivot + right * MathF.Sign(offset) * MathF.Min(MathF.Abs(offset), sideRoom);
            float room = clear(origin, back, zoom);
            // come in at once so walls never cut the view, ease back out
            distance = room < distance ? room : distance + (MathF.Min(room, zoom) - distance) * (1 - MathF.Exp(-5 * dt));
            var third = origin + back * distance;

            // first person: the animated head, damped so walking stays comfortable
            var headLocal = head - feet;
            steadyHead = Vector3.Lerp(steadyHead, headLocal, 1 - MathF.Exp(-7 * dt));
            var eye = feet + Vector3.Lerp(steadyHead, headLocal, s.HeadMotion);

            position = Vector3.Lerp(third, eye, t);
            fovKick += (sprint * s.SprintFovKick - fovKick) * (1 - MathF.Exp(-5 * dt));
            fov = s.ThirdPersonFov + (s.FirstPersonFov - s.ThirdPersonFov) * t + fovKick;
        }
    }
}
