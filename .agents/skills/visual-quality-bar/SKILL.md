---
name: visual-quality-bar
description: Use for any rendering, world, asset, vehicle, reflection, preset, or camera work in src/visuals/ and public/assets/. Enforces the modern driving-sim quality bar, workspace limits, licensing, cleanup, and screenshot verification.
---

# Visual Quality Bar (Visual Artist / Antigravity)

Before changing visuals:

1. Read `docs/references/visuals/GRAPHICS.md` and `docs/references/visuals/ASSETS.md`.
2. Inspect relevant `src/visuals/` modules (`index.ts`, `pipeline.ts`, `presets/*`, `world/*`,
   `vehicles/*`, `cameraRig.ts`) and `src/shared/contracts.js` (READ-ONLY).
3. Study references listed there (real Japanese touge roads, Gran Turismo 7 / Forza / Assetto Corsa /
   Driveclub for lighting, composition, density, reflections; Poly Haven / ambientCG / Sketchfab CC0
   for assets). Reference behavior/composition only — never copy copyrighted assets.

## Scope & contract

- Edit only `src/visuals/` and `public/assets/`. Never touch `src/mechanics/`, `src/main.js`,
  `index.html`, `src/style.css`, `src/shared/contracts.js`.
- Consume telemetry/chunks read-only. Mechanics rotation is yaw+pitch; bridge adds bank roll — never
  add another bank roll in Visuals.
- Keep API exports, kebab-case preset IDs, and `enableBloom: false` / `enableMotionBlur: false` defaults.
- Dispose geometries/materials/textures/render targets/listeners/workers on preset switch/dispose.
  Zero console errors. Strict `.ts`, `npm run build` passes.
- Be honest about blocked downloads/Blender and missing assets; never call procedural placeholders
  photo-scanned.

## Quality bar (not a low-poly prototype anymore)

- **World**: continuous deterministic terrain (no chunk-local fins/gaps), credible coastal cliff /
  valley / hills / tunnel landform, proper tunnel portals & bores, ocean at y = 0 never covering road
  (road y 6–30 m). See `world-terrain-pipeline` skill.
- **Surfaces & props**: real PBR texture sets with correct scale/UVs/triplanar rock; realistic trees,
  guardrails, posts, signs, gantries, piers, buildings. No blob/cone/sphere trees or flat box props.
- **Assets**: photo-scanned/high-quality licensed models and PBR textures under `public/assets/`, all
  credited in `public/assets/CREDITS.md`; compressed/optimized, instanced/LODed, disposed on switch.
  See `photo-assets-blender` skill.
- **Vehicles**: realistic car + bike models, convincing materials (clearcoat metallic paint, glass,
  rubber, emissive lights), proper hierarchy/animation from telemetry, correct scale/ground contact.
- **Reflections**: crisp, smooth real-time reflections (planar/SSR for wet road + high-res PMREM/probe
  for paint/glass); no 128px pixelation or 18-frame lag. See `realistic-rendering` skill.
- **Japanese Spring**: authentic touge — realistic sakura/cedar/mixed forest, narrow winding two-lane
  road, Japanese markings, guardrails/cables, delineators, retaining walls/gutters, poles/wires,
  Japanese signs, shrine/torii/lantern restraint, layered misty ridges, petals + dappled light.
- **Night Dystopian**: wet POM asphalt/puddles with sharp neon/sodium reflections, gantries, brutalist
  skyline/piers, rain/ash, smog. **Chill Morning**: crisp coastal golden-hour realism, ocean at y=0.
- **Free camera**: `C` toggles Chase ↔ Orbit/Free; right-drag orbit (360° yaw/clamped pitch), wheel
  zoom, smooth damping, context menu blocked, double-click/recenter, target follows vehicle; works in
  main app and preview; doesn't break driving input. Report HUD hint text to coordinator.

## Workflow & verification

1. Check available tools: `blender --version` (or common paths), network access for asset sources,
   `npx @gltf-transform/cli --version`.
2. Implement in small testable pieces; use preview + main app (`http://127.0.0.1:5173/`).
3. Run `npm run build`; verify all 3 presets round-trip (Chill → Night → Spring → Chill) with zero
   console errors and clean resource state.
4. Capture screenshots for: all presets, terrain/tunnel/seam/water fixes, night reflections close-up,
   vehicles, Japanese Spring identity, free-camera view. Check them yourself.
5. Commit only `src/visuals/` + `public/assets/` on `feat/visuals`; report assets/licensing, Blender
   usage or blockers, performance/bundle impact, files changed, coordinator notes.
