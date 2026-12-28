---
name: world-terrain-pipeline
description: Use when fixing or building terrain, road embankments, cliffs, tunnels, ocean/water, chunk seams, or streaming geometry in src/visuals/world/. Ensures the world is continuous and above sea level.
---

# World & Terrain Pipeline (Visuals / Antigravity)

Read `docs/references/visuals/GRAPHICS.md` §1–§2 first. Shared datum: **sea level y = 0; road centerline
y ∈ [6, 30] m** (from Mechanics `sampleTrack`/TrackChunk); ocean at **y = 0**.

## Root causes to eliminate

- Per-chunk terrain built from chunk-local hint weights / `chunkId` noise -> mismatched boundary
  heights, cracks, floating sheets, 80 m fins.
- Ocean at y ≈ -14 while road elevation can drop below it -> submerged road/tunnel.
- Per-chunk tunnel vaults with abrupt open ends / terrain poking through -> black holes/overlaps.

## Required architecture

1. **Continuous deterministic world-space field**
   - One height function `H(x, z)` (or keyed by arc-length `s` + signed lateral offset `d`) shared by
     all chunks; never chunk-local kernels or `chunkId`-dependent boundary values.
   - Adjacent chunks evaluate identical heights at shared boundary vertices. Compute normals from the
     same field. Add narrow downward edge skirts/overlap if needed to hide floating-point cracks.
   - Blend from road shoulder outward smoothly: reliable embankment first, then cliff/hill/valley
     profile; cap height and slope (no sheer fins); ensure road/terrain never intersect.
2. **Landforms**
   - Coastal cliff: ridge on land side, ocean descent on sea side (choose consistent side per hint);
     open_valley: rolling hills; overpass: gentle ground + piers; tunnel: believable hill/landform
     covering the bore. Use smooth noise + smooth hint blending over distance, not binary chunk switch.
3. **Tunnels**
   - Build proper portals (portal wall/arch, retaining wing walls) + continuous bore (interior walls,
     ceiling, subtle ribs/lights) aligned to the road frames; terrain/landform sits over/around, never
     penetrates the bore or road; interior readable (not black), portal lit in night preset.
   - Road inside tunnel stays above sea level (Mechanics guarantees y ≥ 6 m).
4. **Ocean**
   - Single water surface at y = 0 (or horizon-appropriate water), only rendered where appropriate
     (seaward side / horizon); terrain shoreline slopes smoothly below y = 0; no water over road,
     tunnel, or terrain interior. Check far horizon edges from free camera zoom-out.
5. **Streaming & memory**
   - `syncTrackChunks` adds/removes/updates chunk groups incrementally; seams remain continuous while
     driving across; removed/wrapped chunks dispose GPU resources; deterministic regeneration of a
     chunk matches its neighbors exactly.
   - Foliage/props grounded to the same continuous height field (not separate approximate heights).

## Verification

- Drive through `coastal_cliff`, `tunnel`, `overpass`, `open_valley`, and multiple chunk seams in all
  three presets (at least Chill + Night + Spring).
- Screenshots: seam close-up, tunnel approach/inside, ocean/shoreline, free-camera wide view.
- No gaps, floating sheets, inverted triangles, water-over-road, black portal holes, or popping.
- `npm run build` passes; zero console errors; preset switch round-trip clean.
