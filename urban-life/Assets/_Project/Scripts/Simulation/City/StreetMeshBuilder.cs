using System;
using System.Collections.Generic;
using System.Numerics;

namespace UrbanLife.Simulation
{
    /// <summary>Carriageway, markings, kerbs, pavements and open ground for one block's chunk.</summary>
    public static class StreetMeshBuilder
    {
        const float PaintHeight = .012f;

        public static MeshData Build(DistrictPlan plan, Block b)
        {
            var m = new MeshData();
            var ground = b.Cell;
            // the outermost chunks also own the far half of the ring road and its pavement
            if (b.Column == 0) ground.X0 = plan.Playable.X0;
            if (b.Row == 0) ground.Z0 = plan.Playable.Z0;
            if (b.Column == 2) ground.X1 = plan.Playable.X1;
            if (b.Row == 2) ground.Z1 = plan.Playable.Z1;
            for (float x = ground.X0; x < ground.X1 - .01f; x += 12)
                for (float z = ground.Z0; z < ground.Z1 - .01f; z += 12)
                    m.Floor(Surface.Asphalt, x, z, MathF.Min(x + 12, ground.X1), MathF.Min(z + 12, ground.Z1), 0);
            BlockSurface(m, b);
            OuterPavement(m, plan, b);
            Markings(m, plan, b);
            return m;
        }

        // ---- pavement ----------------------------------------------------------------------------------------------

        static List<Vector3> Outline(Rect2 r, float radius, float y)
        {
            var pts = new List<Vector3>();
            void Corner(float cx, float cz, float from)
            {
                for (int i = 0; i <= 6; i++)
                {
                    float a = (from + i * 15f) * MathF.PI / 180;
                    pts.Add(new Vector3(cx + MathF.Cos(a) * radius, y, cz + MathF.Sin(a) * radius));
                }
            }
            Corner(r.X0 + radius, r.Z0 + radius, 180);
            Corner(r.X1 - radius, r.Z0 + radius, 270);
            Corner(r.X1 - radius, r.Z1 - radius, 0);
            Corner(r.X0 + radius, r.Z1 - radius, 90);
            return pts;
        }

        static void BlockSurface(MeshData m, Block b)
        {
            const float h = DistrictPlan.KerbHeight, rad = DistrictPlan.CornerRadius;
            var face0 = Outline(b.Kerb, rad, 0);
            var face1 = Outline(b.Kerb.Inset(.02f), rad - .02f, h);
            var top = Outline(b.Kerb.Inset(.18f), rad - .18f, h);
            var inner = Outline(b.Kerb.Inset(DistrictPlan.SidewalkWidth), .01f, h);
            m.Ring(Surface.Curb, face0, face1, false);
            m.Ring(Surface.Curb, face1, top, true);
            m.Ring(Surface.Sidewalk, top, inner, true);

            var i = b.Inner;
            if (b.Zone == Zone.Park) Park(m, i);
            else if (b.Zone == Zone.GasStation) Forecourt(m, b);
            else m.Floor(Surface.Concrete, i.X0, i.Z0, i.X1, i.Z1, h);

            // tactile pads where the crossings meet the kerb
            var k = b.Kerb;
            foreach (float x in new[] { k.X0 + 4.7f, k.X1 - 4.7f })
                foreach (float z in new[] { k.Z0 + .25f, k.Z1 - 1.05f })
                    m.Floor(Surface.Tactile, x - 1.1f, z, x + 1.1f, z + .8f, h + .006f);
            foreach (float z in new[] { k.Z0 + 4.7f, k.Z1 - 4.7f })
                foreach (float x in new[] { k.X0 + .25f, k.X1 - 1.05f })
                    m.Floor(Surface.Tactile, x, z - 1.1f, x + .8f, z + 1.1f, h + .006f);
        }

