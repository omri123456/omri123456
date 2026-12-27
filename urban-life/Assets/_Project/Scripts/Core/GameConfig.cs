using UnityEngine;
using UrbanLife.Simulation;

namespace UrbanLife
{
    /// <summary>Tuning and asset references for the whole game. Created and filled by Urban Life > Set Up Project.</summary>
    [CreateAssetMenu(menuName = "Urban Life/Game Config")]
    public sealed class GameConfig : ScriptableObject
    {
        [Header("World")]
        public int DistrictSeed = 7;
        [Tooltip("One material per UrbanLife.Simulation.Surface, in enum order")]
        public Material[] Surfaces = new Material[(int)Surface.Count];
        public Material SignalRedOff, SignalAmberOff, SignalGreenOff, SignalWalkOff, SignalStopOff;
        [Tooltip("Sedan, SUV, pickup: the order of ParkedCar.Model")]
        public GameObject[] Cars;
        public Material[] CarPaints;

        [Header("People")]
        public GameObject PlayerModel;
        public GameObject[] PedestrianModels;

        public AudioClip[] Footsteps;

        [Header("Tuning")]
        public MotorSettings Motor = new MotorSettings();
        public CameraSettings Camera = new CameraSettings();

        [Header("Interface")]
        public Sprite IconJump, IconSprint, IconCrouch, IconInteract, IconPerspective, IconShoulder, IconSettings, Disc, Ring;
    }
}
