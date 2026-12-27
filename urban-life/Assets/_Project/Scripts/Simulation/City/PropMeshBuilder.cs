using System;
using System.Collections.Generic;
using System.Numerics;

namespace UrbanLife.Simulation
{
    /// <summary>Street furniture and planting. The origin is at the foot; the front faces local -Z (the road).</summary>
    public static class PropMeshBuilder
    {
        const MeshData.Faces All = MeshData.Faces.All;
        static Vector3 V(float x, float y, float z) => new Vector3(x, y, z);

        public static int VariantsOf(PropKind k) => k == PropKind.Palm || k == PropKind.StreetTree ? 3 : k == PropKind.StreetSign ? 4 : 1;

        public static MeshData Build(PropKind kind, int variant = 0)
        {
            var m = new MeshData();
            var rng = new Rng(100 + (int)kind * 13 + variant);
            switch (kind)
            {
                case PropKind.StreetLamp: StreetLamp(m); break;
                case PropKind.TrafficSignal: TrafficSignal(m); break;
                case PropKind.PedestrianSignal: PedestrianSignal(m); break;
                case PropKind.Hydrant: Hydrant(m); break;
                case PropKind.Bench: Bench(m); break;
                case PropKind.TrashCan: TrashCan(m); break;
                case PropKind.ParkingMeter: Meter(m); break;
                case PropKind.Palm: Palm(m, ref rng); break;
                case PropKind.StreetTree: Tree(m, ref rng); break;
                case PropKind.BusShelter: BusShelter(m); break;
                case PropKind.UtilityBox:
                    m.Box(Surface.Concrete, V(-.55f, 0, -.35f), V(.55f, .1f, .35f));
                    m.Box(Surface.PlasticGreen, V(-.5f, .1f, -.3f), V(.5f, 1.35f, .3f));
                    m.Box(Surface.PlasticGreen, V(-.54f, 1.35f, -.34f), V(.54f, 1.41f, .34f), All);
                    for (float y = .9f; y < 1.2f; y += .06f) m.Box(Surface.MetalDark, V(-.35f, y, -.31f), V(-.05f, y + .02f, -.3f), All);
                    m.Box(Surface.MetalGalvanized, V(.1f, .65f, -.33f), V(.14f, .85f, -.3f), All);
                    break;
                case PropKind.Mailbox:
                    foreach (float x in new[] { -.2f, .16f }) foreach (float z in new[] { -.2f, .16f }) m.Box(Surface.PlasticBlue, V(x, 0, z), V(x + .04f, .3f, z + .04f), MeshData.Faces.Sides);
                    m.Box(Surface.PlasticBlue, V(-.26f, .28f, -.26f), V(.26f, 1.05f, .26f), All);
                    HalfBarrel(m, Surface.PlasticBlue, 1.05f, .26f, .26f);
                    m.Box(Surface.MetalDark, V(-.17f, 1.02f, -.275f), V(.17f, 1.06f, -.26f), All);
                    break;
                case PropKind.StreetSign: StreetSign(m, variant); break;
                case PropKind.SpeedSign:
                    m.Cylinder(Surface.MetalGalvanized, V(0, 0, 0), .032f, 3, 8);
                    Panel(m, 0, 2.55f, .6f, .75f, -.045f, new Vector2(.5f, .75f), new Vector2(.75f, 1), Surface.Signs, true);
                    break;
                case PropKind.Bollard: m.Cylinder(Surface.PaintYellow, V(0, 0, 0), .08f, 1, 12); break;
                case PropKind.FuelPump: FuelPump(m); break;
                case PropKind.Barrier:
                    m.Box(Surface.Concrete, V(-1.5f, 0, -.3f), V(1.5f, .25f, .3f)); m.Box(Surface.Concrete, V(-1.5f, .25f, -.12f), V(1.5f, .85f, .12f)); break;
                case PropKind.Planter:
                    m.Lathe(Surface.Concrete, V(0, 0, 0), 18, (.5f, 0), (.68f, .55f), (.7f, .6f), (.62f, .6f), (.6f, .5f), (0, .5f));
                    Foliage(m, V(0, .95f, 0), .75f, 34, ref rng);
                    break;
            }
            return m;
        }

