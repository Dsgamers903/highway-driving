export type EnvironmentId = 'chill-morning' | 'night-dystopian' | 'japanese-spring';

export type WorldModeId = 'highway' | 'city';

export type VehicleId = 'car' | 'bike';

export interface InputState {
  throttle: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  handbrake: boolean;
}

export interface VehicleState {
  x: number;
  y: number;
  z: number;
  heading: number; // radians; 0 faces -Z
  speed: number; // m/s (positive forward, negative reverse)
  steerAngle: number; // radians (positive = left)
  leanAngle: number; // radians (used by bikes, roll for cars)
  pitchAngle: number; // radians (subtle squat/dive)
  wheelSpin: number; // accumulated radians
  distanceTraveled: number; // meters
}

export interface VehiclePhysicsConfig {
  maxSpeed: number; // m/s forward
  maxReverseSpeed: number; // m/s reverse
  acceleration: number; // m/s^2
  brakeDeceleration: number; // m/s^2
  coastDrag: number; // m/s^2 natural drag
  handbrakeDeceleration: number; // m/s^2
  steerSpeed: number; // rad/s how fast steering responds
  maxSteerAngle: number; // rad
  wheelbase: number; // meters
  halfWidth: number; // meters for guardrail collision
  maxLeanAngle: number; // rad (higher for bikes, small body roll for cars)
  cameraDistance: number;
  cameraHeight: number;
  cameraLookAhead: number;
  cameraLookHeight: number;
}
