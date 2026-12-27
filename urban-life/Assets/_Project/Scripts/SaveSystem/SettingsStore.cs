using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace UrbanLife
{
    [Serializable]
    public sealed class ButtonPlacement { public string Id; public Vector2 Offset; public float Scale = 1; }

    /// <summary>Player preferences. Saved as JSON; anything unreadable falls back to defaults.</summary>
    [Serializable]
    public sealed class PlayerSettingsData
    {
        public int Version = 1;
        public float LookSensitivity = 1, ControlOpacity = .75f;
        public bool InvertLook, LeftHanded, ShowPerformance;
        public int Quality = -1;    // -1 picks from the device
        public List<ButtonPlacement> Buttons = new List<ButtonPlacement>();

        public ButtonPlacement Placement(string id)
        {
            var p = Buttons.Find(b => b.Id == id);
            if (p == null) Buttons.Add(p = new ButtonPlacement { Id = id });
            return p;
        }
    }

    public static class SettingsStore
    {
        static string FilePath => Path.Combine(Application.persistentDataPath, "settings.json");

        public static PlayerSettingsData Load()
        {
            try
            {
                if (File.Exists(FilePath))
                {
                    var d = JsonUtility.FromJson<PlayerSettingsData>(File.ReadAllText(FilePath));
                    if (d != null && d.Version == 1)
                    {
                        d.LookSensitivity = Mathf.Clamp(d.LookSensitivity, .2f, 3);
                        d.ControlOpacity = Mathf.Clamp(d.ControlOpacity, .2f, 1);
                        return d;
                    }
                }
            }
            catch (Exception e) { Log.Warn("Settings", $"Using defaults: {e.Message}"); }
            return new PlayerSettingsData();
        }

        public static void Save(PlayerSettingsData d)
        {
            try
            {
                // write beside the file and swap, so a crash cannot leave half a file
                string temp = FilePath + ".tmp";
                File.WriteAllText(temp, JsonUtility.ToJson(d));
                if (File.Exists(FilePath)) File.Delete(FilePath);
                File.Move(temp, FilePath);
            }
            catch (Exception e) { Log.Warn("Settings", $"Could not save: {e.Message}"); }
        }
    }
}
