using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.UI;
using UrbanLife.Simulation;

namespace UrbanLife.EditorTools
{
    /// <summary>
    /// Turns a fresh checkout into a playable project: URP assets, quality levels, materials, prefabs, the game config,
    /// scenes and player settings. Safe to run again. From a terminal:
    /// Unity -batchmode -quit -projectPath urban-life -executeMethod UrbanLife.EditorTools.ProjectSetup.Run
    /// </summary>
    public static class ProjectSetup
    {
        const string Root = "Assets/_Project/", Settings = Root + "Settings/";
        public const string CityScene = Root + "Scenes/City/City.unity", BootstrapScene = Root + "Scenes/Bootstrap/Bootstrap.unity";
        static readonly string[] Cars = { "Sedan", "Suv", "Pickup" };   // the order of ParkedCar.Model

        [MenuItem("Urban Life/Set Up Project", priority = 0)]
        public static void Run()
        {
            if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            foreach (var f in new[] { Settings, Root + "ScriptableObjects", Root + "Prefabs/Vehicles", Root + "Scenes/City", Root + "Scenes/Bootstrap" }) Directory.CreateDirectory(f);
            bool restart = Player();
            Pipelines();
            var config = Config();
            City(config);
            Bootstrap(config);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(BootstrapScene, true), new EditorBuildSettingsScene(CityScene, true) };
            AssetDatabase.SaveAssets();
            EditorSceneManager.OpenScene(CityScene);
            Debug.Log("Urban Life is set up. Press Play in the City scene.");
            if (restart && !Application.isBatchMode && EditorUtility.DisplayDialog("Restart needed", "The Input System becomes active after the editor restarts.", "Restart now", "Later"))
                EditorApplication.OpenProject(Directory.GetCurrentDirectory());
        }

        /// <returns>True when the editor has to restart for the input setting to apply.</returns>
        static bool Player()
        {
            PlayerSettings.companyName = "Urban Life";
            PlayerSettings.productName = "Urban Life";
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToLandscapeLeft = PlayerSettings.allowedAutorotateToLandscapeRight = true;
            PlayerSettings.allowedAutorotateToPortrait = PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            var o = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset")[0]);
            var handler = o.FindProperty("activeInputHandler");
            if (handler == null || handler.intValue == 1) return false;
            handler.intValue = 1; // Input System only
            o.ApplyModifiedPropertiesWithoutUndo();
            return true;
        }

        static T Asset<T>(string path) where T : ScriptableObject
        {
            var a = AssetDatabase.LoadAssetAtPath<T>(path);
            if (a == null) AssetDatabase.CreateAsset(a = ScriptableObject.CreateInstance<T>(), path);
            return a;
        }

        static void Set(SerializedObject o, string name, float value)
        {
            var p = o.FindProperty(name);
            if (p == null) { Debug.LogWarning($"{o.targetObject.name} has no setting {name} in this Unity version"); return; }
            switch (p.propertyType)
            {
                case SerializedPropertyType.Float: p.floatValue = value; break;
                case SerializedPropertyType.Boolean: p.boolValue = value > 0; break;
                default: p.intValue = (int)value; break;
            }
        }

        static void Pipelines()
        {
            var renderer = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(Settings + "Renderer.asset");
            if (renderer == null)
            {
                renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
                renderer.postProcessData = AssetDatabase.LoadAssetAtPath<PostProcessData>("Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset");
                AssetDatabase.CreateAsset(renderer, Settings + "Renderer.asset");
            }
            var levels = new UniversalRenderPipelineAsset[4];
            for (int i = 0; i < 4; i++)
            {
                var tier = (QualityTier)i;
                var spec = QualitySpec.For(tier);
                string path = $"{Settings}URP_{tier}.asset";
                var a = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(path);
                if (a == null) AssetDatabase.CreateAsset(a = UniversalRenderPipelineAsset.Create(renderer), path);
                var o = new SerializedObject(a);
                Set(o, "m_RenderScale", spec.RenderScale); Set(o, "m_MSAA", spec.Msaa); Set(o, "m_SupportsHDR", spec.Bloom ? 1 : 0);
                Set(o, "m_MainLightShadowmapResolution", spec.ShadowResolution); Set(o, "m_ShadowDistance", spec.ShadowDistance);
                Set(o, "m_ShadowCascadeCount", spec.ShadowCascades); Set(o, "m_SoftShadowsSupported", spec.SoftShadows ? 1 : 0);
                Set(o, "m_UseSRPBatcher", 1);
                o.ApplyModifiedPropertiesWithoutUndo();
                levels[i] = a;
            }
            GraphicsSettings.defaultRenderPipeline = levels[(int)QualityTier.High];

            var q = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/QualitySettings.asset")[0]);
            var list = q.FindProperty("m_QualitySettings");
            list.arraySize = 4;
            for (int i = 0; i < 4; i++)
            {
                var spec = QualitySpec.For((QualityTier)i);
                var e = list.GetArrayElementAtIndex(i);
                e.FindPropertyRelative("name").stringValue = ((QualityTier)i).ToString();
                e.FindPropertyRelative("customRenderPipeline").objectReferenceValue = levels[i];
                e.FindPropertyRelative("lodBias").floatValue = spec.LodBias;
                e.FindPropertyRelative("vSyncCount").intValue = 0;
                e.FindPropertyRelative("realtimeReflectionProbes").boolValue = true;
                e.FindPropertyRelative("maximumLODLevel").intValue = 0;
                var mips = e.FindPropertyRelative("globalTextureMipmapLimit");
                if (mips != null) mips.intValue = spec.TextureMipLimit;
                var excluded = e.FindPropertyRelative("excludedTargetPlatforms");
                if (excluded != null) excluded.arraySize = 0; // the player can pick any preset on any device
            }
            q.FindProperty("m_CurrentQuality").intValue = (int)QualityTier.High;
            var defaults = q.FindProperty("m_PerPlatformDefaultQuality");
            if (defaults != null && defaults.isArray) defaults.arraySize = 0; // old entries may point past the fourth level
            q.ApplyModifiedPropertiesWithoutUndo();
        }