        static void Park(MeshData m, Rect2 i)
        {
            const float h = DistrictPlan.KerbHeight, path = 2.4f, plaza = 9;
            var c = i.Centre;
            // four lawns around crossing paths and a round plaza
            foreach (var r in new[]
            {
                new Rect2(i.X0, i.Z0, c.X - path, c.Z - path), new Rect2(c.X + path, i.Z0, i.X1, c.Z - path),
                new Rect2(i.X0, c.Z + path, c.X - path, i.Z1), new Rect2(c.X + path, c.Z + path, i.X1, i.Z1)
            }) m.Floor(Surface.Grass, r.X0, r.Z0, r.X1, r.Z1, h);
            m.Floor(Surface.Concrete, i.X0, c.Z - path, i.X1, c.Z + path, h);
            m.Floor(Surface.Concrete, c.X - path, i.Z0, c.X + path, c.Z - path, h);
            m.Floor(Surface.Concrete, c.X - path, c.Z + path, c.X + path, i.Z1, h);
            Disc(m, Surface.Sidewalk, new Vector3(c.X, h + .015f, c.Z), plaza, 40);
            // fountain
            var foot = new Vector3(c.X, h, c.Z);
            m.Lathe(Surface.Trim, foot, 32, (3f, 0), (3f, .5f), (2.95f, .56f), (2.6f, .56f), (2.55f, .3f));
            Disc(m, Surface.CurtainGlass, new Vector3(c.X, h + .42f, c.Z), 2.6f, 32);
            m.Lathe(Surface.Trim, foot, 20, (.35f, 0), (.22f, 1.1f), (.95f, 1.2f), (.98f, 1.35f), (.3f, 1.3f), (.12f, 1.9f), (0, 1.95f));
        }

        static void Forecourt(MeshData m, Block b)
        {
            const float h = DistrictPlan.KerbHeight;
            var i = b.Inner;
            m.Floor(Surface.Concrete, i.X0, i.Z0, i.X1, i.Z1, h);
            // bays in front of the shop
            for (int n = 0; n <= 6; n++)
                m.Floor(Surface.RoadPaint, i.X1 - 22 + n * 3, i.Z1 - 18.5f, i.X1 - 21.88f + n * 3, i.Z1 - 13.6f, h + PaintHeight);
            var c = DistrictPlan.Canopy(b);
            const float top = 5.6f;
            m.Box(Surface.Trim, new Vector3(c.X0, top - .75f, c.Z0), new Vector3(c.X1, top, c.Z1), MeshData.Faces.All);
            m.Box(Surface.PlasticRed, new Vector3(c.X0 - .03f, top - .5f, c.Z0 - .03f), new Vector3(c.X1 + .03f, top - .25f, c.Z1 + .03f), MeshData.Faces.Sides);
            for (int p = 0; p < 4; p++)
            {
                var pump = DistrictPlan.PumpPosition(b, p);
                m.Box(Surface.Curb, pump + new Vector3(-1.1f, 0, -2.2f), pump + new Vector3(1.1f, .16f, 2.2f));
                m.Box(Surface.MetalPainted, pump + new Vector3(-.16f, .16f, 1.5f), pump + new Vector3(.16f, top - .75f, 1.82f), MeshData.Faces.Sides);
                m.Quad(Surface.LampGlass, new Vector3(pump.X - .6f, top - .76f, pump.Z + .6f), new Vector3(pump.X - .6f, top - .76f, pump.Z - .6f), new Vector3(pump.X + .6f, top - .76f, pump.Z - .6f), new Vector3(pump.X + .6f, top - .76f, pump.Z + .6f));
            }
        }

        public static void Disc(MeshData m, Surface s, Vector3 c, float r, int sides)
        {
            int o = m.Vertex(c, Vector3.UnitY, new Vector2(c.X, c.Z));
            for (int i = 0; i <= sides; i++)
            {
                float a = i * 2 * MathF.PI / sides;
                var p = c + new Vector3(MathF.Cos(a), 0, MathF.Sin(a)) * r;
                m.Vertex(p, Vector3.UnitY, new Vector2(p.X, p.Z));
                if (i > 0) m.Triangle(s, o, o + i + 1, o + i);
            }
        }

        /// <summary>The pavement across the ring road, in front of the backdrop.</summary>
        static void OuterPavement(MeshData m, DistrictPlan plan, Block b)
        {
            const float h = DistrictPlan.KerbHeight, w = DistrictPlan.SidewalkWidth;
            var p = plan.Playable;
            float x0 = b.Column == 0 ? p.X0 : b.Cell.X0, x1 = b.Column == 2 ? p.X1 : b.Cell.X1;
            float z0 = b.Row == 0 ? p.Z0 : b.Cell.Z0, z1 = b.Row == 2 ? p.Z1 : b.Cell.Z1;
            void Strip(Rect2 r) 
            {
                m.Box(Surface.Curb, new Vector3(r.X0, 0, r.Z0), new Vector3(r.X1, h - .002f, r.Z1), MeshData.Faces.Sides);
                m.Floor(Surface.Sidewalk, r.X0, r.Z0, r.X1, r.Z1, h);
            }
            if (b.Row == 0) Strip(new Rect2(x0, p.Z0, x1, p.Z0 + w));
            if (b.Row == 2) Strip(new Rect2(x0, p.Z1 - w, x1, p.Z1));
            if (b.Column == 0) Strip(new Rect2(p.X0, b.Row == 0 ? z0 + w : z0, p.X0 + w, b.Row == 2 ? z1 - w : z1));
            if (b.Column == 2) Strip(new Rect2(p.X1 - w, b.Row == 0 ? z0 + w : z0, p.X1, b.Row == 2 ? z1 - w : z1));
        }

