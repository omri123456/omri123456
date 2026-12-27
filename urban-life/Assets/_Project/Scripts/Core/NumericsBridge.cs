using UnityEngine;
using NQ = System.Numerics.Quaternion;
using NV = System.Numerics.Vector3;

namespace UrbanLife
{
    /// <summary>Both sides use the same left-handed axes, so conversion is a plain copy.</summary>
    public static class NumericsBridge
    {
        public static Vector3 ToUnity(this NV v) => new Vector3(v.X, v.Y, v.Z);
        public static NV ToSim(this Vector3 v) => new NV(v.x, v.y, v.z);
        public static Quaternion ToUnity(this NQ q) => new Quaternion(q.X, q.Y, q.Z, q.W);
    }

    public static class Log
    {
        [System.Diagnostics.Conditional("UNITY_EDITOR"), System.Diagnostics.Conditional("DEVELOPMENT_BUILD")]
        public static void Info(string system, string message) => Debug.Log($"[{system}] {message}");
        public static void Warn(string system, string message) => Debug.LogWarning($"[{system}] {message}");
        public static void Error(string system, string message, Object context = null) => Debug.LogError($"[{system}] {message}", context);
    }
}
