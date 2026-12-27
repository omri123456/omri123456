using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>Copies engine-free geometry into Unity meshes.</summary>
    public static class MeshUpload
    {
        static readonly List<Vector3> positions = new List<Vector3>(), normals = new List<Vector3>();
        static readonly List<Vector2> uvs = new List<Vector2>();
        static readonly List<int> indices = new List<int>();

        /// <param name="filter">Limits the mesh to some surfaces; null takes all of them.</param>
        public static Mesh Build(MeshData d, string name, Material[] library, out Material[] materials, Predicate<Surface> filter = null)
        {
            positions.Clear(); normals.Clear(); uvs.Clear();
            for (int i = 0; i < d.VertexCount; i++)
            {
                positions.Add(d.Positions[i].ToUnity());
                normals.Add(d.Normals[i].ToUnity());
                uvs.Add(new Vector2(d.Uvs[i].X, d.Uvs[i].Y));
            }
            var used = new List<Surface>();
            foreach (var s in d.UsedSurfaces()) if (filter == null || filter(s)) used.Add(s);
            var mesh = new Mesh { name = name, indexFormat = d.VertexCount > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
            mesh.SetVertices(positions); mesh.SetNormals(normals); mesh.SetUVs(0, uvs);
            mesh.subMeshCount = used.Count;
            materials = new Material[used.Count];
            for (int i = 0; i < used.Count; i++)
            {
                indices.Clear();
                indices.AddRange(d.Triangles(used[i]));
                mesh.SetTriangles(indices, i, false);
                materials[i] = library[(int)used[i]];
            }
            mesh.RecalculateTangents();
            mesh.RecalculateBounds();
            return mesh;
        }

        public static MeshRenderer Attach(Transform parent, string name, Mesh mesh, Material[] materials, ShadowCastingMode shadows)
        {
            var go = new GameObject(name) { isStatic = false };
            go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var r = go.AddComponent<MeshRenderer>();
            r.sharedMaterials = materials;
            r.shadowCastingMode = shadows;
            return r;
        }
    }
}
