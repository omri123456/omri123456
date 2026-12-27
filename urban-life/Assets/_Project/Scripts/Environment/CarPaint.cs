using System.Collections.Generic;
using UnityEngine;

namespace UrbanLife
{
    /// <summary>Swaps the body colour using shared materials, so cars of one colour still batch.</summary>
    public sealed class CarPaint : MonoBehaviour
    {
        [SerializeField] Renderer[] renderers;
        [SerializeField] Material original;
        static readonly List<Material> buffer = new List<Material>();

        public void Configure(Renderer[] r, Material paint) { renderers = r; original = paint; }

        public void Apply(Material paint)
        {
            foreach (var r in renderers)
            {
                r.GetSharedMaterials(buffer);
                bool changed = false;
                for (int i = 0; i < buffer.Count; i++) if (buffer[i] == original) { buffer[i] = paint; changed = true; }
                if (changed) r.sharedMaterials = buffer.ToArray();
            }
        }
    }
}
