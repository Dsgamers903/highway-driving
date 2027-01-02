import type { VehiclePhysicsConfig } from '../../core/types';

// Headless copies of the baseline vehicle configs. The rig modules import
// Three.js, so simulation code cannot import their runtime exports.
export const CAR_PHYSICS_CONFIG: VehiclePhysicsConfig = {
  maxSpeed: 50, maxReverseSpeed: 12, acceleration: 8,
  brakeDeceleration: 24, coastDrag: 4.5, handbrakeDeceleration: 30,
  steerSpeed: 3.4, maxSteerAngle: 0.42, wheelbase: 2.72,
  halfWidth: 1, maxLeanAngle: 0.045,
  cameraDistance: 7.4, cameraHeight: 2.9, cameraLookAhead: 9.5, cameraLookHeight: 1.15,
};

export const BIKE_PHYSICS_CONFIG: VehiclePhysicsConfig = {
  maxSpeed: 58, maxReverseSpeed: 5, acceleration: 11.5,
  brakeDeceleration: 28, coastDrag: 4, handbrakeDeceleration: 26,
  steerSpeed: 4.4, maxSteerAngle: 0.36, wheelbase: 1.48,
  halfWidth: 0.48, maxLeanAngle: 0.58,
  cameraDistance: 5, cameraHeight: 2.25, cameraLookAhead: 10, cameraLookHeight: 1.05,
};
