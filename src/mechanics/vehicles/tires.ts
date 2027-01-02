import type { SimulationState } from '../types';
import { approach, clamp } from '../types';

const G = 9.81;
const LOAD_SENSITIVITY = -0.10;
const RELAXATION_LENGTH = 0.48;
const YAW_DAMPING = 0.35;
// Drive and brake force may use at most this share of grip, so sideways grip
// stays available while the car is accelerating hard.
const LONGITUDINAL_GRIP_LIMIT = 0.78;

// A normalized, load-sensitive tyre curve. Forces are expressed per unit mass.
function lateralForce(slip: number, load: number, nominal: number, grip: number, longitudinal: number): number {
  const mu = grip * Math.pow(clamp(load / nominal, 0.3, 2), LOAD_SENSITIVITY);
  const capacity = mu * G * load;
  const longitudinalForce = Math.min(capacity * LONGITUDINAL_GRIP_LIMIT, Math.abs(longitudinal) * G * load);
  const available = Math.sqrt(Math.max(0, capacity ** 2 - longitudinalForce ** 2));
  const shape = Math.sin(1.3 * Math.atan(7.5 * slip));
  return -available * shape;
}

/** Integrate a two-axle bicycle model in short substeps for stable tyre forces. */
export function stepCarTires(state: SimulationState, wheelbase: number, grip: number, handbrake: boolean, handbrakeGrip: number, dt: number): void {
  const frontFraction = 0.52;
  const lf = wheelbase * (1 - frontFraction), lr = wheelbase * frontFraction;
  const inertiaPerMass = 0.25 * wheelbase ** 2;
  const frontLoad = clamp(frontFraction - state.longitudinalG * 0.55 / wheelbase, 0.25, 0.78);
  const rearLoad = 1 - frontLoad;
  const substep = dt / 4;
  let lateral = 0;
  for (let i = 0; i < 4; i++) {
    const speed = Math.max(3, state.speed);
    const frontTarget = Math.atan2(state.lateralSpeed - state.yawRate * lf, speed) + state.steerAngle;
    const rearTarget = Math.atan2(state.lateralSpeed + state.yawRate * lr, speed);
    const relaxation = speed / RELAXATION_LENGTH;
    state.frontSlip = approach(state.frontSlip, frontTarget, relaxation, substep);
    state.rearSlip = approach(state.rearSlip, rearTarget, relaxation, substep);
    const front = lateralForce(state.frontSlip, frontLoad, frontFraction, grip, state.longitudinalG * 0.7);
    const rear = lateralForce(state.rearSlip, rearLoad, 1 - frontFraction,
      grip * (handbrake ? handbrakeGrip : 1), state.longitudinalG * (handbrake ? 1.5 : 1.15));
    lateral = front + rear;
    state.lateralSpeed += lateral * substep;
    // Self-aligning stability: turn the nose toward the direction of travel so a
    // rail scrape or slide settles instead of spinning the car around.
    const sideslip = Math.atan2(state.lateralSpeed, Math.max(3, Math.abs(state.speed)));
    state.yawRate = clamp(state.yawRate - sideslip * 4.5 * substep, -4, 4);
    state.yawRate = clamp((state.yawRate + (-front * lf + rear * lr) / inertiaPerMass * substep) *
      Math.exp(-YAW_DAMPING * substep), -4, 4);
    // Rotate velocity into the new body frame without creating kinetic energy.
    const angle = state.yawRate * substep;
    const forward = state.speed * Math.cos(angle) - state.lateralSpeed * Math.sin(angle);
    state.lateralSpeed = state.speed * Math.sin(angle) + state.lateralSpeed * Math.cos(angle);
    state.speed = forward;
  }
  state.lateralG = clamp(-lateral / G, -3, 3);
}
