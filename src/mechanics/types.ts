import type { VehicleId, VehicleState } from '../core/types';

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export type SurfaceType = 'asphalt' | 'shoulder' | 'offroad';
export type LandmarkHint = 'coastal_cliff' | 'tunnel' | 'overpass' | 'open_valley';

export interface TrackPoint {
  pos: Vector3;
  tangent: Vector3;
  bankAngle: number;
  roadWidth: number;
  shoulderWidth: number;
  landmarkHint: LandmarkHint;
}

export interface TrackChunk {
  id: number;
  points: TrackPoint[];
}

export interface Telemetry {
  vehicleType: VehicleId;
  position: Vector3;
  rotation: { x: number; y: number; z: number; w: number };
  speedKmh: number;
  normalizedSpeed: number;
  rpm: number;
  gear: number;
  steerAngle: number;
  wheelSpin: number;
  leanAngle: number;
  gForce: { longitudinal: number; lateral: number };
  isBraking: boolean;
  isDrifting: boolean;
  surfaceType: SurfaceType;
  suspensionCompression: number[];
}

export interface SimulationState extends VehicleState {
  surfaceGrip: number;
  surfaceResistance: number;
  frontSlip: number;
  rearSlip: number;
  boostLevel: number;
  shiftTimer?: number;
  lateralSpeed: number;
  yawRate: number;
  rpm: number;
  gear: number;
  longitudinalG: number;
  lateralG: number;
  isBraking: boolean;
  isDrifting: boolean;
  surfaceType: SurfaceType;
  suspensionCompression: number[];
  suspensionVelocity: number[];
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const approach = (value: number, target: number, rate: number, dt: number): number =>
  value + (target - value) * (1 - Math.exp(-rate * dt));
