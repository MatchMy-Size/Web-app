# MatchMySize garment collection

Open **MatchMySize.blend** in Blender 5.3.1 to edit the twelve numbered garment collections. Each contains separate panels and trim. The Studio collection holds the camera and lights. The weave normal map is packed into the file.

The **models** folder contains one centred, upright glTF 2.0 binary per design, with embedded materials and textures. The compact exports use KHR_mesh_quantization. The original mesh panels are preserved in the Blender file.

## Category map

| Category key | GLB filename | Design |
| --- | --- | --- |
| tops | tops.glb | Sage cotton crew neck |
| bottoms | bottoms.glb | Straight-leg jeans |
| shorts | shorts.glb | Pleated linen shorts |
| skirts | skirts.glb | Satin skirt |
| dresses | dresses.glb | Gathered rose sundress |
| jumpsuits | jumpsuits.glb | Belted utility jumpsuit |
| activewear | activewear.glb | Zip-up track jacket |
| innerwear | innerwear-women.glb | Scoop bralette |
| innerwear | innerwear-men.glb | Boxer briefs |
| swimwear | swimwear-women.glb | One-piece swimsuit |
| swimwear | swimwear-men.glb | Drawstring swim trunks |
| suits-jackets | suits-jackets.glb | Tailored blazer |

These illustrative meshes show the categories in the existing MatchMySize wardrobe. Rotation happens in the viewer. The files have no skeleton, live cloth simulation or customer measurement data. Keep size recommendations tied to the selected product chart.

## Rebuild from the original geometry

Run these commands in a separate copy of this directory. The first command replaces the Blender file and model exports with the procedural originals, so keep hand edits separately. The last two commands optionally optimise the exports for browsers and validate them. The JavaScript packages are only needed for this offline build step.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P build_wardrobe.py
npm install --no-save --no-package-lock --ignore-scripts @gltf-transform/core@4.2.1 @gltf-transform/extensions@4.2.1 @gltf-transform/functions@4.2.1 gltf-validator@2.0.0-dev.3.10
node prepare-web.mjs
```

For a single GLB, append `-- tops` or another model filename without the extension to the Blender command. This leaves the master Blender file unchanged. The standalone HTML viewer in the delivery package contains its own copy of the collection. Rebuilding the GLBs leaves that snapshot unchanged.

