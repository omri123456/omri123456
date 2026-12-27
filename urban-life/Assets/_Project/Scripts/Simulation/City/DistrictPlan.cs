using System;
using System.Collections.Generic;
using System.Numerics;

namespace UrbanLife.Simulation
{
    public enum Zone { Residential, Commercial, Office, Park, GasStation, ParkingLot, Backdrop }

    public enum BuildingStyle { GlassTower, ConcreteOffice, StuccoApartment, BrickCommercial, RetailStrip }

    public enum PropKind
    {
        StreetLamp, TrafficSignal, PedestrianSignal, Hydrant, Bench, TrashCan, ParkingMeter, Palm, StreetTree, BusShelter,
        UtilityBox, Mailbox, StreetSign, SpeedSign, Bollard, FuelPump, Barrier, Planter
    }

    public struct Rect2
    {
        public float X0, Z0, X1, Z1;
        public Rect2(float x0, float z0, float x1, float z1) { X0 = x0; Z0 = z0; X1 = x1; Z1 = z1; }
        public float Width => X1 - X0;
        public float Depth => Z1 - Z0;
        public Vector3 Centre => new Vector3((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
        public Rect2 Inset(float d) => new Rect2(X0 + d, Z0 + d, X1 - d, Z1 - d);
        public bool Contains(float x, float z, float margin = 0) => x > X0 - margin && x < X1 + margin && z > Z0 - margin && z < Z1 + margin;
        public bool Overlaps(Rect2 o) => X0 < o.X1 && o.X0 < X1 && Z0 < o.Z1 && o.Z0 < Z1;
    }

    public sealed class BuildingPlan
    {
        public BuildingStyle Style;
        public Vector3 Position;    // centre of the footprint at pavement level
        public float Yaw;           // the front faces local -Z
        public float Width, Depth;
        public int Floors, Seed;
        public bool Backdrop;       // outside the playable area: far detail only
        public Rect2 Footprint
        {
            get
            {
                bool turned = MathF.Abs(MathF.Sin(Yaw * MathF.PI / 180)) > .5f;
                float hx = (turned ? Depth : Width) / 2, hz = (turned ? Width : Depth) / 2;
                return new Rect2(Position.X - hx, Position.Z - hz, Position.X + hx, Position.Z + hz);
            }
        }
    }

    public struct PropPlacement
    {
        public PropKind Kind;
        public Vector3 Position;
        public float Yaw;
        public int Variant;
        /// <summary>For signals: the intersection they belong to, and whether they serve the north-south road.</summary>
        public int Intersection;
        public bool NorthSouth;
    }

    public struct ParkedCar { public Vector3 Position; public float Yaw; public int Model; public int Paint; }

    public sealed class Road
    {
        public bool NorthSouth;     // runs along Z when true
        public float Centre, From, To, Width;
        public int LanesPerSide;
        public bool ParkingBothSides;
        public string Name;
    }

    public sealed class Block
    {
        public int Column, Row;     // -1 and Count are the backdrop ring
        public Zone Zone;
        public Rect2 Kerb;          // outer edge of the kerb
        public Rect2 Cell;          // kerb plus half of each neighbouring road: the streaming chunk
        public readonly List<BuildingPlan> Buildings = new List<BuildingPlan>();
        public readonly List<PropPlacement> Props = new List<PropPlacement>();
        public readonly List<ParkedCar> Cars = new List<ParkedCar>();
        public Rect2 Inner => Kerb.Inset(DistrictPlan.SidewalkWidth);
    }

    public sealed class Intersection
    {
        public int Index, Column, Row;
        public Vector3 Position;
        public float HalfX, HalfZ;  // half the width of the N-S and E-W road
        public bool North, South, East, West;
        public int Legs => (North ? 1 : 0) + (South ? 1 : 0) + (East ? 1 : 0) + (West ? 1 : 0);
        public bool Signalled => Legs >= 3;
    }

    /// <summary>
    /// The layout of a district: roads, blocks, lots, street furniture. Pure data from a seed, so more districts are
    /// more specs, and chunks can be rebuilt or streamed independently.
    /// </summary>
    public sealed class DistrictPlan
    {
        public const float SidewalkWidth = 4.2f, KerbHeight = .15f, LaneWidth = 3.35f, ParkingWidth = 2.3f, CornerRadius = 3.5f;

        public readonly List<Road> Roads = new List<Road>();
        public readonly List<Block> Blocks = new List<Block>();
        public readonly List<Intersection> Intersections = new List<Intersection>();
        public Rect2 Playable;
        public int Seed;

        readonly float[] roadX, roadZ;
        readonly Road[] ns, ew;

        static readonly Zone[,] Zones =
        {
            // west to east, by row from south to north
            { Zone.Residential, Zone.Commercial, Zone.GasStation },
            { Zone.Commercial, Zone.Office, Zone.Commercial },
            { Zone.Park, Zone.Office, Zone.Residential },
        };

        public DistrictPlan(int seed = 7)
        {
            Seed = seed;
            float[] blockW = { 66, 74, 62 }, blockD = { 56, 60, 54 };
            float street = 2 * LaneWidth + 2 * ParkingWidth, avenue = 4 * LaneWidth + 2 * ParkingWidth;
            float[] widthX = { street, avenue, street, street }, widthZ = { street, avenue, street, street };
            string[] nsNames = { "Alder St", "Solana Ave", "Juniper St", "Marlow St" }, ewNames = { "3rd St", "Meridian Blvd", "5th St", "6th St" };

            roadX = Centres(widthX, blockW);
            roadZ = Centres(widthZ, blockD);
            ns = new Road[4]; ew = new Road[4];
            for (int i = 0; i < 4; i++)
            {
                ns[i] = new Road { NorthSouth = true, Centre = roadX[i], Width = widthX[i], From = roadZ[0], To = roadZ[3], LanesPerSide = i == 1 ? 2 : 1, ParkingBothSides = true, Name = nsNames[i] };
                ew[i] = new Road { NorthSouth = false, Centre = roadZ[i], Width = widthZ[i], From = roadX[0], To = roadX[3], LanesPerSide = i == 1 ? 2 : 1, ParkingBothSides = true, Name = ewNames[i] };
            }
            Roads.AddRange(ns); Roads.AddRange(ew);
            Playable = new Rect2(roadX[0] - widthX[0] / 2 - SidewalkWidth, roadZ[0] - widthZ[0] / 2 - SidewalkWidth,
                roadX[3] + widthX[3] / 2 + SidewalkWidth, roadZ[3] + widthZ[3] / 2 + SidewalkWidth);

            for (int r = 0; r < 4; r++)
                for (int c = 0; c < 4; c++)
                    Intersections.Add(new Intersection
                    {
                        Index = Intersections.Count, Column = c, Row = r, Position = new Vector3(roadX[c], 0, roadZ[r]),
                        HalfX = widthX[c] / 2, HalfZ = widthZ[r] / 2, North = r < 3, South = r > 0, East = c < 3, West = c > 0
                    });

            for (int r = 0; r < 3; r++)
                for (int c = 0; c < 3; c++)
                {
                    var b = new Block
                    {
                        Column = c, Row = r, Zone = Zones[r, c],
                        Kerb = new Rect2(roadX[c] + widthX[c] / 2, roadZ[r] + widthZ[r] / 2, roadX[c + 1] - widthX[c + 1] / 2, roadZ[r + 1] - widthZ[r + 1] / 2),
                        Cell = new Rect2(roadX[c], roadZ[r], roadX[c + 1], roadZ[r + 1])
                    };
                    var rng = new Rng(seed * 1000 + r * 10 + c);
                    FillBlock(b, ref rng);
                    FurnishStreets(b, ref rng);
                    Blocks.Add(b);
                }
            AddBackdrop(new Rng(seed * 77 + 5));
            PlaceSignals();
        }

        public Intersection At(int column, int row) => Intersections[row * 4 + column];

        static float[] Centres(float[] roads, float[] blocks)
        {
            var c = new float[roads.Length];
            for (int i = 1; i < roads.Length; i++) c[i] = c[i - 1] + roads[i - 1] / 2 + blocks[i - 1] + roads[i] / 2;
            float mid = c[c.Length - 1] / 2;
            for (int i = 0; i < c.Length; i++) c[i] -= mid;
            return c;
        }

        // ---- lots ------------------------------------------------------------------------------------------------

        void FillBlock(Block b, ref Rng rng)
        {
            var inner = b.Inner;
            switch (b.Zone)
            {
                case Zone.Park:
                    FurnishPark(b, ref rng);
                    break;
                case Zone.GasStation:
                    b.Buildings.Add(new BuildingPlan { Style = BuildingStyle.RetailStrip, Width = 20, Depth = 11, Floors = 1, Seed = 901, Position = new Vector3(inner.X1 - 12, KerbHeight, inner.Z1 - 7), Yaw = 0 });
                    Row(b, new Rect2(inner.X0, inner.Z0, inner.X0 + 20, inner.Z1), 90, ref rng);
                    for (int i = 0; i < 4; i++)
                        b.Props.Add(new PropPlacement { Kind = PropKind.FuelPump, Position = PumpPosition(b, i), Yaw = 90 });
                    break;
                default:
                    float half = inner.Depth / 2 - 2; // a service alley runs through the middle
                    Row(b, new Rect2(inner.X0, inner.Z0, inner.X1, inner.Z0 + half), 0, ref rng);
                    Row(b, new Rect2(inner.X0, inner.Z1 - half, inner.X1, inner.Z1), 180, ref rng);
                    break;
            }
        }

        public static Vector3 PumpPosition(Block b, int i)
        {
            var canopy = Canopy(b);
            return new Vector3(canopy.X0 + canopy.Width * (i % 2 == 0 ? .3f : .7f), KerbHeight, canopy.Z0 + canopy.Depth * (i < 2 ? .3f : .7f));
        }

        public static Rect2 Canopy(Block b)
        {
            var i = b.Inner;
            return new Rect2(i.X1 - 24, i.Z0 + 5, i.X1 - 5, i.Z0 + 19);
        }

        /// <summary>Fills a strip with adjoining buildings that all face the same street.</summary>
        void Row(Block b, Rect2 strip, float yaw, ref Rng rng)
        {
            bool alongX = yaw == 0 || yaw == 180;
            float length = alongX ? strip.Width : strip.Depth, depth = alongX ? strip.Depth : strip.Width, at = 0;
            while (length - at > 7)
            {
                var style = PickStyle(b.Zone, ref rng);
                float w = style == BuildingStyle.GlassTower ? rng.Range(24f, 30f) : style == BuildingStyle.RetailStrip ? rng.Range(14f, 20f) : rng.Range(12f, 19f);
                if (length - at - w < 9) w = length - at;
                if (w > 32) w /= 2;
                float d = depth - (style == BuildingStyle.StuccoApartment ? 1.5f : 0);
                float gap = .02f; // adjoining walls must not be coplanar
                float mid = at + w / 2;
                var pos = alongX
                    ? new Vector3(strip.X0 + mid, KerbHeight, yaw == 0 ? strip.Z1 - d / 2 : strip.Z0 + d / 2)
                    : new Vector3(yaw == 90 ? strip.X1 - d / 2 : strip.X0 + d / 2, KerbHeight, strip.Z0 + mid);
                b.Buildings.Add(new BuildingPlan { Style = style, Position = pos, Yaw = yaw, Width = w - gap, Depth = d, Floors = PickFloors(style, ref rng), Seed = (int)(rng.Next() & 0xFFFF) });
                at += w;
            }
        }

        static BuildingStyle PickStyle(Zone z, ref Rng rng)
        {
            float v = rng.Value();
            switch (z)
            {
                case Zone.Office: return v < .5f ? BuildingStyle.GlassTower : v < .85f ? BuildingStyle.ConcreteOffice : BuildingStyle.BrickCommercial;
                case Zone.Residential: return v < .7f ? BuildingStyle.StuccoApartment : BuildingStyle.BrickCommercial;
                case Zone.GasStation: return v < .6f ? BuildingStyle.BrickCommercial : BuildingStyle.RetailStrip;
                default: return v < .4f ? BuildingStyle.BrickCommercial : v < .65f ? BuildingStyle.RetailStrip : v < .85f ? BuildingStyle.StuccoApartment : BuildingStyle.ConcreteOffice;
            }
        }

        static int PickFloors(BuildingStyle s, ref Rng rng)
        {
            switch (s)
            {
                case BuildingStyle.GlassTower: return rng.Range(12, 22);
                case BuildingStyle.ConcreteOffice: return rng.Range(5, 10);
                case BuildingStyle.StuccoApartment: return rng.Range(3, 6);
                case BuildingStyle.BrickCommercial: return rng.Range(2, 5);
                default: return 1;
            }
        }

        /// <summary>A ring of buildings across the outer streets, so the city does not end at the last road.</summary>
        void AddBackdrop(Rng rng)
        {
            var p = Playable;
            const float deep = 18;
            void Side(int c, int r, Rect2 strip, float yaw)
            {
                var b = new Block { Column = c, Row = r, Zone = Zone.Backdrop, Kerb = strip, Cell = strip };
                Row(b, strip, yaw, ref rng);
                foreach (var x in b.Buildings)
                {
                    x.Backdrop = true;
                    if (x.Floors < 3) x.Floors += 2;
                }
                Blocks.Add(b);
            }
            Side(1, -1, new Rect2(p.X0 - deep, p.Z0 - deep, p.X1 + deep, p.Z0), 180);
            Side(1, 3, new Rect2(p.X0 - deep, p.Z1, p.X1 + deep, p.Z1 + deep), 0);
            Side(-1, 1, new Rect2(p.X0 - deep, p.Z0, p.X0, p.Z1), 270);
            Side(3, 1, new Rect2(p.X1, p.Z0, p.X1 + deep, p.Z1), 90);
        }

        // ---- street furniture ------------------------------------------------------------------------------------

        void FurnishStreets(Block b, ref Rng rng)
        {
            var k = b.Kerb;
            const float inset = .75f;
            // each side: start corner, direction along the kerb, yaw that faces the road
            Side(new Vector3(k.X0, KerbHeight, k.Z0 + inset), Vector3.UnitX, k.Width, 0, ref rng);
            Side(new Vector3(k.X1, KerbHeight, k.Z1 - inset), -Vector3.UnitX, k.Width, 180, ref rng);
            Side(new Vector3(k.X0 + inset, KerbHeight, k.Z1), -Vector3.UnitZ, k.Depth, 90, ref rng);
            Side(new Vector3(k.X1 - inset, KerbHeight, k.Z0), Vector3.UnitZ, k.Depth, 270, ref rng);

            void Side(Vector3 start, Vector3 dir, float length, float yaw, ref Rng r)
            {
                bool palms = b.Zone == Zone.Office || b.Zone == Zone.Commercial;
                void Put(PropKind kind, float at, float extraYaw = 0, int variant = 0) =>
                    b.Props.Add(new PropPlacement { Kind = kind, Position = start + dir * at, Yaw = yaw + extraYaw, Variant = variant, Intersection = -1 });

                for (float at = 13; at < length - 9; at += 22) Put(PropKind.StreetLamp, at);
                for (float at = 18.5f; at < length - 9; at += 11)
                {
                    if (MathF.Abs((at - 13) % 22) < 2) continue;
                    Put(palms ? PropKind.Palm : PropKind.StreetTree, at, r.Range(0, 360), r.Range(0, 3));
                }
                Put(PropKind.TrashCan, 8.6f);
                Put(PropKind.Hydrant, length - 10.5f);
                Put(PropKind.UtilityBox, length - 8.4f);
                Put(PropKind.SpeedSign, 10.6f, 90);
                if (r.Chance(.5f)) Put(PropKind.Mailbox, 15.2f);
                if (r.Chance(.6f)) Put(PropKind.Bench, 26.5f);
                bool bus = r.Chance(.35f) && length > 58;
                if (bus) Put(PropKind.BusShelter, 44);

                // the parking lane: bays of 6 m, kept clear of corners, hydrants and bus stops
                var road = -Perp(dir);
                for (float at = 12; at < length - 13; at += 6)
                {
                    if (bus && at > 37 && at < 51) continue;
                    if (at + 2 < length - 14) Put(PropKind.ParkingMeter, at + 3);
                    if (!r.Chance(.62f)) continue;
                    // traffic keeps right, so a car parked beside this kerb points along +dir seen with the kerb on its right
                    var c = start + dir * (at + r.Range(-.3f, .3f)) + road * (inset + 1.15f + r.Range(-.05f, .12f));
                    c.Y = 0;
                    b.Cars.Add(new ParkedCar { Position = c, Yaw = Heading(-dir) + r.Range(-1.2f, 1.2f), Model = r.Range(0, 3), Paint = r.Range(0, 8) });
                }
            }

            foreach (var (x, z, yaw) in new[] { (k.X0, k.Z0, 0f), (k.X1, k.Z0, 270f), (k.X1, k.Z1, 180f), (k.X0, k.Z1, 90f) })
            {
                float sx = x == k.X0 ? 1 : -1, sz = z == k.Z0 ? 1 : -1;
                b.Props.Add(new PropPlacement { Kind = PropKind.StreetSign, Position = new Vector3(x + sx * 3.1f, KerbHeight, z + sz * 1.6f), Yaw = yaw, Variant = (b.Column + b.Row * 3) % 4, Intersection = -1 });
            }
        }

        /// <summary>The direction 90 degrees to the left of dir, seen from above.</summary>
        static Vector3 Perp(Vector3 d) => new Vector3(-d.Z, 0, d.X);

        public static float Heading(Vector3 d) => MathF.Atan2(d.X, d.Z) * 180 / MathF.PI;

        void FurnishPark(Block b, ref Rng rng)
        {
            var i = b.Inner;
            var c = i.Centre;
            c.Y = KerbHeight;
            for (int n = 0; n < 46; n++)
            {
                var p = new Vector3(rng.Range(i.X0 + 2, i.X1 - 2), KerbHeight, rng.Range(i.Z0 + 2, i.Z1 - 2));
                if (MathF.Abs(p.X - c.X) < 3.4f || MathF.Abs(p.Z - c.Z) < 3.4f || Vector3.Distance(p, c) < 10) continue; // paths and plaza
                bool crowded = false;
                foreach (var q in b.Props) if (Vector3.Distance(q.Position, p) < 5) crowded = true;
                if (!crowded) b.Props.Add(new PropPlacement { Kind = rng.Chance(.2f) ? PropKind.Palm : PropKind.StreetTree, Position = p, Yaw = rng.Range(0f, 360f), Variant = rng.Range(0, 3), Intersection = -1 });
            }
            for (int n = 0; n < 8; n++)
            {
                float a = (n + .5f) * MathF.PI / 4;
                var d = new Vector3(MathF.Cos(a), 0, MathF.Sin(a));
                b.Props.Add(new PropPlacement { Kind = n % 2 == 0 ? PropKind.Bench : PropKind.Planter, Position = c + d * 7.4f, Yaw = Heading(d), Intersection = -1 });
            }
        }

        void PlaceSignals()
        {
            foreach (var b in Blocks)
            {
                if (b.Zone == Zone.Backdrop) continue;
                var k = b.Kerb;
                // corner kerb position, and which intersection it touches
                foreach (var (cx, cz) in new[] { (0, 0), (1, 0), (1, 1), (0, 1) })
                {
                    var x = At(b.Column + cx, b.Row + cz);
                    if (!x.Signalled) continue;
                    float px = cx == 0 ? k.X0 : k.X1, pz = cz == 0 ? k.Z0 : k.Z1, sx = cx == 0 ? 1 : -1, sz = cz == 0 ? 1 : -1;
                    var pole = new Vector3(px + sx * 1.5f, KerbHeight, pz + sz * 1.5f);
                    // Right-hand traffic: approaching drivers face the signal on the far right corner.
                    // The corner north-east of the crossing serves northbound traffic, south-east eastbound, and so on.
                    bool north = cz == 0, east = cx == 0;
                    bool nsRoad = north == east;
                    float yaw = nsRoad ? (north ? 0 : 180) : (east ? 90 : 270);
                    b.Props.Add(new PropPlacement { Kind = PropKind.TrafficSignal, Position = pole, Yaw = SignalYaw(north, east), Intersection = x.Index, NorthSouth = nsRoad });
                    b.Props.Add(new PropPlacement { Kind = PropKind.PedestrianSignal, Position = pole + new Vector3(sx * .9f, 0, sz * .9f), Yaw = yaw, Intersection = x.Index, NorthSouth = nsRoad });
                }
            }
        }

        /// <summary>
        /// The mast arm reaches along local -X over the road and the lamps face local -Z (towards the driver):
        /// NE corner serves northbound (faces south), NW westbound (faces east), SW southbound, SE eastbound.
        /// </summary>
        static float SignalYaw(bool north, bool east) => north ? (east ? 0 : 270) : (east ? 90 : 180);
    }
}
