import type { VehiclePhysicsConfig } from '../../core/types';
import type { DriverInput } from '../input';
import type { SimulationState } from '../types';
import type { TrackLocation } from '../trackGenerator';
import { approach, clamp } from '../types';
import { stepCarTires } from './tires';

export interface VehicleTuning {
  grip: number;
  handbrakeGrip: number;
  suspensionRate: number;
  suspensionDamping: number;
  bike: boolean;
}

const G = 9.81;
export const BOOST_SPEED_MULTIPLIER = 1.18;
const GEAR_RATIOS = [3.6, 2.35, 1.72, 1.32, 1.04, 0.82];

function transmission(state: SimulationState, config: VehiclePhysicsConfig, throttle: number, dt: number): number {
  const speedRatio = clamp(Math.abs(state.speed) / config.maxSpeed, 0, 1);
  // Gear change thresholds follow the relative speed range of each vehicle.
  const thresholds = [0.14, 0.27, 0.42, 0.59, 0.78];
  let gear = clamp(state.gear, 1, GEAR_RATIOS.length);
  if (state.speed < 0) gear = 1;
  else if (gear < 6 && speedRatio > thresholds[gear - 1] + 0.015) gear++;
  else if (gear > 1 && speedRatio < thresholds[gear - 2] - 0.025) gear--;
  if (gear !== state.gear) state.shiftTimer = 0.16;
  state.gear = gear;
  const lower = gear === 1 ? 0 : thresholds[gear - 2];
  const upper = gear === 6 ? 1 : thresholds[gear - 1];
  const rpmTarget = clamp(0.22 + 0.76 * (speedRatio - lower) / (upper - lower) + 0.035 * throttle, 0.2, 1);
  state.rpm = approach(state.rpm, rpmTarget, 12, dt);
  return GEAR_RATIOS[gear - 1] / GEAR_RATIOS[0];
}

function updateSuspension(state: SimulationState, tuning: VehicleTuning, dt: number): void {
  const longitudinal = clamp(state.longitudinalG, -3, 3);
  const lateral = clamp(state.lateralG, -3, 3);
  // Positive longitudinal G loads the rear. Positive lateral G loads the right.
  const targets = tuning.bike
    ? [0.35 - longitudinal * 0.14, 0.35 + longitudinal * 0.14]
    : [
      0.35 - longitudinal * 0.12 - lateral * 0.11,
      0.35 - longitudinal * 0.12 + lateral * 0.11,
      0.35 + longitudinal * 0.12 - lateral * 0.11,
      0.35 + longitudinal * 0.12 + lateral * 0.11,
    ];
  for (let i = 0; i < targets.length; i++) {
    const target = clamp(targets[i], 0.03, 0.95);
    const velocity = state.suspensionVelocity[i] +
      ((target - state.suspensionCompression[i]) * tuning.suspensionRate -
        state.suspensionVelocity[i] * tuning.suspensionDamping) * dt;
    state.suspensionVelocity[i] = velocity;
    state.suspensionCompression[i] = clamp(state.suspensionCompression[i] + velocity * dt, 0, 1);
  }
}

