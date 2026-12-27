using System;
using System.Numerics;

namespace UrbanLife.Simulation
{
    public struct LocomotionInput
    {
        /// <summary>Velocity in character space (x right, z forward), metres per second.</summary>
        public Vector3 LocalVelocity;
        public bool Grounded;
        public float VerticalSpeed;
        public float TurnRate;      // degrees per second
        public float Crouch;        // 0..1
        public float Sit;           // 0..1
        public float LookPitch;     // degrees, positive looks down
        public float LookYaw;       // head yaw relative to the body
        /// <summary>Ground height under each foot relative to the character's origin.</summary>
        public float GroundL, GroundR;
    }

    /// <summary>
    /// Procedural locomotion. The stride phase advances with distance travelled, and a foot in stance is pinned to the
    /// ground by inverse kinematics, so feet do not slide at any speed or direction.
    /// </summary>
    public sealed class HumanoidAnimator
    {
        readonly Skeleton s;
        readonly float scale;               // leg length relative to a 0.88 m reference
        readonly float ankle;               // ankle height in bind pose
        float phase, idleTime, air, move, run, landing, crouch, sit, lean, bank;
        Vector3 vel;
        bool wasGrounded = true;
        float fallSpeed, groundL, groundR, drop;

        public readonly Pose Pose = new Pose();
        /// <summary>Raised with 0 (left) or 1 (right) when a foot lands.</summary>
        public event Action<int, float> Footstep;
        public float Phase => phase;
        /// <summary>Contact point of each foot in character space, and whether it is carrying weight.</summary>
        public readonly Vector3[] Contact = new Vector3[2];
        public readonly bool[] Planted = new bool[2];

        public HumanoidAnimator(Skeleton skeleton, float idleOffset = 0)
        {
            s = skeleton;
            scale = s.LegLength / .88f;
            ankle = s.Head[(int)Bone.FootL].Y;
            idleTime = idleOffset;
        }

        // Stride (two steps) grows with speed, as in people: about 1.4 m walking and 3.6 m sprinting.
        float Stride(float v) => scale * (v < 2 ? .72f + .5f * v : 1.72f + .37f * (v - 2));
        static float Duty(float v) => Lerp(.64f, .36f, Smooth((v - 1.7f) / 2.6f));

        public void Update(in LocomotionInput i, float dt)
        {
            float speed = i.LocalVelocity.Length();
            // direction changes are blended, but magnitude is exact while moving or the feet would slip
            vel = speed > .05f ? i.LocalVelocity : vel * MathF.Exp(-14 * dt);
            float v = vel.Length();
            move = Approach(move, speed > .08f && i.Grounded ? 1 : 0, 7, dt);
            run = Smooth((v - 1.7f) / 2.6f);
            crouch = Approach(crouch, i.Crouch, 9, dt);
            sit = Approach(sit, i.Sit, 5, dt);
            air = Approach(air, i.Grounded ? 0 : 1, i.Grounded ? 16 : 10, dt);
            lean = Approach(lean, i.LocalVelocity.Z, 6, dt);
            bank = Approach(bank, Clamp(i.TurnRate / 180, -1, 1) * Clamp(v / 4, 0, 1), 6, dt);
            groundL = Approach(groundL, i.Grounded ? i.GroundL : 0, 18, dt);
            groundR = Approach(groundR, i.Grounded ? i.GroundR : 0, 18, dt);
            idleTime += dt;
            if (!i.Grounded) fallSpeed = MathF.Min(fallSpeed, i.VerticalSpeed);
            if (i.Grounded && !wasGrounded) { landing = Clamp(-fallSpeed / 9, .15f, 1); fallSpeed = 0; }
            wasGrounded = i.Grounded;
            landing = Approach(landing, 0, 6, dt);

            float before = phase;
            if (i.Grounded && v > .05f) phase += v / Stride(v) * dt;
            phase -= MathF.Floor(phase);
            if (move > .5f && i.Grounded)
            {
                if (phase < before) Footstep?.Invoke(0, v);
                if (before < .5f && phase >= .5f) Footstep?.Invoke(1, v);
            }
            Solve(i, v, dt);
        }

