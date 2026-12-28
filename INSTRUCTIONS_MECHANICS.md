# Mechanics & Physics Agent — Build Instructions
**Project:** highway-driving-sim | **Agent:** Codex (Mechanics) | **Parallel agent:** Visuals (Antigravity)

> **Before further physics or track changes, read:**
> - `docs/references/README.md` (Mechanics section, `D:\refs\` clone commands, license policy)
> - `docs/references/mechanics/PHYSICS.md` (tyres, load transfer, drivetrain, rail impulse response, boost separation, regression checks)
> - `docs/references/mechanics/WORLD_GENERATION.md` (shared datum: **sea level = y 0**, road **`y ∈ [6, 30] m`**, grade ≤ 10–12%)
> - Skills: `.agents/skills/racing-physics/SKILL.md` and `.agents/skills/track-world-generation/SKILL.md` (invoke with `$racing-physics` / `$track-world-generation`)

---

## 1. Current setup (read first)

You are joining an existing Vite + TypeScript + Three.js (^0.174.0) prototype on port 5173.

**Active entry point:** `src/main.ts` — a working prototype rendered to `#game-canvas`, owning its own input/camera/physics loop.

**Bridge entry point:** `src/main.js` — currently a placeholder. It is intended to wire your `src/mechanics/` module against the Visuals `src/visuals/` module through `src/shared/contracts.js`. To activate it, change `index.html`'s script src to `/src/main.js` and add `<div id="app"></div>` for Visuals to mount into.

**Branches:**
- `main` — stable prototype + placeholder bridge
- `feat/mechanics` — your work branch (currently at the scaffold commit; `src/mechanics/` does not exist yet)

**What already exists in `src/` that you must coordinate with (do not rebuild blindly):**
- `src/vehicles/vehicleController.ts` — already has `createInitialVehicleState()` and `stepVehiclePhysics()`: a bicycle kinematic model with throttle/brake/handbrake/coast, steering, guardrail boundaries, wheel spin, lean/pitch. Use as a reference baseline for vehicle feel.
- `src/vehicles/bikeModel.ts` & `carModel.ts` — already define `BIKE_PHYSICS_CONFIG` and `CAR_PHYSICS_CONFIG` (maxSpeed, acceleration, steerSpeed, wheelbase, halfWidth, maxLeanAngle, camera settings, etc.). Reuse these configs for your vehicle physics; do not redefine conflicting magic numbers.
- `src/core/types.ts` — defines `VehicleState`, `VehiclePhysicsConfig`, `InputState`, `VehicleId` (`car` \| `bike`), `EnvironmentId`, `WorldModeId`. Import these types in your `.ts` files.
- `src/core/input.ts` — `InputManager` already handles WASD/arrows, Space handbrake, Digit1/Digit2 vehicle switch, KeyR reset. You **may not edit** this file (it is outside `src/mechanics/`). Build your own input reader inside `src/mechanics/` instead.
- `src/world/highwayGenerator.ts` — already implements planar straight highway chunks with ahead/behind streaming and `maxLateralOffset`. It does **NOT** produce spline data with `bankAngle`, elevation, or `landmarkHint`. Your spline generator should produce `TrackChunk[]` per `contracts.js`; decide with the setup agent whether to extend the existing generator or build a new one.
- `src/shared/contracts.js` — **read-only contract** defining the exact `telemetry` shape and `TrackChunk` shape. You must not edit it.

---

## 2. Strict workspace & boundary rules

1. **Only** create/edit files inside `src/mechanics/`.
2. Do **NOT** create, edit, or touch `src/visuals/`, `public/`, `src/core/`, or `src/shared/contracts.js`.
3. Keep all code **100% headless math & physics** — no Three.js meshes, no DOM rendering, no shaders. (Keyboard/gamepad listeners for state capture are allowed, but no rendering.)
4. File extensions: use **`.ts`** (not `.js`) for all new `src/mechanics/` files. `tsconfig.json` covers `src/` in strict mode (`isolatedModules`, `noUnusedLocals`, `noUnusedParameters`). Your files must type-check under `npm run build`.
5. Strictly adhere to `src/shared/contracts.js` data structures (`Telemetry` and `TrackChunk`).

---

## 3. Execution order & scope

1. Read `src/shared/contracts.js` first — it is the **read-only contract**.
2. Scaffold `src/mechanics/` and build `src/mechanics/testPhysics.ts` — a lightweight headless test that simulates 600 frames of driving, turning, braking, and switching between car and bike, logging telemetry and asserting zero NaN values / no physics explosions.
3. Build all 5 modules (engine, input, vehicles, trackGenerator, collision).
4. Run `testPhysics.ts` to confirm stability. Report back when Milestone 1 is passing before integrating with Visuals.

---

## 4. Deliverables

### 4.1 Core Physics Loop & Input (`src/mechanics/engine.ts`, `src/mechanics/input.ts`)
- Fixed-timestep physics accumulator (60Hz or 120Hz) with state interpolation so physics never breaks on high-refresh-rate monitors.
- **Input** (self-contained inside `src/mechanics/`, since you cannot edit `src/core/input.ts`):
  - Keyboard: WASD / Arrow keys, Space = handbrake/rear brake, Shift = boost/clutch, `V` = instant Car/Bike toggle for testing.
  - Gamepad API with deadzones and speed-sensitive steering dampening.
- Output an `InputState` (matching `src/core/types.ts` shape) that `step(dt)` consumes.

### 4.2 Vehicle Physics — 1 Car & 1 Bike (`src/mechanics/vehicles/car.ts`, `src/mechanics/vehicles/bike.ts`)
- Aim for a "simcade" feel: responsive and fun, with realistic weight transfer.
- **Car:**
  - 4-wheel spring-damper suspension outputting `suspensionCompression` `[FL, FR, RL, RR]`.
  - Longitudinal weight transfer (acceleration squat, braking nose-dive) feeding `gForce.longitudinal`.
  - Lateral grip / slip-angle curve supporting high-speed cornering and controlled drifting (`isDrifting`).
  - Automatic transmission with gear ratios, RPM curve (`0.0` to `1.0`), and engine braking.
- **Bike:**
  - Agile handling: higher acceleration-to-weight ratio and tighter lane weaving.
  - Smooth counter-steering and lean-angle math (`leanAngle` up to ~45° based on speed and steering).
  - Subtle launch wheelie pitch and front-brake nose-dive.
- Reuse `CAR_PHYSICS_CONFIG` / `BIKE_PHYSICS_CONFIG` from `src/vehicles/carModel.ts` / `bikeModel.ts` where applicable.

### 4.3 Procedural Highway Generator (`src/mechanics/trackGenerator.ts`)
- Generate endless highway chunks using smooth Catmull-Rom or cubic Hermite splines — no flat, repetitive straight lines.
- Realistic highway geometry: sweeping S-curves, elevation changes, banked corners (`bankAngle`), varied road/shoulder widths.
- Tag each spline point with a `landmarkHint` (`coastal_cliff`, `overpass`, `open_valley`, `tunnel`) so Visuals knows what scenery to place.
- Stream chunks ahead of the player and recycle old chunks behind them.
- Output must match the `TrackChunk[]` shape in `src/shared/contracts.js`.

### 4.4 Collision & Surface Detection (`src/mechanics/collision.ts`)
- Guardrail boundary collision with smooth glancing/scraping impulse — never snag or launch into the void.
- Surface detection (`asphalt`, `shoulder`, `offroad`) that dynamically modifies grip and rolling resistance.
- Out-of-bounds / stuck auto-reset safeguard.
- Reference the guardrail logic in `src/vehicles/vehicleController.ts` for baseline behavior.

### 4.5 Telemetry Output & Public API (`src/mechanics/index.ts`)
Export a clean interface for `src/main.js`:
- `init()`
- `step(dt)`
- `getTelemetry()` — returns the exact `contracts.js` telemetry object
- `getActiveTrackChunks()` — returns array of active `TrackChunk` objects
- `setVehicleType('car' | 'bike')`

> **Signature note:** `src/main.js` bridge calls `step(dt)`, `getTelemetry()`, `getActiveTrackChunks()`, `setVehicleType()`. Align exactly with that. Your internal engine can run at a fixed timestep independently of the bridge's `dt`.

---

## 5. How to start

```
# In the project folder
git checkout feat/mechanics
npm install        # if node_modules is missing
npm run dev        # verify prototype runs on localhost:5173

# Then create src/mechanics/ and begin with testPhysics.ts
```

Report back when Milestone 1 (headless test passing, zero NaN / explosions) is ready for review before integrating with the Visuals agent.