export function stepDynamics(
  state: SimulationState,
  input: DriverInput,
  config: VehiclePhysicsConfig,
  tuning: VehicleTuning,
  location: TrackLocation,
  dt: number,
): void {
  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);
  const steer = clamp(input.steer, -1, 1);
  const oldSpeed = state.speed;
  state.boostLevel = approach(state.boostLevel, input.boost && throttle > 0 && brake === 0 && !input.handbrake ? 1 : 0, 8, dt);
  const gripTarget = state.surfaceType === 'asphalt' ? 1 : state.surfaceType === 'shoulder' ? 0.75 : 0.5;
  const resistanceTarget = state.surfaceType === 'asphalt' ? 1 : state.surfaceType === 'shoulder' ? 2.3 : 4;
  state.surfaceGrip = approach(state.surfaceGrip, gripTarget, 6, dt);
  state.surfaceResistance = approach(state.surfaceResistance, resistanceTarget, 6, dt);
  const grip = state.surfaceGrip;
  const resistance = state.surfaceResistance;
  const gearTorque = transmission(state, config, throttle, dt);
  const shiftTimer = state.shiftTimer ?? 0;
  const shiftCut = shiftTimer > 0 ? 0.28 : 1;
  state.shiftTimer = Math.max(0, shiftTimer - dt);
  const speedRatio = clamp(Math.abs(state.speed) / config.maxSpeed, 0, 1);
  let acceleration = 0;
  state.isBraking = brake > 0.05 || input.handbrake;
  if (input.handbrake) {
    acceleration = -Math.sign(state.speed) * Math.min(config.handbrakeDeceleration, 11 * grip);
  } else if (brake > 0) {
    acceleration = state.speed > 0.15
      ? -Math.min(config.brakeDeceleration, tuning.grip * G * 1.45) * brake * grip
      : -config.acceleration * 0.45 * brake;
  } else if (throttle > 0) {
    const torqueCurve = 0.9 + 0.1 * Math.sin(Math.PI * state.rpm);
    acceleration = state.speed < -0.15 ? config.brakeDeceleration * throttle
      : config.acceleration * throttle * (1 - 0.72 * speedRatio ** 1.35) *
        (0.85 + 0.15 * gearTorque) * torqueCurve * Math.sqrt(grip) * shiftCut *
        (1 + 0.95 * state.boostLevel) - 0.0012 * state.speed * Math.abs(state.speed);
  } else {
    const engineBraking = Math.abs(state.speed) > 1 ? 0.7 * state.rpm / Math.max(1, state.gear * 0.45) : 0;
    const drag = (config.coastDrag * 0.65 + 0.0012 * state.speed ** 2 + engineBraking) * resistance;
    acceleration = -Math.sign(state.speed) * Math.min(drag, Math.abs(state.speed) / dt);
  }
  // Gravity along the road tangent gives hills a consistent effect.
  const permittedSpeed = config.maxSpeed * (1 + (BOOST_SPEED_MULTIPLIER - 1) * state.boostLevel);
  if (state.speed > permittedSpeed) {
    acceleration = Math.min(acceleration, -2.5 - (state.speed - permittedSpeed) * 0.8);
  }
  acceleration -= G * location.point.tangent.y;
  let nextSpeed = state.speed + acceleration * dt;
  // Rolling resistance holds a stationary vehicle on ordinary highway grades.
  if (!throttle && !brake && Math.abs(state.speed) < 0.15) nextSpeed = 0;
  if (input.handbrake && Math.sign(nextSpeed) !== Math.sign(state.speed)) nextSpeed = 0;
  if (brake > 0 && state.speed > 0.15) nextSpeed = Math.max(0, nextSpeed);
  if (throttle > 0 && state.speed < -0.15) nextSpeed = Math.min(0, nextSpeed);
  if (state.speed <= permittedSpeed && nextSpeed > permittedSpeed) nextSpeed = permittedSpeed;
  state.speed = clamp(nextSpeed, -config.maxReverseSpeed, config.maxSpeed * BOOST_SPEED_MULTIPLIER);
  state.longitudinalG = clamp((state.speed - oldSpeed) / dt / G, -3, 3);

  const absSpeed = Math.abs(state.speed);
  let maxSteerAtSpeed = config.maxSteerAngle / (1 + (absSpeed / 8) ** 2);
  if (tuning.bike) {
    // Grip-limited steering lock: full input asks for about 1G of lateral grip at
    // speed, and full lock is kept only at low speed. This gives a natural turn
    // radius at every speed instead of maxing out and snapping the lean.
    const lateralLimit = tuning.grip * grip * G * 0.95;
    const gripSteer = Math.atan((lateralLimit * config.wheelbase) / Math.max(9, absSpeed * absSpeed));
    const blend = clamp((absSpeed - 3) / 8, 0, 1);
    maxSteerAtSpeed = Math.min(
      config.maxSteerAngle,
      config.maxSteerAngle * (1 - blend) + Math.min(config.maxSteerAngle, gripSteer) * blend,
    );
  }
  const commandedSteer = steer * maxSteerAtSpeed;
  const intendedLateralG = state.speed ** 2 * Math.tan(commandedSteer) / config.wheelbase / G;
  const intendedLean = clamp(Math.atan(intendedLateralG), -Math.PI / 4, Math.PI / 4);
  // Briefly steer against the requested lean while a moving bike rolls into a turn.
  const leanError = clamp(Math.abs(intendedLean - state.leanAngle) /
    Math.max(0.01, Math.abs(intendedLean)), 0, 1);
  const counterSteer = tuning.bike
    ? commandedSteer * 1.35 * leanError * clamp((Math.abs(state.speed) - 5) / 12, 0, 1) : 0;
  const targetSteer = commandedSteer - counterSteer;
  const smoothedSteer = approach(state.steerAngle, targetSteer, config.steerSpeed * 2.4, dt);
  state.steerAngle += clamp(smoothedSteer - state.steerAngle, -config.steerSpeed * dt, config.steerSpeed * dt);
  const requestedYaw = state.speed / config.wheelbase * Math.tan(state.steerAngle);
  const tireLoad = clamp(Math.abs(state.longitudinalG) / (tuning.grip * grip * 1.6), 0, 0.85);
  const maxLateral = tuning.grip * grip * G * Math.sqrt(1 - tireLoad ** 2) *
    (input.handbrake ? tuning.handbrakeGrip : 1);
  const maxYaw = maxLateral / Math.max(1, Math.abs(state.speed));
  const recoveryYaw = -state.lateralSpeed / Math.max(5, Math.abs(state.speed)) * 1.5;
  const targetYaw = clamp(requestedYaw + recoveryYaw, -maxYaw, maxYaw);
  if (!tuning.bike && state.speed > 3) {
    stepCarTires(state, config.wheelbase, tuning.grip * grip, input.handbrake, tuning.handbrakeGrip, dt);
  } else {
    state.yawRate = approach(state.yawRate, targetYaw, tuning.bike ? 12 : 8, dt);
    state.lateralG = clamp(state.speed * state.yawRate / G, -3, 3);
    state.frontSlip = approach(state.frontSlip, 0, 12, dt);
    state.rearSlip = approach(state.rearSlip, 0, 12, dt);
  }
  const excess = requestedYaw - clamp(requestedYaw, -maxYaw, maxYaw);
  const slipTarget = clamp(excess * Math.abs(state.speed) * (input.handbrake ? 0.9 : 0.45), -10, 10);
  const relaxedSlip = approach(state.lateralSpeed, slipTarget, grip * 4, dt);
  const maxSlipChange = tuning.grip * grip * G * dt;
  if (tuning.bike || state.speed <= 3) {
    state.lateralSpeed += clamp(relaxedSlip - state.lateralSpeed, -maxSlipChange, maxSlipChange);
  }
  state.isDrifting = Math.abs(state.lateralSpeed) > 1.5 ||
    (input.handbrake && Math.abs(state.speed) > 7 && Math.abs(steer) > 0.15);

  const midHeading = state.heading + state.yawRate * dt * 0.5;
  state.heading = wrapAngle(state.heading + state.yawRate * dt);
  state.x += (-Math.sin(midHeading) * state.speed + Math.cos(midHeading) * state.lateralSpeed) * dt;
  state.z += (-Math.cos(midHeading) * state.speed - Math.sin(midHeading) * state.lateralSpeed) * dt;
  state.distanceTraveled += Math.hypot(state.speed, state.lateralSpeed) * dt;
  state.wheelSpin += state.speed / (tuning.bike ? 0.33 : 0.36) * dt;
  const leanLimit = tuning.bike ? Math.PI / 4 : config.maxLeanAngle;
  const standstillLeanScale = clamp(Math.abs(state.speed) / 4, 0, 1);
  const leanTarget = tuning.bike
    ? clamp(intendedLean * 0.85 + Math.atan(state.lateralG) * 0.15, -leanLimit, leanLimit) *
      standstillLeanScale * standstillLeanScale
    : clamp(state.lateralG * leanLimit, -leanLimit, leanLimit);
  state.leanAngle = approach(state.leanAngle, leanTarget, tuning.bike ? 6.5 + 2.5 * (1 - standstillLeanScale) : 7, dt);
  const pitchTarget = clamp(state.longitudinalG * (tuning.bike ? 0.035 : 0.022), -0.065, tuning.bike ? 0.07 : 0.045);
  state.pitchAngle = approach(state.pitchAngle, pitchTarget, 8, dt);
  updateSuspension(state, tuning, dt);
}

export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
