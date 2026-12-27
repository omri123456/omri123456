using System.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace UrbanLife
{
    /// <summary>First scene of a build: shows progress while the city scene and its assets load.</summary>
    public sealed class BootstrapLoader : MonoBehaviour
    {
        [SerializeField] string scene = "City";
        [SerializeField] Image bar;

        IEnumerator Start()
        {
            yield return null; // draw the screen before the load begins
            var load = SceneManager.LoadSceneAsync(scene);
            if (load == null) { Log.Error("Bootstrap", $"Scene {scene} is not in the build. Run Urban Life > Set Up Project.", this); yield break; }
            while (!load.isDone)
            {
                bar.rectTransform.anchorMax = new Vector2(Mathf.Clamp01(load.progress / .9f), 1);
                yield return null;
            }
        }
    }
}
