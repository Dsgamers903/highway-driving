# Track & World Generation Reference — Mechanics (Codex)

This covers `src/mechanics/trackGenerator.ts` and the shared geometry contract with Visuals.
Full physics guidance lives in `./PHYSICS.md`.

## Shared datum (agreed with Visuals)

- **Sea level = y 0** (the ocean plane in Visuals sits at y = 0).
- Road centerline elevation must stay **y ∈ [6 m, 30 m]** at every sampled arc length `s`.
- Target max highway grade **≤ 10–12%** (`|dy/ds|`); smooth vertical curves, no kinks.
- Road width / shoulder widths stay consistent with `TrackChunk` data and `ROAD_WIDTH` conventions;
  Visuals extrudes exactly the frames you publish.

## Why the previous generator broke the world

- Elevation could dip below sea level, so road and tunnel appeared underwater.
- Large form changes / hint-region changes could create abrupt vertical profile breaks.
- Chunk-local logic (if extended differently per chunk) risks seams that don't line up with neighbouring
  chunks; Visuals then tries to stitch mismatched cross-sections, producing fins/gaps.
- Visuals fixes terrain itself in `src/visuals/` (world-space continuous terrain), but **Mechanics is the
  source of truth for the road/spine**, so every frame sample must be identical from either side of a seam.

## Required generator behavior

1. **Continuous deterministic profile** keyed by arc length `s` (not by chunk index or local frame):
   - Elevation `y(s)` = smooth base elevation + low-frequency deterministic undulation (e.g. sum of
     a few sines/hash-based smooth noises with wavelengths ≥ 200–400 m, amplitudes small enough to stay
     inside [6, 30]), optionally clamped with a smooth soft-limit so no flat clipping kinks.
   - Ensure `6 <= y(s) <= 30` for all s (including chunk seams and extrapolated active chunks).
   - Check grade numerically: `|y(s+ds) - y(s)| / ds <= 0.12` (design for ≤ 0.10 with margin).
2. **Seamlessness**:
   - Adjacent chunks share identical boundary position, tangent, bank, width, and sample values at seam `s`.
   - Frames generated from the same pure function `sampleTrack(s)` / chunk builder — no per-chunk RNG.
   - Chunk indices increase as player moves toward -Z; active window (first..last) unchanged per contract.
3. **Curvature & bank**:
   - Smooth spline curves (Catmull-Rom / Hermite / sin-based yaw integration) with bounded curvature.
   - Bank angle smooth and gradual, returns to zero through transitions; deterministic.
   - Bank sign consistent between `sampleTrack` and the track frames/meshes, so the bridge's bank roll
     matches the road surface Visuals renders.
4. **Landmark hints**:
   - Region assignment aligned to chunk boundaries / arc-length intervals; no flicker or hint change
     mid-chunk causing a frame glitch.
   - All hints remain reachable within a few km: `coastal_cliff`, `tunnel`, `overpass`, `open_valley`.
   - Keep landmark region lengths reasonable (multiple chunks) and transitions smooth.
5. **Streaming**:
   - `getActiveTrackChunks()` returns deterministic active chunks covering ahead and behind the player.
   - Removing/re-adding a chunk due to crossing back over a seam reproduces identical geometry.
   - `sampleTrack` used by `src/main.js` (bank roll) agrees with chunk frames.
6. **Tunnel / overpass soundness**:
   - Road elevation inside `tunnel` hints stays well above sea level (≥ 6 m) so Visuals can place a
     landform and portals without water overlap.
   - Overpass sections keep enough clearance/grade sanity for piers.

## Track tests required in `testPhysics.ts`

- Sample `sampleTrack`/frames every 1–2 m over ≥ 5 km:
  - `y` within `[6, 30]` (assert min/max and report them).
  - max grade within limit (assert and report value).
  - position/tangent/bank/width continuity at every chunk seam (tight tolerances).
  - chunk streaming: active chunk ids contiguous, covering window around player as they advance.
  - determinism: regenerating same chunk / restarting produces identical values.
  - `sampleTrack` matches chunk frame at seam and interior points.
  - Landmark hints: chunk-aligned regions, no abrupt single-frame flips; all four hints appear somewhere
    in a reasonable test distance (or document periodic cycle).
- Keep tests fast (seconds) and exit non-zero on failure.

## Reference concepts

- ASAM OpenDRIVE road geometry concepts: reference line (s), planView (curvature/heading), elevation
  profile, lateral profile/superelevation (bank) — useful mental model for continuous `s`-keyed data.
- Catmull-Rom / cubic Hermite interpolation for smooth curvature; clamp derivatives at seams.
- Existing `src/mechanics/trackGenerator.ts` is the baseline; evolve it rather than introducing a second
  conflicting track source.
