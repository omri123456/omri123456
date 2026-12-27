using System;
using System.Numerics;

namespace UrbanLife.Simulation
{
    /// <summary>
    /// Parametric facades assembled from reusable modules: window bay, storefront, balcony, cornice, roof plant.
    /// Detail 0 has recessed windows and trim, 1 flattens them into the wall, 2 is a textured mass.
    /// </summary>
    public static class BuildingMeshBuilder
    {
        const int WindowCells = 4; // the window atlas is 4x4
        static readonly int[] ShopSigns = { 0, 1, 2, 3, 4, 5, 6, 7, 9, 11 }; // the other sign cells hold street names and the speed limit

        struct Look
        {
            public Surface Wall, Trim;
            public float Ground, Floor, Bay, WindowW, WindowH, Sill, Recess;
        }

        static Look LookOf(BuildingPlan b, ref Rng rng)
        {
            var l = new Look { Trim = Surface.Trim, Ground = 4.4f, Floor = 3.3f, Bay = 3.2f, WindowW = 1.5f, WindowH = 1.7f, Sill = .85f, Recess = .16f };
            switch (b.Style)
            {
                case BuildingStyle.BrickCommercial:
                    l.Wall = rng.Chance(.7f) ? Surface.Brick : Surface.Stucco; l.WindowW = 1.35f; l.WindowH = 2f; l.Sill = .7f; l.Bay = 2.7f; l.Recess = .22f; break;
                case BuildingStyle.StuccoApartment:
                    l.Wall = rng.Chance(.5f) ? Surface.StuccoWarm : Surface.Stucco; l.Ground = 3.4f; l.Floor = 3f; l.Bay = 3.6f; l.WindowW = 1.8f; l.WindowH = 1.4f; break;
                case BuildingStyle.ConcreteOffice:
                    l.Wall = Surface.FacadeConcrete; l.Trim = Surface.PanelDark; l.Floor = 3.6f; l.Bay = 3.4f; l.WindowW = 2.9f; l.WindowH = 1.9f; l.Sill = .95f; l.Recess = .35f; break;
                case BuildingStyle.GlassTower:
                    l.Wall = Surface.CurtainGlass; l.Trim = Surface.PanelDark; l.Ground = 6; l.Floor = 3.8f; l.Bay = 1.6f; break;
                default:
                    l.Wall = rng.Chance(.5f) ? Surface.StuccoWarm : Surface.Stucco; l.Ground = 4.8f; break;
            }
            return l;
        }

        public static float HeightOf(BuildingPlan b)
        {
            var rng = new Rng(b.Seed);
            var l = LookOf(b, ref rng);
            return l.Ground + (b.Floors - 1) * l.Floor + 1;
        }

        public static MeshData Build(BuildingPlan b, int detail)
        {
            var m = new MeshData();
            var rng = new Rng(b.Seed);
            var look = LookOf(b, ref rng);
            var body = Matrix4x4.CreateRotationY(b.Yaw * MathF.PI / 180) * Matrix4x4.CreateTranslation(b.Position);
            float roof = look.Ground + (b.Floors - 1) * look.Floor, hw = b.Width / 2, hd = b.Depth / 2;

            // faces: front (street), right, back, left; each is built in its own frame looking at local -Z
            for (int side = 0; side < 4; side++)
            {
                float len = side % 2 == 0 ? b.Width : b.Depth, off = side % 2 == 0 ? hd : hw;
                m.Transform = Matrix4x4.CreateTranslation(0, 0, -off) * Matrix4x4.CreateRotationY(-side * MathF.PI / 2) * body;
                Face(m, b, look, side, len, roof, detail, ref rng);
            }
            m.Transform = body;
            Roof(m, b, look, roof, detail, ref rng);
            return m;
        }

