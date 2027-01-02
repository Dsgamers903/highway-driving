# Integration Log

Record of merge and integration work done by the temporary Full-stack Integrator (Buffly).

---

## 2027-01-02 — Switch workspace to `main`

**Goal:** Check out `main` in `D:\Projects\bike racing game`.

**State found:**
- Workspace was on `feat/visuals` (`57dd108`) with uncommitted changes.
- `main` (`63aeeb0`) was checked out in `D:/AI-Tools/Codex/visualizations/2026/12/28/01a2be62-1ea0-78d2-ba06-0b1a1ebfc35f/integration-worktree`.

**Actions:**
1. Verified the integration worktree was clean, then removed it with `git worktree remove`. This freed `main`.
2. Saved the uncommitted `feat/visuals` changes with `git stash push -u -m "wip feat/visuals before switch to main"` (now `stash@{0}`).
3. Ran `git checkout main`.

**Result:** `main` checked out at `63aeeb0`, up to date with `origin/main`. Stash `stash@{0}` still holds the visual changes from before this session.

---

## 2027-01-02 — Check `main` against agent branches

All local and remote refs matched (`git ls-remote` agreed with local branches).

| Branch | Commits ahead of `main` | Status |
|---|---|---|
| `feat/visuals` | 0 | merged |
| `feat/mechanics` | 0 | merged |
| `feat/visuals-m4` | 2 (`ca7f871`, `407a405`) | not merged |
| `feat/mechanics-handling` | 1 (`481e6fc`) | not merged |
| `feat/mechanics-m2` | 1 (`c8fc958`) | not merged |

All 5 extra commits were separate patches (`git cherry` marked each as `+`). None were already in `main`.

---

## 2027-01-02 — Merge visuals and mechanics into `main`

**Order:** `feat/visuals-m4` -> `feat/mechanics-handling` -> `feat/mechanics-m2`.

### 1. `feat/visuals-m4`
- Merge commit `48fd03c`.
- Clean merge, no conflicts. 19 files changed, +778/-161.
- `npm run build` passed.

### 2. `feat/mechanics-handling`
- Merge commit `487043c`.
- Clean merge, no conflicts. 6 files changed, +164/-7.
- Added `src/mechanics/profilePhysics.ts`.

### 3. `feat/mechanics-m2`
- Merge commit `2c99666`.
- One conflict in `src/mechanics/vehicles/tires.ts` (both branches added constants at the same line).
- Resolution: kept both sides.
  - Handling: `LOAD_SENSITIVITY = -0.10`, `RELAXATION_LENGTH = 0.48`
  - m2: `YAW_DAMPING = 0.35`
- `src/mechanics/vehicles/shared.ts` auto-merged with both changes present (handbrake grip parameter and low-speed lean scaling).

---

## 2027-01-02 — Conflict fix: guardrail boundary vs road-edge clamp

**Problem found by `testPhysics.ts` after merging both mechanics branches:**
`Error: Insufficient sustained rail contact: 0`

**Cause:**
- `feat/mechanics-handling` alone passes the rail test (74 contacts). Its test expects the car to slide along the guardrail at road edge + shoulder.
- `feat/mechanics-m2` changed `resolveCollision` to clamp the car center to the asphalt edge (`roadWidth / 2`). With that, the car can never reach the guardrail, so the rail-slide test scenario never touches the rail.
- Visuals draw the guardrail at `roadWidth / 2 + shoulderWidth` (`src/visuals/world/roadBuilder.ts`). The m2 clamp would act like an invisible wall about 1.4 m before the visible barrier.
- Both branches passed their own tests because each test was written for its own boundary definition.

**Decision:** Keep the guardrail boundary (matches Visuals and old `main` behaviour). Keep m2's improved collision code (continuous projection, impulse response, contact skin).

**Changes (commit `522ac23`):**
- `src/mechanics/collision.ts`
  - Limit restored to `roadWidth / 2 + shoulderWidth + 0.14 - halfWidth`.
- `src/mechanics/testPhysics.ts`
  - Rail case assertion now compares against the guardrail limit instead of `roadWidth / 2`.
  - Sustained contact counter now uses `limit - 0.03`, because the new resolver parks the car at `limit - CONTACT_SKIN` (`0.025 m`). No assertion was removed.

**Checks:**
- `npm run build` passed.
- `testPhysics.ts` (bundled with esbuild, run in Node) passed:
  - 600-frame loop, peak 119.7 km/h
  - Rail boundary: 12 speed/side cases and 69 km/h deflection
  - Sustained rail contact: 360 contacts, recovery passed
  - High-speed bank/grade and rapid-switch run: peak 191.6 km/h, 249 bank and 669 grade samples
  - Flat-road top speeds: car 180.0 / 212.4 km/h (normal/boost), bike 208.8 / 246.4 km/h
- Not checked: dev server start and in-browser visuals. The guardrail alignment is verified from code only.

---

## 2027-01-02 — Combined mechanics branch

