using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>The on-foot HUD: thumbstick, look area, contextual buttons and the settings sheet.</summary>
    public sealed class Hud : MonoBehaviour
    {
        GameConfig config;
        PlayerInputReader input;
        PlayerController player;
        CameraDirector view;
        InteractionSystem interactions;
        PlayerSettingsData settings;
        QualityService quality;

        RectTransform safe;
        CanvasGroup controls;
        Joystick joystick;
        RectTransform moveArea, lookArea;
        readonly List<HudButton> buttons = new List<HudButton>();
        readonly Dictionary<string, Vector2> places = new Dictionary<string, Vector2>();
        HudButton sprint, crouch, interact, shoulder, jump;
        Text prompt, stats;
        Image stamina;
        GameObject sheet, doneButton;
        Font font;
        Rect lastSafe;
        bool sprintOn;
        float nextStats;

        static readonly Color Ink = new Color(.95f, .96f, .97f, 1), Panel = new Color(.05f, .06f, .075f, .94f), Accent = new Color(1, .74f, .3f, 1);

        public void Initialise(GameConfig c, PlayerInputReader i, PlayerController p, CameraDirector v, InteractionSystem x, PlayerSettingsData s, QualityService q)
        {
            config = c; input = i; player = p; view = v; interactions = x; settings = s; quality = q;
            font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            var canvas = gameObject.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = gameObject.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920, 1080);
            scaler.matchWidthOrHeight = 1; // thumbs reach the same distance on wide phones
            gameObject.AddComponent<GraphicRaycaster>();
            if (EventSystem.current == null)
            {
                var es = new GameObject("EventSystem", typeof(EventSystem));
                es.AddComponent<InputSystemUIInputModule>();
            }
            safe = Rect("Safe area", transform, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            var touch = Rect("Controls", safe, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            controls = touch.gameObject.AddComponent<CanvasGroup>();
            controls.alpha = settings.ControlOpacity;
            BuildControls(touch);
            BuildReadouts();
            BuildSheet();
            Arrange();
            view.PerspectiveChanged += first => shoulder.Show(!first);
        }

        // ---- controls ------------------------------------------------------------------------------------------------

        void BuildControls(RectTransform root)
        {
            lookArea = Rect("Look", root, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            Clear(lookArea);
            lookArea.gameObject.AddComponent<LookArea>().Initialise(input);
            moveArea = Rect("Move", root, Vector2.zero, new Vector2(.42f, .8f), Vector2.zero, Vector2.zero);
            Clear(moveArea);
            var ring = Rect("Ring", moveArea, Vector2.zero, Vector2.zero, new Vector2(270, 250), new Vector2(270, 270));
            Picture(ring, config.Ring, new Color(1, 1, 1, .5f));
            var knob = Rect("Knob", ring, new Vector2(.5f, .5f), new Vector2(.5f, .5f), Vector2.zero, new Vector2(116, 116));
            Picture(knob, config.Disc, new Color(1, 1, 1, .55f));
            joystick = moveArea.gameObject.AddComponent<Joystick>();
            joystick.Initialise(ring, knob, input.SetTouchMove);

            // offsets from the bottom right corner (mirrored for left-handed play)
            jump = Button(root, "jump", config.IconJump, new Vector2(-170, 190), 150);
            jump.Pressed = input.PressJump;
            sprint = Button(root, "sprint", config.IconSprint, new Vector2(-345, 140), 124);
            sprint.Pressed = () => SetSprint(!sprintOn);
            crouch = Button(root, "crouch", config.IconCrouch, new Vector2(-140, 360), 112);
            crouch.Pressed = input.PressCrouch;
            interact = Button(root, "interact", config.IconInteract, new Vector2(-335, 305), 128);
            interact.Pressed = input.PressInteract;
            interact.Show(false);
            var perspective = Button(root, "perspective", config.IconPerspective, new Vector2(-95, 860), 96);
            perspective.Pressed = input.PressPerspective;
            shoulder = Button(root, "shoulder", config.IconShoulder, new Vector2(-215, 860), 96);
            shoulder.Pressed = input.PressShoulder;
        }

        HudButton Button(RectTransform root, string id, Sprite icon, Vector2 offset, float size)
        {
            var r = Rect(id, root, new Vector2(1, 0), new Vector2(1, 0), offset, new Vector2(size, size));
            var disc = Picture(r, config.Disc, Color.white);
            disc.raycastTarget = true;
            var glyph = Rect("Icon", r, new Vector2(.5f, .5f), new Vector2(.5f, .5f), Vector2.zero, new Vector2(size, size) * .56f);
            Picture(glyph, icon, Ink);
            var b = r.gameObject.AddComponent<HudButton>();
            b.Initialise(id, disc, offset, settings.Placement(id));
            b.Highlight(false);
            buttons.Add(b);
            places[id] = offset;
            return b;
        }

        /// <summary>Puts movement and actions on the sides the player prefers.</summary>
        void Arrange()
        {
            bool left = settings.LeftHanded;
            moveArea.anchorMin = new Vector2(left ? .58f : 0, 0); moveArea.anchorMax = new Vector2(left ? 1 : .42f, .8f);
            var ring = (RectTransform)moveArea.GetChild(0);
            ring.anchorMin = ring.anchorMax = new Vector2(left ? 1 : 0, 0);
            joystick.SetHome(new Vector2(left ? -270 : 270, 250));
            foreach (var b in buttons)
            {
                var r = (RectTransform)b.transform;
                r.anchorMin = r.anchorMax = new Vector2(left ? 0 : 1, 0);
                var p = places[b.Id];
                b.Place(left ? new Vector2(-p.x, p.y) : p);
            }
        }

        void SetSprint(bool on)
        {
            sprintOn = on;
            input.SetTouchSprint(on);
            sprint.Highlight(on);
        }

        // ---- readouts ------------------------------------------------------------------------------------------------

        void BuildReadouts()
        {
            prompt = Label(safe, "", 34, TextAnchor.MiddleCenter, new Vector2(.5f, 0), new Vector2(0, 150), new Vector2(700, 60));
            stats = Label(safe, "", 26, TextAnchor.UpperLeft, new Vector2(0, 1), new Vector2(330, -110), new Vector2(600, 110));
            var bar = Rect("Stamina", safe, new Vector2(.5f, 0), new Vector2(.5f, 0), new Vector2(0, 60), new Vector2(320, 6));
            Picture(bar, null, new Color(0, 0, 0, .35f));
            var fill = Rect("Fill", bar, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            stamina = Picture(fill, null, Accent);
        }

        void Update()
        {
            if (safe == null) return;
            if (Screen.safeArea != lastSafe) FitSafeArea();
            string p = interactions.Prompt;
            interact.Show(p != null);
            if (prompt.text != (p ?? "")) prompt.text = p ?? "";
            bool seated = player.Seated;
            jump.Show(!seated); sprint.Show(!seated); crouch.Show(!seated);
            crouch.Highlight(player.Motor.Crouching);
            // a sprint latches until the player stops or tires
            if (sprintOn && (input.Current.Move.magnitude < .3f && player.Motor.Velocity.Length() < .5f || player.Motor.Stamina <= 0)) SetSprint(false);
            float s = player.Motor.Stamina;
            stamina.rectTransform.anchorMax = new Vector2(s, 1);
            stamina.transform.parent.gameObject.SetActive(s < .995f);
            if (settings.ShowPerformance && Time.unscaledTime > nextStats)
            {
                nextStats = Time.unscaledTime + .5f;
                stats.text = $"{quality.Fps:0} fps  worst {quality.WorstMs:0.0} ms\n{quality.Tier}  {SystemInfo.graphicsDeviceName}";
            }
            else if (!settings.ShowPerformance && stats.text.Length > 0) stats.text = "";
        }

        void FitSafeArea()
        {
            lastSafe = Screen.safeArea;
            safe.anchorMin = new Vector2(lastSafe.xMin / Screen.width, lastSafe.yMin / Screen.height);
            safe.anchorMax = new Vector2(lastSafe.xMax / Screen.width, lastSafe.yMax / Screen.height);
        }

        // ---- settings ------------------------------------------------------------------------------------------------

        void BuildSheet()
        {
            var open = Rect("Settings", safe, new Vector2(0, 1), new Vector2(0, 1), new Vector2(70, -70), new Vector2(84, 84));
            Picture(open, config.Disc, new Color(.04f, .05f, .06f, .42f)).raycastTarget = true;
            Picture(Rect("Icon", open, new Vector2(.5f, .5f), new Vector2(.5f, .5f), Vector2.zero, new Vector2(48, 48)), config.IconSettings, Ink);
            open.gameObject.AddComponent<Button>().onClick.AddListener(() => ShowSheet(true));

            var r = Rect("Sheet", safe, new Vector2(.5f, .5f), new Vector2(.5f, .5f), Vector2.zero, new Vector2(860, 800));
            Picture(r, null, Panel).raycastTarget = true;
            sheet = r.gameObject;
            Label(r, "Settings", 46, TextAnchor.MiddleLeft, new Vector2(0, 1), new Vector2(270, -70), new Vector2(440, 70));
            float y = -170;
            Slider(r, "Look sensitivity", ref y, .2f, 3, settings.LookSensitivity, v => settings.LookSensitivity = v);
            Slider(r, "Button opacity", ref y, .2f, 1, settings.ControlOpacity, v => { settings.ControlOpacity = v; controls.alpha = v; });
            Toggle(r, "Left-handed", ref y, () => settings.LeftHanded, v => { settings.LeftHanded = v; Arrange(); });
            Toggle(r, "Invert vertical look", ref y, () => settings.InvertLook, v => settings.InvertLook = v);
            Toggle(r, "Show frame rate", ref y, () => settings.ShowPerformance, v => settings.ShowPerformance = v);
            Label(r, "Graphics", 32, TextAnchor.MiddleLeft, new Vector2(0, 1), new Vector2(240, y), new Vector2(380, 60));
            var choices = new List<Image>();
            for (int i = 0; i < 4; i++)
            {
                var tier = (QualityTier)i;
                var b = PushButton(r, tier.ToString(), new Vector2(1, 1), new Vector2(-490 + i * 140, y), new Vector2(130, 60), () => quality.Choose(tier));
                choices.Add(b);
            }
            void Mark(QualitySpec _) { for (int i = 0; i < 4; i++) choices[i].color = (int)quality.Tier == i ? new Color(.55f, .4f, .14f, 1) : new Color(.16f, .18f, .21f, 1); }
            quality.Changed += Mark;
            Mark(default);
            PushButton(r, "Move buttons", new Vector2(0, 0), new Vector2(180, 70), new Vector2(280, 76), () => EditLayout(true));
            PushButton(r, "Reset buttons", new Vector2(.5f, 0), new Vector2(40, 70), new Vector2(280, 76), ResetLayout);
            PushButton(r, "Done", new Vector2(1, 0), new Vector2(-120, 70), new Vector2(180, 76), () => ShowSheet(false));
            sheet.SetActive(false);
            doneButton = PushButton(safe, "Done", new Vector2(.5f, 1), new Vector2(0, -90), new Vector2(240, 84), () => EditLayout(false)).gameObject;
            doneButton.SetActive(false);
        }

        void ShowSheet(bool on)
        {
            sheet.SetActive(on);
            controls.blocksRaycasts = !on;
            input.Enabled = !on;
            if (!on) SettingsStore.Save(settings);
        }

        void EditLayout(bool on)
        {
            sheet.SetActive(false);
            doneButton.SetActive(on);
            controls.blocksRaycasts = true;
            input.Enabled = !on;
            moveArea.GetComponent<Joystick>().enabled = !on;
            foreach (var b in buttons) b.Editing = on;
            if (!on) SettingsStore.Save(settings);
        }

        void ResetLayout()
        {
            foreach (var b in buttons) settings.Placement(b.Id).Offset = Vector2.zero;
            Arrange();
        }

        // ---- widgets -------------------------------------------------------------------------------------------------

        static RectTransform Rect(string name, Transform parent, Vector2 min, Vector2 max, Vector2 position, Vector2 size)
        {
            var r = new GameObject(name, typeof(RectTransform)).GetComponent<RectTransform>();
            r.SetParent(parent, false);
            r.anchorMin = min; r.anchorMax = max; r.anchoredPosition = position; r.sizeDelta = size;
            return r;
        }

        static Image Picture(RectTransform r, Sprite s, Color c)
        {
            var i = r.gameObject.AddComponent<Image>();
            i.sprite = s; i.color = c; i.raycastTarget = false;
            return i;
        }

        static void Clear(RectTransform r) => Picture(r, null, Color.clear).raycastTarget = true;

        Text Label(RectTransform parent, string text, int size, TextAnchor align, Vector2 anchor, Vector2 position, Vector2 box)
        {
            var t = Rect("Label", parent, anchor, anchor, position, box).gameObject.AddComponent<Text>();
            t.font = font; t.fontSize = size; t.alignment = align; t.color = Ink; t.text = text; t.raycastTarget = false;
            var shadow = t.gameObject.AddComponent<Shadow>();
            shadow.effectColor = new Color(0, 0, 0, .6f); shadow.effectDistance = new Vector2(1.5f, -1.5f);
            return t;
        }

        Image PushButton(RectTransform parent, string text, Vector2 anchor, Vector2 position, Vector2 size, UnityEngine.Events.UnityAction action)
        {
            var r = Rect(text, parent, anchor, anchor, position, size);
            var i = Picture(r, null, new Color(.16f, .18f, .21f, 1));
            i.raycastTarget = true;
            r.gameObject.AddComponent<Button>().onClick.AddListener(action);
            Label(r, text, 28, TextAnchor.MiddleCenter, new Vector2(.5f, .5f), Vector2.zero, size);
            return i;
        }

        void Slider(RectTransform parent, string text, ref float y, float min, float max, float value, UnityEngine.Events.UnityAction<float> changed)
        {
            Label(parent, text, 32, TextAnchor.MiddleLeft, new Vector2(0, 1), new Vector2(240, y), new Vector2(380, 60));
            var r = Rect(text + " slider", parent, new Vector2(1, 1), new Vector2(1, 1), new Vector2(-270, y), new Vector2(400, 60));
            Clear(r);
            Picture(Rect("Track", r, new Vector2(0, .5f), new Vector2(1, .5f), Vector2.zero, new Vector2(0, 8)), null, new Color(1, 1, 1, .2f));
            var fill = Rect("Fill", r, new Vector2(0, .5f), new Vector2(1, .5f), Vector2.zero, new Vector2(0, 8));
            Picture(fill, null, Accent);
            var handle = Rect("Handle", r, Vector2.zero, new Vector2(0, 1), Vector2.zero, new Vector2(44, -16));
            Picture(handle, config.Disc, Ink).raycastTarget = true;
            var s = r.gameObject.AddComponent<Slider>();
            s.fillRect = fill; s.handleRect = handle; s.targetGraphic = handle.GetComponent<Image>();
            s.minValue = min; s.maxValue = max; s.value = value;
            s.onValueChanged.AddListener(changed);
            y -= 90;
        }

        void Toggle(RectTransform parent, string text, ref float y, System.Func<bool> get, System.Action<bool> set)
        {
            Label(parent, text, 32, TextAnchor.MiddleLeft, new Vector2(0, 1), new Vector2(240, y), new Vector2(380, 60));
            Image box = null;
            Text word = null;
            void Paint() { box.color = get() ? new Color(.55f, .4f, .14f, 1) : new Color(.16f, .18f, .21f, 1); word.text = get() ? "On" : "Off"; }
            box = PushButton(parent, " ", new Vector2(1, 1), new Vector2(-135, y), new Vector2(130, 60), () => { set(!get()); Paint(); });
            word = box.GetComponentInChildren<Text>();
            Paint();
            y -= 90;
        }
    }
}
