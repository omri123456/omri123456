using System;
using System.Numerics;

namespace UrbanLife.Simulation
{
    /// <summary>The game rig, parents before children. Names match the bones written by Tools/ArtPipeline.</summary>
    public enum Bone
    {
        Hips, Spine, Chest, Neck, Head,
        ClavicleL, UpperArmL, LowerArmL, HandL, Fingers1L, Fingers2L, ThumbL, UpperLegL, LowerLegL, FootL, ToesL,
        ClavicleR, UpperArmR, LowerArmR, HandR, Fingers1R, Fingers2R, ThumbR, UpperLegR, LowerLegR, FootR, ToesR,
        Count
    }

    /// <summary>Bind pose in character space: feet on y = 0, facing +Z, the left side at -X.</summary>
    public sealed class Skeleton
    {
        public const int Count = (int)Bone.Count;
        public static readonly int[] Parent =
        {
            -1, 0, 1, 2, 3,
            2, 5, 6, 7, 8, 9, 8, 0, 12, 13, 14,
            2, 16, 17, 18, 19, 20, 19, 0, 23, 24, 25
        };
        public readonly Vector3[] Head = new Vector3[Count];
        public readonly Vector3[] Tail = new Vector3[Count];

        /// <summary>UpperArmL becomes "UpperArm.L".</summary>
        public static string NameOf(Bone b)
        {
            string n = b.ToString();
            return b < Bone.ClavicleL ? n : n.Substring(0, n.Length - 1) + "." + n[n.Length - 1];
        }

        public float ThighLength => Vector3.Distance(Head[(int)Bone.UpperLegL], Head[(int)Bone.LowerLegL]);
        public float ShinLength => Vector3.Distance(Head[(int)Bone.LowerLegL], Head[(int)Bone.FootL]);
        public float LegLength => ThighLength + ShinLength;
    }

    /// <summary>Character-space result: how far each bone has turned from its bind pose, and where its joint is.</summary>
    public sealed class Pose
    {
        public readonly Quaternion[] Delta = new Quaternion[Skeleton.Count];
        public readonly Vector3[] Position = new Vector3[Skeleton.Count];

        public Vector3 Transform(Skeleton s, Bone b, Vector3 bindPoint) =>
            Position[(int)b] + Vector3.Transform(bindPoint - s.Head[(int)b], Delta[(int)b]);
    }
}
