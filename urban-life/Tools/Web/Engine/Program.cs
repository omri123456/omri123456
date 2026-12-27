using System;
using System.Collections.Generic;
using System.Numerics;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.JavaScript;
using System.Runtime.Versioning;
using UrbanLife.Simulation;

[assembly: SupportedOSPlatform("browser")]

namespace UrbanLife.Web
{
    /// <summary>Runs the shared simulation for the page. Results go to one float buffer, already in WebGL axes (z flipped).</summary>
    public static partial class Program
    {
        const int Header = 32, PerCharacter = 4 + Skeleton.Count * 7, MaxPeds = 40;
        const float Radius = .28f, CrouchHeight = 1.2f;

        static float[] o;
        static DistrictPlan plan;
        static WebWorld world;
        static PlayerMotor motor;
        static CameraRig rig;
        static PedestrianCrowd crowd;
        static Skeleton[] skeletons;
        static HumanoidAnimator[] bodies;
        static float[] pending;
        static readonly List<PropPlacement> benches = new List<PropPlacement>(), signals = new List<PropPlacement>();
        static Vector3 position, velocity, seat;
        static float seatYaw, height;
        static bool grounded, seated;
        static double clock;
        static int frame, steps;
        static float stepSpeed;
        static Vector3 camera, forward;
        static Func<Vector3, Vector3, float, float> clear;

        public static void Main() { }

        /// <param name="rigs">27 x (head, tail) per character: the player first, then each pedestrian look.</param>
        [JSExport]
        internal static int Start(double[] rigs)
        {
            int count = rigs.Length / (Skeleton.Count * 6);
            skeletons = new Skeleton[count];
            for (int c = 0, n = 0; c < count; c++)
            {
                var s = skeletons[c] = new Skeleton();
                for (int i = 0; i < Skeleton.Count; i++, n += 6)
                {
                    s.Head[i] = new Vector3((float)rigs[n], (float)rigs[n + 1], (float)rigs[n + 2]);
                    s.Tail[i] = new Vector3((float)rigs[n + 3], (float)rigs[n + 4], (float)rigs[n + 5]);
                }
            }
            plan = new DistrictPlan();
            world = new WebWorld(plan);
            clear = world.Clear;
            foreach (var b in plan.Blocks) foreach (var p in b.Props)
            {
                if (p.Kind == PropKind.Bench) benches.Add(p);
                if (p.Kind == PropKind.TrafficSignal || p.Kind == PropKind.PedestrianSignal) signals.Add(p);
            }
            crowd = new PedestrianCrowd(new SidewalkGraph(plan), MaxPeds, count - 1, 11) { Active = 0 };
            bodies = new HumanoidAnimator[MaxPeds + 1];
            pending = new float[MaxPeds + 1];
            for (int i = 0; i <= MaxPeds; i++) bodies[i] = new HumanoidAnimator(i == 0 ? skeletons[0] : skeletons[crowd.People[i - 1].Look + 1], i * 1.7f);
            bodies[0].Footstep += (foot, speed) => { steps++; stepSpeed = speed; };
            height = skeletons[0].Head[(int)Bone.Head].Y + .2f;
            motor = new PlayerMotor(new MotorSettings());
            rig = new CameraRig(new CameraSettings());
            var home = plan.Blocks.Find(b => b.Column == 1 && b.Row == 1);
            position = new Vector3(home.Kerb.X0 + 2.7f, DistrictPlan.KerbHeight, home.Kerb.Z0 + 15);
            motor.Yaw = rig.Yaw = 0;
            o = GC.AllocateArray<float>(Header + (MaxPeds + 1) * PerCharacter + signals.Count, true);
            return (int)Marshal.UnsafeAddrOfPinnedArrayElement(o, 0);
        }

        /// <summary>Which model each pedestrian slot uses.</summary>
        [JSExport] internal static int Look(int i) => crowd.People[i].Look;
        [JSExport] internal static void SetPedestrians(int n) => crowd.Active = Math.Clamp(n, 0, MaxPeds);

        /// <summary>Puts the player somewhere else, for tests. z is in WebGL axes.</summary>
        [JSExport] internal static void Place(double x, double z, double yaw) { seated = false; position = new Vector3((float)x, 1, -(float)z); motor.Velocity = Vector3.Zero; motor.Vertical = 0; motor.Yaw = rig.Yaw = (float)yaw; }

