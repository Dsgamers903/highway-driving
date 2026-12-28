---
name: realistic-rendering
description: Use when upgrading vehicle models/materials, real-time reflections (wet road planar/SSR, paint probe), preset lighting/art direction (Japanese Spring authenticity, night wet road), or adding the mouse free/orbit camera in src/visuals/.
---

# Realistic Rendering, Vehicles, Reflections & Free Camera (Visuals / Antigravity)

Read `docs/references/visuals/GRAPHICS.md` §3–§7 first.

## Vehicles

- Realistic licensed/scanned GLB or substantially upgraded Blender models for car + bike (not boxy
  placeholder geometry). Accurate proportions, separate wheels/steering/lean nodes, realistic
  materials: clearcoat metallic paint with micro-flake, glass, rubber, metals, emissive lights.
- Bind from telemetry only: wheel spin (speed/wheelSpin), steering, suspension travel
  (`suspensionCompression`), bike `leanAngle`, braking lights. Correct scale, ground contact, and
  orientation (player drives -Z; bridge applies bank roll). Verify all 3 presets and both vehicles.

## Reflections (must be crisp & smooth)

Replace the 128 px / 18-frame / 5 m CubeCamera approach:
- **Wet road / puddles**: planar reflection render target or SSR pass on the road plane, modulated by
  roughness/puddle mask, with blur/fade for rough areas and sharp neon/sign reflections in puddles.
  Update every frame (or temporally stable) so reflections track camera/vehicle smoothly, no lag.
- **Car/bike paint, glass, chrome**: high-resolution environment/reflection probe (PMREM from HDRI +
  local probe ≥512, ideally 1024 half-float) updated incrementally/temporally stable; no 128 px blocks.
- Keep performance bounded (half-res planar/SSR, quality fallback via graphics config), no flicker,
  dispose render targets on preset switch. Verify night wet road close-ups and paint in day/night.

## Japanese Spring authenticity

- Realistic touge composition: narrower winding two-lane mountain road, layered misty ridges, mossy
  cut slopes/retaining walls on one side, drop/valley on the other; soft spring daylight IBL, dappled
  canopy light, subtle sun shafts, valley mist, realistic color grade (not flat pastel).
- Sakura: multi-branch realistic models/cluster cards (no sphere blobs), mixed with tall cedar/pine
  and broadleaf/undergrowth; overhanging blossoms; falling petals + edge accumulation + slipstream.
- Japanese road identity: white edge lines, yellow center/no-overtake line, guardrails/guard cables,
  delineator reflector posts, concrete retaining walls/drainage gutters, utility poles + wires,
  Japanese signs (30/40 limits, curve chevrons, etc.), tunnel portal; tasteful torii/stone lantern/
  small shrine; stone walls, moss, rocks. Study real Irohazaka/Hakone/Haruna/Akagi and GT7/Forza/
  Assetto Corsa touge for lighting/density/composition (do not copy assets).

## Night Dystopian & Chill Morning

- Night: wet POM asphalt/puddles, crisp cyan/magenta/sodium reflections, gantries/emissive signs,
  brutalist towers/piers, rain/ash soft particles, dense smog/height fog. Bloom stays disabled by flag.
- Morning: crisp golden-hour coastal realism, ocean at y=0, cliffs/rocks/shrubs, realistic guardrails/
  piers; round-trip preset switch resets all world/material state.

## Free / Orbit mouse camera

- Default Chase camera unchanged. `C` toggles Chase ↔ Free/Orbit (keyboard listener safe with WASD,
  Space, Shift, V, 1/2, R, HUD buttons; ignore if typing in an input).
- Orbit mode: right-mouse drag (or drag on canvas) = 360° yaw + clamped pitch around vehicle; wheel =
  zoom distance; smooth damping/inertia; `contextmenu` prevented on canvas/right-drag; pointer capture;
  double-click (or documented reset key) recenters; target follows vehicle while driving; clamp above
  ground/clip; respect vehicle orientation/bank without flips. Must work in main app and preview.
- Report HUD hint text for coordinator (e.g. `C: Camera · Right-drag: Orbit · Wheel: Zoom · Double-click: Recenter`).

## Verify

`npm run build`; live main app + preview; zero console errors; screenshots: night reflection close-up,
paint reflection, new car/bike, authentic Spring touge, free-camera orbit view; preset round-trip.
Commit only `src/visuals/` + `public/assets/` on `feat/visuals`; report assets/credits/blockers/perf.