        static void HalfBarrel(MeshData m, Surface s, float y, float r, float half)
        {
            const int n = 10;
            for (int i = 0; i < n; i++)
            {
                float a = MathF.PI - i * MathF.PI / n, b = MathF.PI - (i + 1) * MathF.PI / n;
                Vector3 p = V(-half, y + MathF.Sin(a) * r, MathF.Cos(a) * r), q = V(-half, y + MathF.Sin(b) * r, MathF.Cos(b) * r), w = V(2 * half, 0, 0);
                m.Quad(s, p, q, q + w, p + w);
                m.Quad(s, V(-half, y, 0), V(-half, y, 0), q, p);
                m.Quad(s, V(half, y, 0), V(half, y, 0), p + w, q + w);
            }
        }

        static void Panel(MeshData m, float x, float y, float w, float h, float z, Vector2 uv0, Vector2 uv1, Surface s, bool metalBack)
        {
            m.Quad(s, V(x - w / 2, y - h / 2, z), V(x - w / 2, y + h / 2, z), V(x + w / 2, y + h / 2, z), V(x + w / 2, y - h / 2, z), uv0, uv1);
            if (metalBack) m.Quad(Surface.MetalGalvanized, V(x + w / 2, y - h / 2, z + .004f), V(x + w / 2, y + h / 2, z + .004f), V(x - w / 2, y + h / 2, z + .004f), V(x - w / 2, y - h / 2, z + .004f));
        }

        static void StreetLamp(MeshData m)
        {
            m.Lathe(Surface.MetalPainted, V(0, 0, 0), 12, (.17f, 0), (.16f, .5f), (.09f, .54f));
            m.Tube(Surface.MetalPainted, new[] { V(0, .5f, 0), V(0, 4, 0), V(0, 7.4f, 0), V(0, 8.05f, -.18f), V(0, 8.35f, -.7f), V(0, 8.45f, -1.6f), V(0, 8.5f, -2.3f) },
                new[] { .1f, .085f, .068f, .06f, .055f, .05f, .045f }, 10);
            m.Box(Surface.MetalDark, V(-.16f, 8.44f, -2.95f), V(.16f, 8.56f, -2.2f), All);
            m.Quad(Surface.LampGlass, V(-.13f, 8.435f, -2.3f), V(-.13f, 8.435f, -2.9f), V(.13f, 8.435f, -2.9f), V(.13f, 8.435f, -2.3f));
        }

        /// <summary>Lamp heads in mast space, used for both the mesh and the runtime lamp state.</summary>
        public static readonly Vector3[] SignalHeads = { new Vector3(-6.1f, 5.45f, -.1f), new Vector3(-3.2f, 5.45f, -.1f), new Vector3(-.05f, 3.6f, -.28f) };

        static void TrafficSignal(MeshData m)
        {
            m.Lathe(Surface.MetalGalvanized, V(0, 0, 0), 12, (.24f, 0), (.24f, .22f), (.12f, .3f));
            m.Tube(Surface.MetalGalvanized, new[] { V(0, .2f, 0), V(0, 6.2f, 0) }, new[] { .125f, .1f }, 12);
            m.Tube(Surface.MetalGalvanized, new[] { V(0, 5.75f, 0), V(-3, 5.95f, 0), V(-6.6f, 6.05f, 0) }, new[] { .085f, .07f, .05f }, 10);
            foreach (var h in SignalHeads)
            {
                m.Box(Surface.PaintYellow, h + V(-.18f, -.55f, -.02f), h + V(.18f, .55f, .16f), All);
                m.Box(Surface.MetalDark, h + V(-.3f, -.68f, .05f), h + V(.3f, .68f, .07f), All); // backplate
                for (int i = 0; i < 3; i++)
                {
                    var c = h + V(0, .35f - i * .35f, -.025f);
                    // visor
                    var hood = new List<Vector3>();
                    for (int k = 0; k <= 8; k++) { float a = (k * 200f / 8 - 10) * MathF.PI / 180; hood.Add(c + V(MathF.Cos(a) * .15f, MathF.Sin(a) * .15f, 0)); }
                    for (int k = 0; k < 8; k++)
                    {
                        var d = V(0, 0, -.2f);
                        m.Quad(Surface.MetalDark, hood[k], hood[k + 1], hood[k + 1] + d, hood[k] + d);
                        m.Quad(Surface.MetalDark, hood[k] + d, hood[k + 1] + d, hood[k + 1], hood[k]);
                    }
                    Lens(m, Surface.SignalRed + i, c, .135f);
                }
            }
        }

