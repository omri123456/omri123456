using System;
using System.Collections;
using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Rendering;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>
    /// Keeps the blocks around the focus alive. Geometry is generated on worker threads from the district plan and
    /// uploaded in small steps, so the city can grow without a bigger download or a loading screen.
    /// </summary>
    public sealed class ChunkStreamer : MonoBehaviour
    {
        sealed class Geometry
        {
            public MeshData Street, Tall, Small;
            public List<(BuildingPlan plan, MeshData[] details, float height)> Buildings = new List<(BuildingPlan, MeshData[], float)>();
        }

        sealed class Chunk
        {
            public Block Block;
            public GameObject Root;
            public Renderer SmallProps;
            public Task<Geometry> Work;
            public bool Loading;
            public readonly List<Mesh> Meshes = new List<Mesh>();
        }

        const float SmallPropDistance = 75, UnloadMargin = 40;

        GameConfig config;
        DistrictPlan plan;
        QualityService quality;
        SignalLamps lamps;
        readonly List<Chunk> chunks = new List<Chunk>();
        float nextCheck;

        public Transform Focus { get; set; }

        public void Initialise(GameConfig c, DistrictPlan p, QualityService q)
        {
            config = c; plan = p; quality = q;
            lamps = gameObject.AddComponent<SignalLamps>();
            lamps.Initialise(c);
            foreach (var b in p.Blocks) chunks.Add(new Chunk { Block = b });
            BuildLimits();
        }

        /// <summary>Invisible walls where the finished district ends.</summary>
        void BuildLimits()
        {
            var p = plan.Playable;
            void Wall(Vector3 centre, Vector3 size)
            {
                var b = new GameObject("Limit").AddComponent<BoxCollider>();
                b.transform.SetParent(transform, false);
                b.transform.position = centre; b.size = size;
            }
            float cx = (p.X0 + p.X1) / 2, cz = (p.Z0 + p.Z1) / 2;
            Wall(new Vector3(cx, 10, p.Z0 - .5f), new Vector3(p.Width + 2, 24, 1)); Wall(new Vector3(cx, 10, p.Z1 + .5f), new Vector3(p.Width + 2, 24, 1));
            Wall(new Vector3(p.X0 - .5f, 10, cz), new Vector3(1, 24, p.Depth + 2)); Wall(new Vector3(p.X1 + .5f, 10, cz), new Vector3(1, 24, p.Depth + 2));
        }

        static float Distance(Block b, Vector3 p)
        {
            float dx = Mathf.Max(b.Cell.X0 - p.x, 0, p.x - b.Cell.X1), dz = Mathf.Max(b.Cell.Z0 - p.z, 0, p.z - b.Cell.Z1);
            return Mathf.Sqrt(dx * dx + dz * dz);
        }

        /// <summary>Loads the block under a point at once and starts the rest.</summary>
        public void LoadAround(Vector3 point)
        {
            foreach (var c in chunks)
            {
                if (Distance(c.Block, point) > 0 || c.Block.Zone == Zone.Backdrop) continue;
                var steps = Upload(c, Generate(c.Block));
                while (steps.MoveNext()) { }
            }
            nextCheck = 0;
        }

        void Update()
        {
            if (Focus == null || Time.time < nextCheck) return;
            nextCheck = Time.time + .4f;
            var p = Focus.position;
            float range = quality.Spec.ChunkDistance;
            Chunk nearest = null; float best = float.MaxValue; int working = 0;
            foreach (var c in chunks)
            {
                float d = Distance(c.Block, p);
                if (c.Root != null && !c.Loading)
                {
                    if (d > range + UnloadMargin) Unload(c);
                    else if (c.SmallProps != null) c.SmallProps.enabled = d < SmallPropDistance;
                }
                if (c.Loading) working++;
                else if (c.Root == null && d < range && d < best) { best = d; nearest = c; }
            }
            if (nearest != null && working < 2) StartCoroutine(Load(nearest));
        }

        IEnumerator Load(Chunk c)
        {
            c.Loading = true;
            var block = c.Block;
            c.Work = Task.Run(() => Generate(block));
            while (!c.Work.IsCompleted) yield return null;
            if (c.Work.IsFaulted)
            {
                Log.Error("World", $"Block {block.Column},{block.Row} failed: {c.Work.Exception?.GetBaseException()}");
                c.Root = new GameObject("Failed block"); // do not retry every check
                c.Root.transform.SetParent(transform, false);
            }
            else yield return Upload(c, c.Work.Result);
            c.Work = null;
            c.Loading = false;
            nextCheck = 0;
        }

        static bool IsTall(PropKind k) => k == PropKind.StreetLamp || k == PropKind.TrafficSignal || k == PropKind.PedestrianSignal || k == PropKind.Palm || k == PropKind.StreetTree || k == PropKind.BusShelter;

        /// <summary>Runs on a worker thread: no Unity objects here.</summary>
        Geometry Generate(Block b)
        {
            var g = new Geometry { Tall = new MeshData(), Small = new MeshData() };
            if (b.Zone != Zone.Backdrop) g.Street = StreetMeshBuilder.Build(plan, b);
            foreach (var x in b.Buildings)
                g.Buildings.Add((x, x.Backdrop ? new[] { BuildingMeshBuilder.Build(x, 1), BuildingMeshBuilder.Build(x, 2) }
                    : new[] { BuildingMeshBuilder.Build(x, 0), BuildingMeshBuilder.Build(x, 1), BuildingMeshBuilder.Build(x, 2) }, BuildingMeshBuilder.HeightOf(x)));
            var cache = new Dictionary<(PropKind, int), MeshData>();
            foreach (var p in b.Props)
            {
                var key = (p.Kind, p.Variant % PropMeshBuilder.VariantsOf(p.Kind));
                if (!cache.TryGetValue(key, out var mesh)) cache[key] = mesh = PropMeshBuilder.Build(key.Item1, key.Item2);
                var into = IsTall(p.Kind) ? g.Tall : g.Small;
                into.SetPlacement(p.Position, p.Yaw);
                into.Append(mesh);
            }
            return g;
        }

        Mesh Track(Chunk c, Mesh m) { c.Meshes.Add(m); return m; }

        IEnumerator Upload(Chunk c, Geometry g)
        {
            var b = c.Block;
            c.Root = new GameObject($"Block {b.Column},{b.Row} {b.Zone}");
            c.Root.transform.SetParent(transform, false);
            var root = c.Root.transform;
            if (g.Street != null)
            {
                var mesh = Track(c, MeshUpload.Build(g.Street, "Street", config.Surfaces, out var mats));
                var r = MeshUpload.Attach(root, "Street", mesh, mats, ShadowCastingMode.Off);
                r.gameObject.AddComponent<MeshCollider>().sharedMesh = mesh;
                yield return null;
            }
            foreach (var (x, details, height) in g.Buildings)
            {
                var go = new GameObject(x.Style.ToString());
                go.transform.SetParent(root, false);
                var lods = new LOD[details.Length];
                float[] cut = details.Length == 3 ? new[] { .28f, .1f, .008f } : new[] { .1f, .008f };
                for (int i = 0; i < details.Length; i++)
                {
                    var mesh = Track(c, MeshUpload.Build(details[i], $"{x.Style} {i}", config.Surfaces, out var mats));
                    lods[i] = new LOD(cut[i], new Renderer[] { MeshUpload.Attach(go.transform, $"LOD{i}", mesh, mats, ShadowCastingMode.On) });
                }
                var group = go.AddComponent<LODGroup>();
                group.SetLODs(lods);
                group.RecalculateBounds();
                var box = go.AddComponent<BoxCollider>();
                var f = x.Footprint;
                box.center = new Vector3((f.X0 + f.X1) / 2, x.Position.Y + height / 2, (f.Z0 + f.Z1) / 2);
                box.size = new Vector3(f.Width, height, f.Depth);
                yield return null;
            }
            if (g.Tall.VertexCount > 0)
            {
                // signal lenses are separate so that each crossing can switch its own
                var mesh = Track(c, MeshUpload.Build(g.Tall, "Tall props", config.Surfaces, out var mats, s => s < Surface.SignalRed || s > Surface.SignalStop));
                MeshUpload.Attach(root, "Tall props", mesh, mats, ShadowCastingMode.On);
                yield return null;
            }
            if (g.Small.VertexCount > 0)
            {
                var mesh = Track(c, MeshUpload.Build(g.Small, "Small props", config.Surfaces, out var mats));
                c.SmallProps = MeshUpload.Attach(root, "Small props", mesh, mats, ShadowCastingMode.On);
                yield return null;
            }
            foreach (var p in b.Props)
            {
                AddCollider(root, p);
                if (p.Kind == PropKind.TrafficSignal || p.Kind == PropKind.PedestrianSignal) lamps.Add(root, p);
            }
            if (b.Zone == Zone.Park)
            {
                var fountain = root.gameObject.AddComponent<CapsuleCollider>();
                fountain.center = b.Inner.Centre.ToUnity() + Vector3.up * .3f; fountain.radius = 3; fountain.height = 6.1f;
            }
            yield return null;
            foreach (var car in b.Cars) PlaceCar(root, car);
        }

        static void AddCollider(Transform root, PropPlacement p)
        {
            Vector3 size, centre;
            switch (p.Kind)
            {
                case PropKind.StreetLamp: size = new Vector3(.3f, 6, .3f); centre = new Vector3(0, 3, 0); break;
                case PropKind.TrafficSignal: size = new Vector3(.35f, 5, .35f); centre = new Vector3(0, 2.5f, 0); break;
                case PropKind.Palm: case PropKind.StreetTree: size = new Vector3(.34f, 4, .34f); centre = new Vector3(0, 2, 0); break;
                case PropKind.Bench: size = new Vector3(1.8f, .46f, .5f); centre = new Vector3(0, .23f, 0); break;
                case PropKind.TrashCan: size = new Vector3(.64f, 1, .64f); centre = new Vector3(0, .5f, 0); break;
                case PropKind.UtilityBox: size = new Vector3(1.05f, 1.4f, .65f); centre = new Vector3(0, .7f, 0); break;
                case PropKind.Mailbox: size = new Vector3(.52f, 1.3f, .52f); centre = new Vector3(0, .65f, 0); break;
                case PropKind.Hydrant: size = new Vector3(.4f, .85f, .4f); centre = new Vector3(0, .42f, 0); break;
                case PropKind.Planter: size = new Vector3(1.2f, .8f, 1.2f); centre = new Vector3(0, .4f, 0); break;
                case PropKind.FuelPump: size = new Vector3(.95f, 2.1f, .6f); centre = new Vector3(0, 1.05f, 0); break;
                case PropKind.BusShelter: size = new Vector3(3.8f, 2.6f, .12f); centre = new Vector3(0, 1.3f, 1.23f); break;
                default: return; // slim poles should not snag the player
            }
            var go = new GameObject(p.Kind.ToString());
            go.transform.SetParent(root, false);
            go.transform.SetPositionAndRotation(p.Position.ToUnity(), Quaternion.Euler(0, p.Yaw, 0));
            var box = go.AddComponent<BoxCollider>();
            box.size = size; box.center = centre;
        }

        void PlaceCar(Transform root, ParkedCar car)
        {
            if (config.Cars == null || config.Cars.Length == 0) return;
            var prefab = config.Cars[car.Model % config.Cars.Length];
            if (prefab == null) return;
            var go = Instantiate(prefab, car.Position.ToUnity(), Quaternion.Euler(0, car.Yaw, 0), root);
            if (config.CarPaints.Length > 0) go.GetComponent<CarPaint>().Apply(config.CarPaints[car.Paint % config.CarPaints.Length]);
        }

        void Unload(Chunk c)
        {
            lamps.Remove(c.Root.transform);
            Destroy(c.Root);
            foreach (var m in c.Meshes) Destroy(m); // meshes made at run time are not collected with their object
            c.Meshes.Clear();
            c.Root = null; c.SmallProps = null;
        }

        void OnDestroy() { foreach (var c in chunks) foreach (var m in c.Meshes) Destroy(m); }
    }
}
