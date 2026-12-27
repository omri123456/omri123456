using System;
using UnityEngine;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>Applies a quality preset to URP and steps down when the device cannot hold its frame rate.</summary>
    public sealed class QualityService : MonoBehaviour
    {
        readonly FrameGovernor governor = new FrameGovernor();
        PlayerSettingsData settings;
        float settle = 8;
        int frames;
        float window, worst;

        public QualityTier Tier { get; private set; }
        public QualitySpec Spec { get; private set; }
        public event Action<QualitySpec> Changed;
        public float Fps { get; private set; }
        public float WorstMs { get; private set; }

        public void Initialise(PlayerSettingsData s)
        {
            settings = s;
            Apply(s.Quality >= 0 && s.Quality < 4 ? (QualityTier)s.Quality : QualitySpecGuess());
        }

        static QualityTier QualitySpecGuess()
        {
            var t = QualitySpec.Guess(SystemInfo.systemMemorySize, SystemInfo.graphicsMemorySize, SystemInfo.processorCount);
            Log.Info("Quality", $"{SystemInfo.deviceModel}, {SystemInfo.graphicsDeviceName}: starting at {t}");
            return t;
        }

        public void Choose(QualityTier t)
        {
            settings.Quality = (int)t;
            SettingsStore.Save(settings);
            Apply(t);
        }

        void Apply(QualityTier t)
        {
            Tier = t;
            Spec = QualitySpec.For(t);
            // each quality level carries its own URP asset, texture limit and LOD bias (see ProjectSetup)
            if (QualitySettings.names.Length == 4) QualitySettings.SetQualityLevel((int)t, true);
            else Log.Warn("Quality", "Quality levels are missing. Run Urban Life > Set Up Project.");
            Application.targetFrameRate = Spec.TargetFps;
            settle = 8;
            Changed?.Invoke(Spec);
        }

        void Update()
        {
            float dt = Time.unscaledDeltaTime;
            frames++; window += dt; worst = Mathf.Max(worst, dt);
            if (window >= .5f) { Fps = frames / window; WorstMs = worst * 1000; frames = 0; window = worst = 0; }
            // loading spikes are not a reason to lower quality
            if ((settle -= dt) > 0 || dt > .25f) return;
            if (governor.ShouldStepDown(dt, Spec.TargetFps) && Tier > QualityTier.Low)
            {
                Log.Info("Quality", $"{governor.AverageMs:0.0} ms average: stepping down from {Tier}");
                Apply(Tier - 1);
            }
        }
    }
}
