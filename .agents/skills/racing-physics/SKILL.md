---
name: racing-physics
description: Use when implementing, reviewing, or tuning vehicle physics in src/mechanics/ — tyres, suspension, drivetrain, boost, rail collisions, bike counter-steer, or physics regression tests. Do not use for rendering or UI work.
---

# Racing Physics Workflow (Mechanics / Codex)

Before changing vehicle physics or collisions:

1. Read `docs/references/mechanics/PHYSICS.md` (full guidance + external references).
2. Re-read `src/shared/contracts.js` (READ-ONLY) and the current files in `src/mechanics/`
   (`vehicles/shared.ts`, `car.ts`, `bike.ts`, `collision.ts`, `engine.ts`, `testPhysics.ts`).
3. Check reference implementations in `D:\refs\` if present (Jolt Physics, LibreCorsa, Bullet3,
   VDrift, Open-Grid, motorcycle repos). **GPL/AGPL repos (VDrift, LibreCorsa) are reference-only**:
   derive the formula/idea and write our own TypeScript; never paste their code.
4. Keep scope to `src/mechanics/`, headless only, strict `.ts`.

## Required engineering standards

- **SI units + fixed 60 Hz accumulator** with interpolation; frame-rate independent (test 1/60 vs 1/120).
- **Rotation = yaw + pitch only** in telemetry; the bridge adds bank roll. Do not add bank roll.
- **Tyre model**: slip ratio + slip angle, Pacejka-style force curves, load sensitivity, combined-slip
  friction ellipse, lateral relaxation lag, stable low-speed behaviour. Surface grip/rolling resistance
  changes for asphalt/shoulder/offroad with smooth blending.
- **Weight transfer / suspension**: load transfer affects axle grip; acceleration squat, braking dive,
  cornering roll; stable spring-damper response; valid `suspensionCompression` order [FL, FR, RL, RR].
- **Drivetrain**: engine torque curve, auto-shift with hysteresis, engine braking tied to RPM/gear,
  aero drag, rolling resistance, traction limits, reverse logic.
- **Bike**: counter-steer at speed, lean equilibrium `tan(phi) = v^2*kappa/g` clamped ~45–50°, smooth
  lean transitions, low-speed stability, controlled braking, launch wheelie feel retained.
- **Steering**: speed-sensitive limits + rate limiting (car); no instant robotic snapping.

## Guardrail collision (critical)

Never overwrite heading/steer to road-forward. Use impulse response:
- Compute inward road normal and tangent from the actual banked/curved track frame.
- Remove only outward normal velocity (restitution ~0–0.05); preserve tangential velocity.
- Apply tangential scrub from rail friction bounded by normal impulse/impact severity; shallow glance
  keeps most speed, head-on loses substantial speed. Never add energy.
- Optional small yaw-rate impulse proportional to normal impulse; heading stays controllable and the
  vehicle can steer away immediately.
- Position correction with skin, stable over repeated contact, no jitter/tunnelling/launch/NaN.

## Boost (must be obvious)

Shift boost = overboost: ~1.5–1.7× acceleration and +15–20% top speed vs normal (car ~205–220 km/h,
bike ~240–255 km/h while boosted; stay within test bounds < 280 km/h). Smooth ramp-in/out; normal
throttle and braking unaffected; returns to normal top speed/drag on release.

## Workflow

1. Add/extend regression cases in `src/mechanics/testPhysics.ts` for the behaviour you change.
2. Implement the smallest coherent change; verify signs/units carefully.
3. Run:
   ```powershell
   npm run build
   npx esbuild src/mechanics/testPhysics.ts --bundle --platform=node --format=esm --outfile="$env:TEMP\mech-test.mjs"
   node "$env:TEMP\mech-test.mjs"
   ```
4. Tests must exit non-zero on failure and cover no-NaN, contract shape, frame-rate independence,
   rail cases, boost comparison, and track rules.
5. Commit only `src/mechanics/` on `feat/mechanics` and report: changes, exact test output
   (peak speeds, boost comparison, rail cases, track bounds/grade), remaining cross-agent notes.

Never claim a fix is verified unless build + tests (and live browser when relevant) actually passed.
