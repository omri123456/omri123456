using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>Captures reflections of the generated streets, and turns post-processing on or off with the preset.</summary>
    public sealed class Atmosphere : MonoBehaviour
    {
        const float RefreshDistance = 25, FirstCapture = 3;

        Transform focus;
        Camera view;
        QualityService quality;
        ReflectionProbe probe;
        Vector3 captured;
        float age;
        bool settled;

        public void Initialise(Transform f, Camera c, QualityService q)
        {
            focus = f; view = c; quality = q;
            probe = gameObject.AddComponent<ReflectionProbe>();
            probe.mode = ReflectionProbeMode.Realtime;
            probe.refreshMode = ReflectionProbeRefreshMode.ViaScripting;
            probe.timeSlicingMode = ReflectionProbeTimeSlicingMode.IndividualFaces;
            probe.resolution = 128;
            probe.size = Vector3.one * 2000;
            probe.shadowDistance = 0;
            probe.farClipPlane = 250;
            probe.cullingMask = ~(1 << 2); // no people
            quality.Changed += Apply;
            Apply(quality.Spec);
            Capture();
        }

        void Apply(QualitySpec s) => view.GetUniversalAdditionalCameraData().renderPostProcessing = s.Bloom;

        void Capture()
        {
            captured = focus.position;
            transform.position = captured + Vector3.up * 6;
            probe.RenderProbe();
        }

        void Update()
        {
            age += Time.deltaTime;
            // the first capture sees only the starting block, so take another once the neighbours are in
            if (!settled && age > FirstCapture) { settled = true; Capture(); }
            else if (settled && quality.Spec.ReflectionProbes && (focus.position - captured).sqrMagnitude > RefreshDistance * RefreshDistance) Capture();
        }

        void OnDestroy() { if (quality != null) quality.Changed -= Apply; }
    }
}
