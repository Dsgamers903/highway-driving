# Agent Study & Reference Index

Both agents share the `.agents/` customizations in this repo:

- **Codex (Mechanics)** discovers skills in `.agents/skills/<name>/SKILL.md` (invoke with `$name`).
- **Antigravity (Visuals)** also reads `.agents/skills/<name>/SKILL.md` (invoke via skill picker / `/name`).
- Both read `AGENTS.md` and the reference docs below.

> **Study before changing code.** This is the coordinator's curated material so Mechanics and Visuals
> stop rebuilding concepts from scratch. Read your role's guide + skill before the next milestone.

## 1. Quick prompts to send the agents

After syncing `main` (which adds these docs), paste:

**To Codex (Mechanics):**
```text
Sync main first: git fetch origin && git merge origin/main (stay on feat/mechanics).
Before any further physics/track edits, study docs/references/README.md (Mechanics section),
docs/references/mechanics/PHYSICS.md, docs/references/mechanics/WORLD_GENERATION.md, and the skills
.agents/skills/racing-physics/SKILL.md + .agents/skills/track-world-generation/SKILL.md.
Read the external references and D:\refs repos listed there. Re-check our current implementation and
testPhysics.ts against those standards, then report a short gap list (what is missing/buggy) before
continuing. Respect workspace + license rules (GPL/AGPL repos reference-only; no copying).
```

**To Antigravity (Visuals):**
```text
Sync main first: git fetch origin && git merge origin/main (stay on feat/visuals).
Before further visual work, study docs/references/README.md (Visuals section),
docs/references/visuals/GRAPHICS.md, docs/references/visuals/ASSETS.md, and the skills
.agents/skills/visual-quality-bar/SKILL.md, world-terrain-pipeline, photo-assets-blender,
realistic-rendering. Check Blender/network availability and read the references/assets sources listed.
Compare current output against the quality bar, then report a short gap list (world fixes, assets,
reflections, vehicles, Japanese Spring, free camera) before continuing. Respect workspace/license rules.
```

---

## 2. Skills inventory

| Skill | For | Use when |
|---|---|---|
| `.agents/skills/racing-physics/SKILL.md` | Codex | Vehicle dynamics, tyres, suspension, drivetrain, boost, rail impulses, physics tests |
| `.agents/skills/track-world-generation/SKILL.md` | Codex | Track spline/elevation/bank/hints/streaming/sampleTrack |
| `.agents/skills/visual-quality-bar/SKILL.md` | Antigravity | Any rendering/world/asset/vehicle/preset/camera work |
| `.agents/skills/world-terrain-pipeline/SKILL.md` | Antigravity | Terrain seams/fins, tunnels, ocean y=0, chunk streaming |
| `.agents/skills/photo-assets-blender/SKILL.md` | Antigravity | Sourcing licensed CC0 assets, PBR textures, Blender CLI, GLB optimization, credits |
| `.agents/skills/realistic-rendering/SKILL.md` | Antigravity | Vehicles/materials, crisp real-time reflections, Japanese Spring, free orbit camera |

Reference docs:
- `docs/references/mechanics/PHYSICS.md` — full physics + collision + boost + test guide.
- `docs/references/mechanics/WORLD_GENERATION.md` — continuous track/elevation/seam rules.
- `docs/references/visuals/GRAPHICS.md` — world rendering, assets, vehicles, reflections, Japanese Spring, camera.
- `docs/references/visuals/ASSETS.md` — CC0 sources, Blender/glTF pipeline, runtime budget.

---

## 3. Mechanics (Codex) study list

### 3.1 Must read (in order)
1. `AGENTS.md`, `src/shared/contracts.js`, current `src/mechanics/*` (including `testPhysics.ts`).
2. `docs/references/mechanics/PHYSICS.md` + `WORLD_GENERATION.md`.
3. Marco Monster — *Car Physics for Games*:
   <https://asawicki.info/Mirror/Car%20Physics%20for%20Games/Car%20Physics%20for%20Games.html>
4. Brian Beckman — *The Physics of Racing* parts 1, 2, 7, 8, 10, 11, 24, 25:
   <http://lotus-europa.com/contents.html>
