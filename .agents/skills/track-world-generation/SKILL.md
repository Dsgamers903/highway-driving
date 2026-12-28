---
name: track-world-generation
description: Use when changing track spline, elevation, banking, landmark hints, chunk streaming, or sampleTrack in src/mechanics/trackGenerator.ts, or when Visuals reports road/terrain/water seams.
---

# Track Generation Workflow (Mechanics / Codex)

1. Read `docs/references/mechanics/WORLD_GENERATION.md` and `docs/references/mechanics/PHYSICS.md` §6.
2. Inspect `src/mechanics/trackGenerator.ts`, `src/mechanics/index.ts`, `src/mechanics/testPhysics.ts`,
   and how `src/main.js` uses `sampleTrack` for bank roll.
3. Preserve the shared world datum agreed with Visuals:
   - **Sea level = y 0.**
   - Road centerline elevation **y ∈ [6 m, 30 m] at every s**.
   - Grade target **≤ 10–12%**; smooth elevation, no kinks.
   - Road/terrain geometry contract (`TrackChunk` shape in `src/shared/contracts.js`) unchanged.

## Implementation rules

- Generate from a **single deterministic function of arc length `s`** — no chunk-local RNG, no
  `chunkId`/local-frame dependence that breaks boundary equality.
- Smooth low-frequency elevation profile staying inside [6, 30] (design for ≤10% grade margin).
- Seam continuity: exact match of position, tangent, bank, width at chunk boundaries and in `sampleTrack`.
- Smooth curvature/banking; bank sign must match the frames Visuals extrudes (and bridge roll).
- `landmarkHint` regions aligned to chunk boundaries / stable arc-length intervals; no mid-chunk flicker;
  all four hints (`coastal_cliff`, `tunnel`, `overpass`, `open_valley`) reachable; tunnel hints keep
  road high and dry.
- Keep active chunk streaming (first..last) API and deterministic regeneration identical.
- Tunnel/overpass stretches must be safe for Visuals: landform/portal volume fits around road, no low
  underwater section.

## Tests to add/extend in `testPhysics.ts`

- ≥5 km sample: assert `y ∈ [6, 30]` (print min/max), grade ≤ limit (print max), seam continuity of
  position/tangent/bank/width, sampleTrack agreement.
- Chunk streaming contiguity ahead/behind player; deterministic rebuild; hint region alignment and
  all hints seen.
- Run build + test bundle (see `racing-physics` skill) before reporting.

Commit only `src/mechanics/` on `feat/mechanics`. Report changes + exact bounds/grade/test output.
