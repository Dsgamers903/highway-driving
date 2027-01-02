import type { VehicleId } from '../core/types';
import { MechanicsInput } from './input';
import type { DriverInput } from './input';
import { resolveCollision } from './collision';
import { sampleTrack, TrackGenerator } from './trackGenerator';
import type { TrackChunk } from './types';
import { clamp } from './types';
import type { SimulationState, Telemetry } from './types';
import { carConfig, stepCar } from './vehicles/car';
import { bikeConfig, stepBike } from './vehicles/bike';
import { wrapAngle } from './vehicles/shared';

export const PHYSICS_STEP = 1 / 60;

function createState(vehicle: VehicleId, s = 4): SimulationState {
  const point = sampleTrack(s);
  const count = vehicle === 'bike' ? 2 : 4;
  return {
    x: point.pos.x, y: point.pos.y, z: point.pos.z,
    heading: Math.atan2(-point.tangent.x, -point.tangent.z),
    speed: 0, steerAngle: 0, leanAngle: 0, pitchAngle: 0,
    wheelSpin: 0, distanceTraveled: 0,
    lateralSpeed: 0, yawRate: 0, boostLevel: 0, rpm: 0.22, gear: 1,
    surfaceGrip: 1, surfaceResistance: 1, frontSlip: 0, rearSlip: 0,
    longitudinalG: 0, lateralG: 0, isBraking: false, isDrifting: false,
    surfaceType: 'asphalt',
    suspensionCompression: Array<number>(count).fill(0.35),
    suspensionVelocity: Array<number>(count).fill(0),
  };
}

function copyState(state: SimulationState): SimulationState {
  return {
    ...state,
    suspensionCompression: [...state.suspensionCompression],
    suspensionVelocity: [...state.suspensionVelocity],
  };
}

export class MechanicsEngine {
  readonly input = new MechanicsInput();
  private readonly track = new TrackGenerator();
  private vehicle: VehicleId = 'car';
  private current = createState('car');
  private previous = copyState(this.current);
  private accumulator = 0;
  private stuckTime = 0;
  private profiling = false;
  private profileSteps = 0;
  private profileTotalMs = 0;
  private profileMaxMs = 0;

  constructor() {
    this.track.update(this.current.z);
  }

  /** Opt-in timing of complete fixed ticks, including track and collision work. */
  startStepProfile(): void {
    this.profileSteps = 0;
    this.profileTotalMs = 0;
    this.profileMaxMs = 0;
    this.profiling = true;
  }

  stopStepProfile(): { steps: number; averageMs: number; maxMs: number } {
    this.profiling = false;
    return {
      steps: this.profileSteps,
      averageMs: this.profileSteps ? this.profileTotalMs / this.profileSteps : 0,
      maxMs: this.profileMaxMs,
    };
  }

  private recordStep(start: number): void {
    if (!this.profiling) return;
    const elapsed = performance.now() - start;
    this.profileSteps++;
    this.profileTotalMs += elapsed;
    this.profileMaxMs = Math.max(this.profileMaxMs, elapsed);
  }

  setVehicleType(vehicle: VehicleId): void {
    if ((vehicle !== 'car' && vehicle !== 'bike') || vehicle === this.vehicle) return;
    this.vehicle = vehicle;
    const config = vehicle === 'car' ? carConfig : bikeConfig;
    this.current.speed = clamp(this.current.speed, -config.maxReverseSpeed, config.maxSpeed);
    this.current.steerAngle = clamp(this.current.steerAngle, -config.maxSteerAngle, config.maxSteerAngle);
    this.current.leanAngle = 0;
    this.current.yawRate = 0;
    this.current.lateralSpeed = 0;
    const count = vehicle === 'bike' ? 2 : 4;
    this.current.suspensionCompression = Array<number>(count).fill(0.35);
    this.current.suspensionVelocity = Array<number>(count).fill(0);
    this.previous = copyState(this.current);
  }

  reset(s = 4): void {
    this.current = createState(this.vehicle, s);
    this.previous = copyState(this.current);
    this.accumulator = 0;
    this.stuckTime = 0;
    this.track.update(this.current.z);
  }

