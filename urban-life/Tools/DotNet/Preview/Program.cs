using System.Numerics;
using System.Text.Json;
using UrbanLife.Simulation;

// usage: dotnet run -- <output dir> <characters dir>
string dir = args[0], chars = args[1];
Directory.CreateDirectory(dir);
var plan = new DistrictPlan();

void Dump(MeshData m, string name)
{
    using var w = new BinaryWriter(File.Create(Path.Combine(dir, name + ".ulm")));
    w.Write(m.VertexCount);
    foreach (var p in m.Positions) { w.Write(p.X); w.Write(p.Y); w.Write(p.Z); }
    foreach (var p in m.Normals) { w.Write(p.X); w.Write(p.Y); w.Write(p.Z); }
    foreach (var p in m.Uvs) { w.Write(p.X); w.Write(p.Y); }
    var used = m.UsedSurfaces().ToArray();
    w.Write(used.Length);
    foreach (var s in used)
    {
        w.Write(s.ToString());
        var t = m.Triangles(s);
        w.Write(t.Count);
        foreach (int i in t) w.Write(i);
    }
}

var instances = new List<object>(); var cars = new List<object>();
int streets = 0, near = 0, mid = 0, far = 0, buildings = 0;
foreach (var b in plan.Blocks)
{
    if (b.Zone != Zone.Backdrop) { var s = StreetMeshBuilder.Build(plan, b); streets += s.TriangleCount; Dump(s, $"street_{b.Column}_{b.Row}"); }
    var all = new MeshData();
    foreach (var x in b.Buildings)
    {
        var m = BuildingMeshBuilder.Build(x, x.Backdrop ? 1 : 0);
        near += BuildingMeshBuilder.Build(x, 0).TriangleCount; mid += BuildingMeshBuilder.Build(x, 1).TriangleCount; far += BuildingMeshBuilder.Build(x, 2).TriangleCount; buildings++;
        all.Append(m);
    }
    if (all.VertexCount > 0) Dump(all, $"buildings_{b.Column}_{b.Row}");
    foreach (var p in b.Props) instances.Add(new { mesh = $"prop_{p.Kind}_{p.Variant % PropMeshBuilder.VariantsOf(p.Kind)}", p = new[] { p.Position.X, p.Position.Y, p.Position.Z }, yaw = p.Yaw });
    foreach (var c in b.Cars) cars.Add(new { model = c.Model, paint = c.Paint, p = new[] { c.Position.X, c.Position.Y, c.Position.Z }, yaw = c.Yaw });
}
int propTris = 0;
foreach (PropKind k in Enum.GetValues<PropKind>())
    for (int v = 0; v < PropMeshBuilder.VariantsOf(k); v++) { var m = PropMeshBuilder.Build(k, v); Console.WriteLine($"  {k} {v}: {m.TriangleCount} tris"); propTris += m.TriangleCount; Dump(m, $"prop_{k}_{v}"); }

// the crowd after two minutes, posed by the real animator
Skeleton Load(string name)
{
    var s = new Skeleton();
    using var j = JsonDocument.Parse(File.ReadAllText(Path.Combine(chars, name, name + "_rig.json")));
    foreach (var bone in j.RootElement.GetProperty("bones").EnumerateObject())
        for (int i = 0; i < Skeleton.Count; i++)
            if (Skeleton.NameOf((Bone)i) == bone.Name)
            {
                float[] h = bone.Value.GetProperty("head").Deserialize<float[]>(), t = bone.Value.GetProperty("tail").Deserialize<float[]>();
                s.Head[i] = new Vector3(h[0], h[1], h[2]); s.Tail[i] = new Vector3(t[0], t[1], t[2]);
            }
    return s;
}
object Posed(string name, LocomotionInput input, Vector3 at, float yaw, float seconds)
{
    var s = Load(name);
    var a = new HumanoidAnimator(s);
    for (float t = 0; t < seconds; t += 1 / 60f) a.Update(input, 1 / 60f);
    var bones = new Dictionary<string, object>();
    for (int i = 0; i < Skeleton.Count; i++)
    {
        var q = a.Pose.Delta[i]; var p = a.Pose.Position[i];
        bones[Skeleton.NameOf((Bone)i)] = new { q = new[] { q.X, q.Y, q.Z, q.W }, p = new[] { p.X, p.Y, p.Z }, h = new[] { s.Head[i].X, s.Head[i].Y, s.Head[i].Z } };
    }
    return new { name, p = new[] { at.X, at.Y, at.Z }, yaw, bones };
}
string[] peds = { "Ped_A", "Ped_B", "Ped_C", "Ped_D", "Ped_E", "Ped_F", "Ped_G" };
var crowd = new PedestrianCrowd(new SidewalkGraph(plan), 40, peds.Length, 11);
for (int f = 0; f < 30 * 120; f++) crowd.Update(f / 30.0, 1 / 30f, Vector3.Zero, Vector3.Zero);
var people = new List<object>();
int n = 0;
foreach (var p in crowd.People)
{
    var v = p.Velocity.Length();
    people.Add(Posed(peds[p.Look], new LocomotionInput { LocalVelocity = new Vector3(0, 0, v), Grounded = true }, p.Position, p.Yaw, 1.5f + n++ * .13f));
}
LocomotionInput L(float z, float crouch = 0, bool ground = true, float vy = 0, float sit = 0, float x = 0) => new() { LocalVelocity = new Vector3(x, 0, z), Grounded = ground, Crouch = crouch, VerticalSpeed = vy, Sit = sit };
var line = new List<object>();
(LocomotionInput i, float t)[] poses = { (L(0), 2), (L(1.5f), 2.1f), (L(1.5f), 2.35f), (L(3.7f), 2.1f), (L(6.3f), 2.05f), (L(6.3f), 2.2f), (L(0, 1), 2), (L(2, 0, false, 3), 1), (L(0, 0, true, 0, 1), 2) };
for (int i = 0; i < poses.Length; i++) line.Add(Posed(i % 2 == 0 ? "Player" : "Ped_B", poses[i].i, new Vector3(i * 1.25f, 0, 0), 60, poses[i].t));
var player = Posed("Player", L(1.6f), Vector3.Zero, 0, 2.12f);
File.WriteAllText(Path.Combine(dir, "scene.json"), JsonSerializer.Serialize(new { instances, cars, people, line, player, playable = new[] { plan.Playable.X0, plan.Playable.Z0, plan.Playable.X1, plan.Playable.Z1 },
    blocks = plan.Blocks.Select(b => new { b.Column, b.Row, zone = b.Zone.ToString(), kerb = new[] { b.Kerb.X0, b.Kerb.Z0, b.Kerb.X1, b.Kerb.Z1 } }) }));
Console.WriteLine($"{buildings} buildings: {near} / {mid} / {far} tris by detail; streets {streets}; {instances.Count} props; {cars.Count} parked cars; {people.Count} people");
