# Visual Artist & Rendering Agent — Build Instructions
**Project:** highway-driving-sim | **Agent:** Antigravity (Visuals) | **Parallel agent:** Mechanics (Codex)

> **Before further visual, world, or asset changes, read:**
> - `docs/references/README.md` (Visuals section, asset/tool sources, license policy)
> - `docs/references/visuals/GRAPHICS.md` (continuous terrain/tunnel/ocean at **y = 0**, crisp reflections, realistic vehicles, authentic Japanese Spring touge, free mouse camera)
> - `docs/references/visuals/ASSETS.md` (CC0/CC-BY sourcing, Blender CLI + glTF-Transform pipeline, `public/assets/CREDITS.md`, runtime budget)
> - Skills: `.agents/skills/visual-quality-bar/SKILL.md`, `.agents/skills/world-terrain-pipeline/SKILL.md`, `.agents/skills/photo-assets-blender/SKILL.md`, `.agents/skills/realistic-rendering/SKILL.md`

---

## 1. Current setup (read first)

You are joining an existing Vite + TypeScript + Three.js (^0.174.0) prototype on port 5173.

**Active entry point:** `src/main.ts` — a working prototype rendered to `#game-canvas`, owning its own input/camera/physics loop.

**Bridge entry point:** `src/main.js` — currently a placeholder. It is intended to wire your `src/visuals/` module against the Mechanics `src/mechanics/` module through `src/shared/contracts.js`. To activate it, change `index.html`'s script src to `/src/main.js` and add `<div id="app"></div>` for Visuals to mount into.

**Branches:**
- `main` — stable prototype + placeholder bridge
- `feat/visuals` — your work branch (currently at the scaffold commit; `src/visuals/` does not exist yet)

**What already exists in `src/` that you must coordinate with (do not rebuild blindly):**
- `src/environments/chillMorning.ts` — already implements the `chill-morning` preset (sky dome, fog, sun, hemisphere + directional lights). Your Visuals presets should extend/consume this environment layer rather than rebuild lighting from scratch.
- `src/vehicles/bikeModel.ts` & `carModel.ts` — already have working procedural Three.js rigs plus `BIKE_PHYSICS_CONFIG` / `CAR_PHYSICS_CONFIG`. You build the visual models (.glb/.gltf or procedural placeholders) and bind them to telemetry; you do NOT build the physics rigs.
- `src/core/camera.ts` — `ChaseCamera` already exists. Your speed-reactive camera rig should either wrap or replace it — decide with the setup agent before writing.
- `src/core/types.ts` — defines `VehicleId`, `VehicleState`, `VehiclePhysicsConfig`, `EnvironmentId` (`chill-morning` \| `night-dystopian` \| `japanese-spring`), `WorldModeId`, `InputState`.

---

## 2. Strict workspace & boundary rules

1. **Only** create/edit files inside `src/visuals/` and `public/assets/`.
2. Do **NOT** create, edit, or touch `src/mechanics/`, `src/shared/contracts.js`, or anything outside those two folders.
3. Do **NOT** implement vehicle physics or driving controls. Consume `telemetry` and `TrackChunk` strictly matching `src/shared/contracts.js`.
4. File extensions: use **`.ts`** (not `.js`) for all new `src/visuals/` files. `tsconfig.json` covers `src/` in strict mode (`isolatedModules`, `noUnusedLocals`, `noUnusedParameters`). Your files must type-check under `npm run build`.
5. Preset IDs must match `src/core/types.ts` `EnvironmentId`: `chill-morning`, `night-dystopian`, `japanese-spring` (kebab-case). Do NOT use `chill_morning`, `dystopian_night`, `spring_blossom`.

---

## 3. Execution order & scope

1. Read `src/shared/contracts.js` first — it is the **read-only contract** defining the exact `telemetry` shape and `TrackChunk` shape.
2. Set up `src/visuals/` with `src/visuals/mockDriver.ts` — a dummy curved, banked highway + fake moving telemetry for both car and bike — so you can preview shaders, lighting, and camera shakes without waiting for Mechanics.
3. Build the core rendering pipeline, spline-driven road/terrain builder, and **only** 1 Car + 1 Bike visual model for now.
4. Fully complete Preset 1 (`chill-morning`) FIRST and verify it looks vivid and cohesive.
5. Once Preset 1 is complete, implement Preset 2 (`night-dystopian`) and Preset 3 (`japanese-spring`) using the same modular preset manager.
6. Deferred graphics settings: do **NOT** enable Emissive Bloom or Motion Blur yet. Architect the post-processing pipeline with clean boolean flags (`enableBloom: false`, `enableMotionBlur: false`) in `src/visuals/graphicsConfig.ts` so they can be wired to a Settings UI later.

**Three.js ^0.174.0 note:** POM (Parallax Occlusion Mapping), SSR, SSAO/GTAO, and AgX tone mapping are **not built-in** to Three.js. You will need custom shader material code or post-processing passes (e.g., `three/examples/jsm/postprocessing/`). Scope accordingly.

