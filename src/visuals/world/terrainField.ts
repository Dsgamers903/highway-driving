// Continuous, deterministic world-space terrain & ocean corridor math.
// Every height is a pure function of world (x, z) and lateral distance from
// the road edge — zero chunk-local kernels, zero chunkId noise, so adjacent
// chunks share bit-identical boundary vertices, heights, and normals.

import type { LandmarkHint } from '../types';

export const SEA_LEVEL_Y = 0.0;

export interface HintWeights {
  open_valley: number;
  coastal_cliff: number;
  overpass: number;
  tunnel: number;
}

/** Smooth cubic Hermite factor in [0, 1]. */
function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Deterministic multi-octave world-space relief (continuous across ALL chunk borders).
 * Keyed exclusively on world (x, z).
 */
export function worldFbm(wx: number, wz: number): number {
  const a = Math.sin(wx * 0.017 + wz * 0.013) * Math.cos(wz * 0.019 - wx * 0.009);
  const b = Math.sin(wx * 0.043 - wz * 0.037 + 1.7) * 0.5;
  const c = Math.cos(wx * 0.089 + wz * 0.071 + 0.6) * 0.25;
  return (a + b + c) / 1.75; // roughly in [-1, 1]
}

/**
 * Computes continuous world-space landmark weights strictly from world Z
 * (matching the 240m region cadence: open_valley -> coastal_cliff -> overpass -> tunnel)
 * with smooth 65m cross-fades across region transitions — zero abrupt cliff walls!
 */
export function sampleGlobalHintWeights(
  worldZ: number,
  fallbackHint?: LandmarkHint,
): HintWeights {
  // Region length matches Mechanics (3 * 80m = 240m); blend smoothly across borders.
  const regionLen = 240;
  const s = -worldZ;
  const order: LandmarkHint[] = ['open_valley', 'coastal_cliff', 'overpass', 'tunnel'];

  const weights: HintWeights = {
    open_valley: 0,
    coastal_cliff: 0,
    overpass: 0,
    tunnel: 0,
  };

  if (fallbackHint === undefined && !Number.isFinite(s)) {
    weights.open_valley = 1;
    return weights;
  }

  const cycleIdx = s / regionLen;
  const baseIdx = Math.floor(cycleIdx);
  const frac = cycleIdx - baseIdx; // 0..1 within region
  const curHint = order[((baseIdx % 4) + 4) % 4];
  const prevHint = order[(((baseIdx - 1) % 4) + 4) % 4];
  const nextHint = order[(((baseIdx + 1) % 4) + 4) % 4];

  const blendWidth = 0.24; // ~58m smooth terrain transition on each side of border
  if (frac < blendWidth) {
    const t = smooth01(0.5 + (frac / blendWidth) * 0.5);
    weights[prevHint] += 1 - t;
    weights[curHint] += t;
  } else if (frac > 1 - blendWidth) {
    const t = smooth01(((frac - (1 - blendWidth)) / blendWidth) * 0.5);
    weights[curHint] += 1 - t;
    weights[nextHint] += t;
  } else {
    weights[curHint] = 1;
  }

  return weights;
}

/**
 * Pure world-space height delta relative to road edge elevation.
 * Capped realistically so NO 80m walls, NO overhead fins, and NO tunnel clipping occur.
 *
 * @param wx World X position of the terrain vertex
 * @param wz World Z position of the terrain vertex
 * @param roadY World Y elevation of the nearest road centerline point
 * @param d Horizontal distance outward from road shoulder edge (>= 0)
 * @param side -1 = left side of road, +1 = right side of road
 * @param hintOverride Optional hint (used only for preview fallback)
 */
