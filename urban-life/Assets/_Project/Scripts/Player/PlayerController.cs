using System;
using UnityEngine;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>What the player's body needs to know about the view.</summary>
    public interface IPlayerView
    {
        float Yaw { get; }
        float Pitch { get; }
        bool FirstPerson { get; }
        bool HideHead { get; }
    }

    /// <summary>Moves the player with a character controller and feeds the body's animation.</summary>
    [DefaultExecutionOrder(-50)]
    public sealed class PlayerController : MonoBehaviour
    {
        const float Radius = .28f, CrouchHeight = 1.2f, SnapDown = .3f;

        CharacterController controller;
        PlayerInputReader input;
        PlayerMotor motor;
        CharacterView body;
        int groundMask;
        bool wasGrounded;
        Vector3 seat;
        float seatYaw;

        public IPlayerView View { get; set; }
        public PlayerMotor Motor => motor;
        public CharacterView Body => body;
        public Vector3 Velocity { get; private set; }
        public bool Seated { get; private set; }
        public event Action<int, float> Footstep { add => body.Animator.Footstep += value; remove => body.Animator.Footstep -= value; }

        public void Initialise(GameConfig config, PlayerInputReader reader, Vector3 position, float yaw)
        {
            input = reader;
            transform.position = position;
            gameObject.layer = 2; // Ignore Raycast, so the camera and the feet do not hit the player
            groundMask = Physics.DefaultRaycastLayers;
            body = CharacterView.Create(config.PlayerModel, transform, 0);
            controller = gameObject.AddComponent<CharacterController>();
            controller.radius = Radius;
            controller.stepOffset = .32f;   // kerbs are 0.15 m
            controller.slopeLimit = 48;
            controller.skinWidth = .03f;
            controller.minMoveDistance = 0;
            SetHeight(body.Height);
            motor = new PlayerMotor(config.Motor) { Yaw = yaw };
            transform.rotation = Quaternion.Euler(0, yaw, 0);
        }

        void SetHeight(float h) { controller.height = h; controller.center = new Vector3(0, h / 2 + controller.skinWidth, 0); }

        public void Sit(Vector3 position, float yaw) { Seated = true; seat = position; seatYaw = yaw; controller.enabled = false; motor.Velocity = default; }

        public void Stand()
        {
            if (!Seated) return;
            Seated = false;
            transform.position = seat + Quaternion.Euler(0, seatYaw, 0) * Vector3.forward * .75f;
            controller.enabled = true;
        }

        void Update()
        {
            float dt = Mathf.Min(Time.deltaTime, .05f);
            if (dt <= 0 || View == null) return;
            var f = input.Current;
            var move = Quaternion.Euler(0, View.Yaw, 0) * new Vector3(f.Move.x, 0, f.Move.y);
            if (Seated)
            {
                if (f.Jump || f.Move.sqrMagnitude > .3f) Stand();
                else
                {
                    transform.SetPositionAndRotation(Vector3.Lerp(transform.position, seat, 1 - Mathf.Exp(-7 * dt)), Quaternion.Slerp(transform.rotation, Quaternion.Euler(0, seatYaw, 0), 1 - Mathf.Exp(-8 * dt)));
                    motor.Yaw = transform.eulerAngles.y;
                    Animate(Vector3.zero, true, 1, dt);
                    return;
                }
            }
            bool blocked = motor.Crouching && !HeadRoom();
            motor.Step(new MotorInput
            {
                Move = move.ToSim(), Sprint = f.Sprint && !blocked, JumpPressed = f.Jump && !blocked, CrouchPressed = f.Crouch && !blocked,
                FaceMovement = !View.FirstPerson, FacingYaw = View.Yaw, Grounded = controller.isGrounded
            }, dt);
            float height = Mathf.MoveTowards(controller.height, motor.Crouching ? CrouchHeight : body.Height, 4 * dt);
            if (!Mathf.Approximately(height, controller.height)) SetHeight(height);

            var before = transform.position;
            var wanted = motor.Velocity.ToUnity();
            var hit = controller.Move((wanted + Vector3.up * motor.Vertical) * dt);
            if ((hit & CollisionFlags.Above) != 0 && motor.Vertical > 0) motor.Vertical = 0;
            // stay on the ground when walking off a kerb instead of falling for a few frames
            if (wasGrounded && !controller.isGrounded && motor.Vertical <= 0 && Physics.Raycast(transform.position + Vector3.up * .1f, Vector3.down, out var floor, .1f + SnapDown, groundMask, QueryTriggerInteraction.Ignore))
                controller.Move(Vector3.down * (floor.distance - .1f + controller.skinWidth * 2));
            wasGrounded = controller.isGrounded;
            var moved = (transform.position - before) / dt;
            Velocity = moved;
            // against a wall the legs stop too, instead of running on the spot
            var flat = new Vector3(moved.x, 0, moved.z);
            if (flat.sqrMagnitude < wanted.sqrMagnitude * .81f) motor.Velocity = flat.ToSim();
            transform.rotation = Quaternion.Euler(0, motor.Yaw, 0);
            if (transform.position.y < -20) { Log.Warn("Player", "Fell out of the world"); Teleport(before + Vector3.up * 30); }
            Animate(flat, controller.isGrounded, 0, dt);
        }

        bool HeadRoom() => !Physics.SphereCast(transform.position + Vector3.up * (CrouchHeight - Radius), Radius * .9f, Vector3.up, out _, body.Height - CrouchHeight, groundMask, QueryTriggerInteraction.Ignore);

        public void Teleport(Vector3 p) { controller.enabled = false; transform.position = p; motor.Vertical = 0; controller.enabled = true; }

        void Animate(Vector3 velocity, bool grounded, float sit, float dt)
        {
            float lookYaw = Mathf.Clamp(Mathf.DeltaAngle(motor.Yaw, View.Yaw), -65, 65);
            if (Mathf.Abs(Mathf.DeltaAngle(motor.Yaw, View.Yaw)) > 120) lookYaw = 0; // facing the camera: look ahead
            var pose = body.Animator.Pose;
            body.Tick(new LocomotionInput
            {
                LocalVelocity = (Quaternion.Inverse(transform.rotation) * velocity).ToSim(), Grounded = grounded, VerticalSpeed = motor.Vertical, TurnRate = motor.TurnSpeed,
                Crouch = motor.Crouching ? 1 : 0, Sit = sit, LookPitch = Mathf.Clamp(View.Pitch, -40, 45), LookYaw = View.FirstPerson ? 0 : lookYaw * .6f,
                GroundL = GroundUnder(pose.Position[(int)Bone.FootL].ToUnity(), grounded), GroundR = GroundUnder(pose.Position[(int)Bone.FootR].ToUnity(), grounded)
            }, dt);
            body.HideHead(View.HideHead);
        }

        /// <summary>Height of the ground below a foot, so feet rest on kerbs and slopes.</summary>
        float GroundUnder(Vector3 local, bool grounded)
        {
            if (!grounded) return 0;
            var p = transform.TransformPoint(new Vector3(local.x, 0, local.z)) + Vector3.up * .45f;
            return Physics.Raycast(p, Vector3.down, out var hit, .85f, groundMask, QueryTriggerInteraction.Ignore) ? Mathf.Clamp(hit.point.y - transform.position.y, -.3f, .3f) : 0;
        }
    }
}
