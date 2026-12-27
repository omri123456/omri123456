using System;
using System.Numerics;

namespace UrbanLife.Simulation
{
    [Serializable]
    public sealed class MotorSettings
    {
        public float WalkSpeed = 1.6f, JogSpeed = 3.7f, SprintSpeed = 6.3f, CrouchSpeed = 1.5f;
        public float Acceleration = 14, Braking = 18, AirControl = 3.5f;
        public float JumpHeight = 1.05f, Gravity = -17, TerminalSpeed = -42;
        public float TurnRate = 620, CoyoteTime = .12f, JumpBuffer = .12f;
        public float SprintSeconds = 14, SprintRecovery = 6;
    }

    public struct MotorInput
    {
        public Vector3 Move;        // world space, length 0..1
        public bool Sprint, JumpPressed, CrouchPressed;
        public bool FaceMovement;   // third person turns to the movement; first person keeps FacingYaw
        public float FacingYaw;
        public bool Grounded;
    }

    /// <summary>Turns stick input into velocity and facing. Collision belongs to the engine's character controller.</summary>
    public sealed class PlayerMotor
    {
        public readonly MotorSettings Settings;
        public Vector3 Velocity;    // horizontal
        public float Vertical;
        public float Yaw;
        public float TurnSpeed { get; private set; }
        public bool Crouching { get; private set; }
        public bool Sprinting { get; private set; }
        public float Stamina { get; private set; } = 1;
        float sinceGrounded, sinceJump = 9;
        bool exhausted;

        public PlayerMotor(MotorSettings settings) { Settings = settings; }

        public Vector3 LocalVelocity
        {
            get
            {
                float a = -Yaw * MathF.PI / 180;
                return Vector3.Transform(Velocity, Quaternion.CreateFromAxisAngle(Vector3.UnitY, a));
            }
        }

        /// <summary>Speed for a stick deflection: a gentle push walks, a full push jogs.</summary>
        public float TargetSpeed(float amount, bool sprint)
        {
            if (amount < .08f) return 0;
            if (Crouching) return Settings.CrouchSpeed * amount;
            if (sprint && amount > .6f) return Settings.SprintSpeed;
            return amount < .55f ? Settings.WalkSpeed * MathF.Max(.5f, amount / .55f)
                : Settings.WalkSpeed + (Settings.JogSpeed - Settings.WalkSpeed) * (amount - .55f) / .45f;
        }

        public void Step(in MotorInput i, float dt)
        {
            var s = Settings;
            sinceGrounded = i.Grounded ? 0 : sinceGrounded + dt;
            sinceJump = i.JumpPressed ? 0 : sinceJump + dt;
            if (i.CrouchPressed) Crouching = !Crouching;

            float amount = MathF.Min(1, i.Move.Length());
            if (Stamina <= 0) exhausted = true;
            if (Stamina > .25f) exhausted = false;
            Sprinting = i.Sprint && amount > .6f && !exhausted;
            if (Sprinting) Crouching = false;
            Stamina = Math.Clamp(Stamina + (Sprinting ? -dt / s.SprintSeconds : dt / s.SprintRecovery), 0, 1);

            var target = amount > .001f ? i.Move / i.Move.Length() * TargetSpeed(amount, Sprinting) : Vector3.Zero;
            float rate = !i.Grounded ? s.AirControl : target.LengthSquared() < Velocity.LengthSquared() ? s.Braking : s.Acceleration;
            var delta = target - Velocity;
            float step = rate * dt, need = delta.Length();
            Velocity = need <= step ? target : Velocity + delta / need * step;

            float want = i.FaceMovement ? (Velocity.LengthSquared() > .04f ? MathF.Atan2(Velocity.X, Velocity.Z) * 180 / MathF.PI : Yaw) : i.FacingYaw;
            float turn = DeltaAngle(Yaw, want), before = Yaw;
            if (i.FaceMovement)
            {
                // eases into the final angle instead of stopping dead
                float max = s.TurnRate * dt;
                turn = Math.Clamp(turn * (1 - MathF.Exp(-12 * dt)), -max, max);
            }
            Yaw = Wrap(Yaw + turn);
            TurnSpeed = dt > 0 ? DeltaAngle(before, Yaw) / dt : 0;

            if (i.Grounded && Vertical < 0) Vertical = -2; // keeps contact when walking downhill
            if (sinceJump < s.JumpBuffer && sinceGrounded < s.CoyoteTime)
            {
                if (Crouching) Crouching = false;
                else Vertical = MathF.Sqrt(-2 * s.Gravity * s.JumpHeight);
                sinceJump = 9; sinceGrounded = 9;
            }
            Vertical = MathF.Max(s.TerminalSpeed, Vertical + s.Gravity * dt);
        }

        public static float Wrap(float a) { a %= 360; return a > 180 ? a - 360 : a < -180 ? a + 360 : a; }
        public static float DeltaAngle(float from, float to) => Wrap(Wrap(to) - Wrap(from));
    }
}
