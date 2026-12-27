using UnityEngine;

namespace UrbanLife
{
    /// <summary>Plays a step when the animated foot actually lands.</summary>
    public sealed class FootstepAudio : MonoBehaviour
    {
        AudioSource source;
        AudioClip[] clips;
        PlayerController player;
        int last = -1;

        public void Initialise(PlayerController p, AudioClip[] steps)
        {
            if (steps == null || steps.Length == 0) { Log.Warn("Audio", "No footstep clips in the config"); return; }
            player = p; clips = steps;
            source = gameObject.AddComponent<AudioSource>();
            source.spatialBlend = 1; source.minDistance = 2; source.maxDistance = 25; source.playOnAwake = false;
            player.Footstep += Step;
        }

        void Step(int foot, float strength) // strength is the walking speed
        {
            int i = Random.Range(0, clips.Length);
            if (i == last) i = (i + 1) % clips.Length;
            last = i;
            source.pitch = Random.Range(.93f, 1.07f);
            source.PlayOneShot(clips[i], Mathf.Lerp(.12f, .7f, Mathf.Clamp01(strength / 6)));
        }

        void OnDestroy() { if (source != null) player.Footstep -= Step; }
    }
}
