import * as THREE from 'three';
import type { InputState, VehiclePhysicsConfig, VehicleState } from '../core/types';

export function createInitialVehicleState(): VehicleState {
  return {
    x: 0,
    y: 0,
    z: -4,
    heading: 0,
    speed: 0,
    steerAngle: 0,
    leanAngle: 0,
    pitchAngle: 0,
    wheelSpin: 0,
    distanceTraveled: 0,
  };
}

export function stepVehiclePhysics(
  state: VehicleState,
  input: InputState,
  config: VehiclePhysicsConfig,
  maxLateralOffset: number,
  dt: number,
): void {
  const prevSpeed = state.speed;

  // Longitudinal speed update
  if (input.handbrake) {
    if (state.speed > 0) {
      state.speed = Math.max(0, state.speed - config.handbrakeDeceleration * dt);
    } else if (state.speed < 0) {
      state.speed = Math.min(0, state.speed + config.handbrakeDeceleration * dt);
    }
  } else if (input.throttle) {
    if (state.speed < 0) {
      state.speed = Math.min(0, state.speed + config.brakeDeceleration * dt);
    } else {
      // Gentle taper near top speed for a smoother feel
      const ratio = Math.min(1, state.speed / config.maxSpeed);
      const accel = config.acceleration * (1 - ratio * 0.55);
      state.speed = Math.min(config.maxSpeed, state.speed + accel * dt);
    }
  } else if (input.brake) {
    if (state.speed > 0.2) {
      state.speed = Math.max(0, state.speed - config.brakeDeceleration * dt);
    } else {
      state.speed = Math.max(-config.maxReverseSpeed, state.speed - config.acceleration * 0.55 * dt);
    }
  } else {
    // Natural coasting drag
    const drag = config.coastDrag + Math.abs(state.speed) * 0.05;
    if (state.speed > 0) {
      state.speed = Math.max(0, state.speed - drag * dt);
    } else if (state.speed < 0) {
      state.speed = Math.min(0, state.speed + drag * dt);
    }
  }

  // Smooth steering with mild high-speed sensitivity reduction
  const steerInput = (input.steerLeft ? 1 : 0) - (input.steerRight ? 1 : 0);
  const speedRatio = Math.min(1, Math.abs(state.speed) / config.maxSpeed);
  const speedSensitiveMaxSteer = config.maxSteerAngle * (1 - speedRatio * 0.62);
  const targetSteer = steerInput * speedSensitiveMaxSteer;

  const steerLerp = 1 - Math.exp(-(steerInput !== 0 ? config.steerSpeed * 2.4 : config.steerSpeed * 3.2) * dt);
  state.steerAngle = THREE.MathUtils.lerp(state.steerAngle, targetSteer, steerLerp);

  // Simple bicycle kinematic model (forward is -Z)
  if (Math.abs(state.speed) > 0.05) {
    const turnRate = (state.speed / config.wheelbase) * Math.tan(state.steerAngle);
    state.heading += turnRate * dt;
  }

  // Gently prevent turning all the way backward on the straight highway prototype
  state.heading = THREE.MathUtils.clamp(state.heading, -Math.PI * 0.38, Math.PI * 0.38);

  // Move along heading
  const moveX = -Math.sin(state.heading) * state.speed * dt;
  const moveZ = -Math.cos(state.heading) * state.speed * dt;
  state.x += moveX;
  state.z += moveZ;

  // Track distance driven forward
  state.distanceTraveled += Math.abs(state.speed * dt);

  // Soft guardrail boundary along X edges of the highway (accounts for yaw angle so corners don't clip)
  const effectiveHalfWidth =
    config.halfWidth * Math.abs(Math.cos(state.heading)) +
    (config.wheelbase * 0.55) * Math.abs(Math.sin(state.heading));
  const limit = Math.max(1, maxLateralOffset - effectiveHalfWidth);
  if (state.x > limit) {
    state.x = limit;
    if (state.heading < 0) state.heading *= 0.25;
    state.speed *= 0.94;
  } else if (state.x < -limit) {
    state.x = -limit;
    if (state.heading > 0) state.heading *= 0.25;
    state.speed *= 0.94;
  }

  // Wheel rotation & subtle lean/roll/pitch cues
  const wheelRadius = 0.345;
  state.wheelSpin += (state.speed / wheelRadius) * dt;

  const leanFactor = Math.min(1, Math.abs(state.speed) / 14);
  const steerNorm = config.maxSteerAngle > 0 ? state.steerAngle / config.maxSteerAngle : 0;
  const targetLean = THREE.MathUtils.clamp(steerNorm * config.maxLeanAngle * 1.45 * leanFactor, -config.maxLeanAngle, config.maxLeanAngle);
  state.leanAngle = THREE.MathUtils.lerp(state.leanAngle, targetLean, 1 - Math.exp(-9 * dt));

  const accel = dt > 0 ? (state.speed - prevSpeed) / dt : 0;
  const targetPitch = THREE.MathUtils.clamp(accel * 0.0022, -0.045, 0.04);
  state.pitchAngle = THREE.MathUtils.lerp(state.pitchAngle, targetPitch, 1 - Math.exp(-8 * dt));
}
