---
name: photo-assets-blender
description: Use when sourcing, licensing, modeling, converting, optimizing, or integrating photoscanned/PBR assets, GLB models, textures, HDRIs, foliage, or Blender-generated content for public/assets/ and src/visuals/.
---

# Photo Assets & Blender Pipeline (Visuals / Antigravity)

Read `docs/references/visuals/ASSETS.md` first.

## Licensing & record keeping

- Prefer **CC0**: Poly Haven (HDRIs/PBR/models), ambientCG (PBR materials), Sketchfab filtered CC0.
- CC-BY allowed with attribution; no copyrighted game rips or unclear licenses.
- Add every third-party file/asset to `public/assets/CREDITS.md`: asset name, author, source URL,
  license, local files used, modifications. Keep downloaded originals out of the repo.
- If network or Blender is blocked, report exact blocker + missing asset list. Do not misrepresent
  procedural placeholders as photo-scanned.

## Pipeline

1. **Probe tools**:
   ```powershell
   blender --version
   # or: Get-ChildItem "C:\Program Files\Blender Foundation" -ErrorAction SilentlyContinue
   npx @gltf-transform/cli --version
   ```
2. **Download only what we need** (1K–2K maps/HDRIs, optimized GLBs); keep `public/assets/` lean.
   Prefer real converted textures (JPG/PNG/WebP) over huge EXR/HDR when 1K–2K works.
3. **Blender CLI prep** (`blender --background --python script.py`):
   - Import glTF/FBX/OBJ, apply transforms, metres scale, **-Z forward / +Y up** (glTF Y-up export).
   - Clean, join static parts, merge by distance, recalc normals, separate wheels/steering/lean pivots
     for vehicles, place origins at ground contact.
   - Decimate to sensible tri budgets, make LODs for trees/buildings where useful, unwrap/verify UVs,
     bake maps if needed, export `.glb`.
4. **Optimize** with glTF-Transform (Draco/meshopt + WebP/KTX2 resize); verify alpha cards, normals,
   and material look after compression. Configure Three.js `GLTFLoader` + `DRACOLoader`/`MeshoptDecoder`
   (decoder files available, Vite serving works).
5. **Integrate** in `src/visuals/world/assetLibrary.ts` (or equivalent): async load with graceful
   error handling, share materials/textures, `InstancedMesh` for foliage/repeated props, LODs, dispose
   all resources on preset switch/dispose.
6. **Texture correctness**: albedo/emissive sRGB; normal/roughness/metalness/AO linear; correct UV
   orientation; anisotropy up to 8–16 for road; triplanar for cliff/rock/terrain; texel density in
   real-world metres (no stretched/blurry surfacing).

## Asset checklist

- HDRIs/IBL: morning coastal, night urban/overcast, bright spring day.
- PBR surfaces: asphalt clean/worn/wet, concrete, rock/cliff, soil/grass/moss, bark, metal/guardrail,
  painted sign/metal, stone wall, wood/roof tiles.
- Models: realistic car, realistic bike (+rider if possible), guardrails/cables, delineator posts,
  retaining walls/gutter, utility poles/wires, Japanese road signs, streetlights, gantry signs, tunnel
  portal, barriers/cones, sakura/cedar/pine/mixed trees, bushes/ferns/grass cards, rocks, stone lantern,
  torii, small shrine, night buildings/skyline props, coastal rocks/shrubs.

## Verify & report

- `npm run build` passes, app loads assets with zero console errors; preset round-trip disposes cleanly.
- Screenshots showing replaced assets in each preset; check scale, grounding, orientation, material.
- Report: assets used + sources/licenses, `CREDITS.md` status, Blender commands/scripts used or
  blockers, total asset size/bundle/draw-call impact, known gaps.
