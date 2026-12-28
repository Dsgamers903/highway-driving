# Vehicle Physics & Simulation Reference — Mechanics (Codex)

**Read this before changing anything in `src/mechanics/`.**
This file is the coordinator's working reference for vehicle dynamics, rail collision response,
boost separation, and regression testing. It is not a textbook replacement — it tells you
*which* external references to study and *how* to apply them to this codebase.

---

## 1. Non-negotiable rules

| Rule | Detail |
|---|---|
| Workspace | Only create/edit files inside `src/mechanics/`. Never touch `src/visuals/`, `public/`, `src/main.js`, `index.html`, `src/style.css`, `src/shared/contracts.js`, `src/core/`. |
| Headless | No Three.js, no DOM rendering, no shaders. Keyboard/gamepad listeners are allowed. |
| Contract | `src/shared/contracts.js` is READ-ONLY. Exact `Telemetry` keys and `TrackChunk` shape. Never add/remove fields unilaterally. |
| Rotation | `telemetry.rotation` is **yaw + pitch only**. The bridge in `src/main.js` adds road-bank roll via `sampleTrack`. Do **not** put bank roll in the mechanics quaternion or Visuals will double-roll. |
| Timestep | Fixed 60 Hz physics accumulator with interpolation; frame-rate independent (1/60 vs 1/120 must agree). |
| Determinism | Same inputs + same seed => same state; no `Math.random()` in track/sim generation. |
| World datum | **Sea level = y 0.** Road centerline elevation must stay in **y ∈ [6 m, 30 m]** everywhere. |
| Strict TS | `.ts` files, `strict: true`, `noUnusedLocals`, `noUnusedParameters`; must pass `npm run build`. |
| Tests | Every physics/track change adds or updates a regression assertion in `src/mechanics/testPhysics.ts`; tests must exit non-zero on failure. |
| Public API | Keep `init, step, getTelemetry, getActiveTrackChunks, setVehicleType` and existing exports compatible with `src/main.js` / Visuals. |

### Current module map (`src/mechanics/`)

- `engine.ts` — fixed-step loop, input apply, state interpolation.
- `input.ts` — keyboard/gamepad reader (WASD/arrows, Space handbrake, Shift boost, `V` toggle, `R` reset).
- `vehicles/config.ts` — car/bike physics configs.
- `vehicles/shared.ts` — shared physics helpers: boost, grip, engine braking, less common helpers.
- `vehicles/car.ts` — 4-wheel car model.
- `vehicles/bike.ts` — single-track motorcycle model.
- `collision.ts` — guardrail contact, surface detection (`asphalt` / `shoulder` / `offroad`), stuck reset.
- `trackGenerator.ts` — spline track, elevation, bank, chunk streaming, `sampleTrack`.
- `testPhysics.ts` — headless regression harness.

---

## 2. Coordinate frame & units

- Player drives toward **-Z**; chunk index increases as `playerZ` decreases.
- Use SI units internally: metres, kilograms, seconds, newtons, radians, m/s.
  Convert to km/h only at telemetry/reporting boundaries.
- Define one consistent local vehicle basis (forward, right, up) from yaw/pitch; use it everywhere
  (drag, tyre forces, slope force, rail normals). Do not mix axes or signs between car and bike.
- Derive lateral/longitudinal wheel velocities from body velocity + yaw rate (and lean for bike),
  not from `speed` alone, so drifting and counter-steer emerge naturally.
- `telemetry.normalizedSpeed = speed / maxSpeed` (clamped 0..1 or slightly above if boost allowed
  by config; keep current contract semantics and document any change in tests).

---

## 3. Realistic vehicle dynamics (simcade / sim target)

Reference feel: Assetto Corsa / Forza Motorsport / Gran Turismo / BeamNG, adapted to keyboard/controller
and a 60 Hz fixed step. Aim for **credible weight transfer and tyre slip**, not instant arcade snapping.

### 3.1 Longitudinal model

1. **Engine** — torque curve as a function of RPM (normalized), gear ratios, final drive, drivetrain
   efficiency, wheel radius: `F_drive = T_engine(rpm, throttle) * gearRatio * finalDrive * eff / wheelRadius`.
   Auto-shift with hysteresis (upshift near high RPM under load, downshift near low RPM/braking);
   brief torque cut/shift time; no gear hunting while coasting.
2. **Engine braking** — when off throttle and in gear, apply negative torque proportional to RPM and
   gear ratio (not a constant deceleration). Keep reverse logic sensible.
