import { MechanicsEngine } from './engine';
import { idleInput, applyDeadzone } from './input';
import type { DriverInput } from './input';
import { detectSurface, resolveCollision } from './collision';
import { carConfig } from './vehicles/car';
import { CHUNK_LENGTH, generateChunk, sampleTrack, TrackGenerator } from './trackGenerator';
import type { SimulationState } from './types';

// Bundle this file with esbuild and run it with Node for a headless smoke test.
const engine = new MechanicsEngine();
let maxSpeed = 0;
let sawSteering = false, sawBraking = false;
for (let frame = 0; frame < 600; frame++) {
  if (frame === 180) engine.setVehicleType('bike');
  if (frame === 420) engine.setVehicleType('car');
  const input: DriverInput = {
    throttle: frame < 360 || frame >= 480 ? 1 : 0,
    brake: frame >= 360 && frame < 420 ? 1 : 0,
    steer: frame >= 60 && frame < 150 ? 0.35 : frame >= 220 && frame < 330 ? -0.4 : 0,
    handbrake: frame >= 330 && frame < 345,
    boost: frame >= 480,
  };
  engine.step(1 / 60, input);
  const telemetry = engine.getTelemetry();
  const expectedVehicle = frame >= 180 && frame < 420 ? 'bike' : 'car';
  if (telemetry.vehicleType !== expectedVehicle) throw new Error(`Vehicle switch failed at frame ${frame}`);
  if (telemetry.suspensionCompression.length !== (expectedVehicle === 'bike' ? 2 : 4)) {
    throw new Error(`Invalid suspension shape at frame ${frame}`);
  }
  sawSteering ||= Math.abs(telemetry.steerAngle) > 0.01;
  sawBraking ||= telemetry.isBraking;
  const numbers = [
    ...Object.values(telemetry.position), ...Object.values(telemetry.rotation),
    ...Object.values(telemetry.gForce), ...telemetry.suspensionCompression,
    telemetry.speedKmh, telemetry.normalizedSpeed, telemetry.rpm, telemetry.gear,
    telemetry.steerAngle, telemetry.wheelSpin, telemetry.leanAngle,
  ];
  if (numbers.some(value => !Number.isFinite(value))) throw new Error(`Non-finite state at frame ${frame}`);
  if (telemetry.speedKmh > 240 || telemetry.normalizedSpeed > 1.000001 || Math.abs(telemetry.steerAngle) > 1.000001) {
    throw new Error(`Unstable state at frame ${frame}`);
  }
  if (engine.getActiveTrackChunks().length === 0) throw new Error(`Missing track at frame ${frame}`);
  maxSpeed = Math.max(maxSpeed, telemetry.speedKmh);
}
if (!sawSteering || !sawBraking || maxSpeed < 30) throw new Error('Driving phases did not execute');

// Fixed-step results should agree across different render frame rates.
const slow = new MechanicsEngine(), fast = new MechanicsEngine();
const straight = { ...idleInput(), throttle: 1 };
for (let i = 0; i < 120; i++) slow.step(1 / 60, straight);
for (let i = 0; i < 240; i++) fast.step(1 / 120, straight);
const a = slow.getTelemetry(), b = fast.getTelemetry();
if (Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) > 1e-6 ||
    Math.abs(a.speedKmh - b.speedKmh) > 1e-6) throw new Error('Frame-rate dependence detected');

const track = new TrackGenerator();
track.update(0);
const initialIds = track.getActiveChunks().map(chunk => chunk.id);
track.update(-CHUNK_LENGTH * 20);
const laterIds = track.getActiveChunks().map(chunk => chunk.id);
if (laterIds.length !== initialIds.length || laterIds.some(id => initialIds.includes(id))) {
  throw new Error('Track streaming failed to recycle chunks');
}
const end = generateChunk(3).points.at(-1)!;
const start = generateChunk(4).points[0];
if (Math.hypot(end.pos.x - start.pos.x, end.pos.y - start.pos.y, end.pos.z - start.pos.z) > 1e-8) {
  throw new Error('Track chunks have a gap');
}
const point = sampleTrack(20);
const rightX = -point.tangent.z / Math.hypot(point.tangent.x, point.tangent.z);
const rightZ = point.tangent.x / Math.hypot(point.tangent.x, point.tangent.z);
const atOffset = (offset: number) => track.locate(point.pos.x + rightX * offset, point.pos.z + rightZ * offset);
if (detectSurface(atOffset(0)) !== 'asphalt' ||
    detectSurface(atOffset(point.roadWidth / 2 + 1)) !== 'shoulder' ||
    detectSurface(atOffset(point.roadWidth / 2 + point.shoulderWidth + 3)) !== 'offroad') {
  throw new Error('Surface classification failed');
}
const railState: SimulationState = {
  x: point.pos.x + rightX * 15, y: 0, z: point.pos.z + rightZ * 15,
  heading: Math.atan2(-point.tangent.x, -point.tangent.z) - 0.4,
  speed: 20, steerAngle: 0, leanAngle: 0, pitchAngle: 0, wheelSpin: 0, distanceTraveled: 0,
  lateralSpeed: 0, yawRate: 0, rpm: 0.5, gear: 2, longitudinalG: 0, lateralG: 0,
  isBraking: false, isDrifting: false, surfaceType: 'offroad',
  suspensionCompression: [0.35, 0.35, 0.35, 0.35], suspensionVelocity: [0, 0, 0, 0],
};
const contact = resolveCollision(railState, carConfig, track);
if (Math.abs(contact.offset) > contact.point.roadWidth / 2 + contact.point.shoulderWidth ||
    railState.speed >= 20) throw new Error('Guardrail failed to constrain and scrape vehicle');
if (applyDeadzone(0.1) !== 0 || applyDeadzone(1) !== 1) throw new Error('Gamepad deadzone failed');
console.log(`Physics passed 600 frames; peak speed ${maxSpeed.toFixed(1)} km/h.`);
