using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace UrbanLife.Tests
{
    /// <summary>Plays the real City scene through the same input path the touch controls use.</summary>
    public class CityTests
    {
        Game game;
        PlayerInputReader input;

        [UnitySetUp]
        public IEnumerator Load()
        {
            yield return SceneManager.LoadSceneAsync("City");
            game = Object.FindFirstObjectByType<Game>();
            Assert.IsNotNull(game, "Run Urban Life > Set Up Project first");
            input = game.GetComponent<PlayerInputReader>();
            yield return new WaitForSeconds(1);
        }

        [UnityTest]
        public IEnumerator PlayerWalksOnTheGround()
        {
            var from = game.Player.transform.position;
            input.SetTouchMove(Vector2.up);
            yield return new WaitForSeconds(2);
            input.SetTouchMove(Vector2.zero);
            var to = game.Player.transform.position;
            Assert.Greater(Vector3.Distance(from, to), 3);
            Assert.That(to.y, Is.InRange(-.1f, .4f));
        }

        [UnityTest]
        public IEnumerator PlayerJumpsAndLands()
        {
            float ground = game.Player.transform.position.y, top = ground;
            input.PressJump();
            for (float t = 0; t < 1.5f; t += Time.deltaTime) { top = Mathf.Max(top, game.Player.transform.position.y); yield return null; }
            Assert.That(top - ground, Is.InRange(.8f, 1.3f));
            Assert.AreEqual(ground, game.Player.transform.position.y, .05f);
        }

        [UnityTest]
        public IEnumerator PerspectiveSwitchesBothWays()
        {
            var player = game.Player;
            float Distance() => Vector3.Distance(Camera.main.transform.position, player.Body.Eyes);
            Assert.Greater(Distance(), 1);
            input.PressPerspective();
            yield return new WaitForSeconds(1);
            Assert.IsTrue(player.View.FirstPerson);
            Assert.Less(Distance(), .15f);
            input.PressPerspective();
            yield return new WaitForSeconds(1);
            Assert.Greater(Distance(), 1);
        }
    }
}