        static void Lens(MeshData m, Surface s, Vector3 c, float r)
        {
            int o = m.Vertex(c + V(0, 0, -.02f), -Vector3.UnitZ, new Vector2(.5f, .5f));
            for (int i = 0; i <= 14; i++)
            {
                float a = i * 2 * MathF.PI / 14;
                m.Vertex(c + V(MathF.Cos(a) * r, MathF.Sin(a) * r, 0), Vector3.Normalize(V(MathF.Cos(a) * .4f, MathF.Sin(a) * .4f, -1)), new Vector2(.5f + MathF.Cos(a) / 2, .5f + MathF.Sin(a) / 2));
                if (i > 0) m.Triangle(s, o, o + i + 1, o + i);
            }
        }

        static void PedestrianSignal(MeshData m)
        {
            m.Cylinder(Surface.MetalGalvanized, V(0, 0, 0), .05f, 3, 10);
            m.Box(Surface.PaintYellow, V(-.2f, 2.35f, -.26f), V(.2f, 2.8f, -.06f), All);
            const float z = -.265f;
            m.Quad(Surface.SignalStop, V(-.16f, 2.4f, z), V(-.16f, 2.75f, z), V(-.01f, 2.75f, z), V(-.01f, 2.4f, z), Vector2.Zero, Vector2.One);
            m.Quad(Surface.SignalWalk, V(.01f, 2.4f, z), V(.01f, 2.75f, z), V(.16f, 2.75f, z), V(.16f, 2.4f, z), Vector2.Zero, Vector2.One);
            m.Box(Surface.PaintYellow, V(-.05f, 1.0f, -.1f), V(.05f, 1.2f, -.05f), All);
        }

        static void Hydrant(MeshData m)
        {
            m.Lathe(Surface.PaintYellow, V(0, 0, 0), 14, (.17f, 0), (.17f, .06f), (.11f, .07f), (.11f, .5f), (.15f, .51f), (.15f, .57f), (.13f, .6f), (.1f, .7f), (.04f, .76f), (.035f, .82f), (0, .82f));
            foreach (float d in new[] { -1f, 1f }) m.Tube(Surface.PaintYellow, new[] { V(0, .42f, 0), V(d * .17f, .42f, 0), V(d * .171f, .42f, 0), V(d * .22f, .42f, 0) }, new[] { .055f, .055f, .07f, .07f }, 10);
            m.Tube(Surface.PaintYellow, new[] { V(0, .38f, 0), V(0, .38f, -.18f), V(0, .38f, -.181f), V(0, .38f, -.24f) }, new[] { .075f, .075f, .09f, .09f }, 10);
        }

        static void Bench(MeshData m)
        {
            foreach (float x in new[] { -.75f, .69f })
            {
                m.Box(Surface.MetalDark, V(x, 0, -.24f), V(x + .06f, .42f, -.18f), All);
                m.Box(Surface.MetalDark, V(x, 0, .2f), V(x + .06f, .88f, .26f), All);
                m.Box(Surface.MetalDark, V(x, .38f, -.24f), V(x + .06f, .43f, .26f), All);
                m.Box(Surface.MetalDark, V(x, .62f, -.24f), V(x + .06f, .66f, .22f), All);
            }
            for (int i = 0; i < 4; i++) m.Box(Surface.Wood, V(-.9f, .43f, -.25f + i * .115f), V(.9f, .465f, -.15f + i * .115f), All);
            for (int i = 0; i < 3; i++) m.Box(Surface.Wood, V(-.9f, .55f + i * .115f, .165f), V(.9f, .65f + i * .115f, .2f), All);
        }

        static void TrashCan(MeshData m)
        {
            m.Cylinder(Surface.MetalDark, V(0, .04f, 0), .27f, .82f, 16);
            for (int i = 0; i < 20; i++)
            {
                float a = i * MathF.PI / 10;
                var c = V(MathF.Cos(a) * .3f, 0, MathF.Sin(a) * .3f);
                m.Box(Surface.MetalPainted, c + V(-.017f, .02f, -.017f), c + V(.017f, .88f, .017f), All);
            }
            m.Lathe(Surface.MetalPainted, V(0, 0, 0), 16, (.33f, .86f), (.33f, .92f), (.22f, 1.02f), (.13f, 1.02f), (.12f, .9f));
        }

        static void Meter(MeshData m)
        {
            m.Cylinder(Surface.MetalGalvanized, V(0, 0, 0), .03f, 1.1f, 8);
            m.Lathe(Surface.MetalDark, V(0, 0, 0), 10, (.05f, 1.08f), (.085f, 1.12f), (.09f, 1.36f), (.06f, 1.42f), (0, 1.44f));
            m.Box(Surface.CurtainGlass, V(-.045f, 1.26f, -.1f), V(.045f, 1.34f, -.075f), All);
        }

