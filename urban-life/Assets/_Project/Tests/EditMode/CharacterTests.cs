using System;
using System.Numerics;
using NUnit.Framework;
using UrbanLife.Simulation;

namespace UrbanLife.Tests
{
    public class CharacterTests
    {
        /// <summary>The bind pose the art pipeline wrote for the player, rounded.</summary>
        public static Skeleton Rig()
        {
            var s = new Skeleton();
            void B(Bone b, float hx, float hy, float hz, float tx, float ty, float tz) { s.Head[(int)b] = new Vector3(hx, hy, hz); s.Tail[(int)b] = new Vector3(tx, ty, tz); }
            B(Bone.Hips, 0, .98f, -.03f, 0, 1.13f, 0); B(Bone.Spine, 0, 1.13f, 0, 0, 1.3f, -.02f); B(Bone.Chest, 0, 1.3f, -.02f, 0, 1.54f, -.04f);
            B(Bone.Neck, 0, 1.54f, -.04f, 0, 1.63f, 0); B(Bone.Head, 0, 1.63f, 0, 0, 1.83f, 0);
            foreach (float d in new[] { -1f, 1f })
            {
                int o = d < 0 ? 0 : (int)Bone.ClavicleR - (int)Bone.ClavicleL;
                B(Bone.ClavicleL + o, d * .03f, 1.47f, 0, d * .18f, 1.47f, -.03f); B(Bone.UpperArmL + o, d * .18f, 1.47f, -.03f, d * .37f, 1.27f, -.03f);
                B(Bone.LowerArmL + o, d * .37f, 1.27f, -.03f, d * .55f, 1.1f, .05f); B(Bone.HandL + o, d * .55f, 1.1f, .05f, d * .62f, 1.04f, .09f);
                B(Bone.Fingers1L + o, d * .62f, 1.04f, .09f, d * .65f, 1, .1f); B(Bone.Fingers2L + o, d * .65f, 1, .1f, d * .68f, .97f, .11f); B(Bone.ThumbL + o, d * .57f, 1.07f, .08f, d * .6f, 1.02f, .15f);
                B(Bone.UpperLegL + o, d * .1f, .93f, 0, d * .13f, .5f, .02f); B(Bone.LowerLegL + o, d * .13f, .5f, .02f, d * .15f, .09f, -.03f);
                B(Bone.FootL + o, d * .15f, .09f, -.03f, d * .17f, .03f, .1f); B(Bone.ToesL + o, d * .17f, .03f, .1f, d * .18f, .02f, .17f);
            }
            return s;
        }

        static LocomotionInput Move(float x, float z) => new LocomotionInput { LocalVelocity = new Vector3(x, 0, z), Grounded = true };

        [TestCase(0, 1.2f)] [TestCase(0, 1.6f)] [TestCase(0, 3.7f)] [TestCase(0, 6.3f)] [TestCase(1.5f, 0)] [TestCase(0, -1.5f)] [TestCase(-2f, 2f)]
        public void Planted_feet_do_not_slide(float x, float z)
        {
            var rig = Rig();
            var a = new HumanoidAnimator(rig);
            var input = Move(x, z);
            const float dt = 1 / 60f;
            var world = Vector3.Zero;
            for (int i = 0; i < 120; i++) { a.Update(input, dt); world += input.LocalVelocity * dt; }
            var last = new Vector3?[2];
            float worst = 0; int planted = 0;
            for (int i = 0; i < 240; i++)
            {
                a.Update(input, dt); world += input.LocalVelocity * dt;
                for (int f = 0; f < 2; f++)
                {
                    // the sole under the ball of the foot, through the posed skeleton: this also catches a leg too short to reach
                    var sole = rig.Head[(int)(f == 0 ? Bone.ToesL : Bone.ToesR)]; sole.Y = 0;
                    var toe = a.Pose.Transform(rig, f == 0 ? Bone.FootL : Bone.FootR, sole) + world;
                    bool rolling = a.Pose.Delta[(int)(f == 0 ? Bone.FootL : Bone.FootR)].X < -.002f; // on the heel: the toe still travels
                    if (a.Planted[f] && !rolling)
                    {
                        planted++;
                        if (last[f].HasValue) worst = MathF.Max(worst, new Vector2(toe.X - last[f].Value.X, toe.Z - last[f].Value.Z).Length() / dt);
                        last[f] = toe;
                    }
                    else last[f] = null;
                }
            }
            Assert.That(planted, Is.GreaterThan(60));
            Assert.That(worst, Is.LessThan(.1f), "metres per second of slip while planted");
        }

        [Test]
        public void Bones_keep_their_length_and_feet_stay_above_ground()
        {
            var s = Rig();
            var a = new HumanoidAnimator(s);
            foreach (var input in new[] { Move(0, 0), Move(0, 1.5f), Move(0, 6.3f), new LocomotionInput { Grounded = true, Crouch = 1 }, new LocomotionInput { Grounded = true, Sit = 1 }, new LocomotionInput { Grounded = false, VerticalSpeed = 3 } })
                for (int i = 0; i < 180; i++)
                {
                    a.Update(input, 1 / 60f);
                    for (int b = 1; b < Skeleton.Count; b++)
                    {
                        int p = Skeleton.Parent[b];
                        float bind = Vector3.Distance(s.Head[b], s.Head[p]), now = Vector3.Distance(a.Pose.Position[b], a.Pose.Position[p]);
                        Assert.That(now, Is.EqualTo(bind).Within(.012f), $"{(Bone)b} came off {(Bone)p}");
                    }
                    if (input.Grounded) Assert.That(a.Pose.Position[(int)Bone.ToesL].Y, Is.GreaterThan(0));
                    Assert.That(a.Pose.Position[(int)Bone.Head].Y, Is.InRange(.9f, 1.9f));
                }
        }

        [Test]
        public void Footsteps_match_cadence()
        {
            var a = new HumanoidAnimator(Rig());
            int steps = 0;
            a.Footstep += (_, __) => steps++;
            for (int i = 0; i < 600; i++) a.Update(Move(0, 1.5f), 1 / 60f);
            Assert.That(steps, Is.InRange(17, 24)); // about two a second
        }
    }
}
