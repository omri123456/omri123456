using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace UrbanLife
{
    /// <summary>Appears under the thumb anywhere in its area; pushing to the rim is a full push.</summary>
    public sealed class Joystick : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
    {
        RectTransform area, ring, knob;
        CanvasGroup group;
        Vector2 home, origin;
        int pointer = int.MinValue;
        Action<Vector2> changed;
        float radius;

        public void Initialise(RectTransform ringRect, RectTransform knobRect, Action<Vector2> onChange)
        {
            area = (RectTransform)transform; ring = ringRect; knob = knobRect; changed = onChange;
            group = ring.gameObject.AddComponent<CanvasGroup>();
            home = ring.anchoredPosition;
            radius = ring.sizeDelta.x / 2;
            group.alpha = .55f;
        }

        public void SetHome(Vector2 p) { home = p; if (pointer == int.MinValue) ring.anchoredPosition = p; }

        bool Local(PointerEventData e, out Vector2 p) => RectTransformUtility.ScreenPointToLocalPointInRectangle(area, e.position, e.pressEventCamera, out p);

        public void OnPointerDown(PointerEventData e)
        {
            if (pointer != int.MinValue || !Local(e, out origin)) return;
            pointer = e.pointerId;
            ring.localPosition = origin;
            group.alpha = 1;
        }

        public void OnDrag(PointerEventData e)
        {
            if (e.pointerId != pointer || !Local(e, out var p)) return;
            var d = Vector2.ClampMagnitude(p - origin, radius);
            knob.anchoredPosition = d;
            var v = d / radius;
            changed(v.magnitude < .12f ? Vector2.zero : v);
        }

        public void OnPointerUp(PointerEventData e) { if (e.pointerId == pointer) Release(); }

        void OnDisable() { if (changed != null) Release(); }

        void Release()
        {
            pointer = int.MinValue;
            knob.anchoredPosition = Vector2.zero;
            ring.anchoredPosition = home;
            group.alpha = .55f;
            changed(Vector2.zero);
        }
    }

    /// <summary>Drag to look; two fingers pinch to zoom the third-person camera.</summary>
    public sealed class LookArea : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
    {
        PlayerInputReader input;
        int first = int.MinValue, second = int.MinValue;
        Vector2 a, b;

        public void Initialise(PlayerInputReader i) => input = i;

        public void OnPointerDown(PointerEventData e)
        {
            if (first == int.MinValue) { first = e.pointerId; a = e.position; }
            else if (second == int.MinValue) { second = e.pointerId; b = e.position; }
        }

        public void OnDrag(PointerEventData e)
        {
            // degrees per screen height, so every phone turns the same amount for the same thumb movement
            float scale = 130f / Mathf.Max(1, Screen.height);
            if (second != int.MinValue)
            {
                float before = Vector2.Distance(a, b);
                if (e.pointerId == first) a = e.position; else if (e.pointerId == second) b = e.position; else return;
                input.AddTouchZoom((before - Vector2.Distance(a, b)) / Mathf.Max(1, Screen.height) * 9);
            }
            else if (e.pointerId == first)
            {
                input.AddTouchLook((e.position - a) * scale);
                a = e.position;
            }
        }

        public void OnPointerUp(PointerEventData e)
        {
            if (e.pointerId == first) { first = second; a = b; second = int.MinValue; }
            else if (e.pointerId == second) second = int.MinValue;
        }

        void OnDisable() { first = second = int.MinValue; }
    }

    /// <summary>A round HUD button: tap, hold or toggle, movable while the layout is being edited.</summary>
    public sealed class HudButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IDragHandler
    {
        public string Id { get; private set; }
        public bool Editing { get; set; }
        public Action Pressed;
        public Action<bool> Held;
        Image disc;
        RectTransform rect;
        CanvasGroup group;
        Vector2 anchor;
        ButtonPlacement placement;
        bool wanted = true, down;
        float shown = 1, press;

        public void Initialise(string id, Image background, Vector2 position, ButtonPlacement saved)
        {
            Id = id; disc = background; rect = (RectTransform)transform; placement = saved;
            group = gameObject.AddComponent<CanvasGroup>();
            Place(position);
        }

        public void Place(Vector2 position) { anchor = position; rect.anchoredPosition = anchor + placement.Offset; }

        public void Show(bool on) => wanted = on;
        public void Highlight(bool on) => disc.color = on ? new Color(1, .78f, .35f, .5f) : new Color(.04f, .05f, .06f, .42f);

        public void OnPointerDown(PointerEventData e)
        {
            if (Editing) return;
            down = true;
            Pressed?.Invoke();
            Held?.Invoke(true);
        }

        public void OnPointerUp(PointerEventData e) => Release();
        void OnDisable() => Release();

        void Release()
        {
            if (!down) return;
            down = false;
            Held?.Invoke(false);
        }

        public void OnDrag(PointerEventData e)
        {
            if (!Editing) return;
            var parent = (RectTransform)rect.parent;
            if (!RectTransformUtility.ScreenPointToLocalPointInRectangle(parent, e.position, e.pressEventCamera, out var p)) return;
            var half = rect.sizeDelta / 2;
            var r = parent.rect;
            p = new Vector2(Mathf.Clamp(p.x, r.xMin + half.x, r.xMax - half.x), Mathf.Clamp(p.y, r.yMin + half.y, r.yMax - half.y));
            var origin = new Vector2(Mathf.Lerp(r.xMin, r.xMax, rect.anchorMin.x), Mathf.Lerp(r.yMin, r.yMax, rect.anchorMin.y));
            placement.Offset = p - origin - anchor;
            rect.anchoredPosition = anchor + placement.Offset;
        }

        void Update()
        {
            float dt = Time.unscaledDeltaTime;
            shown = Mathf.MoveTowards(shown, wanted || Editing ? 1 : 0, dt * 6);
            press = Mathf.MoveTowards(press, down ? 1 : 0, dt * 12);
            group.alpha = shown;
            group.blocksRaycasts = shown > .5f;
            rect.localScale = Vector3.one * (placement.Scale * (1 - .1f * press) * Mathf.Lerp(.8f, 1, shown));
        }
    }
}
