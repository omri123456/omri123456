using System;
using UnityEngine;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>Shows the simulated crowd with a fixed pool of characters. Distant or hidden people animate less often.</summary>
    public sealed class CrowdView : MonoBehaviour
    {
        const float Near = 45, Far = 130;

        PedestrianCrowd crowd;
        CharacterView[] views;
        CapsuleCollider[] colliders;
        float[] pending;
        PlayerController player;
        QualityService quality;
        readonly Plane[] frustum = new Plane[6];
        Camera view;
        Func<System.Numerics.Vector3, bool> visible;
        int active;

        public void Initialise(GameConfig config, DistrictPlan plan, PlayerController p, Camera cam, QualityService q)
        {
            player = p; view = cam; quality = q;
            int count = QualitySpec.For(QualityTier.Ultra).Pedestrians, models = config.PedestrianModels.Length;
            if (models == 0) { Log.Warn("Pedestrians", "No pedestrian models in the config"); enabled = false; return; }
            crowd = new PedestrianCrowd(new SidewalkGraph(plan), count, models, config.DistrictSeed + 1);
            views = new CharacterView[count]; colliders = new CapsuleCollider[count]; pending = new float[count];
            for (int i = 0; i < count; i++)
            {
                views[i] = CharacterView.Create(config.PedestrianModels[crowd.People[i].Look], transform, i * 1.7f);
                views[i].gameObject.layer = 2;
                var c = colliders[i] = views[i].gameObject.AddComponent<CapsuleCollider>();
                c.radius = .25f; c.height = views[i].Height; c.center = Vector3.up * (views[i].Height / 2);
            }
            visible = x => GeometryUtility.TestPlanesAABB(frustum, new Bounds(x.ToUnity() + Vector3.up, new Vector3(1, 2, 1)));
            quality.Changed += Resize;
            Resize(quality.Spec);
        }

        void Resize(QualitySpec s)
        {
            crowd.Active = active = Mathf.Min(s.Pedestrians, views.Length);
            for (int i = 0; i < views.Length; i++) views[i].gameObject.SetActive(i < active);
        }

        void Update()
        {
            float dt = Mathf.Min(Time.deltaTime, .05f);
            var focus = player.transform.position;
            GeometryUtility.CalculateFrustumPlanes(view, frustum);
            crowd.Recycle(focus.ToSim(), visible, Near, Far);
            crowd.Update(SignalLamps.Clock, dt, focus.ToSim(), player.Velocity.ToSim());
            for (int i = 0; i < active; i++)
            {
                ref var p = ref crowd.People[i];
                var v = views[i];
                v.transform.SetPositionAndRotation(p.Position.ToUnity(), Quaternion.Euler(0, p.Yaw, 0));
                pending[i] += dt;
                float d = (p.Position.ToUnity() - focus).sqrMagnitude;
                int every = !v.Visible ? 8 : d < 18 * 18 ? 1 : d < 45 * 45 ? 2 : 4;
                if ((Time.frameCount + i) % every != 0) continue;
                var local = Quaternion.Inverse(v.transform.rotation) * p.Velocity.ToUnity();
                v.Tick(new LocomotionInput { LocalVelocity = new System.Numerics.Vector3(local.x, 0, local.z), Grounded = true }, pending[i]);
                pending[i] = 0;
            }
        }

        void OnDestroy() { if (quality != null) quality.Changed -= Resize; }
    }
}
