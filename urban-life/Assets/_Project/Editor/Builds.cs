using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEngine;

namespace UrbanLife.EditorTools
{
    /// <summary>One-click and command-line builds. Output goes to Builds/, which git ignores.</summary>
    public static class Builds
    {
        const string Id = "com.urbanlife.game";

        [MenuItem("Urban Life/Build Android (development APK)", priority = 20)]
        public static void Android()
        {
            Require(BuildTargetGroup.Android, BuildTarget.Android, "Android Build Support with SDK, NDK and OpenJDK");
            Common(NamedBuildTarget.Android);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = (AndroidSdkVersions)26;
            EditorUserBuildSettings.buildAppBundle = false;
            Build(BuildTarget.Android, "Builds/Android/UrbanLife.apk", BuildOptions.Development);
        }

        [MenuItem("Urban Life/Build iOS (Xcode project)", priority = 21)]
        public static void IOS()
        {
            Require(BuildTargetGroup.iOS, BuildTarget.iOS, "iOS Build Support");
            Common(NamedBuildTarget.iOS);
            PlayerSettings.iOS.targetOSVersionString = "15.0";
            Build(BuildTarget.iOS, "Builds/iOS", BuildOptions.Development);
        }

        static void Require(BuildTargetGroup group, BuildTarget target, string module)
        {
            if (!BuildPipeline.IsBuildTargetSupported(group, target)) throw new BuildFailedException($"Install {module} for Unity {Application.unityVersion} in Unity Hub.");
        }

        static void Common(NamedBuildTarget target)
        {
            PlayerSettings.SetScriptingBackend(target, ScriptingImplementation.IL2CPP);
            PlayerSettings.SetApplicationIdentifier(target, Id);
        }

        static void Build(BuildTarget target, string path, BuildOptions options)
        {
            var scenes = EditorBuildSettings.scenes.Where(s => s.enabled).Select(s => s.path).ToArray();
            if (scenes.Length == 0 || scenes.Any(s => !File.Exists(s))) throw new BuildFailedException("Run Urban Life > Set Up Project first.");
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = scenes, locationPathName = path, target = target, options = options });
            if (report.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded) throw new BuildFailedException($"{target}: {report.summary.totalErrors} errors");
            Debug.Log($"{target} build: {path}, {report.summary.totalSize / 1048576f:0.0} MB in {report.summary.totalTime.TotalMinutes:0.0} min");
        }
    }
}
