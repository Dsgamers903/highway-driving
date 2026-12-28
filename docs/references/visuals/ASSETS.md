# Photo-Scanned Assets, PBR Textures & Blender Pipeline — Visuals (Antigravity)

Companion to `./GRAPHICS.md`. Goal: replace placeholder visuals with licensed, realistic assets without
bloating the bundle or breaking the build.

---

## 1. Licensing & honesty rules

- **CC0 preferred** (public domain): Poly Haven, ambientCG, CC0 Sketchfab models.
- **CC-BY allowed** with attribution in `public/assets/CREDITS.md` (author, asset name, source URL,
  license, files used, modifications).
- **No copyrighted game rips** or unclear-license assets. If in doubt, don't use it.
- Every file in `public/assets/` that is third-party must be traceable in `CREDITS.md`.
- If network downloads or Blender are blocked/unavailable, report exact blockers and the missing asset
  list; do not label procedural placeholders as "photo-scanned". Procedural fallbacks are allowed only
  as temporary, clearly reported placeholders.

---

## 2. Where to get assets

| Source | URL | What | License |
|---|---|---|---|
| **Poly Haven** | <https://polyhaven.com> (API: `https://api.polyhaven.com`) | HDRIs, PBR texture sets, scanned props/rocks/trees/buildings | CC0 |
| **ambientCG** | <https://ambientcg.com> | Large PBR material library (asphalt, concrete, rock, ground, wood, metal, roofs) | CC0 |
| **Sketchfab** | <https://sketchfab.com> (filter downloadable + CC0/CC-BY) | Cars, bikes, props, trees, signs, buildings (verify license per model) | CC0 / CC-BY |
| **Blender** | <https://www.blender.org> (local CLI if installed) | Cleanup, decimation, LODs, UVs, baking, GLB export, procedural-to-mesh prep | GPL tool (output assets are yours) |
| **glTF-Transform** | `npx @gltf-transform/cli` | Optimize GLB, Draco/meshopt, texture compression, prune/dedup | MIT |
| **Khronos glTF Sample Assets** | <https://github.com/KhronosGroup/glTF-Sample-Assets> | Format/material test references only | per asset |

Prefer downloading **1K–2K** maps/HDRIs directly (or resize with `sharp`/ImageMagick/Blender) rather
than committing 8K downloads. Keep originals out of the repo.

---

## 3. Asset shopping list for this game

### HDRIs / IBL (Poly Haven, 1K–2K `.hdr`/`.exr`)
- **chill-morning**: crisp coastal golden-hour / low-sun ocean or countryside sky.
- **night-dystopian**: overcast/urban night with city glow (or use HDRI only for reflections and
  author the visible sky dome/fog separately).
- **japanese-spring**: bright soft spring/daylight sky with gentle clouds.
- Keep HDRs reasonably small (1K–2K) or process/convert; PMREM at runtime from equirect texture.

### PBR texture sets (ambientCG / Poly Haven, 1K–2K JPG/PNG/WebP)
- Asphalt: clean road, worn/cracked road, wet/puddle masks (can author puddle roughness/mask from a
  clean set), road marking decals (or geometry/shader markings).
- Concrete: tunnel lining, retaining walls, bridge piers, gantry/brutalist buildings.
- Rock/cliff/gravel/soil/moss/grass ground.
- Bark (sakura + cedar/pine), blossom/leaf alpha card textures (author from real photos or procedural
  card maps).
- Metal: galvanized/painted guardrail, brushed/painted metal, rust variants.
- Wood/stone for torii, stone lanterns, shrine details; roof tiles if buildings.

### Models (GLB, metres, -Z forward, sane origin/pivot, low-poly optimized)
- **Hero**: realistic car (sports coupe/sedan) + sport motorcycle (rider optional but preferred) with
  separate wheel meshes; clear hierarchy for steering/spin/suspension/lean/brake lights.
- **Roadside**: guardrail segment(s), guard cable posts, delineator reflector posts, concrete retaining
  wall modules, drainage gutter/grates, utility pole + wires (or instanced), Japanese road signs
  (speed limit, curve chevrons, stop), streetlights, highway gantry + sign panels, tunnel portal pieces,
  concrete barriers, road cones.
