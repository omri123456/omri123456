using System;
using System.Collections.Generic;
using System.Numerics;

namespace UrbanLife.Simulation
{
    /// <summary>Where people walk: pavements, and crossings tied to their signals.</summary>
    public sealed class SidewalkGraph
    {
        public struct Edge { public int To; public int Crossing; public bool NorthSouth; } // Crossing: intersection index or -1

        public readonly List<Vector3> Nodes = new List<Vector3>();
        public readonly List<List<Edge>> Edges = new List<List<Edge>>();
        const float Line = 2.6f, Cross = 4.7f, Y = DistrictPlan.KerbHeight;

        int Add(float x, float z)
        {
            for (int i = 0; i < Nodes.Count; i++) if (MathF.Abs(Nodes[i].X - x) < .05f && MathF.Abs(Nodes[i].Z - z) < .05f) return i;
            Nodes.Add(new Vector3(x, Y, z)); Edges.Add(new List<Edge>());
            return Nodes.Count - 1;
        }

        void Link(int a, int b, int crossing = -1, bool ns = false)
        {
            if (a == b) return;
            Edges[a].Add(new Edge { To = b, Crossing = crossing, NorthSouth = ns });
            Edges[b].Add(new Edge { To = a, Crossing = crossing, NorthSouth = ns });
        }

        public SidewalkGraph(DistrictPlan plan)
        {
            foreach (var b in plan.Blocks)
            {
                if (b.Zone == Zone.Backdrop) continue;
                var k = b.Kerb;
                float[] xs = { k.X0 + Line, k.X0 + Cross, k.X1 - Cross, k.X1 - Line }, zs = { k.Z0 + Line, k.Z0 + Cross, k.Z1 - Cross, k.Z1 - Line };
                int s0 = Add(xs[1], zs[0]), s1 = Add(xs[2], zs[0]), n0 = Add(xs[1], zs[3]), n1 = Add(xs[2], zs[3]);
                int w0 = Add(xs[0], zs[1]), w1 = Add(xs[0], zs[2]), e0 = Add(xs[3], zs[1]), e1 = Add(xs[3], zs[2]);
                Link(s0, s1); Link(n0, n1); Link(w0, w1); Link(e0, e1);
                Link(s0, w0); Link(s1, e0); Link(n0, w1); Link(n1, e1);
            }
            // crossings: one per leg of each signalled intersection
            var p = plan.Playable;
            var ring = new List<int>[] { new List<int>(), new List<int>(), new List<int>(), new List<int>() }; // S, E, N, W
            foreach (var x in plan.Intersections)
            {
                if (!x.Signalled) continue;
                float cx = x.Position.X, cz = x.Position.Z, hx = x.HalfX, hz = x.HalfZ;
                // legs to the west and east are roads running E-W, crossed by walking N-S
                foreach (int d in new[] { -1, 1 })
                {
                    if (d < 0 ? x.West : x.East)
                    {
                        float at = cx + d * (hx + Cross);
                        int a = Add(at, x.Row > 0 ? cz - hz - Line : p.Z0 + 1.6f), b = Add(at, x.Row < 3 ? cz + hz + Line : p.Z1 - 1.6f);
                        Link(a, b, x.Index, true);
                        if (x.Row == 0) ring[0].Add(a);
                        if (x.Row == 3) ring[2].Add(b);
                    }
                    if (d < 0 ? x.South : x.North)
                    {
                        float at = cz + d * (hz + Cross);
                        int a = Add(x.Column > 0 ? cx - hx - Line : p.X0 + 1.6f, at), b = Add(x.Column < 3 ? cx + hx + Line : p.X1 - 1.6f, at);
                        Link(a, b, x.Index, false);
                        if (x.Column == 0) ring[3].Add(a);
                        if (x.Column == 3) ring[1].Add(b);
                    }
                }
            }
            // the outer pavement, joined at the district's corners
            int sw = Add(p.X0 + 1.6f, p.Z0 + 1.6f), se = Add(p.X1 - 1.6f, p.Z0 + 1.6f), ne = Add(p.X1 - 1.6f, p.Z1 - 1.6f), nw = Add(p.X0 + 1.6f, p.Z1 - 1.6f);
            void Join(List<int> side, int from, int to, bool alongX)
            {
                side.Add(from); side.Add(to);
                side.Sort((a, b) => alongX ? Nodes[a].X.CompareTo(Nodes[b].X) : Nodes[a].Z.CompareTo(Nodes[b].Z));
                for (int i = 1; i < side.Count; i++) Link(side[i - 1], side[i]);
            }
            Join(ring[0], sw, se, true); Join(ring[2], nw, ne, true); Join(ring[3], sw, nw, false); Join(ring[1], se, ne, false);
        }
    }