---

## 4. Deliverables

### 4.1 Vehicles — 1 Car & 1 Bike (`src/visuals/vehicles/`)
- Models: photoscanned-quality proportions (`.glb`/`.gltf`). If Blender CLI/scripting is available, prep/optimize meshes; otherwise build clean realistic procedural placeholders with proper wheel/chassis hierarchy and ask the setup agent if you need external `.glb` files.
- Shader: Clearcoat Metallic Flake automotive paint (glossy clearcoat over base paint with micro-sparkle metallic flakes).
- Reflections: real-time environment reflections (dynamic cubemap or SSR) on paint and glass.
- Telemetry binding: animate wheel spin, front steering, suspension travel, brake lights, and bike `leanAngle` directly from incoming `telemetry`.

### 4.2 Spline-Driven Road & Terrain (`src/visuals/world/`)
- Extrude the highway road mesh directly from `TrackChunk` spline points and `bankAngle` so visuals match physics 1:1.
- Asphalt: Parallax Occlusion Mapping (POM) for micro-depth, cracks, grain.
- Terrain & Cliffs: Displacement + Triplanar Mapping on rocks/cliffs/embankments (guided by `landmarkHint`) so vertical surfaces have zero UV stretching.
- World variety: avoid repetitive copy-paste corridors; use varied real-world-inspired landmarks and roadside props.

### 4.3 Speed-Reactive Camera Rig (`src/visuals/cameraRig.ts`)
- Drive dynamic FOV widening, suspension bobbing, road micro-shake, acceleration squat, braking dive from `telemetry.normalizedSpeed` and `telemetry.gForce`.
- Add subtle horizon lean/roll when `telemetry.vehicleType === 'bike'`.

### 4.4 Core Lighting & Post-Processing (`src/visuals/pipeline.ts`)
- Image-Based Lighting (HDRI/PMREM) + vivid filmic tone mapping (ACES Filmic / AgX) tuned per preset.
- Ambient Occlusion (SSAO/GTAO), Height Fog for far distances, depth-faded Soft Particles.

### 4.5 Data-Driven World Presets (`src/visuals/presets/`)
Build a clean preset switcher: `setPreset('chill-morning' | 'night-dystopian' | 'japanese-spring')`.

- **Preset 1: `chill-morning` (BUILD & COMPLETE FIRST)**
  - Inspiration: Pacific Coast Highway / Big Sur at early golden hour.
  - Atmosphere: crisp warm low-angle sun, vivid sky IBL, subtle low-angle god rays, valley height fog, subtle asphalt heat haze.
  - Foliage: instanced trees, bushes, grass with vertex-shader wind sway and leaf translucency (subsurface scattering) so sunlight glows through canopies.
  - Coordinate with: `src/environments/chillMorning.ts` already provides sky/fog/sun/lights — extend it, don't duplicate.

- **Preset 2: `night-dystopian`**
  - Inspiration: rain-slicked Tokyo Shuto Expressway / elevated brutalist megacity highway.
  - Atmosphere: high-contrast dark night IBL with cyan/magenta/sodium-orange overhead lighting, dense moody height fog/smog, soft rain/ash particles.
  - Road & scenery: wet POM asphalt with roughness-mapped puddles and sharp reflections; brutalist concrete pillars, overhead gantries, calibrated emissive signs/taillights (ready for Bloom later).

- **Preset 3: `japanese-spring`**
  - Inspiration: winding Japanese mountain pass (touge) during peak sakura season.
  - Atmosphere: bright airy pastel-vivid daylight IBL, dappled canopy sunlight, gentle mountain mist, subtle sun shafts.
  - Foliage & particles: overhanging instanced cherry-blossom trees with petal translucency, wind sway, continuous falling sakura petals (soft particles) swirling with vehicle slipstream.

### 4.6 Public API (`src/visuals/index.ts`)
Export a clean interface for `src/main.js`:
- `init(containerElement, initialTrackChunks)`
- `syncTrackChunks(trackChunks)`
- `render(telemetry, dt)`
- `setPreset(presetName)`
- `updateGraphicsConfig(partialConfig)`

> **Signature note:** `src/main.js` bridge calls `render(visuals, telemetry, dt)` in its current placeholder form. Align your `render` signature with the final bridge contract once Mechanics confirms it — the placeholder shows `render(visuals, telemetry, dt)` but your build plan lists `render(dt, telemetry)`. Decide with the setup agent before finalizing.

---

## 5. How to start

```
# In the project folder
git checkout feat/visuals
npm install        # if node_modules is missing
npm run dev        # verify prototype runs on localhost:5173

# Then create src/visuals/ and begin with mockDriver.ts
```

Report back when Milestone 1 (Car + Bike + `chill-morning` preset + mockDriver preview) is ready for review before moving to Presets 2 and 3.
