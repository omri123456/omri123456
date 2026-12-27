using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UrbanLife.Simulation;
using Phase = UrbanLife.Simulation.Light;

namespace UrbanLife
{
    /// <summary>Lights the lenses of every loaded traffic and pedestrian signal from the shared signal clock.</summary>
    public sealed class SignalLamps : MonoBehaviour
    {
        struct Lamp { public Transform Root; public MeshRenderer Renderer; public Surface Colour; public int Intersection; public bool NorthSouth; public bool Lit; }

        /// <summary>One clock for lamps, traffic and pedestrians.</summary>
        public static double Clock => Time.timeAsDouble;

        GameConfig config;
        readonly List<Lamp> lamps = new List<Lamp>();
        readonly Dictionary<Surface, Mesh> lenses = new Dictionary<Surface, Mesh>();
        float next;

        public void Initialise(GameConfig c)
        {
            config = c;
            var signal = PropMeshBuilder.Build(PropKind.TrafficSignal);
            var walk = PropMeshBuilder.Build(PropKind.PedestrianSignal);
            foreach (var s in new[] { Surface.SignalRed, Surface.SignalAmber, Surface.SignalGreen }) lenses[s] = MeshUpload.Build(signal, s.ToString(), c.Surfaces, out _, x => x == s);
            foreach (var s in new[] { Surface.SignalWalk, Surface.SignalStop }) lenses[s] = MeshUpload.Build(walk, s.ToString(), c.Surfaces, out _, x => x == s);
        }

        Material Off(Surface s)
        {
            switch (s)
            {
                case Surface.SignalRed: return config.SignalRedOff;
                case Surface.SignalAmber: return config.SignalAmberOff;
                case Surface.SignalGreen: return config.SignalGreenOff;
                case Surface.SignalWalk: return config.SignalWalkOff;
                default: return config.SignalStopOff;
            }
        }

        public void Add(Transform root, PropPlacement p)
        {
            var kinds = p.Kind == PropKind.TrafficSignal ? new[] { Surface.SignalRed, Surface.SignalAmber, Surface.SignalGreen } : new[] { Surface.SignalWalk, Surface.SignalStop };
            foreach (var s in kinds)
            {
                var r = MeshUpload.Attach(root, s.ToString(), lenses[s], new[] { Off(s) }, ShadowCastingMode.Off);
                r.transform.SetPositionAndRotation(p.Position.ToUnity(), Quaternion.Euler(0, p.Yaw, 0));
                lamps.Add(new Lamp { Root = root, Renderer = r, Colour = s, Intersection = p.Intersection, NorthSouth = p.NorthSouth });
            }
            next = 0;
        }

        public void Remove(Transform root) => lamps.RemoveAll(l => l.Root == root);

        void Update()
        {
            if (Time.time < next) return;
            next = Time.time + .1f;
            for (int i = 0; i < lamps.Count; i++)
            {
                var l = lamps[i];
                bool lit;
                if (l.Colour == Surface.SignalWalk) lit = TrafficSignals.Walk(l.Intersection, l.NorthSouth, Clock);
                else if (l.Colour == Surface.SignalStop) lit = !TrafficSignals.Walk(l.Intersection, l.NorthSouth, Clock);
                else
                {
                    var now = TrafficSignals.For(l.Intersection, l.NorthSouth, Clock);
                    lit = now == (l.Colour == Surface.SignalRed ? Phase.Red : l.Colour == Surface.SignalAmber ? Phase.Amber : Phase.Green);
                }
                if (lit == l.Lit) continue;
                l.Lit = lit;
                l.Renderer.sharedMaterial = lit ? config.Surfaces[(int)l.Colour] : Off(l.Colour);
                lamps[i] = l;
            }
        }

        void OnDestroy() { foreach (var m in lenses.Values) Destroy(m); }
    }
}