        const int Sprint = 1, Jump = 2, Crouch = 4, Interact = 8, Perspective = 16, Shoulder = 32;

        [JSExport]
        internal static void Step(double seconds, double moveX, double moveY, double lookX, double lookY, double zoom, int buttons)
        {
            float dt = Math.Clamp((float)seconds, .001f, .05f);
            clock += dt; frame++;
            bool Has(int b) => (buttons & b) != 0;

            rig.Look((float)lookX, (float)lookY);
            if (zoom != 0 && !rig.FirstPerson) rig.Zoom((float)zoom);
            if (Has(Shoulder) && !rig.FirstPerson) rig.SwitchShoulder();
            if (Has(Perspective)) rig.SwitchPerspective();

            int bench = Bench();
            if (Has(Interact)) { if (seated) Stand(); else if (bench >= 0) Sit(benches[bench]); }
            float a = rig.Yaw * MathF.PI / 180, mx = (float)moveX, my = (float)moveY;
            var move = new Vector3(mx * MathF.Cos(a) + my * MathF.Sin(a), 0, my * MathF.Cos(a) - mx * MathF.Sin(a));
            if (move.Length() > 1) move = Vector3.Normalize(move);
            if (seated && (Has(Jump) || move.LengthSquared() > .3f)) Stand();
            if (seated)
            {
                position = Vector3.Lerp(position, seat, 1 - MathF.Exp(-7 * dt));
                motor.Yaw += PlayerMotor.DeltaAngle(motor.Yaw, seatYaw) * (1 - MathF.Exp(-8 * dt));
                velocity = Vector3.Zero;
                Pose(0, position, motor.Yaw, new LocomotionInput { Grounded = true, Sit = 1, LookPitch = Math.Clamp(rig.Pitch, -40, 45), LookYaw = HeadYaw() }, dt);
            }
            else Walk(move, Has(Sprint), Has(Jump), Has(Crouch), dt);

            var head = Turn(bodies[0].Pose.Transform(skeletons[0], Bone.Head, skeletons[0].Head[(int)Bone.Head] + new Vector3(0, .085f, .115f)), motor.Yaw) + position;
            rig.Update(position, seated ? .78f : motor.Crouching ? .72f : 1, head, motor.Sprinting ? 1 : 0, clear, dt, out camera, out float fov);
            forward = Vector3.Transform(Vector3.UnitZ, rig.Rotation);

            crowd.Recycle(position, Visible, 38, 120);
            crowd.Update(clock, dt, position, velocity);
            for (int i = 0; i < crowd.Active; i++)
            {
                ref var p = ref crowd.People[i];
                pending[i + 1] += dt;
                float d = Vector3.DistanceSquared(p.Position, position);
                int every = !Visible(p.Position) ? 8 : d < 20 * 20 ? 1 : d < 45 * 45 ? 2 : 3;
                if ((frame + i) % every == 0)
                {
                    Pose(i + 1, p.Position, p.Yaw, new LocomotionInput { LocalVelocity = Turn(p.Velocity with { Y = 0 }, -p.Yaw), Grounded = true }, pending[i + 1]);
                    pending[i + 1] = 0;
                }
                Root(i + 1, p.Position, p.Yaw);
            }

            Put(0, camera);
            var q = rig.Rotation;
            o[3] = -q.X; o[4] = -q.Y; o[5] = q.Z; o[6] = q.W;
            o[7] = fov; o[8] = rig.HideHead ? 1 : 0; o[9] = rig.FirstPerson ? 1 : 0;
            o[10] = seated ? 2 : bench >= 0 ? 1 : 0;
            o[11] = motor.Stamina; o[12] = motor.Crouching ? 1 : 0; o[13] = motor.Sprinting ? 1 : 0;
            o[14] = steps; o[15] = stepSpeed; o[16] = velocity.Length(); o[17] = position.Y; o[18] = grounded ? 1 : 0;
            for (int i = 0, n = Header + (MaxPeds + 1) * PerCharacter; i < signals.Count; i++, n++)
            {
                var s = signals[i];
                if (s.Kind == PropKind.TrafficSignal) o[n] = (int)TrafficSignals.For(s.Intersection, s.NorthSouth, clock);  // 0 red, 1 amber, 2 green
                else o[n] = TrafficSignals.Walk(s.Intersection, s.NorthSouth, clock) ? 3 : 4;
            }
        }