3. **Drag** — `F_drag = 0.5 * rho * Cd * A * v * |v|`. Top speed emerges from force balance.
4. **Rolling resistance** — `F_rr = Crr * surfaceScale * Fz`; higher on shoulder/offroad.
   Bring the car to a stable stop at low speed without oscillating or sliding backwards.
5. **Braking** — brake torque split front/rear, clamped by tyre grip (`mu * Fz`) with weight transfer.
   Front brake dive, rear lock under handbrake; allow threshold braking and trail-brake stability.
6. **Slope / grade** — `F_grade = -m * g * sin(slope)` along the track tangent. Uphill slows, downhill speeds.
7. **Traction limit** — drive/brake forces cannot exceed friction ellipse capability of the tyres.

### 3.2 Tyres (the most important realism lever)

Read Marco Monster and Beckman (see §7) plus one real implementation (LibreCorsa / Jolt / VDrift).

- **Slip ratio** `kappa = (omega * r - v_long) / max(|v_long|, eps)` for acceleration/braking.
- **Slip angle** `alpha = atan2(v_lat, |v_long|) - steerAngle` for lateral force.
  Clamp/guard low-speed `atan2` so the car does not spin or NaN while parked.
- **Pacejka-style curves** (simplified Magic Formula is enough):
  `F = D * sin(C * atan(B * x - E * (B * x - atan(B * x))))`.
  - Peak lateral grip around 6–10° slip angle, then gentle falloff to allow drift.
  - Longitudinal peak around 8–15% slip ratio.
  - Shape parameters tuned per vehicle, not shared blindly between car and bike.
- **Load sensitivity** — peak friction `mu(Fz)` should be slightly degressive with vertical load
  (e.g. `mu = mu0 * (Fz/Fz0)^(-0.05..-0.15)` or config approximation), so weight transfer changes balance.
- **Combined slip** — friction ellipse / normalized slip vector: combined lateral+longitudinal demand
  cannot exceed available grip; accelerating (or braking) while cornering reduces lateral capacity.
- **Lateral relaxation** — first-order lag of slip angle/lateral force with speed-dependent relaxation
  length (e.g. `sigma ~ 0.3–0.6 m`, `alpha_dot = v/sigma * (alphaTarget - alpha)`). This removes
  robotic instant turn-in and high-speed twitch.
- **Low speed** — blend to stable kinematic/static friction below ~1–2 m/s; no random yaw wobble.
- **Surface grip** — asphalt ≈ 1.0, shoulder ≈ 0.7–0.8, offroad ≈ 0.45–0.55 (plus higher rolling
  resistance). Blend over ~0.15–0.4 s at boundary crossings so grip doesn't teleport.

### 3.3 Load transfer, suspension, body motion

- Longitudinal load transfer: `dFz = m * a_long * h_cg / wheelbase` (front/rear split by axle).
- Lateral load transfer per axle from `a_lat`, CG height and roll stiffness distribution; anti-roll
  bars transfer load between left/right.
- Spring-damper heave/pitch/roll targets (or equivalent analytic body response): acceleration squat,
  braking dive, cornering roll, road-bank response. Keep `suspensionCompression` in `[0, 1]`
  (FL, FR, RL, RR order per contract) and stable at 60 Hz without stiff-spring explosions.
- Telemetry fields already consumed by Visuals: `suspensionCompression`, `gForce`, `pitch`, `leanAngle`,
  `isDrifting`, `wheelSpin`, etc. Keep them physically consistent with the forces above.

### 3.4 Steering

- **Car**: speed-sensitive max steering angle (large at parking speed, small at high speed), steering
  rate limit, self-centering via tyre aligning feel, Ackermann difference between inner/outer wheels
  optional but preferred. No instant wheel-angle snapping with keyboard.
- **Bike**: natural **counter-steer** at speed (initial steer input rolls the bike, then lean turns it),
  equilibrium lean `tan(phi) = v^2 * curvature / g` clamped to ~45–50°, smooth lean transitions,
  stable straight-line behavior at high speed, low-speed stability aid so it doesn't wobble/fall.
  Retain launch wheelie and front-brake nose-dive feel, but keep them controllable.
- Handbrake: drops rear lateral grip + applies rear brake torque -> yaw rotation; releasing/throttle
  control should allow catching the slide.

---

## 4. Guardrail collision — no snap-to-forward

**Current bug:** hitting the rail overwrote/rotated heading toward the road-forward direction, so the
vehicle snapped parallel to the road. That is forbidden. Treat the guardrail as a physical wall.