export function sampleContinuousTerrainY(
  wx: number,
  wz: number,
  roadY: number,
  d: number,
  side: -1 | 1,
  hintOverride?: LandmarkHint,
): number {
  const weights = sampleGlobalHintWeights(wz, hintOverride);
  const edgeOffset = Math.max(0, d);

  // Subtle deterministic drop right beneath road deck so road surface ALWAYS stays cleanly on top
  if (edgeOffset <= 0.05) {
    return roadY - 0.35;
  }

  const n = worldFbm(wx, wz);
  const absN = Math.abs(n);

  // Smooth ramp away from shoulder so terrain leaves a flat, clean berm before rising/falling
  const nearRoad = smooth01(edgeOffset / 6.0);
  const midSlope = Math.tanh(edgeOffset / 28.0);
  const farSlope = Math.tanh(edgeOffset / 55.0);

  // 1. open_valley: gentle rolling sunlit hills capped at ~+12m / -6m
  const valleyDelta = nearRoad * (midSlope * 8.5 + n * 5.2 - 0.8);

  // 2. coastal_cliff: left rises to realistic ~22m Big Sur headland; right drops smoothly to sea level (y = 0)
  const cliffLeft = nearRoad * (midSlope * 21.0 + absN * 6.5 * midSlope + farSlope * 4.5);
  const targetSeaDrop = SEA_LEVEL_Y - 1.2 - roadY;
  const cliffRight =
    nearRoad * (midSlope * Math.min(-6.5, targetSeaDrop * 0.85) + n * 2.2 * midSlope);
  const cliffDelta = side === -1 ? cliffLeft : cliffRight;

  // 3. overpass: clean depression beneath the elevated viaduct deck (capped at -11m below road)
  const overpassDelta = nearRoad * (-10.5 * midSlope + n * 2.0 * farSlope - 1.2);

  // 4. tunnel: natural rounded hillside framing the tunnel portal (capped smoothly at ~18m above road)
  // Stays low right at the shoulder so it NEVER pokes through the vault or looks like an 80m fin!
  const tunnelStart = smooth01((edgeOffset - 2.4) / 8.0);
  const tunnelDelta = -0.35 + tunnelStart * (Math.tanh(edgeOffset / 20.0) * 16.5 + absN * 4.0);

  const blendedDelta =
    valleyDelta * weights.open_valley +
    cliffDelta * weights.coastal_cliff +
    overpassDelta * weights.overpass +
    tunnelDelta * weights.tunnel;

  // Keep road shoulder skirt firmly below asphalt at edge
  return roadY + Math.min(-0.22 * (1 - nearRoad) + blendedDelta, 28.0);
}

/**
 * Analytical finite-difference normal derived from the continuous world terrain field.
 * Because every chunk samples the same global function, adjacent chunk borders share
 * identical normals — eliminating shading seams between streamed chunks.
 */
export function sampleContinuousTerrainNormal(
  wx: number,
  wz: number,
  roadY: number,
  d: number,
  side: -1 | 1,
  flatRightX: number,
  flatRightZ: number,
  hintOverride?: LandmarkHint,
): [number, number, number] {
  const eps = 1.0;
  const hCenter = sampleContinuousTerrainY(wx, wz, roadY, d, side, hintOverride);
  // Derivative along world -Z/Z (approximated straight along Z since chunk seams share Z)
  const hZp = sampleContinuousTerrainY(wx, wz + eps, roadY, d, side, hintOverride);
  const hZm = sampleContinuousTerrainY(wx, wz - eps, roadY, d, side, hintOverride);
  const dz = (hZp - hZm) / (2 * eps);

  // Derivative along outward lateral direction
  const dOut = Math.max(0.05, d + eps);
  const hOut = sampleContinuousTerrainY(
    wx + flatRightX * side * eps,
    wz + flatRightZ * side * eps,
    roadY,
    dOut,
    side,
    hintOverride,
  );
  const dLat = ((hOut - hCenter) / eps) * side;

  // Tangent vectors: T_z = (0, dz, 1), T_x = (flatRightX, dLat, flatRightZ)
  const nx = -flatRightZ * dz + flatRightX * -dLat;
  const ny = 1.0;
  const nz = -dz;
  const len = Math.hypot(nx, ny, nz) || 1.0;
  return [nx / len, ny / len, nz / len];
}