        static GameConfig Config()
        {
            var c = Asset<GameConfig>(Root + "ScriptableObjects/GameConfig.asset");
            c.Surfaces = MaterialFactory.City();
            c.SignalRedOff = MaterialFactory.LampOff("SignalRedOff", new Color(.1f, .008f, .005f));
            c.SignalAmberOff = MaterialFactory.LampOff("SignalAmberOff", new Color(.12f, .06f, .005f));
            c.SignalGreenOff = MaterialFactory.LampOff("SignalGreenOff", new Color(.005f, .07f, .03f));
            c.SignalWalkOff = MaterialFactory.LampOff("SignalWalkOff", new Color(.04f, .04f, .04f));
            c.SignalStopOff = MaterialFactory.LampOff("SignalStopOff", new Color(.05f, .015f, .005f));
            c.CarPaints = MaterialFactory.CarPaints();
            c.Cars = Cars.Select(Car).ToArray();
            c.PlayerModel = Person("Player");
            c.PedestrianModels = "ABCDEFG".Select(x => Person("Ped_" + x)).ToArray();
            c.Footsteps = AssetDatabase.FindAssets("t:AudioClip", new[] { Root + "Audio/Footsteps" }).Select(g => AssetDatabase.LoadAssetAtPath<AudioClip>(AssetDatabase.GUIDToAssetPath(g))).ToArray();
            Sprite Icon(string n)
            {
                var s = AssetDatabase.LoadAssetAtPath<Sprite>($"{ArtImport.Art}UI/{n}.png");
                if (s == null) throw new FileNotFoundException($"UI/{n}.png is missing. Run Tools/ArtPipeline/build_ui_audio.py.");
                return s;
            }
            c.IconJump = Icon("Jump"); c.IconSprint = Icon("Sprint"); c.IconCrouch = Icon("Crouch"); c.IconInteract = Icon("Interact");
            c.IconPerspective = Icon("Perspective"); c.IconShoulder = Icon("Shoulder"); c.IconSettings = Icon("Settings"); c.Disc = Icon("Disc"); c.Ring = Icon("Ring");
            EditorUtility.SetDirty(c);
            return c;
        }

        static GameObject Person(string name)
        {
            string path = $"{ArtImport.Art}Characters/{name}/{name}.fbx";
            MaterialFactory.Remap(path);
            return AssetDatabase.LoadAssetAtPath<GameObject>(path);
        }

        static GameObject Car(string name)
        {
            string path = $"{ArtImport.Art}Vehicles/{name}/{name}.fbx";
            MaterialFactory.Remap(path);
            var go = new GameObject(name);
            try
            {
                var model = Object.Instantiate(AssetDatabase.LoadAssetAtPath<GameObject>(path), go.transform);
                model.name = "Model";
                // the importer may have grouped the bodies already; the wheels have to be in the group as well
                foreach (var old in model.GetComponentsInChildren<LODGroup>()) Object.DestroyImmediate(old);
                var all = model.GetComponentsInChildren<MeshRenderer>();
                var wheels = all.Where(r => r.name.StartsWith("Wheel_"));
                var lods = new LOD[3];
                float[] cut = { .22f, .07f, .012f };
                for (int i = 0; i < 3; i++)
                {
                    var body = all.Where(r => r.name == $"{name}_LOD{i}").ToArray();
                    if (body.Length != 1) throw new System.InvalidOperationException($"{path}: expected one {name}_LOD{i}, found {body.Length}");
                    lods[i] = new LOD(cut[i], body.Concat(wheels).Cast<Renderer>().ToArray());
                }
                var group = go.AddComponent<LODGroup>();
                group.SetLODs(lods);
                group.RecalculateBounds();
                var b = all[0].bounds;
                foreach (var r in all) b.Encapsulate(r.bounds);
                // two boxes follow the shape of a car better than one: the body and the cabin
                var lower = go.AddComponent<BoxCollider>();
                lower.center = new Vector3(b.center.x, b.min.y + b.size.y * .32f, b.center.z); lower.size = new Vector3(b.size.x * .92f, b.size.y * .62f, b.size.z);
                var cabin = go.AddComponent<BoxCollider>();
                cabin.center = new Vector3(b.center.x, b.min.y + b.size.y * .78f, b.center.z); cabin.size = new Vector3(b.size.x * .7f, b.size.y * .42f, b.size.z * .42f);
                go.AddComponent<CarPaint>().Configure(all, AssetDatabase.LoadAssetAtPath<Material>(ArtImport.Materials + "Vehicles/CarPaint.mat"));
                return PrefabUtility.SaveAsPrefabAsset(go, $"{Root}Prefabs/Vehicles/{name}.prefab");
            }
            finally { Object.DestroyImmediate(go); }
        }

