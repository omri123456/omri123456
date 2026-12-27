# Urban Life

An open-world city sandbox for Android and iOS, built with Unity 6, C# and URP.

**Status:** the code and art of the first milestone are written: one district, on-foot player, first and third person, touch HUD, pedestrians. The engine-free half is tested. **The Unity half has not been opened in Unity yet**, because the machine it was written on has no Unity editor. See [TASKS.md](TASKS.md).

## Install

1. Unity Hub, then **Unity 6.3 LTS** (6000.3, any patch). The project names 6000.3.0f1; accept the Hub's offer to use a newer 6000.3 patch.
2. For Android, add these modules in the Hub: *Android Build Support*, with *OpenJDK* and *Android SDK & NDK Tools*.
3. For iOS, add *iOS Build Support*. Building and signing the app also needs a Mac with Xcode and an Apple developer account.

## First run

1. Open the `urban-life` folder in the Hub. The first import takes several minutes.
2. If Unity asks to enable the new Input System, choose **Yes**.
3. Run **Urban Life > Set Up Project**. It creates the URP assets, quality levels, materials, car prefabs, game config and scenes.
4. Press Play in the `City` scene.
5. Run the tests in **Window > General > Test Runner** (EditMode and PlayMode).

From a terminal:

```
Unity -batchmode -quit -projectPath urban-life -executeMethod UrbanLife.EditorTools.ProjectSetup.Run
Unity -batchmode -quit -projectPath urban-life -buildTarget Android -executeMethod UrbanLife.EditorTools.Builds.Android
```

Commit the `.meta` files and generated assets that Unity creates on first import.

## Controls

| Action | Touch | Keyboard and mouse | Gamepad |
|---|---|---|---|
| Move | Left side of the screen | WASD | Left stick |
| Look | Drag anywhere else | Drag, or Tab to capture the mouse | Right stick |
| Zoom | Pinch | Wheel | |
| Sprint | Button (stays on) | Shift | Press left stick |
| Jump | Button | Space | South |
| Crouch | Button | C | East |
| Sit / stand up | Button, near a bench | E | West |
| First / third person | Eye button | V | Select |
| Switch shoulder | Button, third person | Q | D-pad left |

Settings hold look sensitivity, button opacity, left-handed layout, inverted look, graphics preset, frame-rate display and moving the buttons.

## Browser preview

A first playable version runs in a browser. It uses the same C# simulation, compiled to WebAssembly, and the same art, drawn with three.js. It is a preview; the phone app is still the Unity project.

```
npm pack three@0.180.0 && tar xzf three-0.180.0.tgz          # gives package/build
UL_BLEND_DIR=<blends> python Tools/ArtPipeline/build_vehicles.py ...   # and build_characters.py, once
Tools/Web/build.sh <output> package/build <blends>           # needs: dotnet workload install wasm-tools
python Tools/Web/serve.py <output>                           # http://127.0.0.1:8123
```

## Without Unity

```
cd Tools/DotNet/Tests && dotnet test               # city, animation, motor, camera, signals, crowd
cd Tools/DotNet/UnityCheck && dotnet build         # type-checks the Unity code against reference assemblies
```