        void Solve(in LocomotionInput i, float v, float dt)
        {
            var dir = v > .02f ? vel / v : Vector3.UnitZ;
            float duty = Duty(v), stance = Stride(v) * duty, tau = 2 * MathF.PI;
            float breath = MathF.Sin(idleTime * 1.6f), sway = MathF.Sin(idleTime * .43f);
            float still = (1 - move) * (1 - air);

            // ---- pelvis
            float hipBind = s.Head[(int)Bone.Hips].Y;
            float bobWalk = -MathF.Cos(2 * tau * (phase - duty / 2)) * -.022f, bobRun = MathF.Cos(2 * tau * (phase - .18f)) * -.045f;
            float y = hipBind - .012f * scale - move * Lerp(.022f, .055f, run) + move * Lerp(bobWalk, bobRun, run) * scale;
            y -= crouch * .36f * scale + landing * .2f * (1 - move * .5f) * scale;
            y -= still * .004f * breath;
            float lateral = move * (1 - run * .6f) * .022f * MathF.Sin(tau * phase - .4f) * -1 + still * .018f * sway;
            var hips = new Vector3(lateral, y + MathF.Min(groundL, groundR), -crouch * .07f * scale);
            float forward = lean * Lerp(1.2f, 2.3f, run) * Deg + crouch * 16 * Deg;
            float yawSwing = move * Lerp(5, 9, run) * Deg * MathF.Cos(tau * (phase - duty / 2 + .25f) + 1.57f);
            float roll = move * 3f * Deg * MathF.Sin(tau * phase) - bank * 7 * Deg;

            // ---- feet: contact point, sole pitch and lift for each leg
            Span<Vector3> foot = stackalloc Vector3[2];
            Span<float> pitch = stackalloc float[2];
            for (int f = 0; f < 2; f++)
            {
                float p = phase + f * .5f; p -= MathF.Floor(p);
                float sideX = s.Head[(int)(f == 0 ? Bone.FootL : Bone.FootR)].X;
                float restZ = s.Head[(int)Bone.FootL].Z, along, lift, sole;
                bool down = p < duty;
                if (down)
                {
                    float t = p / duty;
                    along = stance * (.5f - t);
                    lift = 0;
                    float heel = Lerp(20, 4, run) * (1 - Smooth(t / .18f)), off = Lerp(38, 48, run) * Smooth((t - .6f) / .4f) * Clamp(v / 1.4f, .3f, 1);
                    sole = -heel * Clamp(v / 1.4f, 0, 1) + off;
                }
                else
                {
                    float t = (p - duty) / (1 - duty), m = -stance * (1 - duty) / duty; // leave and land at ground speed
                    along = Hermite(-stance / 2, m, stance / 2, m, t);
                    lift = MathF.Sin(MathF.PI * MathF.Pow(t, .8f)) * Lerp(.05f, .2f, run) * scale * Clamp(v / 1.2f, .5f, 1) + run * .22f * scale * MathF.Exp(-22 * (t - .33f) * (t - .33f)) * MathF.Sin(MathF.PI * t);
                    float push = Lerp(38, 48, run) * Clamp(v / 1.4f, .3f, 1), strike = -Lerp(20, 4, run) * Clamp(v / 1.4f, 0, 1);
                    sole = Lerp(push, strike, Smooth(t * 1.25f)) + run * 28 * MathF.Sin(MathF.PI * t) * (1 - t);
                }
                float narrow = Lerp(.72f, .5f, run); // feet land closer to the midline as speed rises
                float restX = Lerp(sideX * .82f, sideX * 1.15f, crouch);
                var walk = new Vector3(sideX * narrow, lift, restZ + .02f) + dir * along;
                var rest = new Vector3(restX, 0, restZ + (f == 0 ? .03f : -.02f) + crouch * (f == 0 ? .2f : -.22f));
                var target = Vector3.Lerp(rest, walk, move);
                float restSole = crouch * (f == 1 ? 38 : 0);
                float so = Lerp(restSole, sole, move);
                // airborne: tuck, one knee leading, then reach for the ground while falling
                float reach = Clamp(-i.VerticalSpeed / 7, 0, 1);
                var jump = new Vector3(sideX * .8f, Lerp(f == 0 ? .34f : .16f, .05f, reach), restZ + (f == 0 ? .22f : -.18f) * (1 - reach * .6f));
                target = Vector3.Lerp(target, jump, air);
                so = Lerp(so, Lerp(30, 12, reach), air);
                target.Y += (f == 0 ? groundL : groundR) * (1 - air);
                foot[f] = target;
                pitch[f] = so * Deg;
                Planted[f] = down && move > .99f && air < .01f;
            }

            // ---- sitting: hips on the seat, shins vertical
            if (sit > .001f)
            {
                var seat = new Vector3(0, .47f + .09f * scale, -.02f);
                hips = Vector3.Lerp(hips, seat, sit);
                for (int f = 0; f < 2; f++)
                {
                    float sx = f == 0 ? -1 : 1;
                    foot[f] = Vector3.Lerp(foot[f], new Vector3(sx * .13f, 0, s.ThighLength * .93f), sit);
                    pitch[f] *= 1 - sit;
                }
                forward = Lerp(forward, -5 * Deg, sit);
            }

            var qHips = Mul(AxisY(yawSwing), Mul(AxisZ(roll), AxisX(forward * .35f - sit * 4 * Deg)));

            // ankles from contact points: the foot rolls over the heel when toes are up and over the ball when the heel is up
            Span<Vector3> ankles = stackalloc Vector3[2];
            Span<Quaternion> footRot = stackalloc Quaternion[2];
            float need = 0;
            for (int f = 0; f < 2; f++)
            {
                var bind = s.Head[(int)(f == 0 ? Bone.FootL : Bone.FootR)];
                var ball = s.Head[(int)(f == 0 ? Bone.ToesL : Bone.ToesR)]; ball.Y = 0;
                var heelPoint = new Vector3(bind.X, 0, bind.Z - .055f * scale);
                var pivot = pitch[f] > 0 ? ball : heelPoint;
                var rot = AxisX(pitch[f]);
                var pivotOffset = new Vector3(pivot.X - bind.X, 0, pivot.Z - bind.Z);
                Contact[f] = foot[f] + pivotOffset;
                ankles[f] = Contact[f] + Vector3.Transform(bind - pivot, rot);
                footRot[f] = rot;
                // lower the pelvis if a planted foot would be out of reach
                var hip = hips + Vector3.Transform(s.Head[(int)(f == 0 ? Bone.UpperLegL : Bone.UpperLegR)] - s.Head[0], qHips);
                float max = s.LegLength * .992f, flat = new Vector2(ankles[f].X - hip.X, ankles[f].Z - hip.Z).LengthSquared();
                bool bears = air < .5f && (move < .5f || Planted[f]);
                if (bears && flat < max * max) need = MathF.Max(need, hip.Y - ankles[f].Y - MathF.Sqrt(max * max - flat));
            }
            drop = need > drop ? need : Approach(drop, need, 14, dt);
            hips.Y -= drop;

            // ---- torso
            Set(Bone.Hips, hips, qHips);
            float twist = -yawSwing * 1.7f;
            Chain(Bone.Spine, Mul(AxisY(twist * .3f), Mul(AxisZ(-roll * .4f - still * .012f * sway), AxisX(forward * .75f))));
            Chain(Bone.Chest, Mul(AxisY(twist), Mul(AxisZ(-roll * .5f), AxisX(forward + still * .008f * breath + i.LookPitch * .15f * Deg))));
            Chain(Bone.Neck, Mul(AxisY(twist * .2f + i.LookYaw * .4f * Deg), AxisX(forward * .5f + i.LookPitch * .4f * Deg + .04f)));
            Chain(Bone.Head, Mul(AxisY(i.LookYaw * .9f * Deg + still * .06f * MathF.Sin(idleTime * .31f)), AxisX(forward * .12f + i.LookPitch * .8f * Deg)));

            // ---- legs
            for (int f = 0; f < 2; f++)
            {
                Bone upper = f == 0 ? Bone.UpperLegL : Bone.UpperLegR, lower = upper + 1, ft = upper + 2, toes = upper + 3;
                float outward = f == 0 ? -1 : 1;
                var hip = Pose.Transform(s, Bone.Hips, s.Head[(int)upper]);
                var pole = Vector3.Normalize(new Vector3(outward * (.09f + crouch * .22f), .15f, 1));
                TwoBone(hip, ankles[f], s.ThighLength, s.ShinLength, pole, out var knee);
                Limb(upper, hip, knee, pole, Vector3.UnitZ);
                Limb(lower, knee, ankles[f], pole, Vector3.UnitZ);
                // follow the real chain, which stops short of a target out of reach
                var at = Pose.Transform(s, lower, s.Head[(int)ft]);
                Set(ft, at, footRot[f]);
                float bend = MathF.Max(0, pitch[f]) * (Planted[f] || move < .5f ? 1 : .35f);
                Set(toes, Pose.Transform(s, ft, s.Head[(int)toes]), Mul(footRot[f], AxisX(-bend * .9f)));
            }

            // ---- arms: swing against the legs
            for (int f = 0; f < 2; f++)
            {
                Bone clav = f == 0 ? Bone.ClavicleL : Bone.ClavicleR, upper = clav + 1;
                float outward = f == 0 ? -1 : 1, swing = MathF.Cos(tau * (phase + f * .5f + .5f) - .25f);
                var chest = Pose.Delta[(int)Bone.Chest];
                Chain(clav, Mul(chest, AxisZ(outward * -(air * 6 + run * move * 3) * Deg)));
                float amp = move * Lerp(Clamp(v / 1.5f, 0, 1) * 21, 44, run) * Deg;
                float shoulder = swing * amp + move * run * -10 * Deg + still * 1.5f * Deg * MathF.Sin(idleTime * .8f + f);
                float abduct = Lerp(9, 13, run * move) + air * 30 + crouch * 8;
                float elbow = Lerp(14, Lerp(24 + 12 * MathF.Max(0, swing), 88 + 14 * swing, run), move) + air * 34 + crouch * 40;
                shoulder += (crouch * 26 + air * 12) * Deg;
                if (sit > .001f) { shoulder = Lerp(shoulder, 21 * Deg, sit); elbow = Lerp(elbow, 47, sit); abduct = Lerp(abduct, 9, sit); }
                var down = Vector3.Transform(new Vector3(0, -1, 0), Mul(AxisZ(outward * abduct * Deg), AxisX(-shoulder)));
                var down2 = Vector3.Transform(down, chest);
                var bendAxisPole = Vector3.Transform(Vector3.Transform(Vector3.UnitZ, AxisX(-shoulder)), chest);
                var at = Pose.Transform(s, clav, s.Head[(int)upper]);
                float upperLen = Vector3.Distance(s.Head[(int)upper], s.Head[(int)upper + 1]);
                var elbowAt = at + down2 * upperLen;
                // the forearm turns from the upper arm towards the front, slightly inwards
                var front = Vector3.Normalize(bendAxisPole + new Vector3(-outward * .22f, 0, 0));
                front = Vector3.Normalize(front - down2 * Vector3.Dot(front, down2));
                var fore = down2 * MathF.Cos(elbow * Deg) + front * MathF.Sin(elbow * Deg);
                Limb(upper, at, elbowAt, front, ArmFront(upper, outward));
                Limb(upper + 1, elbowAt, elbowAt + fore, Vector3.Normalize(front * MathF.Cos(elbow * Deg) - down2 * MathF.Sin(elbow * Deg)), ArmFront(upper + 1, outward));
                Bone hand = upper + 2;
                // forearm roll brings the palm towards the thigh
                var handRot = Mul(Quaternion.CreateFromAxisAngle(fore, outward * -28 * Deg), Pose.Delta[(int)upper + 1]);
                Set(hand, Pose.Transform(s, upper + 1, s.Head[(int)hand]), handRot);
                float curl = Lerp(24, 62, move * run) * Deg;
                CurlFinger(hand + 1, hand, outward, curl);
                CurlFinger(hand + 2, hand + 1, outward, curl * 1.2f);
                CurlFinger(hand + 3, hand, outward, curl * .35f);
            }
        }