        static void Face(MeshData m, BuildingPlan b, Look l, int side, float len, float roof, int detail, ref Rng rng)
        {
            float x0 = -len / 2, x1 = len / 2;
            bool front = side == 0, party = side % 2 == 1 && b.Style != BuildingStyle.GlassTower && b.Style != BuildingStyle.ConcreteOffice;
            if (b.Style == BuildingStyle.GlassTower) { Curtain(m, b, l, side, x0, x1, roof, detail, ref rng); return; }
            const float parapet = 1f;

            // ground floor
            float g = l.Ground;
            bool shops = front && b.Style != BuildingStyle.StuccoApartment;
            if (shops && detail < 2) Storefronts(m, b, l, x0, x1, g, detail, ref rng);
            else if (front && detail < 2) ApartmentEntrance(m, l, x0, x1, g, detail, ref rng);
            else Wall(m, l.Wall, x0, x1, 0, g);

            // upper floors
            int bays = Math.Max(1, (int)((len - 1.2f) / l.Bay));
            float margin = (len - bays * l.Bay) / 2;
            bool windows = !party && detail < 2;
            for (int f = 1; f < b.Floors; f++)
            {
                float y = g + (f - 1) * l.Floor;
                if (!windows) continue;
                Wall(m, l.Wall, x0, x0 + margin, y, y + l.Floor);
                Wall(m, l.Wall, x1 - margin, x1, y, y + l.Floor);
                for (int i = 0; i < bays; i++)
                {
                    float bx = x0 + margin + i * l.Bay;
                    bool balcony = b.Style == BuildingStyle.StuccoApartment && front && (i + b.Seed) % 2 == 0;
                    WindowBay(m, l, bx, y, balcony, detail, ref rng);
                }
            }
            if (!windows && roof > g)
            {
                if (detail == 2 && !party)
                {
                    // a far mass still needs windows: one quad per floor using the window atlas
                    for (int f = 1; f < b.Floors; f++)
                    {
                        float y = g + (f - 1) * l.Floor;
                        Wall(m, l.Wall, x0, x1, y, y + l.Sill);
                        Wall(m, l.Wall, x0, x1, y + l.Sill + l.WindowH, y + l.Floor);
                        for (int i = 0; i < bays; i++)
                        {
                            float bx = x0 + margin + i * l.Bay, wx = bx + (l.Bay - l.WindowW) / 2;
                            Pane(m, wx, wx + l.WindowW, y + l.Sill, y + l.Sill + l.WindowH, 0, ref rng);
                            Wall(m, l.Wall, i == 0 ? x0 : bx - (l.Bay - l.WindowW) / 2, wx, y + l.Sill, y + l.Sill + l.WindowH);
                        }
                        Wall(m, l.Wall, x1 - margin - (l.Bay - l.WindowW) / 2, x1, y + l.Sill, y + l.Sill + l.WindowH);
                    }
                }
                else Wall(m, l.Wall, x0, x1, g, roof);
            }
            Wall(m, l.Wall, x0, x1, roof, roof + parapet);

            if (detail == 0 && !party)
            {
                // string course above the shops and a stepped cornice
                m.Box(l.Trim, new Vector3(x0, g - .12f, -.09f), new Vector3(x1, g + .1f, 0), MeshData.Faces.All);
                if (b.Style == BuildingStyle.BrickCommercial)
                {
                    m.Box(l.Trim, new Vector3(x0, roof + .35f, -.16f), new Vector3(x1, roof + .55f, 0), MeshData.Faces.All);
                    m.Box(l.Trim, new Vector3(x0, roof + .55f, -.34f), new Vector3(x1, roof + .8f, 0), MeshData.Faces.All);
                    for (float x = x0 + .4f; x < x1 - .3f; x += .8f) m.Box(l.Trim, new Vector3(x, roof + .1f, -.2f), new Vector3(x + .2f, roof + .55f, 0), MeshData.Faces.All);
                }
                // downpipes
                if (!shops) m.Cylinder(Surface.MetalPainted, new Vector3(x0 + .3f, 0, -.09f), .055f, roof, 6);
            }
        }

        static void Wall(MeshData m, Surface s, float x0, float x1, float y0, float y1, float z = 0)
        {
            if (x1 - x0 < .01f || y1 - y0 < .01f) return;
            m.Quad(s, new Vector3(x0, y0, z), new Vector3(x0, y1, z), new Vector3(x1, y1, z), new Vector3(x1, y0, z), new Vector2(x0, y0), new Vector2(x1, y1));
        }

