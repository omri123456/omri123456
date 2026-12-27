using System;
using System.Collections.Generic;
using System.Numerics;
using UrbanLife.Simulation;

namespace UrbanLife.Web
{
    /// <summary>The little physics the browser preview needs: standing on the city, sliding along it, and camera casts.</summary>
    public sealed class WebWorld
    {
        struct Box { public Vector3 Centre, Half; public float Sin, Cos; }

        const float Step = .35f;
        readonly DistrictPlan plan;
        readonly List<Box> boxes = new List<Box>();
        readonly List<Box> near = new List<Box>();
        Vector3 gathered = new Vector3(1e6f, 0, 0);

        public WebWorld(DistrictPlan p)
        {
            plan = p;
            foreach (var b in p.Blocks)
            {
                foreach (var x in b.Buildings)
                {
                    var f = x.Footprint; float h = BuildingMeshBuilder.HeightOf(x);
                    Add(new Vector3((f.X0 + f.X1) / 2, x.Position.Y, (f.Z0 + f.Z1) / 2), 0, new Vector3(f.Width, h, f.Depth), Vector3.Zero);
                }
                foreach (var x in b.Props) AddProp(x);
                foreach (var c in b.Cars)
                {
                    float length = c.Model == 2 ? 5.5f : 4.75f, height = c.Model == 0 ? 1.42f : 1.75f;
                    Add(c.Position, c.Yaw, new Vector3(1.86f, height * .62f, length), Vector3.Zero);
                    Add(c.Position, c.Yaw, new Vector3(1.4f, height, length * .42f), Vector3.Zero);
                }
                if (b.Zone == Zone.Park) Add(b.Inner.Centre, 0, new Vector3(5, .7f, 5), Vector3.Zero);
            }
        }

        void Add(Vector3 at, float yaw, Vector3 size, Vector3 offset)
        {
            float a = yaw * MathF.PI / 180, s = MathF.Sin(a), c = MathF.Cos(a);
            offset.Y += size.Y / 2;
            boxes.Add(new Box { Centre = at + new Vector3(offset.X * c + offset.Z * s, offset.Y, offset.Z * c - offset.X * s), Half = size / 2, Sin = s, Cos = c });
        }

        void AddProp(PropPlacement p)
        {
            Vector3 size, offset = Vector3.Zero;
            switch (p.Kind)
            {
                case PropKind.StreetLamp: size = new Vector3(.3f, 6, .3f); break;
                case PropKind.TrafficSignal: size = new Vector3(.35f, 5, .35f); break;
                case PropKind.Palm: case PropKind.StreetTree: size = new Vector3(.34f, 4, .34f); break;
                case PropKind.Bench: size = new Vector3(1.8f, .46f, .5f); break;
                case PropKind.TrashCan: size = new Vector3(.64f, 1, .64f); break;
                case PropKind.UtilityBox: size = new Vector3(1.05f, 1.4f, .65f); break;
                case PropKind.Mailbox: size = new Vector3(.52f, 1.3f, .52f); break;
                case PropKind.Hydrant: size = new Vector3(.4f, .85f, .4f); break;
                case PropKind.Planter: size = new Vector3(1.2f, .8f, 1.2f); break;
                case PropKind.FuelPump: size = new Vector3(.95f, 2.1f, .6f); break;
                case PropKind.BusShelter: size = new Vector3(3.8f, 2.6f, .12f); offset = new Vector3(0, 0, 1.23f); break;
                default: return;
            }
            Add(p.Position, p.Yaw, size, offset);
        }

        static Vector2 Local(in Box b, float x, float z)
        {
            x -= b.Centre.X; z -= b.Centre.Z;
            return new Vector2(x * b.Cos - z * b.Sin, x * b.Sin + z * b.Cos);
        }

        void Gather(Vector3 p)
        {
            if (Vector3.DistanceSquared(p, gathered) < 4) return;
            gathered = p; near.Clear();
            foreach (var b in boxes)
            {
                var l = Local(b, p.X, p.Z);
                if (MathF.Abs(l.X) < b.Half.X + 11 && MathF.Abs(l.Y) < b.Half.Z + 11) near.Add(b);
            }
        }

        /// <summary>Road or pavement height, before anything standing on it.</summary>
        public float Street(float x, float z)
        {
            foreach (var b in plan.Blocks)
            {
                var k = b.Kerb;
                if (b.Zone == Zone.Backdrop || !k.Contains(x, z)) continue;
                const float r = DistrictPlan.CornerRadius;
                float dx = MathF.Max(k.X0 + r - x, x - (k.X1 - r)), dz = MathF.Max(k.Z0 + r - z, z - (k.Z1 - r));
                return dx > 0 && dz > 0 && dx * dx + dz * dz > r * r ? 0 : DistrictPlan.KerbHeight;
            }
            return 0;
        }

