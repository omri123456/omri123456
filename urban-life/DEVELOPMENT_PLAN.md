# Development plan

Each phase ends playable, tested and measured on a phone before the next one starts.

| Phase | Contents | Done when |
|---|---|---|
| **1. On foot** (current) | District, player, both perspectives, touch HUD, pedestrians, quality presets | Runs on an Android phone at the preset's target frame rate; PlayMode tests pass |
| 2. Vehicles and traffic | Enter and leave cars, handling, camera shots, traffic on lanes obeying signals, damage | A car can be driven around the district among traffic for ten minutes without a stuck vehicle |
| 3. City life | Pedestrian reactions, interiors, day and night, weather, city audio | A full day passes with no visual or logic breaks |
| 4. Police and combat | Wanted level, pursuit, melee, weapons, cover | A pursuit can start, escalate and end by escape or arrest |
| 5. World growth | More districts, map, phone, saving the world state | Crossing districts causes no visible loading |
| 6. Optimisation and release | Device matrix, memory, battery, store builds | 30 fps on low, 60 fps on high-end devices, signed builds for both stores |

## Performance budget (phase 1, Medium preset, 30 fps)

These are targets. Nothing has been measured on a device.

| Item | Budget |
|---|---|
| CPU main thread | 20 ms |
| Triangles in view | 400 k |
| Draw calls after SRP batching | 350 |
| Texture memory | 350 MB |

## Risks

- The Unity layer has only been type-checked. Expect a round of fixes on first open.
- Chunk upload includes cooking the street collider on the main thread. If it causes hitches, bake colliders in a job with `Physics.BakeMesh`.
- Characters are 29 k triangles at LOD0. The crowd may need to start at LOD1 on low-end phones.