        static void Walk(Vector3 move, bool sprint, bool jump, bool crouch, float dt)
        {
            bool low = motor.Crouching && !world.HeadRoom(position, height), was = grounded;
            motor.Step(new MotorInput
            {
                Move = move, Sprint = sprint && !low, JumpPressed = jump && !low, CrouchPressed = crouch && !low,
                FaceMovement = !rig.FirstPerson, FacingYaw = rig.Yaw, Grounded = grounded
            }, dt);
            var before = position;
            position = world.Move(position, motor.Velocity * dt, Radius, motor.Crouching ? CrouchHeight : height);
            var flat = (position - before) / dt; flat.Y = 0;
            if (flat.LengthSquared() < motor.Velocity.LengthSquared() * .81f) motor.Velocity = flat; // legs stop at a wall too
            position.Y += motor.Vertical * dt;
            float floor = world.Ground(position);
            if (position.Y <= floor || was && motor.Vertical <= 0 && position.Y - floor < .3f)
            {
                position.Y = position.Y < floor ? MathF.Min(floor, MathF.Max(position.Y - motor.Vertical * dt, floor - .4f) + 2.6f * dt) : floor;
                grounded = true;
            }
            else grounded = false;
            velocity = flat;
            float l = world.Ground(FootAt(Bone.FootL), 0) - position.Y, r = world.Ground(FootAt(Bone.FootR), 0) - position.Y;
            Pose(0, position, motor.Yaw, new LocomotionInput
            {
                LocalVelocity = Turn(flat, -motor.Yaw), Grounded = grounded, VerticalSpeed = motor.Vertical, TurnRate = motor.TurnSpeed, Crouch = motor.Crouching ? 1 : 0,
                LookPitch = Math.Clamp(rig.Pitch, -40, 45), LookYaw = rig.FirstPerson ? 0 : HeadYaw(), GroundL = Math.Clamp(l, -.3f, .3f), GroundR = Math.Clamp(r, -.3f, .3f)
            }, dt);
        }

        static float HeadYaw()
        {
            float d = PlayerMotor.DeltaAngle(motor.Yaw, rig.Yaw);
            return MathF.Abs(d) > 120 ? 0 : Math.Clamp(d, -65, 65) * .6f;
        }

        static Vector3 FootAt(Bone b) { var p = bodies[0].Pose.Position[(int)b]; p.Y = 0; return position + Turn(p, motor.Yaw); }

        static int Bench()
        {
            int best = -1; float d = 1.6f * 1.6f;
            for (int i = 0; i < benches.Count; i++) { float x = Vector3.DistanceSquared(benches[i].Position, position); if (x < d) { d = x; best = i; } }
            return best;
        }

        static void Sit(PropPlacement b)
        {
            seated = true; seatYaw = PlayerMotor.Wrap(b.Yaw + 180); motor.Velocity = Vector3.Zero; motor.Vertical = 0;
            seat = b.Position;
        }

        static void Stand()
        {
            seated = false;
            position = seat + Turn(Vector3.UnitZ * .75f, seatYaw);
        }

        static bool Visible(Vector3 p)
        {
            var d = p + Vector3.UnitY - camera; float n = d.Length();
            return n < 3 || Vector3.Dot(d / n, forward) > .5f;
        }

        static Vector3 Turn(Vector3 v, float yaw)
        {
            float a = yaw * MathF.PI / 180, s = MathF.Sin(a), c = MathF.Cos(a);
            return new Vector3(v.X * c + v.Z * s, v.Y, v.Z * c - v.X * s);
        }

        static void Put(int n, Vector3 v) { o[n] = v.X; o[n + 1] = v.Y; o[n + 2] = -v.Z; }
        static void Root(int i, Vector3 at, float yaw) { int n = Header + i * PerCharacter; Put(n, at); o[n + 3] = -yaw * MathF.PI / 180; }

        static void Pose(int i, Vector3 at, float yaw, in LocomotionInput input, float dt)
        {
            bodies[i].Update(input, dt);
            Root(i, at, yaw);
            var p = bodies[i].Pose;
            for (int b = 0, n = Header + i * PerCharacter + 4; b < Skeleton.Count; b++, n += 7)
            {
                Put(n, p.Position[b]);
                var q = p.Delta[b];
                o[n + 3] = -q.X; o[n + 4] = -q.Y; o[n + 5] = q.Z; o[n + 6] = q.W;
            }
        }
    }
}
