using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UrbanLife.Simulation;

namespace UrbanLife.EditorTools
{
    /// <summary>Builds every URP material from the texture folders. Running it again updates materials in place.</summary>
    public static class MaterialFactory
    {
        const string Textures = ArtImport.Art + "Textures/";

        /// <summary>Metres covered by one texture repeat. Mirrored by TILE in Tools/ArtPipeline/render_preview.py.</summary>
        static readonly Dictionary<Surface, float> Tile = new Dictionary<Surface, float>
        {
            [Surface.Asphalt] = 5, [Surface.Sidewalk] = 3, [Surface.Concrete] = 4, [Surface.Curb] = 2, [Surface.Grass] = 4, [Surface.Stucco] = 4, [Surface.StuccoWarm] = 4, [Surface.Brick] = 2.08f,
            [Surface.FacadeConcrete] = 5, [Surface.Trim] = 2, [Surface.RoofGravel] = 3, [Surface.Tactile] = .6f, [Surface.Bark] = .8f, [Surface.PalmTrunk] = 1.2f, [Surface.Awning] = 1.6f,
            [Surface.RoadPaint] = 2.5f, [Surface.RoadPaintYellow] = 2.5f, [Surface.CurtainGlass] = 8, [Surface.PanelDark] = 2, [Surface.PlasticRed] = 2, [Surface.Leaves] = .5f
        };

        static readonly Color[] Paints =
        {
            new Color(.72f, .73f, .74f), new Color(.03f, .032f, .036f), new Color(.36f, .37f, .39f), new Color(.55f, .56f, .57f),
            new Color(.045f, .1f, .24f), new Color(.36f, .025f, .025f), new Color(.8f, .79f, .75f), new Color(.09f, .14f, .11f)
        };

        static Material Get(string folder, string name)
        {
            string path = $"{ArtImport.Materials}{folder}/{name}.mat";
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m != null) return m;
            var shader = Shader.Find("Universal Render Pipeline/Lit");
            if (shader == null) throw new System.InvalidOperationException("The URP Lit shader is missing. Check that com.unity.render-pipelines.universal is installed.");
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            m = new Material(shader);
            AssetDatabase.CreateAsset(m, path);
            return m;
        }

        static Texture2D Find(string stem)
        {
            foreach (var ext in new[] { ".jpg", ".png" })
            {
                var t = AssetDatabase.LoadAssetAtPath<Texture2D>(stem + ext);
                if (t != null) return t;
            }
            return null;
        }

        static void Solid(Material m, Color linear, float smoothness, float metallic)
        {
            m.SetColor("_BaseColor", linear.gamma); // colour properties are stored as sRGB
            m.SetFloat("_Smoothness", smoothness);
            m.SetFloat("_Metallic", metallic);
            EditorUtility.SetDirty(m);
        }

        static void Glow(Material m, Color colour, Texture map = null)
        {
            m.EnableKeyword("_EMISSION");
            m.globalIlluminationFlags = MaterialGlobalIlluminationFlags.RealtimeEmissive;
            m.SetColor("_EmissionColor", colour);
            if (map != null) m.SetTexture("_EmissionMap", map);
        }

        static void Cutout(Material m, float cutoff)
        {
            m.SetFloat("_AlphaClip", 1);
            m.SetFloat("_Cutoff", cutoff);
            m.EnableKeyword("_ALPHATEST_ON");
            m.SetFloat("_Cull", (float)CullMode.Off);
            m.SetOverrideTag("RenderType", "TransparentCutout");
            m.renderQueue = (int)RenderQueue.AlphaTest;
        }

