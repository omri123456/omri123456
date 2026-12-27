using System;
using System.Collections.Generic;
using System.Numerics;

namespace UrbanLife.Simulation
{
    /// <summary>
    /// Engine-independent mesh under construction. Unity conventions: left-handed, +Y up, clockwise front faces.
    /// UVs are in metres; materials set their own tiling.
    /// </summary>
    public sealed class MeshData
    {
        public readonly List<Vector3> Positions = new List<Vector3>();
        public readonly List<Vector3> Normals = new List<Vector3>();
        public readonly List<Vector2> Uvs = new List<Vector2>();
        readonly List<int>[] triangles = new List<int>[(int)Surface.Count];

        /// <summary>Applied to everything added from now on.</summary>
        public Matrix4x4 Transform = Matrix4x4.Identity;

        public int VertexCount => Positions.Count;

        public int TriangleCount
        {
            get
            {
                int n = 0;
                foreach (var t in triangles) if (t != null) n += t.Count / 3;
                return n;
            }
        }

        public IReadOnlyList<int> Triangles(Surface s) => triangles[(int)s] ?? (IReadOnlyList<int>)Array.Empty<int>();

        public IEnumerable<Surface> UsedSurfaces()
        {
            for (int i = 0; i < triangles.Length; i++)
                if (triangles[i] != null && triangles[i].Count > 0) yield return (Surface)i;
        }

        public void SetPlacement(Vector3 position, float yawDegrees) =>
            Transform = Matrix4x4.CreateRotationY(yawDegrees * MathF.PI / 180f) * Matrix4x4.CreateTranslation(position);

        public int Vertex(Vector3 p, Vector3 n, Vector2 uv)
        {
            Positions.Add(Vector3.Transform(p, Transform));
            Normals.Add(Vector3.Normalize(Vector3.TransformNormal(n, Transform)));
            Uvs.Add(uv);
            return Positions.Count - 1;
        }

        public void Triangle(Surface s, int a, int b, int c)
        {
            var list = triangles[(int)s] ?? (triangles[(int)s] = new List<int>());
            list.Add(a); list.Add(b); list.Add(c);
        }

        /// <summary>Corners seen from the front: bottom-left, top-left, top-right, bottom-right.</summary>
        public void Quad(Surface s, Vector3 bl, Vector3 tl, Vector3 tr, Vector3 br, Vector2 uvMin, Vector2 uvMax)
        {
            var n = Vector3.Cross(tl - bl, tr - bl);
            if (n.LengthSquared() < 1e-12f) n = Vector3.Cross(tr - bl, br - bl);
            if (n.LengthSquared() < 1e-12f) return;
            int a = Vertex(bl, n, uvMin);
            int b = Vertex(tl, n, new Vector2(uvMin.X, uvMax.Y));
            int c = Vertex(tr, n, uvMax);
            int d = Vertex(br, n, new Vector2(uvMax.X, uvMin.Y));
            Triangle(s, a, b, c);
            Triangle(s, a, c, d);
        }

        /// <summary>A quad whose UVs are its size in metres.</summary>
        public void Quad(Surface s, Vector3 bl, Vector3 tl, Vector3 tr, Vector3 br) =>
            Quad(s, bl, tl, tr, br, Vector2.Zero, new Vector2(Vector3.Distance(bl, br), Vector3.Distance(bl, tl)));

        /// <summary>Upward-facing rectangle with world-aligned UVs, so neighbouring pieces tile without a seam.</summary>
        public void Floor(Surface s, float x0, float z0, float x1, float z1, float y)
        {
            Quad(s, new Vector3(x0, y, z0), new Vector3(x0, y, z1), new Vector3(x1, y, z1), new Vector3(x1, y, z0),
                new Vector2(x0, z0), new Vector2(x1, z1));
        }

        [Flags]
        public enum Faces { None = 0, Top = 1, Bottom = 2, Sides = 4, NoBottom = Top | Sides, All = 7 }

