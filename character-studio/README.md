# Merit Boy character studio

## Open the preview

From the character-studio directory, run the following command and open [the local viewer](http://127.0.0.1:4187/).

```sh
python3 -m http.server 4187 --bind 127.0.0.1 --directory preview
```

Drag horizontally to turn the character. Tap or click for a peace sign. With the canvas focused, the arrow keys rotate and Enter or Space triggers the gesture. Idle plays automatically. A scratch occurs after a random 20–45 seconds of idle time. The viewer, Three.js, loader, model and textures are local. Press Ctrl-C in the server terminal to stop it.

## Edit the character

Open **Merit Boy.blend** in Blender 4.3.2 or later. The native scene has packed artwork textures, a portrait camera, studio lighting and a 53-joint armature. The Outliner collections group the ivory tee, jeans, cream sneakers, curls, face, and skin. Hide or replace an outfit or hair collection independently. Replacement geometry can reuse the corresponding deform groups on **Merit Boy | Rig**.

Select the rig and use the Action Editor to choose **Idle**, **IdleScratch** or **ClickPeace**. The scene uses 24 fps. The action endpoints are frames 1–73, 1–61 and 1–49 respectively. Each digit has three joints. Two forearm roll bones per side distribute wrist rotation. The eyes, brows and mouth keep their expression while the head moves.

The higher-density Blender scene retains the full surface detail. The GLB in **preview/merit-boy.glb** uses a simplified mesh with embedded textures. The character combines volumetric sculpting and artwork-registered surface paint. The face, curls, folded fabric, pinnae, digits, collar, shoe forms and laces have depth.

## Rebuild

Use Python 3.12 with the packages in **source/requirements.txt** and the original reference archive. Run these commands from the character-studio directory. Supply the path to your Blender executable if it is outside the shell search path.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r source/requirements.txt
.venv/bin/python source/rebuild.py ~/Downloads/Merit-Boy-v3.zip --blender /path/to/blender --checks
```

The build writes the editable scene, GLB, transparent PNGs in **artwork/** and silent H.264 previews in **motion/**. The optional checks also write clay, material, deformation and pose renders to **verification/**. The supplied Blender scene provided camera directions and scale. The source scripts reconstruct the surfaces from the original reference images.

The standalone viewer bundles Three.js r180 under the MIT license in **preview/vendor/LICENSE**.