        static void BusShelter(MeshData m)
        {
            foreach (float x in new[] { -1.9f, 1.84f }) foreach (float z in new[] { -.05f, 1.2f }) m.Box(Surface.MetalDark, V(x, 0, z), V(x + .07f, 2.5f, z + .07f), MeshData.Faces.Sides);
            m.Box(Surface.MetalDark, V(-2.05f, 2.5f, -.35f), V(2.05f, 2.6f, 1.4f), All);
            m.Box(Surface.CurtainGlass, V(-1.83f, .35f, 1.225f), V(1.84f, 2.3f, 1.245f), All);
            m.Box(Surface.PanelDark, V(1.85f, .3f, .1f), V(1.93f, 2.2f, 1.15f), All);
            m.Box(Surface.Wood, V(-1.5f, .45f, .75f), V(1.3f, .5f, 1.12f), All);
            foreach (float x in new[] { -1.3f, 1.05f }) m.Box(Surface.MetalDark, V(x, 0, .9f), V(x + .06f, .45f, .96f), MeshData.Faces.Sides);
        }

        static void StreetSign(MeshData m, int variant)
        {
            m.Cylinder(Surface.MetalGalvanized, V(0, 0, 0), .035f, 3.3f, 8);
            // name blades live in the sign atlas: left quarter column pairs of the top rows
            float v0 = .5f + variant * .0625f;
            void Blade(float y, float v, bool alongX)
            {
                foreach (int s in new[] { -1, 1 })
                {
                    Vector3 r = alongX ? V(-s * .5f, 0, 0) : V(0, 0, s * .5f), n = alongX ? V(0, 0, s * .012f) : V(s * .012f, 0, 0), up = V(0, .12f, 0), c = V(0, y, 0) + n;
                    m.Quad(Surface.Signs, c - r - up, c - r + up, c + r + up, c + r - up, new Vector2(0, v), new Vector2(.5f, v + .125f));
                }
            }
            Blade(3.2f, .5f + (variant % 4) * .125f, true);
            Blade(2.92f, .5f + ((variant + 1) % 4) * .125f, false);
        }

        static void FuelPump(MeshData m)
        {
            m.Box(Surface.MetalDark, V(-.45f, .16f, -.28f), V(.45f, .3f, .28f), All);
            m.Box(Surface.Trim, V(-.42f, .3f, -.25f), V(.42f, 1.75f, .25f), All);
            m.Box(Surface.PlasticRed, V(-.44f, 1.75f, -.27f), V(.44f, 2.05f, .27f), All);
            foreach (float z in new[] { -.262f, .25f })
            {
                m.Box(Surface.PanelDark, V(-.3f, 1.2f, z), V(.3f, 1.6f, z + .012f), All);
                m.Box(Surface.MetalDark, V(-.3f, .75f, z), V(.3f, 1.1f, z + .012f), All);
            }
            m.Tube(Surface.MetalDark, new[] { V(.43f, 1.5f, 0), V(.62f, 1.3f, 0), V(.66f, .7f, 0), V(.58f, .45f, 0), V(.5f, .7f, 0), V(.47f, 1.05f, 0) }, new[] { .02f, .02f, .02f, .02f, .02f, .025f }, 6);
        }

        // ---- planting ------------------------------------------------------------------------------------------------

        /// <summary>A ball of leaf cards whose normals point outwards, so it shades as one soft volume.</summary>
        public static void Foliage(MeshData m, Vector3 c, float radius, int cards, ref Rng rng)
        {
            for (int i = 0; i < cards; i++)
            {
                float u = rng.Range(-1f, 1f), a = rng.Range(0f, 6.283f), q = MathF.Sqrt(1 - u * u);
                var d = V(q * MathF.Cos(a), u * .8f, q * MathF.Sin(a));
                var p = c + d * radius * rng.Range(.45f, .9f);
                var face = Vector3.Normalize(d + V(rng.Range(-.7f, .7f), rng.Range(-.3f, .7f), rng.Range(-.7f, .7f)));
                var right = Vector3.Normalize(Vector3.Cross(MathF.Abs(face.Y) > .95f ? Vector3.UnitX : Vector3.UnitY, face));
                var up = Vector3.Cross(face, right);
                float roll = rng.Range(0f, 6.283f), s = radius * rng.Range(.55f, .85f);
                var r = (right * MathF.Cos(roll) + up * MathF.Sin(roll)) * s;
                var t = (up * MathF.Cos(roll) - right * MathF.Sin(roll)) * s;
                var n = Vector3.Normalize(d + V(0, .35f, 0));
                int v = m.Vertex(p - r - t, n, V2(0, 0)); m.Vertex(p - r + t, n, V2(0, 1)); m.Vertex(p + r + t, n, V2(1, 1)); m.Vertex(p + r - t, n, V2(1, 0));
                m.Triangle(Surface.Leaves, v, v + 1, v + 2); m.Triangle(Surface.Leaves, v, v + 2, v + 3);
            }
        }
        static Vector2 V2(float x, float y) => new Vector2(x, y);

