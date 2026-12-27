using System;
using System.Collections.Generic;
using System.Numerics;
using NUnit.Framework;
using UrbanLife.Simulation;

namespace UrbanLife.Tests
{
    public class GameplayTests
    {
        const float Dt = 1 / 60f;

        [Test]
        public void Motor_reaches_each_speed()
        {
            var m = new PlayerMotor(new MotorSettings());
            void Run(MotorInput i, float seconds) { for (float t = 0; t < seconds; t += Dt) m.Step(i, Dt); }
            var input = new MotorInput { Move = new Vector3(0, 0, .5f), Grounded = true, FaceMovement = true };
            Run(input, 1); Assert.That(m.Velocity.Length(), Is.EqualTo(1.6f * .5f / .55f).Within(.05f));
            input.Move = Vector3.UnitX; Run(input, 1); Assert.That(m.Velocity.Length(), Is.EqualTo(3.7f).Within(.01f)); Assert.That(m.Yaw, Is.EqualTo(90).Within(1));
            input.Sprint = true; Run(input, 1); Assert.That(m.Velocity.Length(), Is.EqualTo(6.3f).Within(.01f));
            input.Move = Vector3.Zero; Run(input, .6f); Assert.That(m.Velocity.Length(), Is.EqualTo(0));
        }

        [Test]
        public void Jump_reaches_its_height_once_per_press()
        {
            var m = new PlayerMotor(new MotorSettings());
            float y = 0, top = 0; int landings = 0;
            for (int i = 0; i < 240; i++)
            {
                bool grounded = y <= 0;
                m.Step(new MotorInput { Grounded = grounded, JumpPressed = i == 10, FaceMovement = true }, Dt);
                float before = y;
                y = MathF.Max(0, y + m.Vertical * Dt);
                if (before > 0 && y == 0) landings++;
                top = MathF.Max(top, y);
            }
            Assert.That(top, Is.EqualTo(1.05f).Within(.1f));
            Assert.That(landings, Is.EqualTo(1));
        }

        [Test]
        public void Sprint_runs_out_and_recovers()
        {
            var m = new PlayerMotor(new MotorSettings());
            var run = new MotorInput { Move = Vector3.UnitZ, Sprint = true, Grounded = true, FaceMovement = true };
            for (int i = 0; i < 60 * 14 + 30; i++) m.Step(run, Dt);
            Assert.That(m.Sprinting, Is.False);
            run.Sprint = false;
            for (int i = 0; i < 60 * 6; i++) m.Step(run, Dt);
            Assert.That(m.Stamina, Is.GreaterThan(.9f));
        }

        [Test]
        public void Camera_stays_in_front_of_walls_and_blends_to_the_eyes()
        {
            var rig = new CameraRig(new CameraSettings());
            var feet = Vector3.Zero; var head = new Vector3(0, 1.7f, .08f);
            float wall = -1.2f; // a wall behind the player
            float Clear(Vector3 from, Vector3 dir, float length) => dir.Z < -.01f ? MathF.Min(length, (wall - from.Z) / dir.Z) : length;
            Vector3 p = default;
            for (int i = 0; i < 120; i++) { rig.Update(feet, 1, head, 0, Clear, Dt, out p, out _); Assert.That(p.Z, Is.GreaterThanOrEqualTo(wall - .001f)); }
            Assert.That(p.X, Is.GreaterThan(.3f), "right shoulder");
            rig.SwitchShoulder();
            for (int i = 0; i < 120; i++) rig.Update(feet, 1, head, 0, Clear, Dt, out p, out _);
            Assert.That(p.X, Is.LessThan(-.3f), "left shoulder");
            rig.SwitchPerspective();
            var last = p; float jump = 0;
            for (int i = 0; i < 60; i++) { rig.Update(feet, 1, head, 0, Clear, Dt, out p, out _); jump = MathF.Max(jump, Vector3.Distance(p, last)); last = p; }
            Assert.That(Vector3.Distance(p, head), Is.LessThan(.02f));
            Assert.That(jump, Is.LessThan(.2f), "the switch must not cut");
            Assert.That(rig.HideHead, Is.True);
        }

        [Test]
        public void Signals_never_give_both_roads_green()
        {
            for (int x = 0; x < 16; x++)
                for (double t = 0; t < 200; t += .25)
                {
                    var ns = TrafficSignals.For(x, true, t); var ew = TrafficSignals.For(x, false, t);
                    Assert.That(ns == Light.Red || ew == Light.Red, $"{x} at {t}: {ns} and {ew}");
                    if (TrafficSignals.Walk(x, true, t)) for (int s = 0; s < 11; s++) Assert.That(TrafficSignals.For(x, false, t + s), Is.EqualTo(Light.Red), "walkers need time to finish");
                }
        }

