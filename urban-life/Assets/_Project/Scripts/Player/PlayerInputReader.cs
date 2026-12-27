using UnityEngine;
using UnityEngine.InputSystem;

namespace UrbanLife
{
    /// <summary>Merges keyboard, mouse and gamepad actions with the touch controls of the HUD.</summary>
    [DefaultExecutionOrder(-90)]
    public sealed class PlayerInputReader : MonoBehaviour
    {
        const float MouseDegrees = .09f, StickDegrees = 170;

        PlayerSettingsData settings;
        InputActionMap map;
        InputAction move, mouse, stick, sprint, jump, crouch, interact, perspective, shoulder, zoom, capture;
        InputFrame touch;

        public InputFrame Current { get; private set; }
        /// <summary>False while a menu is open.</summary>
        public bool Enabled { get; set; } = true;

        public void Initialise(PlayerSettingsData s)
        {
            settings = s;
            map = new InputActionMap("Player");
            move = map.AddAction("Move", InputActionType.Value);
            move.AddCompositeBinding("2DVector").With("Up", "<Keyboard>/w").With("Down", "<Keyboard>/s").With("Left", "<Keyboard>/a").With("Right", "<Keyboard>/d");
            move.AddBinding("<Gamepad>/leftStick");
            mouse = map.AddAction("Mouse", InputActionType.Value, "<Mouse>/delta");
            stick = map.AddAction("Stick", InputActionType.Value, "<Gamepad>/rightStick");
            zoom = map.AddAction("Zoom", InputActionType.Value, "<Mouse>/scroll/y");
            sprint = Button("Sprint", "<Keyboard>/leftShift", "<Gamepad>/leftStickPress");
            jump = Button("Jump", "<Keyboard>/space", "<Gamepad>/buttonSouth");
            crouch = Button("Crouch", "<Keyboard>/c", "<Gamepad>/buttonEast");
            interact = Button("Interact", "<Keyboard>/e", "<Gamepad>/buttonWest");
            perspective = Button("Perspective", "<Keyboard>/v", "<Gamepad>/select");
            shoulder = Button("Shoulder", "<Keyboard>/q", "<Gamepad>/dpad/left");
            capture = map.AddAction("Capture mouse", InputActionType.Button, "<Keyboard>/tab"); // Tab lets go of the pointer again
            map.Enable();
        }

        InputAction Button(string name, string key, string pad)
        {
            var a = map.AddAction(name, InputActionType.Button, key);
            a.AddBinding(pad);
            return a;
        }

        // ---- called by the touch controls
        public void SetTouchMove(Vector2 v) => touch.Move = v;
        public void AddTouchLook(Vector2 degrees) => touch.Look += degrees;
        public void AddTouchZoom(float metres) => touch.Zoom += metres;
        public void SetTouchSprint(bool on) => touch.Sprint = on;
        public void PressJump() => touch.Jump = true;
        public void PressCrouch() => touch.Crouch = true;
        public void PressInteract() => touch.Interact = true;
        public void PressPerspective() => touch.Perspective = true;
        public void PressShoulder() => touch.Shoulder = true;

        void Update()
        {
            if (!Enabled) Cursor.lockState = CursorLockMode.None;
            else if (capture.WasPressedThisFrame()) Cursor.lockState = Cursor.lockState == CursorLockMode.Locked ? CursorLockMode.None : CursorLockMode.Locked;
            var f = new InputFrame();
            if (Enabled)
            {
                f = touch;
                f.Move = Vector2.ClampMagnitude(touch.Move + move.ReadValue<Vector2>(), 1);
                // on a computer the mouse only looks while it is captured, so the HUD stays clickable
                var m = Cursor.lockState == CursorLockMode.Locked ? mouse.ReadValue<Vector2>() * MouseDegrees : Vector2.zero;
                f.Look = (touch.Look + m + stick.ReadValue<Vector2>() * (StickDegrees * Time.unscaledDeltaTime)) * settings.LookSensitivity;
                if (settings.InvertLook) f.Look.y = -f.Look.y;
                f.Zoom = touch.Zoom - zoom.ReadValue<float>() * .002f;
                f.Sprint |= sprint.IsPressed();
                f.Jump |= jump.WasPressedThisFrame();
                f.Crouch |= crouch.WasPressedThisFrame();
                f.Interact |= interact.WasPressedThisFrame();
                f.Perspective |= perspective.WasPressedThisFrame();
                f.Shoulder |= shoulder.WasPressedThisFrame();
            }
            Current = f;
            // held values stay, presses and drags are used up
            touch = new InputFrame { Move = touch.Move, Sprint = touch.Sprint };
        }

        void OnDestroy() { map?.Disable(); map?.Dispose(); }
    }
}
