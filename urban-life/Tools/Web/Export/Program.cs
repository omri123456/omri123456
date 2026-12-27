using System.Numerics;
using System.Text;
using System.Text.Json;
using UrbanLife.Simulation;

// Writes the generated district for the browser.  usage: dotnet run -- <output dir>
// File: int32 header length, JSON header, then buffers. Positions and uvs are 16-bit within each mesh's bounds; z is flipped for WebGL.
var plan = new DistrictPlan();
bool Lens(Surface s) => s >= Surface.SignalRed && s <= Surface.SignalStop;
bool Tall(PropKind k) => k is PropKind.StreetLamp or PropKind.TrafficSignal or PropKind.PedestrianSignal or PropKind.Palm or PropKind.StreetTree or PropKind.BusShelter;

void Save(string name, List<(string name, MeshData mesh, Func<Surface, bool> keep)> meshes, object extra)
{
    var heads = new List<object>(); var data = new MemoryStream(); var w = new BinaryWriter(data);
    void Align() { while (data.Position % 4 != 0) w.Write((byte)0); }
    foreach (var (id, m, keep) in meshes)
    {
        var used = m.UsedSurfaces().Where(keep).ToArray();
        // only the vertices these surfaces use
        var map = new Dictionary<int, int>(); var order = new List<int>(); var index = new List<int>(); var groups = new List<object>();
        foreach (var s in used)
        {
            int start = index.Count; var t = m.Triangles(s);
            for (int i = 0; i < t.Count; i += 3)
                foreach (int v in new[] { t[i], t[i + 2], t[i + 1] })
                {
                    if (!map.TryGetValue(v, out int n)) { map[v] = n = order.Count; order.Add(v); }
                    index.Add(n);
                }
            groups.Add(new { mat = s.ToString(), start, count = index.Count - start });
        }
        if (order.Count == 0) continue;
        var pos = order.Select(i => m.Positions[i] * new Vector3(1, 1, -1)).ToArray();
        Vector3 lo = pos.Aggregate(Vector3.Min), size = Vector3.Max(pos.Aggregate(Vector3.Max) - lo, new Vector3(1e-4f));
        var uv = order.Select(i => m.Uvs[i]).ToArray();
        Vector2 ulo = uv.Aggregate(Vector2.Min), usize = Vector2.Max(uv.Aggregate(Vector2.Max) - ulo, new Vector2(1e-4f));
        Align(); long p = data.Position;
        ushort Q(float x, float a, float s) => (ushort)Math.Clamp(MathF.Round((x - a) / s * 65535), 0, 65535);
        foreach (var v in pos) { w.Write(Q(v.X, lo.X, size.X)); w.Write(Q(v.Y, lo.Y, size.Y)); w.Write(Q(v.Z, lo.Z, size.Z)); }
        Align(); long nn = data.Position;
        foreach (int i in order) { var v = m.Normals[i]; w.Write((sbyte)MathF.Round(v.X * 127)); w.Write((sbyte)MathF.Round(v.Y * 127)); w.Write((sbyte)MathF.Round(-v.Z * 127)); w.Write((sbyte)0); }
        long uu = data.Position;
        foreach (var v in uv) { w.Write(Q(v.X, ulo.X, usize.X)); w.Write(Q(v.Y, ulo.Y, usize.Y)); }
        long ii = data.Position; bool wide = order.Count > 65535;
        foreach (int i in index) if (wide) w.Write(i); else w.Write((ushort)i);
        heads.Add(new { name = id, v = order.Count, i = index.Count, wide, p, n = nn, u = uu, x = ii, lo = new[] { lo.X, lo.Y, lo.Z }, size = new[] { size.X, size.Y, size.Z }, ulo = new[] { ulo.X, ulo.Y }, usize = new[] { usize.X, usize.Y }, groups });
    }
    var head = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { meshes = heads, extra }));
    int pad = (4 - head.Length % 4) % 4;
    using var f = new BinaryWriter(File.Create(Path.Combine(args[0], name)));
    f.Write(head.Length + pad); f.Write(head); f.Write(Encoding.UTF8.GetBytes(new string(' ', pad))); f.Write(data.ToArray());
    Console.WriteLine($"{name}: {(head.Length + data.Length) / 1e6:0.00} MB, {meshes.Count} meshes");
}

Directory.CreateDirectory(args[0]);
var all = new List<(string, MeshData, Func<Surface, bool>)>();
var blocks = new List<object>();
foreach (var b in plan.Blocks)
{
    string id = $"{b.Column}_{b.Row}"; bool back = b.Zone == Zone.Backdrop;
    if (!back) all.Add(($"street_{id}", StreetMeshBuilder.Build(plan, b), _ => true));
    MeshData far = new(), near = new(), tall = new(), small = new();
    foreach (var x in b.Buildings) { far.Append(BuildingMeshBuilder.Build(x, 1)); if (!back) near.Append(BuildingMeshBuilder.Build(x, 0)); }
    foreach (var p in b.Props) { var into = Tall(p.Kind) ? tall : small; into.SetPlacement(p.Position, p.Yaw); into.Append(PropMeshBuilder.Build(p.Kind, p.Variant % PropMeshBuilder.VariantsOf(p.Kind))); }
    if (far.VertexCount > 0) all.Add(($"far_{id}", far, _ => true));
    if (tall.VertexCount > 0) all.Add(($"tall_{id}", tall, s => !Lens(s)));
    if (small.VertexCount > 0) all.Add(($"small_{id}", small, _ => true));
    if (near.VertexCount > 0) Save($"near_{id}.bin", new() { ("near", near, _ => true) }, null);
    blocks.Add(new { id, near = near.VertexCount > 0, cell = new[] { b.Cell.X0, -b.Cell.Z1, b.Cell.X1, -b.Cell.Z0 } });
}
MeshData signal = PropMeshBuilder.Build(PropKind.TrafficSignal), walk = PropMeshBuilder.Build(PropKind.PedestrianSignal);
foreach (var s in new[] { Surface.SignalRed, Surface.SignalAmber, Surface.SignalGreen }) all.Add(($"lens_{s}", signal, x => x == s));
foreach (var s in new[] { Surface.SignalWalk, Surface.SignalStop }) all.Add(($"lens_{s}", walk, x => x == s));
// same order as the engine's signal list
var signals = plan.Blocks.SelectMany(b => b.Props).Where(p => p.Kind is PropKind.TrafficSignal or PropKind.PedestrianSignal).Select(p => new[] { p.Position.X, p.Position.Y, -p.Position.Z, -p.Yaw * MathF.PI / 180, p.Kind == PropKind.TrafficSignal ? 0 : 1 });
var cars = plan.Blocks.SelectMany(b => b.Cars).Select(c => new[] { c.Position.X, c.Position.Y, -c.Position.Z, -c.Yaw * MathF.PI / 180, c.Model, c.Paint });
Save("city.bin", all, new { blocks, signals, cars });
