// Signatures only, for UnityCheck.csproj. Input System and Cinemachine follow Unity's public source; URP and uGUI follow their documentation.
#pragma warning disable
using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;

namespace UnityEngine.InputSystem
{
    public enum InputActionType { Value, Button, PassThrough }
    public class InputActionMap : IDisposable { public InputActionMap(string name) { } public void Enable() { } public void Disable() { } public void Dispose() { } }
    public class InputAction { public T ReadValue<T>() where T : struct => default; public bool IsPressed() => false; public bool WasPressedThisFrame() => false; }
    public static class InputActionSetupExtensions
    {
        public struct BindingSyntax { }
        public struct CompositeSyntax { public CompositeSyntax With(string name, string binding, string groups = null, string processors = null) => this; }
        public static InputAction AddAction(this InputActionMap map, string name, InputActionType type = default, string binding = null, string interactions = null, string processors = null, string groups = null, string expectedControlLayout = null) => null;
        public static BindingSyntax AddBinding(this InputAction action, string path, string interactions = null, string processors = null, string groups = null) => default;
        public static CompositeSyntax AddCompositeBinding(this InputAction action, string composite, string interactions = null, string processors = null) => default;
    }
}
namespace UnityEngine.InputSystem.UI { public class InputSystemUIInputModule : BaseInputModule { } }
namespace Unity.Cinemachine
{
    public struct LensSettings { public float FieldOfView, NearClipPlane, FarClipPlane; }
    public struct PrioritySettings { public static implicit operator PrioritySettings(int priority) => default; }
    public abstract class CinemachineVirtualCameraBase : MonoBehaviour { public PrioritySettings Priority; }
    public sealed class CinemachineCamera : CinemachineVirtualCameraBase { public LensSettings Lens; }
    public sealed class CinemachineBrain : MonoBehaviour { public enum UpdateMethods { FixedUpdate, LateUpdate, SmartUpdate, ManualUpdate } public UpdateMethods UpdateMethod; public void ManualUpdate() { } }
}
namespace UnityEngine.Rendering
{
    public class VolumeParameter<T> { public T value; public void Override(T x) { } }
    public class VolumeComponent : ScriptableObject { }
    public sealed class VolumeProfile : ScriptableObject { public T Add<T>(bool overrides = false) where T : VolumeComponent => null; public bool TryGet<T>(out T component) where T : VolumeComponent { component = null; return false; } }
    public class Volume : MonoBehaviour { public bool isGlobal { get; set; } public VolumeProfile sharedProfile; }
}
namespace UnityEngine.Rendering.Universal
{
    public enum TonemappingMode { None, Neutral, ACES }
    public sealed class Tonemapping : VolumeComponent { public VolumeParameter<TonemappingMode> mode; }
    public sealed class Bloom : VolumeComponent { public VolumeParameter<float> threshold, intensity, scatter; }
    public sealed class Vignette : VolumeComponent { public VolumeParameter<float> intensity; }
    public sealed class ColorAdjustments : VolumeComponent { public VolumeParameter<float> postExposure, contrast, saturation; }
    public class PostProcessData : ScriptableObject { }
    public abstract class ScriptableRendererData : ScriptableObject { }
    public class UniversalRendererData : ScriptableRendererData { public PostProcessData postProcessData; }
    public class UniversalRenderPipelineAsset : RenderPipelineAsset { public static UniversalRenderPipelineAsset Create(ScriptableRendererData rendererData = null) => null; public override RenderPipeline CreatePipeline() => null; }
    public class UniversalAdditionalCameraData : MonoBehaviour { public bool renderPostProcessing { get; set; } }
    public static class CameraExtensions { public static UniversalAdditionalCameraData GetUniversalAdditionalCameraData(this Camera camera) => null; }
}
namespace UnityEngine.EventSystems
{
    public abstract class UIBehaviour : MonoBehaviour { }
    public class BaseEventData { }
    public class PointerEventData : BaseEventData { public int pointerId { get; set; } public Vector2 position { get; set; } public Camera pressEventCamera => null; }
    public interface IEventSystemHandler { }
    public interface IPointerDownHandler : IEventSystemHandler { void OnPointerDown(PointerEventData eventData); }
    public interface IPointerUpHandler : IEventSystemHandler { void OnPointerUp(PointerEventData eventData); }
    public interface IDragHandler : IEventSystemHandler { void OnDrag(PointerEventData eventData); }
    public abstract class BaseInputModule : UIBehaviour { }
    public class EventSystem : UIBehaviour { public static EventSystem current { get; set; } }
}
namespace UnityEngine.UI
{
    public abstract class Graphic : UIBehaviour { public virtual Color color { get; set; } public virtual bool raycastTarget { get; set; } public RectTransform rectTransform => null; }
    public class Image : Graphic { public Sprite sprite { get; set; } }
    public class Text : Graphic { public Font font { get; set; } public int fontSize { get; set; } public TextAnchor alignment { get; set; } public virtual string text { get; set; } }
    public class Shadow : UIBehaviour { public Color effectColor { get; set; } public Vector2 effectDistance { get; set; } }
    public class Selectable : UIBehaviour { public Graphic targetGraphic { get; set; } }
    public class Button : Selectable { public class ButtonClickedEvent : UnityEvent { } public ButtonClickedEvent onClick { get; set; } }
    public class Slider : Selectable { public class SliderEvent : UnityEvent<float> { } public RectTransform fillRect { get; set; } public RectTransform handleRect { get; set; } public float minValue { get; set; } public float maxValue { get; set; } public virtual float value { get; set; } public SliderEvent onValueChanged { get; set; } }
    public class GraphicRaycaster : UIBehaviour { }
    public class CanvasScaler : UIBehaviour { public enum ScaleMode { ConstantPixelSize, ScaleWithScreenSize, ConstantPhysicalSize } public ScaleMode uiScaleMode { get; set; } public Vector2 referenceResolution { get; set; } public float matchWidthOrHeight { get; set; } }
}
namespace UnityEngine.TestTools { public class UnityTestAttribute : Attribute { } public class UnitySetUpAttribute : Attribute { } }
namespace UnityEditor.Build { public struct NamedBuildTarget { public static readonly NamedBuildTarget Android, iOS; public static implicit operator BuildTargetGroup(NamedBuildTarget t) => default; } }