    public enum PedState { Walking, Waiting, Crossing, Idling }

    public struct Pedestrian
    {
        public Vector3 Position, Velocity;
        public float Yaw, Speed, Offset, Timer;
        public PedState State;
        public int From, To, Look;      // Look picks the character model
        public int Crossing;            // intersection being crossed, or -1
        public bool CrossingNorthSouth;
    }

    /// <summary>
    /// Ambient walkers. All agents share arrays and one update; far agents update less often, and people out of sight
    /// are moved near the player instead of adding more.
    /// </summary>
    public sealed class PedestrianCrowd
    {
        public readonly Pedestrian[] People;
        /// <summary>How many of People take part; the rest are left alone and nobody walks around them.</summary>
        public int Active;
        readonly SidewalkGraph graph;
        Rng rng;
        int tick;

        public PedestrianCrowd(SidewalkGraph g, int count, int looks, int seed)
        {
            graph = g; rng = new Rng(seed);
            People = new Pedestrian[count];
            Active = count;
            for (int i = 0; i < count; i++)
            {
                People[i].Look = i % looks;
                Place(ref People[i], rng.Range(0, g.Nodes.Count));
            }
        }

        void Place(ref Pedestrian p, int node)
        {
            p.From = node;
            p.Speed = rng.Range(1.05f, 1.65f);
            p.Offset = rng.Range(-.75f, .75f);
            p.To = PickNext(node, -1, out var e);
            p.Crossing = e.Crossing; p.CrossingNorthSouth = e.NorthSouth;
            if (e.Crossing < 0) { p.State = PedState.Walking; p.Position = Vector3.Lerp(graph.Nodes[node], graph.Nodes[p.To], rng.Range(.05f, .95f)); }
            else { p.State = PedState.Waiting; p.Position = graph.Nodes[node]; }
            var d = graph.Nodes[p.To] - graph.Nodes[p.From];
            p.Yaw = DistrictPlan.Heading(d);
            p.Position += Side(d) * p.Offset;
            p.Velocity = Vector3.Zero;
        }

        static Vector3 Side(Vector3 d) { d = Vector3.Normalize(d); return new Vector3(d.Z, 0, -d.X); }

        int PickNext(int node, int previous, out SidewalkGraph.Edge edge)
        {
            var list = graph.Edges[node];
            for (int tries = 0; tries < 8; tries++)
            {
                edge = list[rng.Range(0, list.Count)];
                if (edge.To != previous || list.Count == 1) return edge.To;
            }
            edge = list[0];
            return edge.To;
        }

        /// <summary>Moves someone who is far away and unseen to a node at a good distance.</summary>
        public void Recycle(Vector3 focus, Func<Vector3, bool> visible, float near, float far)
        {
            if (Active == 0) return;
            ref var p = ref People[tick % Active];
            if (Vector3.Distance(p.Position, focus) < far || visible(p.Position)) return;
            for (int tries = 0; tries < 12; tries++)
            {
                int n = rng.Range(0, graph.Nodes.Count);
                float d = Vector3.Distance(graph.Nodes[n], focus);
                if (d < near || d > far) continue;
                var old = p;
                Place(ref p, n);
                if (!visible(p.Position) && Vector3.Distance(p.Position, focus) > near) return;
                p = old;
            }
        }

        public void Update(double time, float dt, Vector3 player, Vector3 playerVelocity)
        {
            tick++;
            for (int i = 0; i < Active; i++)
            {
                ref var p = ref People[i];
                float far = Vector3.DistanceSquared(p.Position, player);
                int stride = far < 40 * 40 ? 1 : far < 80 * 80 ? 2 : 4;
                if ((tick + i) % stride == 0) Step(i, ref p, time, dt * stride, player, playerVelocity);
            }
        }

