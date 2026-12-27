# Architecture

## Two halves

| Assembly | Depends on | Holds |
|---|---|---|
| `UrbanLife.Simulation` | nothing (`noEngineReferences`) | City plan and geometry, character animation, player motor, camera rig, traffic signals, pedestrian crowd, quality table |
| `UrbanLife.Runtime` | Simulation, Unity, URP, Input System, Cinemachine, uGUI | Everything that touches the engine |
| `UrbanLife.Editor` | both | Import rules, project setup, builds |
| `UrbanLife.Tests.EditMode` | Simulation | 23 tests, also run by `dotnet test` |
| `UrbanLife.Tests.PlayMode` | both | Plays the City scene through the touch input path |

Rules live in the simulation so they can be tested in seconds without an editor. Coordinates are Unity's (left-handed, +Y up, metres), so `NumericsBridge` only copies numbers.

## Startup

`Bootstrap` scene → `BootstrapLoader` → `City` scene → `Game.Awake`, the only place that creates systems and connects them. There are no singletons and no lookups by name at run time.

Frame order: `PlayerInputReader` (-90) → `PlayerController` (-50) → everything else → `CameraDirector` in `LateUpdate`, which updates the Cinemachine brain itself so the view is never a frame late.

## Systems

- **World.** `DistrictPlan(seed)` decides roads, blocks, buildings, props and parked cars. `ChunkStreamer` generates block geometry on worker threads and uploads it over several frames, with LOD groups for buildings and distance culling for small props. The city has no mesh files, so download size does not grow with it.
- **Characters.** `HumanoidAnimator` computes poses: gait, foot planting, crouch, air, sitting and looking. Its output is a turn away from the bind pose in character space, so bone axes in the FBX do not matter. `CharacterView` applies it.
- **Camera.** `CameraRig` is a pure class: angles, shoulder, zoom, collision and the first/third-person blend. `CameraDirector` gives it physics queries and passes the result to a Cinemachine camera. Vehicle cameras can later be added as further Cinemachine shots.
- **Input.** `PlayerInputReader` merges touch, keyboard, mouse and gamepad into one `InputFrame`. Gameplay never reads a device.
- **Signals.** `TrafficSignals` is a function of time. Lamps, pedestrians and future traffic read the same clock.
- **Pedestrians.** `PedestrianCrowd` moves everyone in one loop on `SidewalkGraph` and moves unseen people closer instead of spawning. `CrowdView` is a fixed pool that animates distant people less often.
- **Quality.** `QualitySpec.For(tier)` is one table. Setup writes it into four URP assets and quality levels. `QualityService` picks one from the device and steps down if frames stay slow.
- **Data.** `GameConfig` (ScriptableObject) holds asset references and tuning. `SettingsStore` saves player preferences as JSON.

## Browser preview (`Tools/Web`)

- `Engine` wraps the simulation for WebAssembly and adds a small collision world (`WebWorld`). It writes one float buffer per frame.
- `Export`, `export_models.py`, `export_textures.py` and `pack.py` turn the city and art into compact files.
- `site` holds the page: `main.js` (frame loop, quality), `world.js` (scene), `input.js` (touch, mouse, keys), `assets.js` (loading).

Collision sizes in `WebWorld` repeat those in `ChunkStreamer`; change both together.

## Art pipeline

`Tools/ArtPipeline` creates all art with Python and Blender's `bpy` module: characters, vehicles, textures, icons and footsteps. Import settings follow from file names (`ArtImport`), and materials are built by `MaterialFactory`.
`render_preview.py` renders the generated city in Blender for review. Those pictures are not Unity screenshots.