        public void Box(Surface s, Vector3 min, Vector3 max, Faces faces = Faces.NoBottom)
        {
            float x0 = min.X, y0 = min.Y, z0 = min.Z, x1 = max.X, y1 = max.Y, z1 = max.Z;
            if ((faces & Faces.Sides) != 0)
            {
                Quad(s, new Vector3(x0, y0, z0), new Vector3(x0, y1, z0), new Vector3(x1, y1, z0), new Vector3(x1, y0, z0));
                Quad(s, new Vector3(x1, y0, z1), new Vector3(x1, y1, z1), new Vector3(x0, y1, z1), new Vector3(x0, y0, z1));
                Quad(s, new Vector3(x0, y0, z1), new Vector3(x0, y1, z1), new Vector3(x0, y1, z0), new Vector3(x0, y0, z0));
                Quad(s, new Vector3(x1, y0, z0), new Vector3(x1, y1, z0), new Vector3(x1, y1, z1), new Vector3(x1, y0, z1));
            }
            if ((faces & Faces.Top) != 0)
                Quad(s, new Vector3(x0, y1, z0), new Vector3(x0, y1, z1), new Vector3(x1, y1, z1), new Vector3(x1, y1, z0));
            if ((faces & Faces.Bottom) != 0)
                Quad(s, new Vector3(x0, y0, z1), new Vector3(x0, y0, z0), new Vector3(x1, y0, z0), new Vector3(x1, y0, z1));
        }

        public void BoxCentered(Surface s, Vector3 centre, Vector3 size, Faces faces = Faces.All) =>
            Box(s, centre - size / 2, centre + size / 2, faces);

        /// <summary>A smooth tube along a path, with a radius per point.</summary>
        public void Tube(Surface s, IReadOnlyList<Vector3> path, IReadOnlyList<float> radii, int sides, bool caps = true)
        {
            int first = Positions.Count;
            float along = 0;
            var side = Vector3.UnitX;
            for (int i = 0; i < path.Count; i++)
            {
                var dir = Vector3.Normalize(path[Math.Min(i + 1, path.Count - 1)] - path[Math.Max(i - 1, 0)]);
                side -= dir * Vector3.Dot(side, dir);
                if (side.LengthSquared() < 1e-4f) side = Vector3.Cross(dir, Math.Abs(dir.Y) < .9f ? Vector3.UnitY : Vector3.UnitZ);
                side = Vector3.Normalize(side);
                var up = Vector3.Cross(dir, side);
                if (i > 0) along += Vector3.Distance(path[i], path[i - 1]);
                for (int j = 0; j <= sides; j++)
                {
                    float a = j * 2 * MathF.PI / sides;
                    var n = side * MathF.Cos(a) + up * MathF.Sin(a);
                    Vertex(path[i] + n * radii[i], n, new Vector2(j * 2 * MathF.PI * radii[0] / sides, along));
                }
            }
            int ring = sides + 1;
            for (int i = 0; i < path.Count - 1; i++)
                for (int j = 0; j < sides; j++)
                {
                    int a = first + i * ring + j, b = a + ring;
                    Triangle(s, a, a + 1, b + 1);
                    Triangle(s, a, b + 1, b);
                }
            if (!caps) return;
            Cap(s, path[path.Count - 1], path[path.Count - 1] - path[path.Count - 2], radii[path.Count - 1], sides);
            Cap(s, path[0], path[0] - path[1], radii[0], sides);
        }

        void Cap(Surface s, Vector3 centre, Vector3 normal, float radius, int sides)
        {
            if (radius < 1e-3f) return;
            var n = Vector3.Normalize(normal);
            var side = Vector3.Normalize(Vector3.Cross(n, Math.Abs(n.Y) < .9f ? Vector3.UnitY : Vector3.UnitX));
            var up = Vector3.Cross(n, side);
            int c = Vertex(centre, n, Vector2.Zero);
            for (int j = 0; j <= sides; j++)
            {
                float a = j * 2 * MathF.PI / sides;
                var d = side * MathF.Cos(a) + up * MathF.Sin(a);
                Vertex(centre + d * radius, n, new Vector2(MathF.Cos(a), MathF.Sin(a)) * radius);
                if (j > 0) Triangle(s, c, c + j, c + j + 1);
            }
        }