        // ---- markings ----------------------------------------------------------------------------------------------

        static void Markings(MeshData m, DistrictPlan plan, Block b)
        {
            // Each chunk paints the whole road on its west and south side; the last column and row add the far one.
            for (int side = 0; side < 2; side++)
            {
                if (side == 0 || b.Column == 2) RoadMarkings(m, plan, plan.Roads[b.Column + side], plan.At(b.Column + side, b.Row), plan.At(b.Column + side, b.Row + 1));
                if (side == 0 || b.Row == 2) RoadMarkings(m, plan, plan.Roads[4 + b.Row + side], plan.At(b.Column, b.Row + side), plan.At(b.Column + 1, b.Row + side));
            }
        }

        static void RoadMarkings(MeshData m, DistrictPlan plan, Road road, Intersection a, Intersection z)
        {
            float from = road.NorthSouth ? a.Position.Z + a.HalfZ : a.Position.X + a.HalfX;
            float to = road.NorthSouth ? z.Position.Z - z.HalfZ : z.Position.X - z.HalfX;
            void Paint(Surface s, float u0, float u1, float v0, float v1) // u across, v along
            {
                if (road.NorthSouth) m.Floor(s, road.Centre + u0, v0, road.Centre + u1, v1, PaintHeight);
                else m.Floor(s, v0, road.Centre + u0, v1, road.Centre + u1, PaintHeight);
            }
            const float crossingStart = 3.2f, crossingEnd = 6.2f, stop = 7.4f;
            float half = road.Width / 2, lanes = road.LanesPerSide * DistrictPlan.LaneWidth;
            foreach (bool start in new[] { true, false })
            {
                float o = start ? from : to, d = start ? 1 : -1;
                var x = start ? a : z;
                if (x.Signalled)
                {
                    // ladder crossing
                    for (float u = -half + .5f; u < half - .3f; u += 1.2f)
                        Paint(Surface.RoadPaint, u, u + .6f, MathF.Min(o + d * crossingStart, o + d * crossingEnd), MathF.Max(o + d * crossingStart, o + d * crossingEnd));
                }
                // Traffic keeps right. Arriving at the start of a N-S road means heading south, on its west half;
                // arriving at the start of an E-W road means heading west, on its north half.
                bool negative = road.NorthSouth == start;
                float s0 = o + d * stop, s1 = o + d * (stop + .45f);
                Paint(Surface.RoadPaint, negative ? -lanes : .2f, negative ? -.2f : lanes, MathF.Min(s0, s1), MathF.Max(s0, s1));
            }
            float v0 = from + stop, v1 = to - stop;
            Paint(Surface.RoadPaintYellow, -.17f, -.06f, v0, v1);
            Paint(Surface.RoadPaintYellow, .06f, .17f, v0, v1);
            for (int lane = 1; lane < road.LanesPerSide; lane++)
                for (float v = v0; v + 3 < v1; v += 9)
                {
                    float u = lane * DistrictPlan.LaneWidth;
                    Paint(Surface.RoadPaint, u - .06f, u + .06f, v, v + 3);
                    Paint(Surface.RoadPaint, -u - .06f, -u + .06f, v, v + 3);
                }
            // parking bays
            foreach (int s in new[] { -1, 1 })
            {
                float edge = s * (half - DistrictPlan.ParkingWidth);
                for (float v = from + 12; v < to - 11; v += 6)
                {
                    Paint(Surface.RoadPaint, MathF.Min(edge, s * (half - .1f)), MathF.Max(edge, s * (half - .1f)), v - .05f, v + .05f);
                    Paint(Surface.RoadPaint, edge - .05f, edge + .05f, v - .6f, v + .6f);
                }
            }
        }
    }
}