        static void Pane(MeshData m, float x0, float x1, float y0, float y1, float z, ref Rng rng)
        {
            int cx = rng.Range(0, WindowCells), cy = rng.Range(0, WindowCells);
            const float c = 1f / WindowCells, e = .004f;
            m.Quad(rng.Chance(.38f) ? Surface.WindowLit : Surface.Window, new Vector3(x0, y0, z), new Vector3(x0, y1, z), new Vector3(x1, y1, z), new Vector3(x1, y0, z),
                new Vector2(cx * c + e, cy * c + e), new Vector2((cx + 1) * c - e, (cy + 1) * c - e));
        }

        /// <summary>Wall with a hole, reveals, frame and glass. Coordinates are the bay's lower left corner.</summary>
        static void WindowBay(MeshData m, Look l, float x, float y, bool balcony, int detail, ref Rng rng)
        {
            float w = l.WindowW, h = l.WindowH, sill = l.Sill;
            if (balcony) { h += sill - .1f; sill = .1f; }
            float a = x + (l.Bay - w) / 2, b = a + w, c = y + sill, d = c + h, z = detail == 0 ? l.Recess : 0;
            Wall(m, l.Wall, x, a, y, y + l.Floor);
            Wall(m, l.Wall, b, x + l.Bay, y, y + l.Floor);
            Wall(m, l.Wall, a, b, y, c);
            Wall(m, l.Wall, a, b, d, y + l.Floor);
            Pane(m, a, b, c, d, z, ref rng);
            if (detail > 0) return;
            Reveal(m, l.Wall, a, b, c, d, z);
            const float f = .055f;
            float mid = (a + b) / 2, fz = z - .05f;
            Bar(m, a, a + f, c, d, fz, z); Bar(m, b - f, b, c, d, fz, z); Bar(m, a + f, b - f, c, c + f, fz, z); Bar(m, a + f, b - f, d - f, d, fz, z);
            if (w > 1.2f) Bar(m, mid - f / 2, mid + f / 2, c + f, d - f, fz, z);
            else Bar(m, a + f, b - f, (c + d) / 2 - f / 2, (c + d) / 2 + f / 2, fz, z);
            if (!balcony) m.Box(l.Trim, new Vector3(a - .08f, c - .09f, -.08f), new Vector3(b + .08f, c, z), MeshData.Faces.All);
            else
            {
                const float deep = 1.25f;
                float bx0 = a - .45f, bx1 = b + .45f;
                m.Box(Surface.Trim, new Vector3(bx0, y - .1f, -deep), new Vector3(bx1, y + .06f, 0), MeshData.Faces.All);
                m.Box(Surface.MetalDark, new Vector3(bx0, y + 1.05f, -deep), new Vector3(bx1, y + 1.1f, -deep + .05f), MeshData.Faces.All);
                m.Box(Surface.MetalDark, new Vector3(bx0, y + 1.05f, -deep), new Vector3(bx0 + .05f, y + 1.1f, 0), MeshData.Faces.All);
                m.Box(Surface.MetalDark, new Vector3(bx1 - .05f, y + 1.05f, -deep), new Vector3(bx1, y + 1.1f, 0), MeshData.Faces.All);
                for (float bx = bx0; bx < bx1; bx += .16f) m.Box(Surface.MetalDark, new Vector3(bx, y + .06f, -deep + .015f), new Vector3(bx + .022f, y + 1.05f, -deep + .037f), MeshData.Faces.Sides);
            }
        }

        static void Bar(MeshData m, float x0, float x1, float y0, float y1, float z0, float z1) =>
            m.Box(Surface.PanelDark, new Vector3(x0, y0, z0), new Vector3(x1, y1, z1), MeshData.Faces.All);

        static void Reveal(MeshData m, Surface s, float a, float b, float c, float d, float z)
        {
            m.Quad(s, new Vector3(a, c, 0), new Vector3(a, d, 0), new Vector3(a, d, z), new Vector3(a, c, z));
            m.Quad(s, new Vector3(b, c, z), new Vector3(b, d, z), new Vector3(b, d, 0), new Vector3(b, c, 0));
            m.Quad(s, new Vector3(a, c, 0), new Vector3(a, c, z), new Vector3(b, c, z), new Vector3(b, c, 0));
            m.Quad(s, new Vector3(a, d, z), new Vector3(a, d, 0), new Vector3(b, d, 0), new Vector3(b, d, z));
        }