  /** Pass an input snapshot for deterministic simulation, or omit it for live input. */
  step(dt: number, override?: DriverInput): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const driver = override ?? this.input.read();
    if (!override) {
      const actions = this.input.consumeActions();
      if (actions.toggleVehicle) this.setVehicleType(this.vehicle === 'car' ? 'bike' : 'car');
      if (actions.reset) this.reset(-this.current.z);
    }
    const safeInput: DriverInput = {
      throttle: Number.isFinite(driver.throttle) ? clamp(driver.throttle, 0, 1) : 0,
      brake: Number.isFinite(driver.brake) ? clamp(driver.brake, 0, 1) : 0,
      steer: Number.isFinite(driver.steer) ? clamp(driver.steer, -1, 1) : 0,
      handbrake: Boolean(driver.handbrake), boost: Boolean(driver.boost),
    };
    this.accumulator += Math.min(dt, 0.25);
    while (this.accumulator + 1e-10 >= PHYSICS_STEP) {
      const started = this.profiling ? performance.now() : 0;
      this.previous = copyState(this.current);
      const location = this.track.locate(this.current.x, this.current.z);
      const advance = this.vehicle === 'car' ? stepCar : stepBike;
      advance(this.current, safeInput, location, PHYSICS_STEP);
      resolveCollision(this.current, this.vehicle === 'car' ? carConfig : bikeConfig, this.track);
      const finite = [
        this.current.x, this.current.y, this.current.z, this.current.heading, this.current.speed,
        this.current.steerAngle, this.current.leanAngle, this.current.pitchAngle,
        this.current.wheelSpin, this.current.lateralSpeed, this.current.yawRate,
        this.current.rpm, this.current.surfaceGrip, this.current.surfaceResistance,
        this.current.frontSlip, this.current.rearSlip, this.current.boostLevel,
        ...this.current.suspensionCompression, ...this.current.suspensionVelocity,
      ].every(Number.isFinite);
      this.stuckTime = safeInput.throttle > 0.5 && !safeInput.brake && !safeInput.handbrake &&
        Math.abs(this.current.speed) < 0.5 ? this.stuckTime + PHYSICS_STEP : 0;
      if (!finite || this.stuckTime > 4) {
        const s = Number.isFinite(this.previous.z) ? -this.previous.z : 4;
        this.reset(s);
        this.recordStep(started);
        return;
      }
      this.track.update(this.current.z);
      this.accumulator = Math.max(0, this.accumulator - PHYSICS_STEP);
      this.recordStep(started);
    }
  }

  getActiveTrackChunks(): TrackChunk[] {
    return this.track.getActiveChunks();
  }

  getTelemetry(): Telemetry {
    const a = this.previous, b = this.current;
    const alpha = clamp(this.accumulator / PHYSICS_STEP, 0, 1);
    const mix = (x: number, y: number): number => x + (y - x) * alpha;
    const position = { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z) };
    const heading = a.heading + wrapAngle(b.heading - a.heading) * alpha;
    const pitch = mix(a.pitchAngle, b.pitchAngle) + Math.asin(sampleTrack(-position.z).tangent.y);
    // Quaternion for yaw followed by pitch. Lean is supplied separately.
    const sy = Math.sin(heading / 2), cy = Math.cos(heading / 2);
    const sp = Math.sin(pitch / 2), cp = Math.cos(pitch / 2);
    const speed = Math.abs(mix(a.speed, b.speed));
    const config = this.vehicle === 'car' ? carConfig : bikeConfig;
    return {
      vehicleType: this.vehicle, position,
      rotation: { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp },
      speedKmh: speed * 3.6, normalizedSpeed: clamp(speed / config.maxSpeed, 0, 1),
      rpm: clamp(mix(a.rpm, b.rpm), 0, 1), gear: b.gear,
      steerAngle: clamp(mix(a.steerAngle, b.steerAngle) / config.maxSteerAngle, -1, 1),
      wheelSpin: mix(a.wheelSpin, b.wheelSpin), leanAngle: mix(a.leanAngle, b.leanAngle),
      gForce: { longitudinal: mix(a.longitudinalG, b.longitudinalG), lateral: mix(a.lateralG, b.lateralG) },
      isBraking: b.isBraking, isDrifting: b.isDrifting, surfaceType: b.surfaceType,
      suspensionCompression: b.suspensionCompression.map((value, i) => mix(a.suspensionCompression[i] ?? value, value)),
    };
  }
}