        /// <summary>In the bind pose the arms hang out at an angle, palms down; "front" for them is still +Z.</summary>
        static Vector3 ArmFront(Bone b, float outward) => Vector3.UnitZ;

        void CurlFinger(Bone b, Bone parent, float outward, float angle)
        {
            // fingers close about the axis across the palm
            var dir = Vector3.Normalize(s.Tail[(int)b] - s.Head[(int)b]);
            var hand = s.Head[(int)b] - s.Head[Skeleton.Parent[(int)b]];
            var across = Vector3.Normalize(Vector3.UnitZ - dir * Vector3.Dot(Vector3.UnitZ, dir));
            var q = Quaternion.CreateFromAxisAngle(across, outward * -angle);
            _ = hand;
            Set(b, Pose.Transform(s, parent, s.Head[(int)b]), Mul(Pose.Delta[(int)parent], q));
        }

        // ---- building blocks -----------------------------------------------------------------------------------------

        void Set(Bone b, Vector3 position, Quaternion delta)
        {
            Pose.Position[(int)b] = position;
            Pose.Delta[(int)b] = Quaternion.Normalize(delta);
        }

        /// <summary>Places a bone at the end of its parent with a character-space rotation.</summary>
        void Chain(Bone b, Quaternion delta) =>
            Set(b, Pose.Transform(s, (Bone)Skeleton.Parent[(int)b], s.Head[(int)b]), delta);