        static void Sign(MeshData m, float x, float y, float width, float height, float z, ref Rng rng)
        {
            // signs are 4:1 cells, two columns by eight rows
            int cell = ShopSigns[rng.Range(0, ShopSigns.Length)];
            float u = cell % 2 * .5f, v = cell / 2 * .125f;
            if (width / height > 4) width = height * 4; else height = width / 4;
            m.Box(Surface.PanelDark, new Vector3(x - width / 2 - .05f, y - .05f, z + .01f), new Vector3(x + width / 2 + .05f, y + height + .05f, z + .14f), MeshData.Faces.All);
            m.Quad(Surface.Signs, new Vector3(x - width / 2, y, z), new Vector3(x - width / 2, y + height, z), new Vector3(x + width / 2, y + height, z), new Vector3(x + width / 2, y, z),
                new Vector2(u, v), new Vector2(u + .5f, v + .125f));
        }

        static void Storefronts(MeshData m, BuildingPlan b, Look l, float x0, float x1, float g, int detail, ref Rng rng)
        {
            int units = Math.Max(1, (int)((x1 - x0) / 6.5f));
            float w = (x1 - x0) / units;
            for (int i = 0; i < units; i++)
            {
                float a = x0 + i * w, e = a + w;
                const float pier = .45f, plinth = .45f;
                float head = MathF.Min(3.1f, g - 1.1f), z = detail == 0 ? .35f : 0;
                Wall(m, l.Wall, a, a + pier, 0, g);
                Wall(m, l.Wall, e - pier, e, 0, g);
                Wall(m, l.Wall, a + pier, e - pier, head, g);
                float ga = a + pier, ge = e - pier, door = rng.Chance(.5f) ? ga : ge - 1.9f;
                // glazing, with the door further back
                void Glass(float p, float q, float y0, float zz) =>
                    m.Quad(Surface.Storefront, new Vector3(p, y0, zz), new Vector3(p, head, zz), new Vector3(q, head, zz), new Vector3(q, y0, zz),
                        new Vector2((p - ga) / (ge - ga), y0 / head), new Vector2((q - ga) / (ge - ga), 1));
                if (door > ga) { Glass(ga, door, plinth, z); Wall(m, Surface.PanelDark, ga, door, 0, plinth, z); }
                if (door + 1.9f < ge) { Glass(door + 1.9f, ge, plinth, z); Wall(m, Surface.PanelDark, door + 1.9f, ge, 0, plinth, z); }
                Glass(door, door + 1.9f, 0, z + (detail == 0 ? .6f : 0));
                if (detail == 0)
                {
                    Reveal(m, l.Wall, ga, ge, 0, head, z);
                    float dz = z + .6f;
                    m.Floor(Surface.Concrete, door, z, door + 1.9f, dz, .012f);
                    m.Quad(Surface.PanelDark, new Vector3(door, 0, z), new Vector3(door, head, z), new Vector3(door, head, dz), new Vector3(door, 0, dz));
                    m.Quad(Surface.PanelDark, new Vector3(door + 1.9f, 0, dz), new Vector3(door + 1.9f, head, dz), new Vector3(door + 1.9f, head, z), new Vector3(door + 1.9f, 0, z));
                    m.Quad(Surface.PanelDark, new Vector3(door, head, dz), new Vector3(door, head, z), new Vector3(door + 1.9f, head, z), new Vector3(door + 1.9f, head, dz));
                    for (float x = ga; x < ge; x += (ge - ga) / 4) if (x < door || x > door + 1.9f) Bar(m, x, x + .06f, plinth, head, z - .05f, z);
                    foreach (float x in new[] { door, door + .92f, door + 1.84f }) Bar(m, x, x + .06f, 0, head, dz - .05f, dz);
                    Bar(m, door, door + 1.9f, 2.25f, 2.33f, dz - .05f, dz);
                    m.Cylinder(Surface.MetalGalvanized, new Vector3(door + .82f, .85f, dz - .1f), .018f, .5f, 6);
                    m.Cylinder(Surface.MetalGalvanized, new Vector3(door + 1.08f, .85f, dz - .1f), .018f, .5f, 6);
                    Sign(m, (a + e) / 2, head + .28f, w * .72f, .82f, -.16f, ref rng);
                    if (rng.Chance(.55f))
                    {
                        // fabric awning, visible from both sides
                        float ay = head + .12f, ad = 1.25f, drop = .6f;
                        Vector3 p0 = new Vector3(ga, ay - drop, -ad), p1 = new Vector3(ga, ay, -.02f), p2 = new Vector3(ge, ay, -.02f), p3 = new Vector3(ge, ay - drop, -ad);
                        m.Quad(Surface.Awning, p0, p1, p2, p3);
                        m.Quad(Surface.Awning, p3 - Vector3.UnitY * .01f, p2 - Vector3.UnitY * .01f, p1 - Vector3.UnitY * .01f, p0 - Vector3.UnitY * .01f);
                        m.Quad(Surface.Awning, p0 - Vector3.UnitY * .22f, p0, p3, p3 - Vector3.UnitY * .22f);
                        m.Quad(Surface.Awning, p3 - Vector3.UnitY * .22f, p3, p0, p0 - Vector3.UnitY * .22f);
                    }
                }
            }
        }

