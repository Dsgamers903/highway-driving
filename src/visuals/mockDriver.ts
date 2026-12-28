// Preview harness for Visuals (Antigravity).
// Generates a curved, banked coastal highway TrackChunk[] stream and smooth
// moving Telemetry for both car and bike so shaders, lighting, vehicles,
// foliage, and camera shake can be previewed independently of Mechanics.

import * as THREE from 'three';
import type { LandmarkHint, Telemetry, TrackChunk, TrackPoint, VisualVehicleType } from './types';

export interface MockDriverOptions {
  initialVehicle?: VisualVehicleType;
  cruiseSpeedKmh?: number;
  startDistance?: number;
  chunkLength?: number;
  samplesPerChunk?: number;
  totalChunks?: number;
}

const DEFAULT_CHUNK_LENGTH = 96;
const DEFAULT_SAMPLES_PER_CHUNK = 24;
const DEFAULT_TOTAL_CHUNKS = 8;

/**
 * Deterministic Big Sur / Pacific Coast inspired curving highway profile
 * running generally along -Z with sweeping S-bends, rolling elevation,
 * realistic corner banking, and varied landmark hints.
 */
function sampleHighwayCenter(s: number): {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  bankAngle: number;
  curvature: number;
  landmarkHint: LandmarkHint;
} {
  const xAt = (dist: number): number =>
    Math.sin(dist * 0.0085) * 34 + Math.sin(dist * 0.019 + 1.1) * 12;

  const yAt = (dist: number): number =>
    14 +
    Math.sin(dist * 0.007) * 8.5 +
    Math.cos(dist * 0.013 + 0.5) * 3.2;

  const zAt = (dist: number): number => -dist;

  const eps = 0.5;
  const p0 = new THREE.Vector3(xAt(s - eps), yAt(s - eps), zAt(s - eps));
  const p = new THREE.Vector3(xAt(s), yAt(s), zAt(s));
  const p1 = new THREE.Vector3(xAt(s + eps), yAt(s + eps), zAt(s + eps));

  const tangent = p1.clone().sub(p0).normalize();

  // Signed horizontal curvature drives realistic banking & bike lean
  const tPrev = p.clone().sub(p0).normalize();
  const tNext = p1.clone().sub(p).normalize();
  const crossY = tPrev.x * tNext.z - tPrev.z * tNext.x; // >0 curving right (+X)
  const curvature = crossY / eps;

  // Gentle realistic bank angle (~+-6.5 deg max) tilting inward on turns
  const bankAngle = THREE.MathUtils.clamp(-curvature * 8.2, -0.115, 0.115);

  // Cycle landmark sections to showcase coastal cliffs, open valley, overpass, tunnel
  const cycle = ((s % 760) + 760) % 760;
  let landmarkHint: LandmarkHint = 'coastal_cliff';
  if (cycle < 300) {
    landmarkHint = 'coastal_cliff';
  } else if (cycle < 520) {
    landmarkHint = 'open_valley';
  } else if (cycle < 640) {
    landmarkHint = 'overpass';
  } else {
    landmarkHint = 'tunnel';
  }

  return { pos: p, tangent, bankAngle, curvature, landmarkHint };
}

export function generateMockTrackChunks(
  startChunkIndex = 0,
  chunkCount = DEFAULT_TOTAL_CHUNKS,
  chunkLength = DEFAULT_CHUNK_LENGTH,
  samplesPerChunk = DEFAULT_SAMPLES_PER_CHUNK,
): TrackChunk[] {
  const chunks: TrackChunk[] = [];
  const step = chunkLength / samplesPerChunk;

  for (let c = 0; c < chunkCount; c += 1) {
    const id = startChunkIndex + c;
    const baseS = id * chunkLength;
    const points: TrackPoint[] = [];

    // Include both boundary endpoints (samplesPerChunk + 1) so chunks stitch seamlessly
    for (let i = 0; i <= samplesPerChunk; i += 1) {
      const s = baseS + i * step;
      const sample = sampleHighwayCenter(s);
      points.push({
        pos: { x: sample.pos.x, y: sample.pos.y, z: sample.pos.z },
        tangent: { x: sample.tangent.x, y: sample.tangent.y, z: sample.tangent.z },
        bankAngle: sample.bankAngle,
        roadWidth: 13.5,
        shoulderWidth: 2.2,
        landmarkHint: sample.landmarkHint,
      });
    }

    chunks.push({ id, points });
  }

  return chunks;
}