        static void Tree(MeshData m, ref Rng rng)
        {
            float h = rng.Range(2.6f, 3.3f);
            var top = V(rng.Range(-.25f, .25f), h, rng.Range(-.25f, .25f));
            m.Tube(Surface.Bark, new[] { V(0, -.05f, 0), V(0, .25f, 0), top * .55f, top }, new[] { .2f, .14f, .12f, .1f }, 9);
            int limbs = rng.Range(5, 7);
            for (int i = 0; i < limbs; i++)
            {
                float a = (i + rng.Range(-.25f, .25f)) * 6.283f / limbs, reach = rng.Range(1f, 1.7f), rise = rng.Range(1.1f, 2.3f);
                var end = top + V(MathF.Cos(a) * reach, rise, MathF.Sin(a) * reach);
                m.Tube(Surface.Bark, new[] { top - V(0, .15f, 0), (top + end) / 2 + V(0, .15f, 0), end }, new[] { .075f, .05f, .025f }, 6, false);
                Foliage(m, end, rng.Range(1f, 1.35f), 30, ref rng);
            }
            Foliage(m, top + V(0, 2.4f, 0), 1.4f, 34, ref rng);
            Grate(m);
        }

        static void Grate(MeshData m) => m.Box(Surface.MetalDark, V(-.6f, 0, -.6f), V(.6f, .012f, .6f));

        static void Palm(MeshData m, ref Rng rng)
        {
            float h = rng.Range(8.5f, 12f), lean = rng.Range(-.5f, .5f);
            var path = new List<Vector3>(); var radii = new List<float>();
            for (int i = 0; i <= 8; i++)
            {
                float t = i / 8f;
                path.Add(V(lean * t * t, h * t, lean * .4f * t * t));
                radii.Add(i == 0 ? .24f : .17f - .05f * t);
            }
            m.Tube(Surface.PalmTrunk, path, radii, 9);
            var crown = path[path.Count - 1];
            m.Tube(Surface.PalmTrunk, new[] { crown - V(0, .9f, 0), crown - V(0, .3f, 0), crown + V(0, .3f, 0) }, new[] { .13f, .3f, .1f }, 9);
            const int fronds = 24;
            for (int i = 0; i < fronds; i++)
            {
                float a = i * 2.39996f, pitch = 1.15f - i * 1.75f / fronds, len = rng.Range(2.1f, 2.7f);
                var dir = V(MathF.Cos(a), 0, MathF.Sin(a));
                var side = V(-dir.Z, 0, dir.X);
                var p = crown;
                const int seg = 5;
                int first = m.VertexCount;
                for (int k = 0; k <= seg; k++)
                {
                    float t = k / (float)seg, w = .42f, bend = pitch - t * t * 1.5f;
                    var d = dir * MathF.Cos(bend) + V(0, MathF.Sin(bend), 0);
                    if (k > 0) p += d * (len / seg);
                    var n = Vector3.Normalize(V(0, 1, 0) * MathF.Cos(bend) - dir * MathF.Sin(bend));
                    // each half of the frond droops from the midrib
                    m.Vertex(p - side * w - n * .16f, Vector3.Normalize(n - side * .35f), V2(0, t));
                    m.Vertex(p, n, V2(.5f, t));
                    m.Vertex(p + side * w - n * .16f, Vector3.Normalize(n + side * .35f), V2(1, t));
                }
                for (int k = 0; k < seg; k++)
                    for (int e = 0; e < 2; e++)
                    {
                        int q = first + k * 3 + e;
                        m.Triangle(Surface.PalmLeaf, q, q + 4, q + 3); m.Triangle(Surface.PalmLeaf, q, q + 1, q + 4);
                    }
            }
            Grate(m);
        }
    }
}
