using System;

namespace UrbanLife.Simulation
{
    public enum QualityTier { Low, Medium, High, Ultra }

    /// <summary>What each preset costs. One table, so a device profile is a row and not scattered conditionals.</summary>
    [Serializable]
    public struct QualitySpec
    {
        public float RenderScale, ShadowDistance, LodBias, ChunkDistance;
        public int ShadowCascades, ShadowResolution, Msaa, TextureMipLimit, Pedestrians, TargetFps;
        public bool SoftShadows, Bloom;
        /// <summary>Refresh reflections as the player moves; otherwise they are captured once.</summary>
        public bool ReflectionProbes;

        public static QualitySpec For(QualityTier t)
        {
            switch (t)
            {
                case QualityTier.Low: return new QualitySpec { RenderScale = .7f, ShadowDistance = 28, LodBias = .6f, ChunkDistance = 130, ShadowCascades = 1, ShadowResolution = 1024, Msaa = 1, TextureMipLimit = 1, Pedestrians = 12, TargetFps = 30 };
                case QualityTier.Medium: return new QualitySpec { RenderScale = .8f, ShadowDistance = 45, LodBias = .9f, ChunkDistance = 180, ShadowCascades = 2, ShadowResolution = 1024, Msaa = 1, Pedestrians = 20, TargetFps = 30, Bloom = true };
                case QualityTier.High: return new QualitySpec { RenderScale = .9f, ShadowDistance = 70, LodBias = 1.2f, ChunkDistance = 260, ShadowCascades = 2, ShadowResolution = 2048, Msaa = 2, Pedestrians = 32, TargetFps = 60, Bloom = true, SoftShadows = true, ReflectionProbes = true };
                default: return new QualitySpec { RenderScale = 1, ShadowDistance = 110, LodBias = 1.8f, ChunkDistance = 400, ShadowCascades = 4, ShadowResolution = 4096, Msaa = 4, Pedestrians = 48, TargetFps = 60, Bloom = true, SoftShadows = true, ReflectionProbes = true };
            }
        }

        /// <summary>A starting guess from the hardware. The player can override it, and the frame governor steps down from it.</summary>
        public static QualityTier Guess(int systemMemoryMb, int graphicsMemoryMb, int cores)
        {
            if (systemMemoryMb >= 10000 && graphicsMemoryMb >= 3000 && cores >= 8) return QualityTier.Ultra;
            if (systemMemoryMb >= 5500 && cores >= 6) return QualityTier.High;
            if (systemMemoryMb >= 3500 && cores >= 4) return QualityTier.Medium;
            return QualityTier.Low;
        }
    }

    /// <summary>Watches real frame times and asks for a lower tier when the target is missed for several seconds.</summary>
    public sealed class FrameGovernor
    {
        float slow, average;
        public float AverageMs => average * 1000;
        public bool ShouldStepDown(float dt, int targetFps)
        {
            average += (dt - average) * MathF.Min(1, dt * 2);
            slow = average > 1.25f / targetFps ? slow + dt : MathF.Max(0, slow - dt * 2);
            if (slow < 6) return false;
            slow = 0;
            return true;
        }
    }
}
