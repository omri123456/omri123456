using System.Collections.Generic;
using UnityEngine;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>Finds the thing the player can use right now. The HUD shows its button only while there is one.</summary>
    public sealed class InteractionSystem : MonoBehaviour
    {
        const float Reach = 1.6f;

        PlayerController player;
        PlayerInputReader input;
        readonly List<PropPlacement> benches = new List<PropPlacement>();
        int target = -1;

        public string Prompt { get; private set; }

        public void Initialise(PlayerController p, PlayerInputReader i, DistrictPlan plan)
        {
            player = p; input = i;
            foreach (var b in plan.Blocks) foreach (var x in b.Props) if (x.Kind == PropKind.Bench) benches.Add(x);
        }

        void Update()
        {
            if (player.Seated)
            {
                Prompt = "Stand up";
                if (input.Current.Interact) player.Stand();
                return;
            }
            target = -1;
            float best = Reach * Reach;
            var at = player.transform.position;
            for (int i = 0; i < benches.Count; i++)
            {
                float d = (benches[i].Position.ToUnity() - at).sqrMagnitude;
                if (d < best) { best = d; target = i; }
            }
            Prompt = target >= 0 ? "Sit" : null;
            if (target < 0 || !input.Current.Interact) return;
            var bench = benches[target];
            // benches face local -Z and the seat centre is just behind the origin
            var q = Quaternion.Euler(0, bench.Yaw + 180, 0);
            player.Sit(bench.Position.ToUnity() - q * Vector3.forward * .02f, bench.Yaw + 180);
        }
    }
}
