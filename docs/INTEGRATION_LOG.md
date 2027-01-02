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
