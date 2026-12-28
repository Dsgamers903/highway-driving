// Strict TypeScript mirrors of the read-only contract in src/shared/contracts.js
// and Visuals-internal configuration/handle types.

import type * as THREE from 'three';
import type { EnvironmentId } from '../core/types';

export type VisualVehicleType = 'car' | 'bike';

export type SurfaceType = 'asphalt' | 'shoulder' | 'offroad';

export type LandmarkHint = 'coastal_cliff' | 'tunnel' | 'overpass' | 'open_valley';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface Telemetry {
  vehicleType: VisualVehicleType;
  position: Vec3;
  rotation: Quat;
  speedKmh: number;
  normalizedSpeed: number; // 0.0 to 1.0
  rpm: number; // 0.0 to 1.0
  gear: number;
  steerAngle: number; // -1.0 to 1.0
  wheelSpin: number; // cumulative radians
  leanAngle: number; // radians (bike cornering lean)
  gForce: {
    longitudinal: number;
    lateral: number;
  };
  isBraking: boolean;
  isDrifting: boolean;
  surfaceType: SurfaceType;
  suspensionCompression: number[]; // [FL, FR, RL, RR] or [Front, Rear] for bike
}

export interface TrackPoint {
  pos: Vec3;
  tangent: Vec3;
  bankAngle: number; // road tilt in radians
  roadWidth: number; // meters
  shoulderWidth: number; // meters
  landmarkHint: LandmarkHint;
}

export interface TrackChunk {
  id: number;
  points: TrackPoint[];
}

export type PresetId = EnvironmentId; // 'chill-morning' | 'night-dystopian' | 'japanese-spring'

export interface GraphicsConfig {
  /** Deferred Settings UI flags — kept false by default per build instructions. */
  enableBloom: boolean;
  enableMotionBlur: boolean;
  /** Core quality toggles. */
  enableAmbientOcclusion: boolean;
  enableDynamicReflections: boolean;
  enableGodRays: boolean;
  enableHeatHaze: boolean;
  enableSoftParticles: boolean;
  shadowMapSize: 1024 | 2048 | 4096;
  maxPixelRatio: number;
  foliageDensity: number; // 0.0 to 1.0
}

export interface VisualsHandle {
  readonly container: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  getPreset(): PresetId;
  getGraphicsConfig(): GraphicsConfig;
  setVehiclePreview?(vehicle: VisualVehicleType): void;
  /** Internal runtime state used by src/visuals/index.ts functions. */
  readonly _internal: VisualsInternalState;
}

export interface VisualsInternalState {
  activePreset: PresetId;
  graphicsConfig: GraphicsConfig;
  disposeCallbacks: Array<() => void>;
  elapsedTime: number;
  lastTelemetry: Telemetry;
  frameCount: number;
  disposed: boolean;
  syncTrackChunks: (chunks: TrackChunk[]) => void;
  renderFrame: (telemetry: Telemetry, dt: number) => void;
  setPreset: (presetName: PresetId) => void;
  updateGraphicsConfig: (partial: Partial<GraphicsConfig>) => void;
  dispose: () => void;
}

export function createInitialTelemetry(): Telemetry {
  return {
    vehicleType: 'car',
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    speedKmh: 0,
    normalizedSpeed: 0,
    rpm: 0,
    gear: 1,
    steerAngle: 0,
    wheelSpin: 0,
    leanAngle: 0,
    gForce: { longitudinal: 0, lateral: 0 },
    isBraking: false,
    isDrifting: false,
    surfaceType: 'asphalt',
    suspensionCompression: [0, 0, 0, 0],
  };
}
