using System;
using UnityEngine;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>Composition root of the City scene: creates each system and hands it what it depends on.</summary>
    [DefaultExecutionOrder(-100)]
    public sealed class Game : MonoBehaviour
    {
        [SerializeField] GameConfig config;
        [SerializeField] Camera mainCamera;

        public DistrictPlan Plan { get; private set; }
        public PlayerController Player { get; private set; }
        public event Action Ready;

        QualityService quality;
        bool ready;

        void Awake()
        {
            if (config == null || mainCamera == null)
            {
                Log.Error("Game", "Scene is not set up. Run Urban Life > Set Up Project.", this);
                enabled = false;
                return;
            }
            Application.runInBackground = false;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;

            var settings = SettingsStore.Load();
            quality = gameObject.AddComponent<QualityService>();
            quality.Initialise(settings);

            Plan = new DistrictPlan(config.DistrictSeed);
            var world = new GameObject("World").AddComponent<ChunkStreamer>();
            world.Initialise(config, Plan, quality);

            var input = gameObject.AddComponent<PlayerInputReader>();
            input.Initialise(settings);

            // the pavement in front of the central block
            var block = Plan.Blocks.Find(b => b.Column == 1 && b.Row == 1);
            var spawn = new Vector3(block.Kerb.X0 + 14, DistrictPlan.KerbHeight + .02f, block.Kerb.Z0 + 2.6f);
            Player = new GameObject("Player").AddComponent<PlayerController>();
            Player.Initialise(config, input, spawn, 90);

            var rig = new GameObject("CameraRig").AddComponent<CameraDirector>();
            rig.Initialise(config, input, Player, mainCamera, settings);
            Player.View = rig;

            new GameObject("Atmosphere").AddComponent<Atmosphere>().Initialise(Player.transform, mainCamera, quality);
            Player.gameObject.AddComponent<FootstepAudio>().Initialise(Player, config.Footsteps);

            var interactions = gameObject.AddComponent<InteractionSystem>();
            interactions.Initialise(Player, input, Plan);

            var crowd = new GameObject("Pedestrians").AddComponent<CrowdView>();
            crowd.Initialise(config, Plan, Player, mainCamera, quality);

            var hud = new GameObject("HUD").AddComponent<Hud>();
            hud.Initialise(config, input, Player, rig, interactions, settings, quality);

            world.Focus = Player.transform;
            world.LoadAround(spawn); // the ground must exist before the first physics step
        }

        void Update()
        {
            if (ready) return;
            ready = true;
            Ready?.Invoke();
        }
    }
}
