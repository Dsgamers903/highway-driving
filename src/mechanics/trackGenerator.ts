import { clamp } from './types';
import type { LandmarkHint, TrackChunk, TrackPoint, Vector3 } from './types';

export const CHUNK_LENGTH = 80;
const KNOT_SPACING = 20;
const SAMPLE_SPACING = 10;
const HINTS: LandmarkHint[] = ['open_valley', 'coastal_cliff', 'overpass', 'tunnel'];

// The spline parameter is forward distance along -Z, in metres.
function control(s: number): Vector3 {
  return {
    x: 38 * Math.sin(s / 210) + 13 * Math.sin(s / 93) + 50 * Math.sin(s / 520),
    y: 18 + 6 * Math.sin(s / 170) + 3 * Math.sin(s / 67),
    z: -s,
  };
}

function derivative(s: number): Vector3 {
  return {
    x: 38 / 210 * Math.cos(s / 210) + 13 / 93 * Math.cos(s / 93) + 50 / 520 * Math.cos(s / 520),
    y: 6 / 170 * Math.cos(s / 170) + 3 / 67 * Math.cos(s / 67),
    z: -1,
  };
}

function spline(s: number): { pos: Vector3; tangent: Vector3 } {
  const start = Math.floor(s / KNOT_SPACING) * KNOT_SPACING;
  const t = (s - start) / KNOT_SPACING;
  const a = control(start), b = control(start + KNOT_SPACING);
  const da = derivative(start), db = derivative(start + KNOT_SPACING);
  const t2 = t * t, t3 = t2 * t;
  const h = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2];
  const dh = [6 * t2 - 6 * t, 3 * t2 - 4 * t + 1, -6 * t2 + 6 * t, 3 * t2 - 2 * t];
  const coordinate = (key: keyof Vector3, weights: number[]): number =>
    weights[0] * a[key] + weights[1] * KNOT_SPACING * da[key] +
    weights[2] * b[key] + weights[3] * KNOT_SPACING * db[key];
  const pos = { x: coordinate('x', h), y: coordinate('y', h), z: coordinate('z', h) };
  const dx = coordinate('x', dh), dy = coordinate('y', dh), dz = coordinate('z', dh);
  const length = Math.hypot(dx, dy, dz);
  return { pos, tangent: { x: dx / length, y: dy / length, z: dz / length } };
}

export function sampleTrack(s: number): TrackPoint {
  const { pos, tangent } = spline(s);
  const before = derivative(s - 2).x, after = derivative(s + 2).x;
  const bankAngle = clamp((after - before) * 7, -0.13, 0.13);
  const region = Math.floor(s / (CHUNK_LENGTH * 3));
  const hint = HINTS[((region % HINTS.length) + HINTS.length) % HINTS.length];
  return {
    pos, tangent, bankAngle,
    roadWidth: 14 + 1.1 * Math.sin(s / 135),
    shoulderWidth: 2.1 + 0.35 * Math.sin(s / 83),
    landmarkHint: hint,
  };
}

export function generateChunk(id: number): TrackChunk {
  const points: TrackPoint[] = [];
  for (let offset = 0; offset <= CHUNK_LENGTH; offset += SAMPLE_SPACING) {
    points.push(sampleTrack(id * CHUNK_LENGTH + offset));
  }
  return { id, points };
}

/** Track coordinates are measured relative to the nearest sampled road segment. */
export interface TrackLocation {
  s: number;
  offset: number; // positive to the right of the road
  point: TrackPoint;
}

export class TrackGenerator {
  private chunks = new Map<number, TrackChunk>();

  update(z: number): void {
    const center = Math.floor(-z / CHUNK_LENGTH);
    const first = center - 3, last = center + 8;
    for (const id of this.chunks.keys()) {
      if (id < first || id > last) this.chunks.delete(id);
    }
    for (let id = first; id <= last; id++) {
      if (!this.chunks.has(id)) this.chunks.set(id, generateChunk(id));
    }
  }

  getActiveChunks(): TrackChunk[] {
    return [...this.chunks.values()].sort((a, b) => a.id - b.id);
  }

  locate(x: number, z: number): TrackLocation {
    // Search nearby segments, including across chunk boundaries on curves.
    const center = Math.floor(-z / CHUNK_LENGTH);
    let bestDistance = Infinity, bestS = -z;
    for (let id = center - 1; id <= center + 1; id++) {
      const chunk = this.chunks.get(id) ?? generateChunk(id);
      for (let i = 0; i < chunk.points.length - 1; i++) {
        const a = chunk.points[i].pos, b = chunk.points[i + 1].pos;
        const dx = b.x - a.x, dz = b.z - a.z;
        const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
        const distance = (x - a.x - t * dx) ** 2 + (z - a.z - t * dz) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          bestS = id * CHUNK_LENGTH + (i + t) * SAMPLE_SPACING;
        }
      }
    }
    const point = sampleTrack(bestS);
    const horizontal = Math.hypot(point.tangent.x, point.tangent.z);
    const rightX = -point.tangent.z / horizontal, rightZ = point.tangent.x / horizontal;
    return { s: bestS, point, offset: (x - point.pos.x) * rightX + (z - point.pos.z) * rightZ };
  }
}