- Created `feat/mechanics-m3` at `522ac23` (the merged `main` tip that contains visuals m4, mechanics handling and mechanics m2 plus the conflict fix).
- Old branches `feat/mechanics-handling`, `feat/mechanics-m2`, `feat/mechanics` and worktrees are kept as they were.
- `AGENTS.md` updated with the temporary Full-stack Integrator role and branch layout entries.

---

## 2027-01-02 — Browser check of merged build

Dev server: `npm run dev -- --host 127.0.0.1 --port 5173` (Vite 6.4.6, answered HTTP 200).
Checked in the local browser at http://127.0.0.1:5173/:
- `chill-morning` — road, sky, pines, guardrails and the car render.
- `night-dystopian` — neon highway signs, city buildings, wet road reflections and the car render.
- `japanese-spring` — cherry trees, utility poles, torii gate, guardrails and the car render.
- Guardrail contact: held `W` to 177 km/h, the car drifted onto the shoulder and stopped against the left guardrail, then steered right back across and stopped against the right guardrail with its wheels on the shoulder. The car reached the visible rail, not an invisible wall at the asphalt edge. HUD speed and distance updated; no console errors and sampled asset requests returned 200.
- Not checked: bike, other vehicle presets, long play session, frame rate.

---

## 2027-01-02 — Handling, speed feel, particle effects and model textures

User reported: car spun and glitched at ~10 s after a guardrail hit while holding `W`, bike steering stiff and glitchy, speed meter jumped too fast, no proper particles, plain model textures.

### Mechanics (`src/mechanics/`)
- `vehicles/config.ts`: car launch acceleration 15 → 8 m/s², bike 21 → 11.5 m/s². Acceleration now falls off with speed (`1 - 0.72 * ratio^1.35`). Car 0–100 km/h now takes about 5–6 s instead of about 2 s.
- `vehicles/shared.ts`: added a 0.16 s torque cut on each gear change (`shiftTimer`), speed-sensitive car steering denominator 12 → 8, and grip-limited bike steering lock so full input asks for about 1G at speed instead of maxing out the lean. Bike grip 1.04 → 1.18, smoother lean rate.
- `vehicles/tires.ts`: added a self-aligning yaw term that turns the nose toward the direction of travel; this stops a rail scrape from rotating into a spin.
- `collision.ts`: surface type is now read from the road frame offset. A car touching the rail stays on shoulder grip instead of dropping to offroad grip.
- `types.ts`: optional `shiftTimer` field.
- Root cause of the 10 s spin (reproduced headless): a shallow rail contact with no steering left the car at an angle while the collision forced velocity along the rail. Offroad grip plus a neutral tyre balance let the slip grow until the car rotated 180°. With the fixes, 4°/10°/15°/40° rail contacts settle back onto the road instead of spinning.

### Visuals (`src/visuals/`)
- New `particles/vehicleParticles.ts`: pooled GPU point-sprite system with soft textures — tyre smoke on drift/hard braking, dust on shoulder/off-road, additive sparks on rail scrape. Wired into `index.ts`, disabled by `enableSoftParticles`, disposed on shutdown.
- `vehicles/materials.ts`: added procedural tyre tread map + normal map, carbon-weave normal map, and env-map updates for more materials.
- `vehicles/carVisual.ts`, `bikeVisual.ts`: GLB materials now map to the shared PBR library (paint with flake, carbon, tyres, chrome, rims, gold forks, lights), so the car and bike models get real material detail.

### Checks
- `node /tmp/testPhysics.mjs`: passed. 600-frame peak 101.3 km/h; high-speed run peak 182.4 km/h, 330 bank / 941 grade samples, 360 sustained rail contacts; car flat top speed 164.4 km/h normal / 192.6 boost, bike 193.3 / 231.5; 1 s boost ratio 1.57x.
- `npm run build`: passed.
- Browser: page reloads with no console errors. Live driving could not be re-tested because the browser tab paused while hidden; screenshots after the change were limited to the first frame.

---

## Notes for next agents

- `main` is 8 commits ahead of `origin/main`. Not pushed.
- `stash@{0}` ("wip feat/visuals before switch to main") holds old uncommitted `feat/visuals` work from before this session. Pop it on `feat/visuals` if needed; do not drop it blindly.
- Worktrees still exist for `feat/mechanics-handling`, `feat/mechanics-m2`, `feat/mechanics` and `feat/visuals-m4`.
- The physics harness has no npm script. Run it with:
  `./node_modules/.bin/esbuild src/mechanics/testPhysics.ts --bundle --format=esm --platform=node --outfile=/tmp/testPhysics.mjs && node /tmp/testPhysics.mjs`

---

## Follow-up: remaining car spin under full throttle

User reported the car spin glitch was still present. Headless tests with `W` only were stable at the start and at 3.6–4.08 km, so a random-input fuzz run (40 runs, random throttle, brake, steering, boost, handbrake) was used to find the remaining path.

### Root cause
- Spin reproduced on the shoulder at 50–150 km/h with the throttle held: the combined-slip formula in `vehicles/tires.ts` let drive force use up to 98% of tyre capacity, so under hard acceleration the rear tyres had almost no sideways grip left. Yaw from a rail scrape or road curve then kept growing instead of damping.
- The self-aligning yaw term (sideslip × 1.8) was too weak to stop that yaw once the tyres were saturated.