5. Edy's Pacejka '94 guide + anti-roll bars:
   <https://www.edy.es/dev/docs/pacejka-94-parameters-explained-a-comprehensive-guide/> ,
   <https://www.edy.es/dev/2016/04/anti-roll-bars-exposed>
6. PhysX Vehicles manual:
   <https://nvidia-omniverse.github.io/PhysX/physx/5.4.1/docs/Vehicles.html>

### 3.2 Reference repos (`D:\refs\`)

| Repo | Study these files | License / use |
|---|---|---|
| `librecorsa/librecorsa` | `src/lib/sim/ac-tyre.ts` + surrounding `src/lib/sim/` physics | AGPL-3.0 — **reference only, never copy code** |
| `JoltPhysics` | `Jolt/Physics/Vehicle/VehicleConstraint.cpp`, `WheeledVehicleController.cpp`, `Wheel.cpp`, `VehicleEngine/Transmission/Differential`, `VehicleAntiRollBar.h` | MIT — concepts/attribution ok |
| `JoltPhysics.js` | `Examples/vehicle_wheeled.html` | MIT |
| `bullet3` | `src/BulletDynamics/Vehicle/btRaycastVehicle.cpp`, `btDefaultVehicleRaycaster.cpp`, `btWheelInfo.h` | zlib |
| `chrono` (optional) | `chrono_vehicle/tire/*` (`ChPacejkaTire`, `ChFialaTire`, `ChTMeasyTire`), `wheeled_vehicle/*`, `powertrain/*` | BSD-3 — formulas/architecture |
| `Open-Grid` (optional) | `docs/mf62.md`, `packages/vehicle-physics/`, `core/` tyre evaluator + tests | Code Apache-2.0; art CC-BY-NC |
| `VDrift` + `VDrift/pacejka` | `src/physics/cartire2.h`, `docs/Car_parameters.md`, `docs/Tire_parameters.md`, `cartire.h` | GPL-3.0 — **reference only** |
| `spacejack/carphysics2d` | `Car.js` / `marco/` | MIT |
| `ArcadeCarPhysics` | README patterns (speed curve, Ackermann, anti-roll, handbrake) + its reading list | check license before copying |
| `motorcycle-forces-simulator` | physics modules (`lean`, `countersteer`, `traction`, `gearbox`, wheelie/stoppie) | check license before copying |
| `motorcycle_model` (TUM) | multibody + roll-angle controller | LGPL — reference only |
| `himalayan-450` (optional) | `sim/` Rust core, `research/` | check license |
| `EricCabrol/VehicleDynamics` | Pacejka notebooks | reference |
| `awesome-car-simulation`, `awesome-game-physics` | discovery index | — |

Clone commands (shallow, outside the project so nothing gets committed):
```powershell
mkdir D:\refs -Force; cd D:\refs
git clone --depth 1 https://github.com/jrouwe/JoltPhysics.git
git clone --depth 1 https://github.com/jrouwe/JoltPhysics.js.git
git clone --depth 1 https://github.com/librecorsa/librecorsa.git
git clone --depth 1 https://github.com/bulletphysics/bullet3.git
git clone --depth 1 https://github.com/VDrift/vdrift.git
git clone --depth 1 https://github.com/VDrift/pacejka.git
git clone --depth 1 https://github.com/spacejack/carphysics2d.git
git clone --depth 1 https://github.com/avnath13/motorcycle-forces-simulator.git
git clone --depth 1 https://github.com/TUMFTM/motorcycle_model.git
# larger/optional:
git clone --depth 1 --filter=blob:none --sparse https://github.com/Konstantinos-Chatzistavrou/Open-Grid.git
cd Open-Grid; git sparse-checkout set docs packages/vehicle-physics core; cd ..
```

### 3.3 Mechanics study questions (be able to answer before coding)
- What are slip ratio, slip angle, and combined slip, and how do they map to forces in our car and bike?
- Why does load transfer change grip balance, and where do `gForce`, `pitch`, `suspensionCompression` come from?
- How does engine torque × gearing × wheel radius produce drive force, and what limits top speed?
- What is correct rail impulse response (normal vs tangent), and why must heading never snap to forward?
- How is boost measurably different from normal throttle (acceleration + top speed + smooth release)?
- How do we guarantee continuous track elevation in [6, 30] m, grade ≤ 12%, and seamless chunks/sampleTrack?
- What does `testPhysics.ts` assert for each of these, and how do we prove it?

