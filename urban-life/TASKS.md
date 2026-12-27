# Tasks

## Phase 1

### Written and tested without Unity
- [x] District plan and geometry: 9 playable blocks and a backdrop ring, 124 buildings in 5 styles, 749 props, 137 parked cars
- [x] Procedural animation: planted feet slide under 0.1 m/s
- [x] Player motor, camera rig, signals, pedestrian crowd, quality table and frame governor
- [x] 8 characters and 3 vehicles, each with 3 LODs; 90 texture files

### Browser preview, tested in headless Chromium
- [x] Walk, sprint, jump, crouch, walls, first and third person, sitting, touch stick and look
- [ ] Measure frame rate on real phones and computers (only software rendering was available for tests)

### Written, type-checked only, never run in Unity
- [ ] Project setup command: URP assets, quality levels, materials, prefabs, scenes
- [ ] Block streaming, signal lamps, reflections
- [ ] Player controller, character view, footsteps, sitting on benches
- [ ] Camera through Cinemachine
- [ ] Touch HUD, settings, button layout, left-handed mode
- [ ] Pedestrian view
- [ ] Android and iOS build commands

### Next
- [ ] Open in Unity 6.3, fix what the first compile and import report, run setup
- [ ] Run EditMode and PlayMode tests
- [ ] Compare lighting with the Blender previews and tune
- [ ] Build an APK, profile on a real phone, record frame times here
- [ ] iOS build on a Mac with Xcode

### Known gaps
- [ ] No occlusion culling: geometry is generated at run time, so baked occlusion does not apply. Test GPU occlusion culling in Unity 6 on target phones.
- [ ] No ambient occlusion pass on Ultra
- [ ] In first person the player's shadow has no head
- [ ] Socks clip slightly through the shoes of Ped_A and Ped_D
- [ ] Interface is English only
- [ ] No main menu; the game starts in the city
- [ ] Addressables, Animation Rigging and AI Navigation are not installed because nothing uses them yet. Traffic and new districts will need Addressables first.

## Later phases
See [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md). None of phases 2 to 6 has been started.