        [Test]
        public void Every_pavement_is_reachable()
        {
            var g = new SidewalkGraph(new DistrictPlan());
            var seen = new HashSet<int> { 0 }; var queue = new Queue<int>(seen);
            while (queue.Count > 0) foreach (var e in g.Edges[queue.Dequeue()]) if (seen.Add(e.To)) queue.Enqueue(e.To);
            Assert.That(seen.Count, Is.EqualTo(g.Nodes.Count));
        }

        [Test]
        public void Ten_minutes_of_pedestrians()
        {
            var plan = new DistrictPlan(); var g = new SidewalkGraph(plan);
            var crowd = new PedestrianCrowd(g, 40, 7, 3);
            var start = new Vector3[40]; var travelled = new float[40]; var before = new Vector3[40];
            for (int i = 0; i < 40; i++) before[i] = start[i] = crowd.People[i].Position;
            int overlaps = 0, samples = 0;
            var player = new Vector3(0, 0, 0);
            for (int f = 0; f < 60 * 600 / 2; f++)
            {
                double t = f / 30.0;
                crowd.Update(t, 1 / 30f, player, Vector3.Zero);
                for (int i = 0; i < 40; i++)
                {
                    ref var p = ref crowd.People[i];
                    float moved = Vector3.Distance(p.Position, before[i]);
                    Assert.That(moved, Is.LessThan(.6f), "teleported");
                    travelled[i] += moved; before[i] = p.Position;
                    if (f % 30 != 0) continue;
                    bool onRoad = true;
                    foreach (var b in plan.Blocks)
                    {
                        if (b.Zone == Zone.Backdrop) continue;
                        if (b.Kerb.Contains(p.Position.X, p.Position.Z)) onRoad = false;
                        foreach (var h in b.Buildings) Assert.That(h.Footprint.Contains(p.Position.X, p.Position.Z, -.05f), Is.False, "walked into a building");
                    }
                    var ring = plan.Playable.Inset(DistrictPlan.SidewalkWidth);
                    if (!ring.Contains(p.Position.X, p.Position.Z)) onRoad = false;
                    if (onRoad) Assert.That(p.State, Is.EqualTo(PedState.Crossing).Or.EqualTo(PedState.Waiting).Or.EqualTo(PedState.Walking));
                    if (onRoad && p.State != PedState.Crossing) Assert.That(DistanceToKerb(plan, p.Position), Is.LessThan(1.2f), $"{p.State} in the road at {p.Position}");
                    for (int j = 0; j < i; j++) { samples++; if (Vector3.Distance(p.Position, crowd.People[j].Position) < .35f) overlaps++; }
                }
            }
            for (int i = 0; i < 40; i++) Assert.That(travelled[i], Is.GreaterThan(150), $"person {i} is stuck at {before[i]} ({crowd.People[i].State})");
            Assert.That(overlaps, Is.LessThan(samples / 2000), "people walk through each other");
        }

        static float DistanceToKerb(DistrictPlan plan, Vector3 p)
        {
            float best = 99;
            foreach (var b in plan.Blocks)
            {
                if (b.Zone == Zone.Backdrop) continue;
                float dx = MathF.Max(MathF.Max(b.Kerb.X0 - p.X, 0), p.X - b.Kerb.X1), dz = MathF.Max(MathF.Max(b.Kerb.Z0 - p.Z, 0), p.Z - b.Kerb.Z1);
                best = MathF.Min(best, MathF.Sqrt(dx * dx + dz * dz));
            }
            var r = plan.Playable.Inset(DistrictPlan.SidewalkWidth);
            return MathF.Min(best, MathF.Min(MathF.Min(p.X - r.X0, r.X1 - p.X), MathF.Min(p.Z - r.Z0, r.Z1 - p.Z)));
        }

        [Test]
        public void Governor_steps_down_only_when_slow_for_a_while()
        {
            var g = new FrameGovernor(); bool down = false;
            for (int i = 0; i < 600; i++) down |= g.ShouldStepDown(1 / 58f, 60);
            Assert.That(down, Is.False);
            for (int i = 0; i < 400; i++) down |= g.ShouldStepDown(1 / 35f, 60);
            Assert.That(down, Is.True);
        }
    }
}