export interface MockDriver {
  vehicleType: VisualVehicleType;
  setVehicleType(type: VisualVehicleType): void;
  setSpeedOverride(speedKmh: number | null): void;
  setDistance(distanceMeters: number): void;
  setBrakingOverride(braking: boolean | null): void;
  getDistance(): number;
  getActiveChunks(): TrackChunk[];
  /** Advances the fake telemetry by dt and returns a contract-exact Telemetry snapshot. */
  step(dt: number): { telemetry: Telemetry; chunksChanged: boolean };
  reset(): void;
}

export function createMockDriver(options: MockDriverOptions = {}): MockDriver {
  let vehicleType: VisualVehicleType = options.initialVehicle ?? 'car';
  const baseCruiseKmh = options.cruiseSpeedKmh ?? 112;
  const chunkLength = options.chunkLength ?? DEFAULT_CHUNK_LENGTH;
  const samplesPerChunk = options.samplesPerChunk ?? DEFAULT_SAMPLES_PER_CHUNK;
  const totalChunks = options.totalChunks ?? DEFAULT_TOTAL_CHUNKS;

  let distance = options.startDistance ?? 24;
  let elapsed = 0;
  let wheelSpin = 0;
  let prevSpeedMs = baseCruiseKmh / 3.6;
  let speedOverrideKmh: number | null = null;
  let brakingOverride: boolean | null = null;
  let lastChunkId = -9999;
  let activeChunks: TrackChunk[] = [];

  const upWorld = new THREE.Vector3(0, 1, 0);
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const rotMat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const bankQuat = new THREE.Quaternion();

  function refreshChunks(): boolean {
    const currentChunk = Math.floor(distance / chunkLength);
    if (currentChunk === lastChunkId && activeChunks.length > 0) {
      return false;
    }
    lastChunkId = currentChunk;
    const minChunk = currentChunk - 1;
    activeChunks = generateMockTrackChunks(minChunk, totalChunks, chunkLength, samplesPerChunk);
    return true;
  }

  refreshChunks();

  function buildTelemetry(dt: number): Telemetry {
    const sample = sampleHighwayCenter(distance);
    const maxSpeedKmh = vehicleType === 'bike' ? 215 : 190;

    // Gentle realistic corner slow-down & straight-away acceleration
    const curveSlow = Math.min(34, Math.abs(sample.curvature) * 1650);
    const wave = Math.sin(elapsed * 0.45) * 14;
    const targetSpeedKmh =
      speedOverrideKmh !== null
        ? speedOverrideKmh
        : Math.max(48, baseCruiseKmh + wave - curveSlow + (vehicleType === 'bike' ? 12 : 0));

    const speedMs = targetSpeedKmh / 3.6;
    const accel = dt > 0 ? (speedMs - prevSpeedMs) / dt : 0;
    const isBraking = brakingOverride !== null ? brakingOverride : accel < -1.8;
    prevSpeedMs = speedMs;

    const wheelRadius = vehicleType === 'bike' ? 0.325 : 0.355;
    wheelSpin += (speedMs / wheelRadius) * dt;

    // Drive slightly offset within right-center lane with smooth apex cutting
    const laneWave = Math.sin(elapsed * 0.35) * 0.65;
    const laneOffset = 1.65 + laneWave - THREE.MathUtils.clamp(sample.curvature * 90, -1.35, 1.35);

    forward.copy(sample.tangent).normalize();
    right.crossVectors(forward, upWorld).normalize();
    up.crossVectors(right, forward).normalize();

    // Apply road banking around forward axis
    bankQuat.setFromAxisAngle(forward, sample.bankAngle);
    right.applyQuaternion(bankQuat);
    up.applyQuaternion(bankQuat);

    // Three.js object faces -Z, so basis Z column is -forward
    const back = forward.clone().negate();
    rotMat.makeBasis(right, up, back);
    quat.setFromRotationMatrix(rotMat);

    const vehiclePos = sample.pos
      .clone()
      .addScaledVector(right, laneOffset)
      .addScaledVector(up, 0.0);

    // Normalized steer angle (-1..1): positive = left turn
    const steerAngle = THREE.MathUtils.clamp(sample.curvature * 58, -1, 1);

    // Lateral G-force and bike lean angle
    const lateralG = THREE.MathUtils.clamp((speedMs * speedMs * sample.curvature) / 9.81, -1.4, 1.4);
    const leanAngle =
      vehicleType === 'bike'
        ? THREE.MathUtils.clamp(lateralG * 0.44 + sample.bankAngle * 0.3, -0.62, 0.62)
        : 0;

    const normalizedSpeed = THREE.MathUtils.clamp(targetSpeedKmh / maxSpeedKmh, 0, 1);

    // Realistic gear & RPM synthesis
    const gearThresholds = [0, 38, 68, 102, 138, 174, 240];
    let gear = 1;
    for (let g = 1; g < gearThresholds.length; g += 1) {
      if (targetSpeedKmh >= gearThresholds[g - 1]) gear = g;
    }
    const lowG = gearThresholds[gear - 1];
    const highG = gearThresholds[gear];
    const rpm =
      targetSpeedKmh < 1
        ? 0.14
        : THREE.MathUtils.clamp(0.35 + ((targetSpeedKmh - lowG) / (highG - lowG)) * 0.58, 0.25, 0.96);

    // Subtle suspension travel ripples (FL, FR, RL, RR or Front, Rear)
    const roadRipple = Math.sin(distance * 0.85) * 0.012 + Math.cos(distance * 2.3) * 0.006;
    const squat = THREE.MathUtils.clamp(accel * 0.008, -0.04, 0.04);
    const roll = THREE.MathUtils.clamp(lateralG * 0.028, -0.04, 0.04);

    const suspensionCompression =
      vehicleType === 'bike'
        ? [
            THREE.MathUtils.clamp(roadRipple - squat, -0.06, 0.08),
            THREE.MathUtils.clamp(-roadRipple * 0.7 + squat, -0.06, 0.08),
          ]
        : [
            THREE.MathUtils.clamp(roadRipple - squat + roll, -0.06, 0.08),
            THREE.MathUtils.clamp(-roadRipple * 0.6 - squat - roll, -0.06, 0.08),
            THREE.MathUtils.clamp(roadRipple * 0.8 + squat + roll, -0.06, 0.08),
            THREE.MathUtils.clamp(-roadRipple * 0.8 + squat - roll, -0.06, 0.08),
          ];

    return {
      vehicleType,
      position: { x: vehiclePos.x, y: vehiclePos.y, z: vehiclePos.z },
      rotation: { x: quat.x, y: quat.y, z: quat.z, w: quat.w },
      speedKmh: targetSpeedKmh,
      normalizedSpeed,
      rpm,
      gear,
      steerAngle,
      wheelSpin,
      leanAngle,
      gForce: {
        longitudinal: THREE.MathUtils.clamp(accel / 9.81, -1.5, 1.5),
        lateral: lateralG,
      },
      isBraking,
      isDrifting: Math.abs(lateralG) > 0.92,
      surfaceType: 'asphalt',
      suspensionCompression,
    };
  }

  return {
    get vehicleType() {
      return vehicleType;
    },
    setVehicleType(type: VisualVehicleType): void {
      vehicleType = type;
    },
    setSpeedOverride(speedKmh: number | null): void {
      speedOverrideKmh = speedKmh;
    },
    setDistance(distanceMeters: number): void {
      distance = distanceMeters;
      refreshChunks();
    },
    setBrakingOverride(braking: boolean | null): void {
      brakingOverride = braking;
    },
    getDistance(): number {
      return distance;
    },
    getActiveChunks(): TrackChunk[] {
      return activeChunks;
    },
    step(dt: number): { telemetry: Telemetry; chunksChanged: boolean } {
      const safeDt = Math.min(0.05, Math.max(0, dt));
      elapsed += safeDt;
      const telemetry = buildTelemetry(safeDt);
      distance += (telemetry.speedKmh / 3.6) * safeDt;
      const chunksChanged = refreshChunks();
      return { telemetry, chunksChanged };
    },
    reset(): void {
      distance = options.startDistance ?? 24;
      elapsed = 0;
      wheelSpin = 0;
      prevSpeedMs = baseCruiseKmh / 3.6;
      speedOverrideKmh = null;
      brakingOverride = null;
      lastChunkId = -9999;
      refreshChunks();
    },
  };
}