        static void ApartmentEntrance(MeshData m, Look l, float x0, float x1, float g, int detail, ref Rng rng)
        {
            float mid = 0, a = mid - 1.1f, b = mid + 1.1f, top = 2.7f, z = detail == 0 ? .7f : 0;
            int bays = Math.Max(1, (int)((x1 - 1.4f - b) / l.Bay));
            float step = (x1 - b) / bays;
            var narrow = l;
            narrow.Bay = step; narrow.Floor = g;
            for (int i = 0; i < bays; i++)
            {
                WindowBay(m, narrow, x0 + i * step, 0, false, detail, ref rng);
                WindowBay(m, narrow, b + i * step, 0, false, detail, ref rng);
            }
            Wall(m, l.Wall, a, b, top, g);
            m.Quad(Surface.Storefront, new Vector3(a, 0, z), new Vector3(a, top, z), new Vector3(b, top, z), new Vector3(b, 0, z), Vector2.Zero, Vector2.One);
            if (detail > 0) return;
            Reveal(m, l.Wall, a, b, 0, top, z);
            foreach (float x in new[] { a, mid - .04f, b - .08f }) Bar(m, x, x + .08f, 0, top, z - .06f, z);
            Bar(m, a, b, 2.15f, 2.23f, z - .06f, z);
            m.Box(l.Trim, new Vector3(a - .4f, top + .1f, -1.3f), new Vector3(b + .4f, top + .3f, 0), MeshData.Faces.All);
            // planting beside the door sits in the setback
            foreach (float x in new[] { a - 1.2f, b + .4f })
            {
                m.Box(Surface.Concrete, new Vector3(x, 0, -.75f), new Vector3(x + .8f, .5f, -.05f));
                PropMeshBuilder.Foliage(m, new Vector3(x + .4f, .75f, -.4f), .5f, 14, ref rng);
            }
        }

