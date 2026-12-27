using System;

namespace UrbanLife.Simulation
{
    public enum Light { Red, Amber, Green }

    /// <summary>Fixed-time signals, offset from one crossing to the next. Pure function of time, so nothing needs syncing.</summary>
    public static class TrafficSignals
    {
        public const float Green = 20, Amber = 3.5f, AllRed = 1.5f, Half = Green + Amber + AllRed, Cycle = 2 * Half, WalkClearance = 11;

        static float Local(int intersection, double time, bool northSouth)
        {
            double t = time + intersection * 7.3 + (northSouth ? 0 : Half);
            return (float)(t - Math.Floor(t / Cycle) * Cycle);
        }

        public static Light For(int intersection, bool northSouth, double time)
        {
            float t = Local(intersection, time, northSouth);
            return t < Green ? Light.Green : t < Green + Amber ? Light.Amber : Light.Red;
        }

        /// <summary>People walking north-south move with north-south traffic, while there is still time to get across.</summary>
        public static bool Walk(int intersection, bool walkingNorthSouth, double time) =>
            Local(intersection, time, walkingNorthSouth) < Green - WalkClearance + 2;
    }
}