        static T Effect<T>(VolumeProfile p) where T : VolumeComponent
        {
            if (p.TryGet<T>(out var e)) return e;
            e = p.Add<T>();
            e.name = typeof(T).Name;
            AssetDatabase.AddObjectToAsset(e, p);
            return e;
        }

        static Volume Look()
        {
            var p = Asset<VolumeProfile>(Settings + "Look.asset");
            Effect<Tonemapping>(p).mode.Override(TonemappingMode.ACES);
            var bloom = Effect<Bloom>(p);
            bloom.threshold.Override(1.1f); bloom.intensity.Override(.35f); bloom.scatter.Override(.6f);
            var colour = Effect<ColorAdjustments>(p);
            colour.postExposure.Override(.25f); colour.contrast.Override(8); colour.saturation.Override(4);
            Effect<Vignette>(p).intensity.Override(.18f);
            EditorUtility.SetDirty(p);
            var v = new GameObject("Look").AddComponent<Volume>();
            v.isGlobal = true;
            v.sharedProfile = p;
            return v;
        }

        static void City(GameConfig config)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var sun = new GameObject("Sun").AddComponent<UnityEngine.Light>();
            sun.type = LightType.Directional;
            sun.color = new Color(1, .93f, .83f);
            sun.intensity = 2.1f;
            sun.shadows = LightShadows.Soft;
            sun.transform.rotation = Quaternion.Euler(40, 48, 0);

            const string sky = ArtImport.Materials + "Sky.mat";
            var m = AssetDatabase.LoadAssetAtPath<Material>(sky);
            if (m == null) AssetDatabase.CreateAsset(m = new Material(Shader.Find("Skybox/Procedural")), sky);
            m.SetFloat("_SunSize", .03f); m.SetFloat("_AtmosphereThickness", .85f); m.SetFloat("_Exposure", 1.15f);
            m.SetColor("_GroundColor", new Color(.42f, .41f, .39f));
            RenderSettings.skybox = m;
            RenderSettings.sun = sun;
            // the city is generated at run time, so the ambient light is set by hand instead of baked
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(.62f, .72f, .88f);
            RenderSettings.ambientEquatorColor = new Color(.56f, .55f, .53f);
            RenderSettings.ambientGroundColor = new Color(.3f, .28f, .26f);
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = new Color(.7f, .76f, .82f);
            RenderSettings.fogStartDistance = 60; RenderSettings.fogEndDistance = 520;

            var cam = new GameObject("Main Camera") { tag = "MainCamera" }.AddComponent<Camera>();
            cam.gameObject.AddComponent<AudioListener>();
            Look();
            var game = new SerializedObject(new GameObject("Game").AddComponent<Game>());
            game.FindProperty("config").objectReferenceValue = config;
            game.FindProperty("mainCamera").objectReferenceValue = cam;
            game.ApplyModifiedPropertiesWithoutUndo();
            EditorSceneManager.SaveScene(scene, CityScene);
        }

        static void Bootstrap(GameConfig config)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var cam = new GameObject("Camera").AddComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(.045f, .055f, .07f);
            cam.cullingMask = 0;
            var canvas = new GameObject("Loading", typeof(Canvas), typeof(CanvasScaler));
            canvas.GetComponent<Canvas>().renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = canvas.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize; scaler.referenceResolution = new Vector2(1920, 1080);
            Image Bar(string name, Transform parent, Color c)
            {
                var i = new GameObject(name, typeof(Image)).GetComponent<Image>();
                i.transform.SetParent(parent, false); i.color = c;
                return i;
            }
            var track = Bar("Track", canvas.transform, new Color(1, 1, 1, .15f)).rectTransform;
            track.anchorMin = track.anchorMax = new Vector2(.5f, .16f); track.sizeDelta = new Vector2(640, 6);
            var fill = Bar("Fill", track, new Color(1, .74f, .3f));
            fill.rectTransform.anchorMin = Vector2.zero; fill.rectTransform.anchorMax = new Vector2(0, 1); fill.rectTransform.offsetMin = fill.rectTransform.offsetMax = Vector2.zero;
            var loader = new SerializedObject(canvas.AddComponent<BootstrapLoader>());
            loader.FindProperty("bar").objectReferenceValue = fill;
            loader.ApplyModifiedPropertiesWithoutUndo();
            EditorSceneManager.SaveScene(scene, BootstrapScene);
        }
    }
}