At the contact point on the rail segment (using the track frame normal pointing back toward the road
center, tangent along the track, and the rail's actual banked/curved orientation):

1. **Position correction** — if the vehicle's collision circle/edge is past the rail boundary, push it
   back along the inward normal to `railOffset - skin` (no overshoot into jitter). Resolve per fixed
   step; no tunnelling at max speed.
2. **Velocity decomposition** — `v_n = dot(v, normal)`, `v_t = v - normal * v_n`.
   - If moving outward (`v_n > 0` into wall): apply normal impulse
     `J_n = -(1 + e) * m * v_n` with tiny restitution `e ≈ 0–0.05`. **Do not kill tangential velocity.**
   - Apply rail friction to tangential velocity only up to a Coulomb-like limit from the normal
     impulse/impact severity: shallow glancing angle loses very little speed; near-perpendicular
     impact loses substantial speed. `|dv_t| <= mu_rail * |dv_n|`, with `mu_rail ≈ 0.2–0.4`
     (tune) and impact-angle scaling if desired; never add energy.
3. **Heading/yaw** — do **NOT** overwrite yaw/steer toward track heading. Ideally heading is
   unchanged by a central scrape. Optionally add a small yaw-rate impulse proportional to normal
   impulse and lever arm (front/rear contact) so glancing hits deflect slightly; clamp it and keep
   `yawRate` controllable so the player can steer away. The car must be able to drive away from the
   rail immediately.
4. **Scrape state** — shallow sustained contact should produce slight speed scrub, maybe spark/dust
   telemetry flags if contract has them, and stable sliding along the rail; no launching, no NaN,
   no jitter, works on curved and banked rail sections.

**Regression cases required in `testPhysics.ts`:**
- Shallow glance (~10–20° incidence): ≥ ~85–90% tangential speed retained, heading change small
  (< ~5°), not forced to track tangent.
- Moderate impact (~30–45°): loses some speed, deflects naturally, no snap to road-forward.
- Near head-on (~75–90°): substantial speed loss, no bounce into orbit, stays inside rail.
- Repeated contact over 120+ frames while steering into rail: position stays inside boundary, no
  oscillation/NaN, vehicle steers away cleanly once input turns inward.
- Banked/curved section: response works with 3D track normal (not just world X boundary).

---

## 5. Boost must be clearly different from normal throttle

Normal gas should peak near configured vehicle max speeds (car ≈ 105–115 km/h, bike ≈ 170–180 km/h in
current tuning unless config changes). **Shift boost** must be an overboost, not a 5% nudge:

- Target **~1.5–1.7× acceleration** and **+15–20% top speed** while held
  (e.g. car ~205–220 km/h, bike ~240–255 km/h boosted, subject to stability test bounds < 280).
- Implementation options: increased torque/tractive force + raised RPM/rev limit, or boost multiplier
  on engine torque plus reduced aero drag / higher top-speed clamp; keep normal throttle unaffected.
- Smooth ramp-in (~0.15–0.3 s) when Shift pressed, smooth ramp-out when released; normal top speed and
  drag return within ~1–2 s. Boost should not make braking/reverse nonsensical.
- Add test assertions comparing identical throttle runs with/without boost:
  boost acceleration (e.g. speed after 2–3 s or 0–100 km/h time) clearly higher; boosted peak speed
  at least ~12–15% above normal peak; both finite and within stability bounds.

---

## 6. Track generation rules (see `WORLD_GENERATION.md` for detail)

- Sea level y = 0; centerline `y ∈ [6, 30]` m for all sampled s over several km.
- Max highway grade target ≤ 10–12% (`|dy/ds|`), smooth elevation profile (no sharp kinks).
- Curvature, bank, width continuous at chunk seams (exact position/tangent/bank/width match),
  chunks deterministic, `landmarkHint` regions aligned to chunk boundaries, active chunk streaming
  unchanged.
- `sampleTrack(s)` must agree exactly with active `TrackChunk` data used by Visuals for road mesh
  and bank roll.

---

## 7. Reference material to study

> Clone reference repos **outside** the project in `D:\refs\` (see `docs/references/README.md`).
> **License rule:** GPL/AGPL repos (VDrift, LibreCorsa, TORCS, Speed Dreams) are reference-only —
> read formulas/architecture, reimplement in our own TypeScript. Never copy their code into this repo.
> Permissive repos (Jolt MIT, Bullet zlib, Chrono BSD-3, Open-Grid Apache-2.0 code) may be adapted
> with attribution/notice.

### 7.1 Theory & articles (read first)

1. **Marco Monster — *Car Physics for Games*** (2003)
   <https://asawicki.info/Mirror/Car%20Physics%20for%20Games/Car%20Physics%20for%20Games.html>
   (mirror: <https://rsms.me/etc/car-physics>) — longitudinal/lateral forces, slip ratio/angle,
   weight transfer, engine/gearing/drag. Jolt's vehicle is explicitly based on this.
2. **Brian Beckman — *The Physics of Racing*** <http://lotus-europa.com/contents.html>
   Parts 1 (weight transfer), 2 (tyres), 7 (traction budget), 8 (simulating dynamics), 10 (grip angle),
   11 (braking), 24–25 (combined slip & grip). Demand a grip budget in both axes.
3. **Edy's Vehicle Physics**
   - Pacejka '94 parameters explained: <https://www.edy.es/dev/docs/pacejka-94-parameters-explained-a-comprehensive-guide/>
   - Anti-roll bars exposed: <https://www.edy.es/dev/2016/04/anti-roll-bars-exposed>
   - Vehicle Physics Pro dynamics: <https://vehiclephysics.com/components/vehicle-dynamics/>
4. **NVIDIA PhysX Vehicles manual** — <https://nvidia-omniverse.github.io/PhysX/physx/5.4.1/docs/Vehicles.html>
   (tyre model, suspension, differentials, anti-roll).
5. **EricCabrol/VehicleDynamics** notebooks — <https://github.com/EricCabrol/VehicleDynamics>
   step-by-step Pacejka Magic Formula and bicycle model derivations.
6. **Motorcycle dynamics** — counter-steer/lean equilibrium, single-track model; see motorcycle repos below.

### 7.2 Reference repos & exact files

| Repo | Files / areas to read | Why | License |
|---|---|---|---|
| [librecorsa/librecorsa](https://github.com/librecorsa/librecorsa) | `src/lib/sim/ac-tyre.ts` (Pacejka MF, combined slip friction ellipse, load sensitivity, relaxation length, thermal/contact patch), surrounding `src/lib/sim/` physics modules | Closest modern browser/TS/Three.js racing sim: 500 Hz 6-DOF, slip curves, transient tyre states | AGPL-3.0 — **reference only** |
| [jrouwe/JoltPhysics](https://github.com/jrouwe/JoltPhysics) | `Jolt/Physics/Vehicle/VehicleConstraint.cpp`, `WheeledVehicleController.cpp`, `Wheel.cpp`, `VehicleTransmission.cpp`, `VehicleEngine.cpp`, `VehicleDifferential.cpp`, `VehicleAntiRollBar.h`; JS example [JoltPhysics.js `Examples/vehicle_wheeled.html`](https://github.com/jrouwe/JoltPhysics.js/blob/main/Examples/vehicle_wheeled.html) | Raycast wheels, suspension, impulse/contact handling, engine/transmission/diffs | MIT |
| [bulletphysics/bullet3](https://github.com/bulletphysics/bullet3) | `src/BulletDynamics/Vehicle/btRaycastVehicle.cpp`, `btDefaultVehicleRaycaster.cpp`, `btWheelInfo.h` | Classic impulse-based raycast vehicle, friction update loop | zlib |
| [projectchrono/chrono](https://github.com/projectchrono/chrono) | Search `chrono_vehicle/tire` (`ChPacejkaTire`, `ChFialaTire`, `ChTMeasyTire`), `chrono_vehicle/wheeled_vehicle`, `chrono_vehicle/powertrain` | High-fidelity formulas/validation, suspension templates, Pacejka/Fiala tyre models | BSD-3-Clause |
| [Konstantinos-Chatzistavrou/Open-Grid](https://github.com/Konstantinos-Chatzistavrou/Open-Grid) | `docs/mf62.md`, `packages/vehicle-physics/`, `core/` tyre evaluator/fitter/tests | Pacejka MF 5.2/6.1/6.2 evaluator + conformance tests | Code Apache-2.0; art/data CC-BY-NC |
| [VDrift/vdrift](https://github.com/VDrift/vdrift) + [VDrift/pacejka](https://github.com/VDrift/pacejka) | `src/physics/cartire2.h`, `docs/Car_parameters.md`, `docs/Tire_parameters.md`, `pacejka/cartire.h` | Mature drift sim: tyre parameter structure, aligning torque, slip ratio | GPL-3.0 — **reference only** |
| [dimforge/rapier](https://github.com/dimforge/rapier) | `examples3d/vehicle_controller3.rs` + TS bindings | Alternative raycast vehicle controller architecture | Apache-2.0 |
| [spacejack/carphysics2d](https://github.com/spacejack/carphysics2d) | `src/Car.js` (or `marco/` reference implementation) | Compact JS implementation of Marco Monster model | MIT |
| [SergeyMakeev/ArcadeCarPhysics](https://github.com/SergeyMakeev/ArcadeCarPhysics) | README + drift/handbrake/suspension sketches, curated reading list | Game-feel patterns (speed curve, Ackermann, anti-roll, normalized lateral friction) | check repo license |
| [avnath13/motorcycle-forces-simulator](https://github.com/avnath13/motorcycle-forces-simulator) | physics model modules (search `lean`, `countersteer`, `traction`, `gearbox`) | TypeScript motorcycle model: lean, counter-steer, weight transfer, traction circle, clutch/gears, wheelie/stoppie | check repo license |
| [TUMFTM/motorcycle_model](https://github.com/TUMFTM/motorcycle_model) | multibody model + roll-angle controller | Motorcycle lean/counter-steer dynamics reference | LGPL-3.0 — reference only |
| [bulletwa/himalayan-450](https://github.com/bulletwa/himalayan-450) | `sim/` Rust physics core, `research/` | Multibody bike: slip/assist clutch, gearbox, countersteer controller, ABS, drag/slopes | check repo license |

### 7.3 Study order (fast path)

1. `AGENTS.md`, `src/shared/contracts.js`, existing `src/mechanics/*`. Understand what exists before importing ideas.
2. Marco Monster §§ on forces, weight transfer, slip ratio/angle, engine/gearing/drag.
3. Read `librecorsa/src/lib/sim/ac-tyre.ts` for how a modern tyre model is written (do not copy AGPL).
4. Read Jolt's `VehicleConstraint.cpp` / `WheeledVehicleController.cpp` for suspension + friction loop structure.
5. Skim VDrift `cartire2.h` + `Tire_parameters.md` for parameter ranges and aligning torque.
6. Bike: `avnath13/motorcycle-forces-simulator` + `TUMFTM/motorcycle_model` for counter-steer/lean.
7. For rail impulses: Jolt/Bullet collision impulse resolution + Rapier vehicle contact handling.
8. Re-read this file §4–§6 and write/refresh tests **before** tuning numbers.

---

## 8. Regression testing & commands

Run from repo root (PowerShell):

```powershell
npm run build
npx esbuild src/mechanics/testPhysics.ts --bundle --platform=node --format=esm --outfile="$env:TEMP\mech-test.mjs"
node "$env:TEMP\mech-test.mjs"
```

`testPhysics.ts` must cover at least:

- **Contract/stability**: exact telemetry keys, finite numbers (no NaN/Inf), quaternion normalized,
  speed/gear/rpm/lean/pitch/suspension ranges valid, reset restores start state, car↔bike switch safe,
  no physics explosion over 600+ frames.
- **Frame-rate independence**: fixed-step result at 1/60 vs 1/120 wall-time steps matches within tolerance.
- **Longitudinal**: acceleration, braking, coasting, reverse, engine braking, surface effects
  (asphalt vs shoulder vs offroad grip/rolling resistance), handbrake drift.
- **Boost**: boosted acceleration and top speed clearly exceed normal throttle (see §5 thresholds);
  smooth return to normal on release; stable under boost.
- **Rail collision**: glancing/moderate/head-on/repeated/curved-banked cases from §4; heading not
  snapped to track tangent; vehicle can steer away; no NaN/jitter/tunnelling.
- **Track**: over ≥ 5 km sampled: `y ∈ [6, 30]`, max grade ≤ ~12%, seam position/tangent/bank/width
  continuity, chunk streaming coverage ahead/behind, deterministic landmarks/hints, `sampleTrack`
  matches chunk frames.
- **Bike**: counter-steer direction at speed, lean equilibrium/limits, no low-speed wobble, stable
  straight line at high speed, controlled braking.
- **Car**: load transfer/brake dive/accel squat signs, shift logic, drift recoverability, steering
  speed sensitivity, suspension compression in valid range.

Report after each task: summary of changes, exact test command output (peaks/boost comparison/track
bounds/rail cases), any cross-agent notes (e.g. Visuals must know a changed `sampleTrack`/track datum),
and anything unverified. Unverified claims are not accepted.
