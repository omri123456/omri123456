using System.IO;
using UnityEditor;
using UnityEngine;

namespace UrbanLife.EditorTools
{
    /// <summary>Import settings follow from file names, so art can be regenerated without touching the inspector.</summary>
    public sealed class ArtImport : AssetPostprocessor
    {
        public const string Art = "Assets/_Project/Art/", Materials = Art + "Materials/";

        void OnPreprocessTexture()
        {
            if (!assetPath.StartsWith(Art)) return;
            var t = (TextureImporter)assetImporter;
            string name = Path.GetFileNameWithoutExtension(assetPath);
            if (assetPath.StartsWith(Art + "UI/"))
            {
                t.textureType = TextureImporterType.Sprite;
                t.spriteImportMode = SpriteImportMode.Single;
                t.mipmapEnabled = true;
                return;
            }
            bool mask = name.EndsWith("_Mask"), normal = name.EndsWith("_Normal");
            t.textureType = normal ? TextureImporterType.NormalMap : TextureImporterType.Default;
            t.sRGBTexture = !mask && !normal;
            t.mipmapEnabled = true;
            t.anisoLevel = assetPath.Contains("/Textures/") ? 6 : 2;
            if (assetPath.EndsWith(".png") && !mask)
            {
                t.alphaIsTransparency = true;
                t.mipMapsPreserveCoverage = true; // hair and leaves keep their density in the distance
                t.alphaTestReferenceValue = .4f;
            }
            foreach (var platform in new[] { "Android", "iPhone" })
            {
                var s = t.GetPlatformTextureSettings(platform);
                s.overridden = true;
                s.maxTextureSize = 2048;
                s.format = normal ? TextureImporterFormat.ASTC_5x5 : TextureImporterFormat.ASTC_6x6;
                t.SetPlatformTextureSettings(s);
            }
        }

        void OnPreprocessModel()
        {
            if (!assetPath.StartsWith(Art)) return;
            var m = (ModelImporter)assetImporter;
            m.importAnimation = false;
            m.importCameras = m.importLights = m.importBlendShapes = false;
            m.isReadable = false;
            m.animationType = assetPath.Contains("/Characters/") ? ModelImporterAnimationType.Generic : ModelImporterAnimationType.None;
            m.avatarSetup = ModelImporterAvatarSetup.NoAvatar;
            m.optimizeGameObjects = false; // the procedural animator moves the bones itself
            m.importNormals = ModelImporterNormals.Import;
            m.importTangents = ModelImporterTangents.CalculateMikk;
            m.meshCompression = ModelImporterMeshCompression.Low;
        }

        void OnPreprocessAudio()
        {
            if (!assetPath.StartsWith("Assets/_Project/Audio/")) return;
            ((AudioImporter)assetImporter).forceToMono = true;
        }
    }
}
