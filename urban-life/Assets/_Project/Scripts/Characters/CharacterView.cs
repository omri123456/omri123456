using System;
using UnityEngine;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>
    /// Drives an imported character with the procedural animator. Poses are stored as turns away from the bind pose
    /// in character space, so the axes an importer gives each bone do not matter.
    /// </summary>
    public sealed class CharacterView : MonoBehaviour
    {
        readonly Transform[] bones = new Transform[Skeleton.Count];
        readonly Quaternion[] bind = new Quaternion[Skeleton.Count];
        Transform body;
        Renderer[] renderers;
        Skeleton skeleton;
        Vector3 headScale;
        bool headHidden;

        public HumanoidAnimator Animator { get; private set; }
        public float Height { get; private set; }
        public bool Visible
        {
            get { foreach (var r in renderers) if (r.isVisible) return true; return false; }
        }

        /// <summary>Between the eyes, in world space.</summary>
        public Vector3 Eyes => transform.TransformPoint((Animator.Pose.Transform(skeleton, Bone.Head, skeleton.Head[(int)Bone.Head] + new System.Numerics.Vector3(0, .085f, .115f))).ToUnity());

        public static CharacterView Create(GameObject model, Transform parent, float idleOffset)
        {
            var root = new GameObject(model.name);
            root.transform.SetParent(parent, false);
            var view = root.AddComponent<CharacterView>();
            view.body = Instantiate(model, root.transform).transform;
            view.Bind(idleOffset);
            return view;
        }

        void Bind(float idleOffset)
        {
            if (body.TryGetComponent<UnityEngine.Animator>(out var unused)) Destroy(unused); // the importer adds one
            renderers = GetComponentsInChildren<Renderer>();
            skeleton = new Skeleton();
            var all = body.GetComponentsInChildren<Transform>();
            for (int i = 0; i < Skeleton.Count; i++)
            {
                string name = Skeleton.NameOf((Bone)i);
                bones[i] = Array.Find(all, t => t.name == name);
                if (bones[i] == null) throw new InvalidOperationException($"{body.name} has no bone {name}. Rebuild it with Tools/ArtPipeline/build_characters.py.");
                bind[i] = Quaternion.Inverse(transform.rotation) * bones[i].rotation;
                skeleton.Head[i] = transform.InverseTransformPoint(bones[i].position).ToSim();
            }
            for (int i = 0; i < Skeleton.Count; i++)
            {
                // the first child continues the bone; the last bone of a chain carries on straight
                int child = Array.IndexOf(Skeleton.Parent, i);
                var parent = i == 0 ? skeleton.Head[0] - System.Numerics.Vector3.UnitY * .1f : skeleton.Head[Skeleton.Parent[i]];
                skeleton.Tail[i] = child >= 0 ? skeleton.Head[child] : skeleton.Head[i] + (skeleton.Head[i] - parent) * .8f;
            }
            skeleton.Tail[(int)Bone.Head] = skeleton.Head[(int)Bone.Head] + System.Numerics.Vector3.UnitY * .2f;
            headScale = bones[(int)Bone.Head].localScale;
            Animator = new HumanoidAnimator(skeleton, idleOffset);
            Height = skeleton.Head[(int)Bone.Head].Y + .2f;
        }

        /// <summary>The body still casts a shadow and shows its arms and legs in first person; only the head goes.</summary>
        public void HideHead(bool hide)
        {
            if (hide == headHidden) return;
            headHidden = hide;
            bones[(int)Bone.Head].localScale = hide ? Vector3.one * .0001f : headScale;
        }

        public void Tick(in LocomotionInput input, float dt)
        {
            Animator.Update(input, dt);
            var pose = Animator.Pose;
            var q = transform.rotation;
            bones[0].position = transform.TransformPoint(pose.Position[0].ToUnity());
            for (int i = 0; i < Skeleton.Count; i++) bones[i].rotation = q * pose.Delta[i].ToUnity() * bind[i]; // parents come first
        }
    }
}