        /// <summary>Turns a bone so that it runs from one point towards another with its front along the pole.</summary>
        void Limb(Bone b, Vector3 from, Vector3 to, Vector3 pole, Vector3 bindPole)
        {
            var bind = Frame(s.Tail[(int)b] - s.Head[(int)b], bindPole);
            var now = Frame(to - from, pole);
            Set(b, from, Mul(now, Quaternion.Conjugate(bind)));
        }

        static Quaternion Frame(Vector3 dir, Vector3 pole)
        {
            var y = Vector3.Normalize(dir);
            var z = Vector3.Normalize(pole - y * Vector3.Dot(pole, y));
            var x = Vector3.Cross(y, z);
            return Quaternion.CreateFromRotationMatrix(new Matrix4x4(x.X, x.Y, x.Z, 0, y.X, y.Y, y.Z, 0, z.X, z.Y, z.Z, 0, 0, 0, 0, 1));
        }

        static void TwoBone(Vector3 hip, Vector3 target, float a, float b, Vector3 pole, out Vector3 knee)
        {
            var d = target - hip;
            float len = Clamp(d.Length(), MathF.Abs(a - b) + .01f, (a + b) * .9995f);
            d = Vector3.Normalize(d);
            float cos = Clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1);
            var side = Vector3.Normalize(pole - d * Vector3.Dot(pole, d));
            knee = hip + d * (a * cos) + side * (a * MathF.Sqrt(1 - cos * cos));
        }

        const float Deg = MathF.PI / 180;
        static Quaternion Mul(Quaternion a, Quaternion b) => a * b; // b first, then a
        static Quaternion AxisX(float a) => Quaternion.CreateFromAxisAngle(Vector3.UnitX, a);
        static Quaternion AxisY(float a) => Quaternion.CreateFromAxisAngle(Vector3.UnitY, a);
        static Quaternion AxisZ(float a) => Quaternion.CreateFromAxisAngle(Vector3.UnitZ, a);
        static float Lerp(float a, float b, float t) => a + (b - a) * t;
        static float Clamp(float x, float a, float b) => x < a ? a : x > b ? b : x;
        static float Smooth(float t) { t = Clamp(t, 0, 1); return t * t * (3 - 2 * t); }
        static float Approach(float from, float to, float rate, float dt) => to + (from - to) * MathF.Exp(-rate * dt);
        static float Hermite(float a, float ma, float b, float mb, float t)
        {
            float t2 = t * t, t3 = t2 * t;
            return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb;
        }
    }
}