---

## 4. Visuals (Antigravity) study list

### 4.1 Must read (in order)
1. `AGENTS.md`, `src/shared/contracts.js`, current `src/visuals/*`, `src/main.js` (read-only; how bridge calls visuals).
2. `docs/references/visuals/GRAPHICS.md` + `ASSETS.md`.
3. Three.js r174 docs/examples: `webgl_materials_physical_clearcoat`,
   `webgl_loader_gltf_compressed`, `webgl_postprocessing_gtao`,
   `webgl_postprocessing_unreal_bloom` (deferred), `webgl_shadowmap_csm`,
   `Reflector.js` / `Water.js`, `OrbitControls.js` (reference only).
4. Asset sources: <https://polyhaven.com>, <https://ambientcg.com>, Sketchfab CC0/CC-BY filter.
5. Real-world & game references (study only, do not copy assets):
   - Real passes: Irohazaka, Hakone Turnpike, Mt. Haruna/Akina, Mt. Akagi, Shomaru Pass.
   - Games: Gran Turismo 7 (lighting/paint/touge/Scapes), Forza Horizon (foliage density/lighting),
     Assetto Corsa touge mods (road feel/markings), Driveclub (wet/atmosphere).

### 4.2 Asset & tool sources
- **Poly Haven** (CC0): HDRIs + PBR textures + scanned props/rocks/trees/buildings — <https://polyhaven.com>
  (API: `https://api.polyhaven.com`).
- **ambientCG** (CC0): PBR materials — <https://ambientcg.com>.
- **Sketchfab** (CC0/CC-BY filter): vehicles, props, signs, trees, buildings — <https://sketchfab.com>.
- **Blender** CLI: `blender --version` or `C:\Program Files\Blender Foundation\...`; headless
  `blender --background --python script.py` for cleanup, decimation, LODs, UV, baking, GLB export.
- **glTF-Transform**: `npx @gltf-transform/cli optimize ...` (Draco/meshopt + WebP/KTX2).
- **Three.js loaders**: `GLTFLoader`, `DRACOLoader`, `KTX2Loader`, `MeshoptDecoder`.
- **Credits**: every third-party asset recorded in `public/assets/CREDITS.md` (URL, author, license, files).

### 4.3 Visual study questions
- Why did terrain fins/gaps and submerged tunnels happen, and how does a single continuous world-space
  height field + ocean at y=0 fix them?
- What makes a Japanese touge read as authentic (road markings, guardrails/delineators, retaining walls,
  mixed sakura/cedar forest, roadside details, layered mist, lighting/palette)?
- How do we make wet-road and paint reflections crisp and smooth without 128 px/laggy cube updates
  (planar/SSR + high-res PMREM/probe)?
- How do we replace placeholder models/textures with credited CC0/CC-BY photo-scanned PBR assets and
  optimize them with Blender/glTF-Transform for runtime?
- How should the free/orbit camera work (`C` toggle, right-drag orbit, wheel zoom, damping, recenter)
  without breaking driving input or double-applying bank roll?
- What must be disposed on preset switch, and how do we verify zero console errors + clean round-trip?

---

## 5. License policy (both agents)

- GPL/AGPL code (VDrift, LibreCorsa, TORCS, Speed Dreams, TUMFTM model): **read-only reference**.
  Learn the equation/approach; write independent TypeScript. Do not copy source or comments.
- Permissive (MIT, zlib, BSD-3, Apache-2.0): may adapt with attribution/NOTICE where required.
- Assets: CC0 preferred; CC-BY with credits in `public/assets/CREDITS.md`; no copyrighted game rips.
- Never commit third-party reference clones into this repo; keep them in `D:\refs\`.

## 6. Verification bar (both agents)

- `npm run build` passes (strict tsc + Vite). Mechanics: `testPhysics.ts` exits 0. Visuals: main app +
  preview at `http://127.0.0.1:5173/` with zero console errors and clean preset round-trip.
- Claims must be backed by test output and/or screenshots; if something couldn't be verified
  (sandbox/network/Blender blocker), state it plainly.
