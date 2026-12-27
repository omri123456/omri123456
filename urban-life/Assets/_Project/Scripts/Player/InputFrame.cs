using UnityEngine;

namespace UrbanLife
{
    /// <summary>What the player asked for this frame, whatever the device.</summary>
    public struct InputFrame
    {
        public Vector2 Move;    // -1..1
        public Vector2 Look;    // degrees
        public float Zoom;
        public bool Sprint, Jump, Crouch, Interact, Perspective, Shoulder;
    }
}