### Fix (`src/mechanics/vehicles/tires.ts`)
- `LONGITUDINAL_GRIP_LIMIT = 0.78`: drive/brake force may use at most 78% of tyre capacity. At least about 60% of sideways grip stays available under full throttle.
- Self-aligning yaw term 1.8 → 4.5, so a slide points the nose back along the direction of travel faster.
- No change to top speed, boost, steering limits or the acceleration curve.

### Checks after this fix
- Physics harness: passed (exit 0). 600-frame peak 101.1 km/h; high-speed run 182.6 km/h, 367 bank / 913 grade samples, 360 sustained rail contacts; car top 164.4 km/h normal / 192.6 boost, bike 193.3 / 231.5; 1 s boost ratio 1.57x.
- Fuzz test headless: 120 random runs × 20 s (random throttle, brake, steering, boost, handbrake, start points 0–4.5 km). Zero zero-steer spins above 60° heading error when no handbrake was used in the last 3 s. One spin followed a handbrake drift at 100 km/h, which is intended drift behaviour.
- `W`-only runs from 3.6–4.08 km: worst heading error 9.7–14.1°, no spin, car stays on the shoulder and keeps moving.
- `npm run build`: passed.

### Texture research (researcher-web)
- CC0 sources found on ambientCG: Paint 001 (paint), Fabric 004 (carbon weave), Rubber 003 (rubber), Metal 051 A (brushed alloy), Plastic 006 (dark trim), Metal 049 A (clean metal). Poly Haven: Asphalt Track (CC0).
- No verified CC0 tyre tread/sidewall set or true chrome texture; no verified CC0 sport bike/GT coupe model. Kenney Racing Kit is CC0 but stylised.
- Not integrated yet; current model materials are procedural.

---

## Vehicle CC0 textures integrated

User asked to integrate the CC0 texture sources found by the research agent.

### Assets (`public/assets/textures/vehicle/`, 5.5 MB, 1K JPG)
- paint_001/normal.jpg (ambientCG Paint001, CC0) — clearcoat normal on paint.
- fabric_004/{albedo,normal,roughness}.jpg (ambientCG Fabric004, CC0) — carbon weave.
- metal_051a/{normal,roughness}.jpg (ambientCG Metal051A, CC0) — brushed alloy rims.
- plastic_006/{albedo,normal,roughness}.jpg (ambientCG Plastic006, CC0) — dark trim.
- metal_049a/{normal,roughness}.jpg (ambientCG Metal049A, CC0) — chrome surface marks.
- Rubber003 (ambientCG) and Poly Haven Asphalt Track were not added: the tyre keeps its procedural tread map (the rubber set has no tread pattern) and the road uses the existing Poly Haven asphalt.
- `public/assets/CREDITS.md` updated with folder, asset ID, source link, license and use.

### Code (`src/visuals/vehicles/materials.ts`)
- Textures load asynchronously with TextureLoader; the existing procedural maps stay as fallback until each photo texture is ready, and if a load fails. Correct color spaces: albedo sRGB, normal/roughness linear.
- Paint: `clearcoatNormalMap` = Paint001 normal (flake base normal kept). Carbon: albedo + normal + roughness replaced by Fabric004. Alloy rims: normal + roughness. Dark trim: albedo + normal + roughness. Chrome: normal + roughness.
- All loaded textures are disposed in `dispose()`; a load that finishes after dispose disposes itself.

### Checks
- `npm run build`: passed.
- Dev server serves the new texture files and the page loads with no console errors.
- Visual look could not be checked in a screenshot: the preview tab is hidden, so the page is not drawn. User should reload and check car/bike close-up.

---

## Review of commits 1a68b0b and d955a3e

### Mechanics (`1a68b0b`)
- Reviewed `vehicles/tires.ts`: only two values changed (grip limit 0.78 and self-align 4.5) plus one constant and comment. Both are used and tested. No change.

### Visuals (`d955a3e`) — simplified
- Live check: headless Edge screenshots of the visuals preview page (car and bike, 3/4, side, wheel close-up, Chill Morning and Japanese Spring). Carbon weave on the car spoiler/splitter, brushed alloy rims and dark trim render correctly. The car red paint and bike blue paint look clean.
- Removed `paint_001/normal.jpg` (1.5 MB). The visible GLB paint in `carVisual.ts` and `bikeVisual.ts` makes its own material and never used this map; the procedural flake normal is still used.
- Removed `metal_049a` normal/roughness (0.6 MB). Chrome is mirror-like at roughness 0.12 and the marks were not visible on the small chrome parts.
- Removed `plastic_006/normal.jpg` (0.7 MB). The trim keeps albedo + roughness only.
- `materials.ts`: replaced the per-map callback helper with `loadVehicleMap(material, slot, file, repeat, options)`. Texture set is now 7 files, 2.8 MB (was 5.5 MB, 11 files).
- `public/assets/CREDITS.md` updated to the files kept.
- Checks: `npm run build` passed; screenshots taken again after the change; physics untouched (harness not re-run for a visuals-only edit).
