using System;
using System.Collections.Generic;
using System.Numerics;
using NUnit.Framework;
using UrbanLife.Simulation;

namespace UrbanLife.Tests
{
    public class GeometryTests
    {
        static readonly DistrictPlan Plan = new DistrictPlan();

        static void CheckMesh(MeshData m, string name)
        {
            Assert.That(m.TriangleCount, Is.GreaterThan(0), name);
            foreach (var s in m.UsedSurfaces())
            {
                var t = m.Triangles(s);
                for (int i = 0; i < t.Count; i += 3)
                {
                    Vector3 a = m.Positions[t[i]], b = m.Positions[t[i + 1]], c = m.Positions[t[i + 2]];
                    var n = Vector3.Cross(b - a, c - a);
                    if (n.Length() < 1e-7f) continue;
                    var shading = m.Normals[t[i]] + m.Normals[t[i + 1]] + m.Normals[t[i + 2]];
                    // leaf cards deliberately shade as a volume
                    if (s != Surface.Leaves) Assert.That(Vector3.Dot(n, shading), Is.GreaterThan(0), $"{name}: a {s} face is inside out at {a}");
                }
            }
            foreach (var p in m.Positions) Assert.That(float.IsNaN(p.X + p.Y + p.Z), Is.False, name);
        }

        [Test]
        public void Props_face_outwards()
        {
            foreach (PropKind k in Enum.GetValues(typeof(PropKind)))
                for (int v = 0; v < PropMeshBuilder.VariantsOf(k); v++) CheckMesh(PropMeshBuilder.Build(k, v), k.ToString());
        }

        [Test]
        public void Buildings_face_outwards_and_get_cheaper_with_distance()
        {
            foreach (var block in Plan.Blocks)
                foreach (var b in block.Buildings)
                {
                    int previous = int.MaxValue;
                    for (int detail = 0; detail < 3; detail++)
                    {
                        var m = BuildingMeshBuilder.Build(b, detail);
                        CheckMesh(m, $"{b.Style} detail {detail}");
                        Assert.That(m.TriangleCount, Is.LessThanOrEqualTo(previous), $"{b.Style} detail {detail}");
                        previous = m.TriangleCount;
                    }
                }
        }

        [Test]
        public void Streets_face_up()
        {
            foreach (var b in Plan.Blocks) if (b.Zone != Zone.Backdrop) CheckMesh(StreetMeshBuilder.Build(Plan, b), $"street {b.Column},{b.Row}");
        }

        [Test]
        public void Same_seed_same_city()
        {
            var other = new DistrictPlan();
            for (int i = 0; i < Plan.Blocks.Count; i++)
            {
                Assert.That(other.Blocks[i].Props.Count, Is.EqualTo(Plan.Blocks[i].Props.Count));
                Assert.That(other.Blocks[i].Buildings.Count, Is.EqualTo(Plan.Blocks[i].Buildings.Count));
            }
        }

        [Test]
        public void Buildings_do_not_overlap_each_other_or_the_pavement()
        {
            var all = new List<BuildingPlan>();
            foreach (var block in Plan.Blocks)
                foreach (var b in block.Buildings)
                {
                    var f = b.Footprint;
                    if (block.Zone != Zone.Backdrop)
                    {
                        var i = block.Inner;
                        Assert.That(f.X0 >= i.X0 - .01f && f.X1 <= i.X1 + .01f && f.Z0 >= i.Z0 - .01f && f.Z1 <= i.Z1 + .01f, $"{b.Style} leaves block {block.Column},{block.Row}");
                    }
                    else Assert.That(f.Overlaps(Plan.Playable.Inset(.01f)), Is.False, "backdrop reaches the playable area");
                    foreach (var o in all) Assert.That(f.Inset(.005f).Overlaps(o.Footprint), Is.False, $"{b.Style} and {o.Style} overlap at {b.Position}");
                    all.Add(b);
                }
        }

        [Test]
        public void Parked_cars_stay_in_their_lane_and_apart()
        {
            var cars = new List<ParkedCar>();
            foreach (var b in Plan.Blocks) cars.AddRange(b.Cars);
            Assert.That(cars.Count, Is.InRange(30, 200));
            for (int i = 0; i < cars.Count; i++)
            {
                foreach (var b in Plan.Blocks)
                    if (b.Zone != Zone.Backdrop) Assert.That(b.Kerb.Contains(cars[i].Position.X, cars[i].Position.Z, .85f), Is.False, "car on the pavement");
                for (int j = 0; j < i; j++) Assert.That(Vector3.Distance(cars[i].Position, cars[j].Position), Is.GreaterThan(5.2f));
            }
        }
    }
}