        public float Ground(Vector3 p, float reach = .12f)
        {
            Gather(p);
            float y = Street(p.X, p.Z);
            foreach (var b in near)
            {
                float top = b.Centre.Y + b.Half.Y;
                if (top <= y || top > p.Y + Step) continue;
                var l = Local(b, p.X, p.Z);
                if (MathF.Abs(l.X) < b.Half.X + reach && MathF.Abs(l.Y) < b.Half.Z + reach) y = top;
            }
            return y;
        }

        public Vector3 Move(Vector3 p, Vector3 delta, float radius, float height)
        {
            delta.Y = 0;
            int steps = Math.Max(1, (int)MathF.Ceiling(delta.Length() / (radius * .5f)));
            for (int s = 0; s < steps; s++)
            {
                p += delta / steps;
                for (int pass = 0; pass < 2; pass++) p = Resolve(p, radius, height);
            }
            var a = plan.Playable;
            p.X = Math.Clamp(p.X, a.X0 + radius, a.X1 - radius); p.Z = Math.Clamp(p.Z, a.Z0 + radius, a.Z1 - radius);
            return p;
        }

        Vector3 Resolve(Vector3 p, float radius, float height)
        {
            Gather(p);
            foreach (var b in near)
            {
                if (b.Centre.Y + b.Half.Y <= p.Y + Step || b.Centre.Y - b.Half.Y >= p.Y + height) continue;
                var l = Local(b, p.X, p.Z);
                var c = new Vector2(Math.Clamp(l.X, -b.Half.X, b.Half.X), Math.Clamp(l.Y, -b.Half.Z, b.Half.Z));
                var d = l - c; float n = d.Length();
                if (n >= radius) continue;
                Vector2 push;
                if (n > 1e-4f) push = d / n * (radius - n);
                else
                {
                    float px = b.Half.X + radius - MathF.Abs(l.X), pz = b.Half.Z + radius - MathF.Abs(l.Y);
                    push = px < pz ? new Vector2(l.X < 0 ? -px : px, 0) : new Vector2(0, l.Y < 0 ? -pz : pz);
                }
                p.X += push.X * b.Cos + push.Y * b.Sin; p.Z += push.Y * b.Cos - push.X * b.Sin;
            }
            return p;
        }

        public bool HeadRoom(Vector3 p, float height)
        {
            Gather(p);
            foreach (var b in near)
            {
                if (b.Centre.Y - b.Half.Y < p.Y + .6f || b.Centre.Y - b.Half.Y > p.Y + height) continue;
                var l = Local(b, p.X, p.Z);
                if (MathF.Abs(l.X) < b.Half.X + .2f && MathF.Abs(l.Y) < b.Half.Z + .2f) return false;
            }
            return true;
        }

        /// <summary>How far a small sphere travels before it touches something. Boxes it starts inside are ignored.</summary>
        public float Clear(Vector3 from, Vector3 dir, float length)
        {
            const float r = .16f;
            Gather(from);
            float best = length;
            if (dir.Y < -1e-4f)
            {
                float floor = Street(from.X + dir.X * length, from.Z + dir.Z * length) + r;
                if (from.Y > floor) best = MathF.Min(best, (from.Y - floor) / -dir.Y);
            }
            foreach (var b in near)
            {
                var o = Local(b, from.X, from.Z);
                var lo = new Vector3(o.X, from.Y - b.Centre.Y, o.Y);
                var ld = new Vector3(dir.X * b.Cos - dir.Z * b.Sin, dir.Y, dir.X * b.Sin + dir.Z * b.Cos);
                var h = b.Half + new Vector3(r);
                float t0 = float.MinValue, t1 = float.MaxValue;
                if (!Slab(lo.X, ld.X, h.X, ref t0, ref t1) || !Slab(lo.Y, ld.Y, h.Y, ref t0, ref t1) || !Slab(lo.Z, ld.Z, h.Z, ref t0, ref t1)) continue;
                if (t0 > 0 && t0 < best) best = t0;
            }
            return best;
        }

        static bool Slab(float o, float d, float h, ref float t0, ref float t1)
        {
            if (MathF.Abs(d) < 1e-6f) return MathF.Abs(o) < h;
            float a = (-h - o) / d, b = (h - o) / d;
            if (a > b) (a, b) = (b, a);
            t0 = MathF.Max(t0, a); t1 = MathF.Min(t1, b);
            return t0 < t1;
        }
    }
}