        static void Blend(Material m)
        {
            m.SetFloat("_Surface", 1);
            m.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha);
            m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
            m.SetFloat("_SrcBlendAlpha", (float)BlendMode.One);
            m.SetFloat("_DstBlendAlpha", (float)BlendMode.OneMinusSrcAlpha);
            m.SetFloat("_ZWrite", 0);
            m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
            m.SetOverrideTag("RenderType", "Transparent");
            m.SetShaderPassEnabled("DepthOnly", false);
            m.renderQueue = (int)RenderQueue.Transparent;
        }

        static void Normal(Material m, Texture map)
        {
            if (map == null) return;
            m.SetTexture("_BumpMap", map);
            m.EnableKeyword("_NORMALMAP");
        }

        public static Material[] City()
        {
            var all = new Material[(int)Surface.Count];
            for (int i = 0; i < all.Length; i++)
            {
                var s = (Surface)i;
                var m = all[i] = Get("City", s.ToString());
                switch (s)
                {
                    case Surface.LampGlass: Solid(m, new Color(1, .93f, .8f), .6f, 0); Glow(m, new Color(1, .85f, .6f) * .6f); continue;
                    case Surface.SignalRed: Solid(m, new Color(.5f, .02f, .01f), .6f, 0); Glow(m, new Color(1, .06f, .03f) * 5); continue;
                    case Surface.SignalAmber: Solid(m, new Color(.5f, .25f, .01f), .6f, 0); Glow(m, new Color(1, .5f, .04f) * 5); continue;
                    case Surface.SignalGreen: Solid(m, new Color(.02f, .4f, .15f), .6f, 0); Glow(m, new Color(.08f, 1, .45f) * 4); continue;
                    case Surface.SignalWalk: Solid(m, Color.white, .5f, 0); Glow(m, Color.white * 3); continue;
                    case Surface.SignalStop: Solid(m, new Color(.5f, .12f, .02f), .5f, 0); Glow(m, new Color(1, .28f, .05f) * 4); continue;
                }
                string stem = Textures + s;
                var albedo = Find(stem + "_Albedo");
                if (albedo == null) throw new FileNotFoundException($"{stem}_Albedo is missing. Run Tools/ArtPipeline/build_textures.py.");
                m.SetTexture("_BaseMap", albedo);
                m.SetTextureScale("_BaseMap", Vector2.one / (Tile.TryGetValue(s, out float metres) ? metres : 1));
                m.SetColor("_BaseColor", Color.white);
                var mask = Find(stem + "_Mask"); // R metallic, G occlusion, A smoothness
                if (mask != null)
                {
                    m.SetTexture("_MetallicGlossMap", mask); m.EnableKeyword("_METALLICSPECGLOSSMAP");
                    m.SetTexture("_OcclusionMap", mask); m.EnableKeyword("_OCCLUSIONMAP");
                    m.SetFloat("_Smoothness", 1);
                }
                else m.SetFloat("_Smoothness", .2f);
                Normal(m, Find(stem + "_Normal"));
                var emission = Find(stem + "_Emission");
                if (emission != null) Glow(m, Color.white * (s == Surface.Storefront ? .3f : .25f), emission);
                if (s == Surface.Leaves || s == Surface.PalmLeaf) Cutout(m, .4f);
                if (s == Surface.RoadPaint || s == Surface.RoadPaintYellow) Blend(m);
                EditorUtility.SetDirty(m);
            }
            return all;
        }

        public static Material LampOff(string name, Color linear)
        {
            var m = Get("City", name);
            Solid(m, linear, .6f, 0);
            return m;
        }

        public static Material[] CarPaints()
        {
            var all = new Material[Paints.Length];
            for (int i = 0; i < all.Length; i++) Solid(all[i] = Get("Vehicles", $"CarPaint_{i}"), Paints[i], .82f, .35f);
            return all;
        }

        static Material Car(string name)
        {
            var m = Get("Vehicles", name);
            switch (name)
            {
                case "CarPaint": Solid(m, new Color(.32f, .33f, .35f), .82f, .35f); break;
                case "CarGlass": Solid(m, new Color(.015f, .02f, .022f, .82f), .96f, 0); Blend(m); break;
                case "CarTrim": Solid(m, new Color(.02f, .02f, .022f), .45f, 0); break;
                case "CarChrome": Solid(m, new Color(.8f, .8f, .82f), .85f, 1); break;
                case "CarRubber": Solid(m, new Color(.018f, .018f, .018f), .15f, 0); break;
                case "CarHeadlight": Solid(m, new Color(.82f, .85f, .88f), .92f, .3f); break;
                case "CarTaillight": Solid(m, new Color(.42f, .01f, .012f), .85f, 0); break;
                case "CarIndicator": Solid(m, new Color(.75f, .28f, .02f), .8f, 0); break;
                case "CarInterior": Solid(m, new Color(.03f, .03f, .032f), .1f, 0); break;
                case "CarPlate": Solid(m, new Color(.82f, .82f, .78f), .5f, 0); break;
                case "CarRim": Solid(m, new Color(.52f, .53f, .55f), .7f, .9f); break;
                default: throw new System.ArgumentException($"Unknown car material {name}");
            }
            return m;
        }

        /// <summary>Character slots are named Person_Part; the textures lie beside the model.</summary>
        static Material Person(string slot, string folder)
        {
            var m = Get("Characters", slot);
            string stem = $"{folder}/{slot}", part = slot.Substring(slot.LastIndexOf('_') + 1);
            var albedo = Find(stem + "_Albedo");
            if (albedo == null) throw new FileNotFoundException($"{stem}_Albedo is missing. Run Tools/ArtPipeline/build_characters.py.");
            m.SetTexture("_BaseMap", albedo);
            m.SetColor("_BaseColor", Color.white);
            m.SetFloat("_Smoothness", part == "Eyes" ? .85f : part == "Skin" ? .38f : part == "Shoes" ? .35f : part == "Hair" ? .3f : .12f);
            Normal(m, Find(stem + "_Normal"));
            if (part == "Hair") Cutout(m, .4f);
            else if (part == "Lashes" || part == "Brows") Cutout(m, .25f);
            else if (part == "Eyes") Cutout(m, .1f);
            EditorUtility.SetDirty(m);
            return m;
        }

        /// <summary>Points every material slot of a model at the matching project material.</summary>
        public static void Remap(string modelPath)
        {
            var importer = (ModelImporter)AssetImporter.GetAtPath(modelPath);
            if (importer == null) throw new FileNotFoundException(modelPath);
            bool person = modelPath.Contains("/Characters/");
            var names = new HashSet<string>();
            foreach (var r in AssetDatabase.LoadAssetAtPath<GameObject>(modelPath).GetComponentsInChildren<Renderer>(true))
                foreach (var m in r.sharedMaterials) if (m != null) names.Add(m.name);
            foreach (var name in names)
                importer.AddRemap(new AssetImporter.SourceAssetIdentifier(typeof(Material), name), person ? Person(name, Path.GetDirectoryName(modelPath).Replace('\\', '/')) : Car(name));
            importer.SaveAndReimport();
        }
    }
}