        void Step(int index, ref Pedestrian p, double time, float dt, Vector3 player, Vector3 playerVelocity)
        {
            var a = graph.Nodes[p.From]; var b = graph.Nodes[p.To];
            var want = Vector3.Zero;
            switch (p.State)
            {
                case PedState.Idling:
                    p.Timer -= dt;
                    if (p.Timer <= 0) p.State = PedState.Walking;
                    break;
                case PedState.Waiting:
                    if (TrafficSignals.Walk(p.Crossing, p.CrossingNorthSouth, time)) p.State = PedState.Crossing;
                    Face(ref p, b - p.Position, dt);
                    break;
                default:
                    var dir = b - a; float len = dir.Length(); dir /= len;
                    float along = Vector3.Dot(p.Position - a, dir);
                    // aim at a point ahead on this person's own line along the pavement
                    float room = MathF.Min(1, len / 6);
                    var aim = a + dir * MathF.Min(len, along + 2.2f) + Side(dir) * p.Offset * room;
                    want = aim - p.Position; want.Y = 0;
                    if (want.LengthSquared() > .001f) want = Vector3.Normalize(want) * (p.State == PedState.Crossing ? MathF.Max(1.45f, p.Speed) : p.Speed);
                    if (along >= len - .5f) Arrive(ref p);
                    else if (p.State == PedState.Walking && len > 20 && along > 6 && along < len - 6 && rng.Chance(.012f * dt)) { p.State = PedState.Idling; p.Timer = rng.Range(4f, 14f); }
                    break;
            }
            want += Avoid(index, p, want, player, playerVelocity);
            p.Velocity += (want - p.Velocity) * (1 - MathF.Exp(-7 * dt));
            if (p.State == PedState.Waiting || p.State == PedState.Idling) { if (p.Velocity.LengthSquared() < .02f) p.Velocity = Vector3.Zero; }
            p.Position += p.Velocity * dt;
            // however hard the crowd pushes, stay on the pavement or the crossing
            var run = b - a; float length = run.Length();
            float drift = Vector3.Dot(p.Position - a, Side(run)), limit = .35f + .65f * MathF.Min(1, length / 6);
            p.Position += Side(run) * (Math.Clamp(drift, -limit, limit) - drift) * MathF.Min(1, 6 * dt);
            // step down from the kerb while crossing
            float y = p.State == PedState.Crossing && OnRoad(p, a, b) ? 0 : DistrictPlan.KerbHeight;
            p.Position.Y += Math.Clamp(y - p.Position.Y, -1.6f * dt, 1.6f * dt);
            if (p.Velocity.LengthSquared() > .09f) Face(ref p, p.Velocity, dt);
        }

        static bool OnRoad(in Pedestrian p, Vector3 a, Vector3 b)
        {
            float len = Vector3.Distance(a, b), along = Vector3.Dot(p.Position - a, (b - a) / len);
            return along > 2.6f && along < len - 2.6f; // the walking line is 2.6 m from every kerb
        }

        static void Face(ref Pedestrian p, Vector3 d, float dt) =>
            p.Yaw = PlayerMotor.Wrap(p.Yaw + PlayerMotor.DeltaAngle(p.Yaw, DistrictPlan.Heading(d)) * (1 - MathF.Exp(-6 * dt)));

        void Arrive(ref Pedestrian p)
        {
            int previous = p.From;
            p.From = p.To;
            p.To = PickNext(p.From, previous, out var e);
            p.Crossing = e.Crossing; p.CrossingNorthSouth = e.NorthSouth;
            p.State = e.Crossing >= 0 ? PedState.Waiting : PedState.Walking;
        }

        Vector3 Avoid(int index, in Pedestrian p, Vector3 want, Vector3 player, Vector3 playerVelocity)
        {
            var push = Vector3.Zero;
            void Repel(Vector3 other, Vector3 otherVelocity, float radius, float strength, Vector3 self, ref Vector3 sum)
            {
                // look half a second ahead so people pass each other instead of bumping
                var d = self + want * .5f - (other + otherVelocity * .5f); d.Y = 0;
                var now = self - other; now.Y = 0;
                if (now.LengthSquared() < d.LengthSquared()) d = now;
                float len = d.Length();
                if (len > radius || len < 1e-4f) return;
                var away = d / len;
                if (want.LengthSquared() > .01f)
                {
                    // mostly sidestep, always to the right, so two walkers do not mirror each other
                    var side = Side(want);
                    away = Vector3.Normalize(away * .6f + side * .8f);
                }
                sum += away * strength * (1 - len / radius);
            }
            for (int j = 0; j < Active; j++)
                if (j != index && Vector3.DistanceSquared(People[j].Position, p.Position) < 9)
                    Repel(People[j].Position, People[j].Velocity, 1.05f, 1.3f, p.Position, ref push);
            if (Vector3.DistanceSquared(player, p.Position) < 16) Repel(player, playerVelocity, 1.3f + playerVelocity.Length() * .12f, 2.4f, p.Position, ref push);
            return push;
        }
    }
}