- **Japanese spring**: sakura trees (2–3 variants; branches + blossom cards), cedar/pine trees,
  broadleaf trees/bushes, ferns/grass clumps, rocks, mossy stones, stone lantern, torii, small shrine,
  small roadside structure (bus stop/vending machine optional).
- **Night dystopian**: city building modules/towers with window emissive texture, gantry signage,
  industrial props, elevated highway piers, barriers.
- **Chill morning**: coastal rocks, shrubs, cypress/coastal trees, guardrails, piers.
- Prefer **instancing** for repeated props; author 2–3 LODs or use Three.js LODs for trees/buildings.

---

## 4. Blender CLI pipeline

1. **Check availability**:
   ```powershell
   blender --version
   # or common paths:
   Get-ChildItem "C:\Program Files\Blender Foundation" -ErrorAction SilentlyContinue
   ```
   If found, use headless scripts: `blender --background --python scripts/<name>.py`.
2. **Import/clean** (script per asset type):
   - Import GLB/FBX/OBJ; apply scale; fix orientation to **-Z forward / +Y up** (glTF export handles Y-up);
     origin at ground/pivot (wheels separate).
   - Delete hidden/unused data; join static parts; recalc normals; merge by distance; remove doubles.
   - Decimate (`DECIMATE` modifier) to sensible tri counts; keep silhouette; generate LODs.
   - UV unwrap/verify; pack textures; bake normals/AO if needed; ensure material names clear.
3. **Export GLB**:
   ```python
   bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True,
                             export_materials='EXPORT', export_yup=True)
   ```
   Keep textures embedded or external consistently; compress afterward.
4. **Optimize** with glTF-Transform (outside Blender):
   ```powershell
   npx @gltf-transform/cli optimize in.glb out.glb --compress draco --texture-compress webp
   # or meshopt / separate texture resize:
   npx @gltf-transform/cli resize --width 1024 --height 1024 ...
   ```
   - Draco/meshopt for geometry; WebP or KTX2 for textures. Three.js loaders: `GLTFLoader` +
     `DRACOLoader` (decoder files from `three/examples/jsm/libs/draco/`) and/or `KTX2Loader` +
     `MeshoptDecoder`. Copy/verify decoder assets are served correctly by Vite (public/ or app setup).
   - Re-verify rendered look after compression (normal maps, alpha cards!).
5. **Vehicle hierarchy**: keep wheels as separate named nodes (`wheel_FL/FR/RL/RR` or bike `wheel_F/R`),
   steering/lean pivots as nodes, brake-light material/mesh names discoverable. Document node names in
   code comments.
6. **Texture setup in Three.js**: albedo/emissive `SRGBColorSpace`; normal/roughness/metalness/AO linear;
   set `flipY` appropriately for glTF; `anisotropy = renderer.capabilities.getMaxAnisotropy()` capped e.g.
   8–16 for road; use mipmaps; avoid 8K textures in WebGL.

---

## 5. Runtime loading & performance

- Load GLBs async with `GLTFLoader`; handle errors gracefully with a clean fallback and console warning
  (not unhandled rejection). Cache loaded assets per URL across presets if reused.
- Show scene as soon as core road/vehicle ready; props can stream in.
- Use `InstancedMesh` for foliage/props; merge static geometry where possible; frustum culling on;
  LODs for trees/buildings; disable shadow casting on tiny/far items; cap shadow map size per config.
- Track resource counts: dispose geometries/materials/textures/GLTFs on preset switch/dispose; avoid
  duplicate texture uploads by sharing materials/textures.
- Keep `public/assets/` total reasonable (aim tens of MB, not hundreds); use compressed textures;
  do not commit 8K originals or Blender `.blend` files unless needed (source scripts can live in repo,
  assets under public/assets/).
- Update `public/assets/CREDITS.md` whenever assets are added.

---

## 6. Acceptance checks for asset work

- No obvious placeholder geometry in final screenshots (cones/spheres/boxes as trees/buildings/cars).
- Textures have correct scale, no stretching/blur on road/cliffs; PBR response reads under scene lighting
  (roughness variation, wet sheen, metallic paint, glass reflections).
- Vehicles look realistic, sit on the road at correct scale, wheels/steering/lean/brake lights animate.
- Asset load has no console errors; `npm run build` passes; preset switch/reload works; memory/resources
  cleaned up on switch.
- `public/assets/CREDITS.md` complete and accurate; report any downloads/Blender steps that were blocked.