        /// <summary>Turned shape about a vertical axis: (radius, height) pairs from the outside bottom up, with crisp edges.</summary>
        public void Lathe(Surface s, Vector3 origin, int sides, params (float r, float y)[] profile)
        {
            for (int i = 0; i < profile.Length - 1; i++)
            {
                var (r0, y0) = profile[i]; var (r1, y1) = profile[i + 1];
                float nr = y1 - y0, ny = r0 - r1, len = MathF.Sqrt(nr * nr + ny * ny);
                if (len < 1e-5f) continue;
                int first = Positions.Count;
                for (int j = 0; j <= sides; j++)
                {
                    float a = j * 2 * MathF.PI / sides, c = MathF.Cos(a), q = MathF.Sin(a);
                    var n = new Vector3(c * nr, ny, q * nr) / len;
                    Vertex(origin + new Vector3(c * r0, y0, q * r0), n, new Vector2(a * r0, y0));
                    Vertex(origin + new Vector3(c * r1, y1, q * r1), n, new Vector2(a * r0, y0 + len));
                }
                for (int j = 0; j < sides; j++)
                {
                    int v = first + j * 2;
                    Triangle(s, v, v + 1, v + 3);
                    Triangle(s, v, v + 3, v + 2);
                }
            }
        }

        public void Cylinder(Surface s, Vector3 bottom, float radius, float height, int sides = 12) =>
            Tube(s, new[] { bottom, bottom + Vector3.UnitY * height }, new[] { radius, radius }, sides);

        /// <summary>Strip between two closed outlines with matching point counts (both counter-clockwise seen from above).</summary>
        public void Ring(Surface s, IReadOnlyList<Vector3> outer, IReadOnlyList<Vector3> inner, bool worldUv)
        {
            float along = 0;
            for (int i = 0; i < outer.Count; i++)
            {
                int k = (i + 1) % outer.Count;
                Vector3 a = outer[i], b = inner[i], c = inner[k], d = outer[k];
                var n = Vector3.Cross(b - a, c - a);
                if (n.LengthSquared() < 1e-10f) n = Vector3.Cross(c - a, d - a);
                if (n.LengthSquared() < 1e-10f) continue;
                float len = Vector3.Distance(a, d), h = Vector3.Distance(a, b);
                Vector2 Uv(Vector3 p, float u, float v) => worldUv ? new Vector2(p.X, p.Z) : new Vector2(along + u, v);
                int va = Vertex(a, n, Uv(a, 0, 0)), vb = Vertex(b, n, Uv(b, 0, h)), vc = Vertex(c, n, Uv(c, len, h)), vd = Vertex(d, n, Uv(d, len, 0));
                Triangle(s, va, vb, vc);
                Triangle(s, va, vc, vd);
                along += len;
            }
        }

        public void Append(MeshData other)
        {
            int o = Positions.Count;
            for (int i = 0; i < other.Positions.Count; i++) Vertex(other.Positions[i], other.Normals[i], other.Uvs[i]);
            foreach (var s in other.UsedSurfaces())
            {
                var t = other.Triangles(s);
                for (int i = 0; i < t.Count; i += 3) Triangle(s, t[i] + o, t[i + 1] + o, t[i + 2] + o);
            }
        }
    }

    /// <summary>Small deterministic generator: the same seed gives the same city on every platform.</summary>
    public struct Rng
    {
        uint state;
        public Rng(int seed) { state = (uint)seed * 2654435761u ^ 0x9E3779B9u; if (state == 0) state = 1; Next(); Next(); }
        public uint Next() { state ^= state << 13; state ^= state >> 17; state ^= state << 5; return state; }
        public float Value() => (Next() & 0xFFFFFF) / 16777216f;
        public float Range(float a, float b) => a + (b - a) * Value();
        public int Range(int a, int bExclusive) => a + (int)(Next() % (uint)(bExclusive - a));
        public bool Chance(float p) => Value() < p;
    }
}