        static void Curtain(MeshData m, BuildingPlan b, Look l, int side, float x0, float x1, float roof, int detail, ref Rng rng)
        {
            float g = l.Ground, len = x1 - x0;
            m.Quad(Surface.Storefront, new Vector3(x0, 0, .02f), new Vector3(x0, g - .6f, .02f), new Vector3(x1, g - .6f, .02f), new Vector3(x1, 0, .02f), Vector2.Zero, new Vector2(MathF.Round(len / 7), 1));
            Wall(m, l.Trim, x0, x1, g - .6f, g);
            int bays = Math.Max(1, (int)(len / l.Bay));
            float step = len / bays;
            for (int f = 1; f < b.Floors; f++)
            {
                float y = g + (f - 1) * l.Floor;
                Wall(m, l.Trim, x0, x1, y, y + .75f);
                if (detail == 2) { Wall(m, Surface.CurtainGlass, x0, x1, y + .75f, y + l.Floor); continue; }
                for (int i = 0; i < bays; i += 2) // glass in pairs of bays; some offices are lit
                {
                    float p = x0 + i * step, q = MathF.Min(x1, p + 2 * step);
                    if (rng.Chance(.12f)) Pane(m, p, q, y + .75f, y + l.Floor, 0, ref rng);
                    else Wall(m, Surface.CurtainGlass, p, q, y + .75f, y + l.Floor);
                }
            }
            Wall(m, l.Trim, x0, x1, roof, roof + 1);
            if (detail > 0) return;
            for (int i = 0; i <= bays; i++) m.Box(Surface.MetalGalvanized, new Vector3(x0 + i * step - .035f, g, -.14f), new Vector3(x0 + i * step + .035f, roof + 1, 0), MeshData.Faces.Sides);
            for (float x = x0; x <= x1 + .01f; x += len / MathF.Max(2, MathF.Round(len / 6))) // lobby columns
                m.Box(Surface.FacadeConcrete, new Vector3(x - .35f, 0, -.3f), new Vector3(x + .35f, g, .02f), MeshData.Faces.Sides);
            m.Box(l.Trim, new Vector3(x0, g - .6f, -.32f), new Vector3(x1, g - .2f, 0), MeshData.Faces.All);
            if (side == 0)
            {
                m.Box(l.Trim, new Vector3(-3, 3.5f, -2.4f), new Vector3(3, 3.72f, 0), MeshData.Faces.All);
                Sign(m, 0, 3.75f, 4.4f, .9f, -2.3f, ref rng);
            }
        }

        static void Roof(MeshData m, BuildingPlan b, Look l, float roof, int detail, ref Rng rng)
        {
            float hw = b.Width / 2, hd = b.Depth / 2;
            const float t = .3f;
            m.Floor(Surface.RoofGravel, -hw, -hd, hw, hd, roof);
            if (detail == 2) return;
            // back of the parapet and its coping
            float top = roof + 1;
            var s = l.Wall == Surface.CurtainGlass ? l.Trim : l.Wall;
            m.Quad(s, new Vector3(hw - t, roof, -hd + t), new Vector3(hw - t, top, -hd + t), new Vector3(-hw + t, top, -hd + t), new Vector3(-hw + t, roof, -hd + t));
            m.Quad(s, new Vector3(-hw + t, roof, hd - t), new Vector3(-hw + t, top, hd - t), new Vector3(hw - t, top, hd - t), new Vector3(hw - t, roof, hd - t));
            m.Quad(s, new Vector3(-hw + t, roof, -hd + t), new Vector3(-hw + t, top, -hd + t), new Vector3(-hw + t, top, hd - t), new Vector3(-hw + t, roof, hd - t));
            m.Quad(s, new Vector3(hw - t, roof, hd - t), new Vector3(hw - t, top, hd - t), new Vector3(hw - t, top, -hd + t), new Vector3(hw - t, roof, -hd + t));
            m.Box(l.Trim, new Vector3(-hw, top, -hd), new Vector3(hw, top + .08f, -hd + t), MeshData.Faces.All);
            m.Box(l.Trim, new Vector3(-hw, top, hd - t), new Vector3(hw, top + .08f, hd), MeshData.Faces.All);
            m.Box(l.Trim, new Vector3(-hw, top, -hd + t), new Vector3(-hw + t, top + .08f, hd - t), MeshData.Faces.All);
            m.Box(l.Trim, new Vector3(hw - t, top, -hd + t), new Vector3(hw, top + .08f, hd - t), MeshData.Faces.All);
            // stair head and air handling units
            if (b.Floors > 1) m.Box(s, new Vector3(-hw * .5f, roof, hd * .1f), new Vector3(-hw * .5f + 3, roof + 2.6f, hd * .1f + 4));
            int units = rng.Range(2, 5);
            for (int i = 0; i < units; i++)
            {
                var c = new Vector3(rng.Range(0, hw * .7f), roof, rng.Range(-hd * .7f, hd * .7f));
                m.Box(Surface.MetalGalvanized, c + new Vector3(-.8f, .2f, -.6f), c + new Vector3(.8f, 1.3f, .6f), MeshData.Faces.All);
                m.Cylinder(Surface.MetalDark, c + new Vector3(0, 1.3f, 0), .45f, .12f, 12);
            }
        }
    }
}
