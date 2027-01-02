import { MechanicsEngine } from './engine';
import { idleInput, applyDeadzone } from './input';
import type { DriverInput } from './input';
import { detectSurface, resolveCollision } from './collision';
import { carConfig } from './vehicles/car';
import { bikeConfig } from './vehicles/bike';
import { CHUNK_LENGTH, generateChunk, sampleTrack, TrackGenerator } from './trackGenerator';
import type { SimulationState } from './types';
import { stepCar } from './vehicles/car';
import { stepBike } from './vehicles/bike';
// The shared JavaScript contract has no TypeScript declaration.
// @ts-expect-error Read the runtime contract directly for regression checks.
import { createEmptyTelemetry } from '../shared/contracts.js';

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function keys(value: object): string {
  return Object.keys(value).sort().join(',');
}

const contract = createEmptyTelemetry();

// Bundle this file with esbuild and run it with Node for a headless smoke test.
const engine = new MechanicsEngine();
let maxSpeed = 0;
const peakByVehicle = { car: 0, bike: 0 };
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
  assert(keys(telemetry) === keys(contract), `Telemetry keys at frame ${frame}`);
  assert(keys(telemetry.position) === keys(contract.position) &&
    keys(telemetry.rotation) === keys(contract.rotation) &&
    keys(telemetry.gForce) === keys(contract.gForce), `Nested telemetry keys at frame ${frame}`);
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
  assert(telemetry.speedKmh >= 0 && telemetry.normalizedSpeed >= 0 && telemetry.rpm >= 0 &&
    telemetry.rpm <= 1 && Number.isInteger(telemetry.gear) && telemetry.gear >= 1 && telemetry.gear <= 6 &&
    telemetry.suspensionCompression.every(value => value >= 0 && value <= 1) &&
    ['asphalt', 'shoulder', 'offroad'].includes(telemetry.surfaceType), `Telemetry range at frame ${frame}`);
  const q = telemetry.rotation;
  assert(Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-6, `Quaternion at frame ${frame}`);
  if (telemetry.speedKmh > 280 || telemetry.normalizedSpeed > 1.000001 || Math.abs(telemetry.steerAngle) > 1.000001) {
    throw new Error(`Unstable state at frame ${frame}`);
  }
  if (engine.getActiveTrackChunks().length === 0) throw new Error(`Missing track at frame ${frame}`);
  maxSpeed = Math.max(maxSpeed, telemetry.speedKmh);
  peakByVehicle[telemetry.vehicleType] = Math.max(peakByVehicle[telemetry.vehicleType], telemetry.speedKmh);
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
// Exercise the same reset action consumed by the R key.
const beforeReset = slow.getTelemetry();
let resetPending = true;
slow.input.read = idleInput;
slow.input.consumeActions = () => {
  const reset = resetPending;
  resetPending = false;
  return { reset, toggleVehicle: false };
};
slow.step(1 / 60);
const afterReset = slow.getTelemetry();
assert(beforeReset.speedKmh > 10 && afterReset.speedKmh < 0.01 &&
  Math.abs(afterReset.position.z - beforeReset.position.z) < 1 &&
  Math.abs(afterReset.position.x - sampleTrack(-afterReset.position.z).pos.x) < 0.1, 'R respawn failed');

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
assert(Math.hypot(end.tangent.x - start.tangent.x, end.tangent.y - start.tangent.y,
  end.tangent.z - start.tangent.z) < 1e-8 && Math.abs(end.bankAngle - start.bankAngle) < 1e-8 &&
  Math.abs(end.roadWidth - start.roadWidth) < 1e-8 &&
  Math.abs(end.shoulderWidth - start.shoulderWidth) < 1e-8, 'Track seam orientation failed');
for (let id = -150; id <= 150; id++) {
  const chunk = generateChunk(id), next = generateChunk(id + 1);
  const p = chunk.points.at(-1)!, q = next.points[0];
  assert(keys(p) === keys(q) && JSON.stringify(p) === JSON.stringify(q), `Seam mismatch at ${id}`);
  for (let s = id * CHUNK_LENGTH; s < (id + 1) * CHUNK_LENGTH; s += 2) {
    const sample = sampleTrack(s);
    assert(sample.pos.y >= 6 && sample.pos.y <= 30 &&
      Math.abs(sample.tangent.y / sample.tangent.z) <= 0.12, `Elevation or grade at ${s}`);
  }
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
  lateralSpeed: 0, yawRate: 0, boostLevel: 0, rpm: 0.5, gear: 2, longitudinalG: 0, lateralG: 0,
  surfaceGrip: 1, surfaceResistance: 1, frontSlip: 0, rearSlip: 0,
  isBraking: false, isDrifting: false, surfaceType: 'offroad',
  suspensionCompression: [0.35, 0.35, 0.35, 0.35], suspensionVelocity: [0, 0, 0, 0],
};
const roadHeading = Math.atan2(-point.tangent.x, -point.tangent.z);
function impact(degrees: number): SimulationState {
  const state = { ...railState, heading: roadHeading - degrees * Math.PI / 180 };
  const heading = state.heading;
  const contact = resolveCollision(state, carConfig, track);
  assert(Math.abs(contact.offset) <= contact.point.roadWidth / 2 + contact.point.shoulderWidth &&
    state.heading === heading && Number.isFinite(state.speed) && Number.isFinite(state.lateralSpeed),
    `Rail contact failed at ${degrees} degrees`);
  return state;
}
function alongRoad(state: SimulationState): number {
  const dx = -Math.sin(state.heading) * state.speed + Math.cos(state.heading) * state.lateralSpeed;
  const dz = -Math.cos(state.heading) * state.speed - Math.sin(state.heading) * state.lateralSpeed;
  return dx * point.tangent.x + dz * point.tangent.z;
}
const glance = impact(15), moderate = impact(45), headOn = impact(88);
assert(alongRoad(glance) > 18 && alongRoad(moderate) < alongRoad(glance) &&
  alongRoad(headOn) < 2, 'Rail impulse or friction response failed');

// Exercise both sides at parking speed, highway speed and boosted speed.
let railCases = 0;
for (const speed of [0.1, 1, 5, 69 / 3.6, 50, 70]) {
  for (const side of [-1, 1]) {
    const state: SimulationState = {
      ...railState, x: point.pos.x + side * rightX * (point.roadWidth / 2 + 0.4),
      z: point.pos.z + side * rightZ * (point.roadWidth / 2 + 0.4),
      heading: roadHeading - side * 0.6, speed, lateralSpeed: 0, yawRate: 0.8,
    };
    const heading = state.heading;
    const contact = resolveCollision(state, carConfig, track);
    const railLimit = contact.point.roadWidth / 2 + contact.point.shoulderWidth + 0.14 - carConfig.halfWidth;
    assert(Math.abs(contact.offset) <= railLimit + 1e-6 &&
      state.heading === heading && Math.hypot(state.speed, state.lateralSpeed) <= speed + 1e-8 &&
      [state.x, state.y, state.z, state.speed, state.lateralSpeed, state.yawRate].every(Number.isFinite),
      `Rail boundary failed at ${speed * 3.6} km/h, side ${side}`);
    railCases++;
  }
}
// A 69 km/h oblique impact must slide along the wall and remain steerable.
const wall69: SimulationState = { ...railState, speed: 69 / 3.6, heading: roadHeading - 0.7 };
const wallHeading = wall69.heading;
resolveCollision(wall69, carConfig, track);
assert(wall69.heading === wallHeading && Math.hypot(wall69.speed, wall69.lateralSpeed) > 10 &&
  Math.hypot(wall69.speed, wall69.lateralSpeed) < 69 / 3.6, '69 km/h wall deflection failed');
let banked = sampleTrack(0);
for (let s = 0; s < 2000 && Math.abs(banked.bankAngle) < 0.04; s += 10) banked = sampleTrack(s);
assert(Math.abs(banked.bankAngle) >= 0.04, 'Missing banked test section');
const bankHorizontal = Math.hypot(banked.tangent.x, banked.tangent.z);
const bankRightX = -banked.tangent.z / bankHorizontal, bankRightZ = banked.tangent.x / bankHorizontal;
const bankContact = {
  ...railState, x: banked.pos.x + bankRightX * 15, z: banked.pos.z + bankRightZ * 15,
  heading: Math.atan2(-banked.tangent.x, -banked.tangent.z) - 0.25, speed: 30,
};
const bankHeading = bankContact.heading;
const bankLocation = resolveCollision(bankContact, carConfig, track);
assert(bankContact.heading === bankHeading && Number.isFinite(bankContact.y) &&
  Math.abs(bankContact.y - (bankLocation.point.pos.y - bankLocation.offset * Math.tan(bankLocation.point.bankAngle))) < 1e-6,
  'Banked rail contact failed');
const scrape = impact(15);
for (let i = 0; i < 120; i++) {
  const location = track.locate(scrape.x, scrape.z);
  stepCar(scrape, { ...idleInput(), throttle: 0.3, steer: 0.8 }, location, 1 / 60);
  const contact = resolveCollision(scrape, carConfig, track);
  assert(Math.abs(contact.offset) <= contact.point.roadWidth / 2 + contact.point.shoulderWidth &&
    Number.isFinite(scrape.speed) && Math.abs(scrape.speed) < 60, 'Repeated contact unstable');
}
assert(track.locate(scrape.x, scrape.z).offset < point.roadWidth / 2,
  `Vehicle could not steer away: offset ${track.locate(scrape.x, scrape.z).offset}, speed ${scrape.speed}`);

// Hold a shallow line into the rail on a curved section, then steer back to safety.
const sustained = impact(15);
let contacts = 0;
for (let i = 0; i < 360; i++) {
  const loc = track.locate(sustained.x, sustained.z);
  const roadYaw = Math.atan2(-loc.point.tangent.x, -loc.point.tangent.z);
  const error = Math.atan2(Math.sin(roadYaw - 0.20 - sustained.heading), Math.cos(roadYaw - 0.20 - sustained.heading));
  stepCar(sustained, { ...idleInput(), throttle: 0.45, steer: Math.max(-1, Math.min(1, error * 2 - sustained.yawRate * 0.3)) }, loc, 1 / 60);
  const heading = sustained.heading;
  const velocity = Math.hypot(sustained.speed, sustained.lateralSpeed);
  const before = track.locate(sustained.x, sustained.z);
  const limit = before.point.roadWidth / 2 + before.point.shoulderWidth + 0.14 - carConfig.halfWidth;
  // The rail resolver parks the car at limit - CONTACT_SKIN (0.025 m), so touching the rail is within that skin.
  if (Math.abs(before.offset) >= limit - 0.03) contacts++;
  const after = resolveCollision(sustained, carConfig, track);
  assert(sustained.heading === heading && Math.hypot(sustained.speed, sustained.lateralSpeed) <= velocity + 1e-8 &&
    [sustained.x, sustained.y, sustained.z, sustained.speed, sustained.lateralSpeed, sustained.yawRate].every(Number.isFinite) &&
    Math.hypot(sustained.speed, sustained.lateralSpeed) < 80 &&
    Math.abs(after.offset) <= after.point.roadWidth / 2 + after.point.shoulderWidth + 0.14,
    `Sustained rail instability at ${i}`);
}
assert(contacts > 30, `Insufficient sustained rail contact: ${contacts}`);
for (let i = 0; i < 180; i++) {
  const loc = track.locate(sustained.x, sustained.z);
  stepCar(sustained, { ...idleInput(), throttle: 0.4, steer: 0.8 }, loc, 1 / 60);
  resolveCollision(sustained, carConfig, track);
}
assert(Math.abs(track.locate(sustained.x, sustained.z).offset) < point.roadWidth / 2,
  'Vehicle failed to recover from sustained contact');

// Verify suspension load transfer, shifting, drift and surface-dependent resistance.
const flatLocation = { ...atOffset(0), point: { ...point, tangent: { ...point.tangent, y: 0 } } };
const freshState = (): SimulationState => ({
  ...railState, x: point.pos.x, z: point.pos.z, speed: 20, heading: 0,
  steerAngle: 0, yawRate: 0, lateralSpeed: 0, longitudinalG: 0, lateralG: 0,
  suspensionCompression: [0.35, 0.35, 0.35, 0.35], suspensionVelocity: [0, 0, 0, 0],
  surfaceType: 'asphalt',
});
// Reverse is entered with the brake at rest. Throttle brakes reverse motion before driving forward.
for (const [advance, config, wheels] of [[stepCar, carConfig, 4], [stepBike, bikeConfig, 2]] as const) {
  const reversing = freshState();
  reversing.speed = 0;
  reversing.suspensionCompression = Array<number>(wheels).fill(0.35);
  reversing.suspensionVelocity = Array<number>(wheels).fill(0);
  for (let i = 0; i < 600; i++) advance(reversing, { ...idleInput(), brake: 1 }, flatLocation, 1 / 60);
  assert(Math.abs(reversing.speed + config.maxReverseSpeed) < 1e-6 && reversing.gear === 1, 'Reverse speed cap failed');
  const reverseStart = reversing.speed;
  advance(reversing, straight, flatLocation, 1 / 60);
  assert(Math.abs(reversing.speed - reverseStart - config.brakeDeceleration / 60) < 1e-6, 'Reverse braking failed');
  for (let i = 0; i < 120; i++) advance(reversing, straight, flatLocation, 1 / 60);
  assert(reversing.speed > 0 && Number.isFinite(reversing.rpm), 'Reverse to forward transition failed');
  const shifting = freshState();
  shifting.speed = 0;
  shifting.suspensionCompression = Array<number>(wheels).fill(0.35);
  shifting.suspensionVelocity = Array<number>(wheels).fill(0);
  let lastGear = 1, lastRpm = shifting.rpm, shifts = 0;
  for (let i = 0; i < 1800; i++) {
    advance(shifting, straight, flatLocation, 1 / 60);
    assert(shifting.gear >= lastGear && shifting.gear <= lastGear + 1 &&
      Math.abs(shifting.rpm - lastRpm) < 0.16, `Abrupt shift at ${i}`);
    if (shifting.gear !== lastGear) shifts++;
    lastGear = shifting.gear;
    lastRpm = shifting.rpm;
  }
  assert(shifts === 5 && lastGear === 6, 'High-speed shifts failed');
}
const accelerating = freshState();
for (let i = 0; i < 20; i++) stepCar(accelerating, straight, flatLocation, 1 / 60);
assert(accelerating.suspensionCompression[2] > accelerating.suspensionCompression[0] &&
  accelerating.gear > 1 && accelerating.rpm > 0.2, 'Acceleration load transfer or transmission failed');
for (let i = 0; i < 20; i++) stepCar(accelerating, { ...idleInput(), brake: 1 }, flatLocation, 1 / 60);
assert(accelerating.suspensionCompression[0] > accelerating.suspensionCompression[2], 'Brake dive failed');
const asphalt = freshState(), offroad = freshState();
offroad.surfaceType = 'offroad';
stepCar(offroad, idleInput(), flatLocation, 1 / 60);
assert(offroad.surfaceGrip < 1 && offroad.surfaceGrip > 0.5, 'Surface grip changed discontinuously');
for (let i = 0; i < 60; i++) {
  stepCar(asphalt, idleInput(), flatLocation, 1 / 60);
  stepCar(offroad, idleInput(), flatLocation, 1 / 60);
}
assert(offroad.speed < asphalt.speed, 'Offroad rolling resistance failed');
const drifting = freshState();
drifting.speed = 35;
for (let i = 0; i < 20; i++) stepCar(drifting, { ...idleInput(), steer: 1, handbrake: true }, flatLocation, 1 / 60);
assert(drifting.isDrifting, 'Handbrake drift failed');
const recoveryStart = Math.abs(drifting.lateralSpeed) + Math.abs(drifting.yawRate);
for (let i = 0; i < 240; i++) stepCar(drifting, idleInput(), flatLocation, 1 / 60);
assert(Math.abs(drifting.lateralSpeed) + Math.abs(drifting.yawRate) < recoveryStart,
  `Car failed to recover after releasing handbrake: ${recoveryStart} -> ${Math.abs(drifting.lateralSpeed) + Math.abs(drifting.yawRate)}`);
const parked = freshState();
parked.speed = 0;
for (let i = 0; i < 120; i++) stepCar(parked, { ...idleInput(), steer: 1 }, flatLocation, 1 / 60);
assert(Math.abs(parked.yawRate) < 1e-8 && Math.abs(parked.speed) < 1e-8, 'Low-speed steering instability');
const slowCar = freshState();
slowCar.speed = 1.2;
slowCar.yawRate = 1.5;
slowCar.lateralSpeed = 0.7;
for (let i = 0; i < 180; i++) {
  stepCar(slowCar, { ...idleInput(), throttle: 0.12, steer: i < 60 ? (i % 2 ? 0.4 : -0.4) : 0 },
    flatLocation, 1 / 60);
  assert([slowCar.speed, slowCar.yawRate, slowCar.lateralSpeed, slowCar.heading].every(Number.isFinite) &&
    Math.abs(slowCar.yawRate) < 2 && Math.abs(slowCar.lateralSpeed) < 1,
    `Low-speed car instability at ${i}`);
}
assert(Math.abs(slowCar.yawRate) < 0.01 && Math.abs(slowCar.lateralSpeed) < 0.01, 'Low-speed yaw failed to settle');
const gentle = freshState();
for (let i = 0; i < 60; i++) stepCar(gentle, { ...straight, steer: 0.15 }, flatLocation, 1 / 60);
assert(gentle.yawRate > 0 && gentle.lateralG > 0 &&
  gentle.suspensionCompression[1] > gentle.suspensionCompression[0], 'Axle forces or roll direction failed');
const shoulder = freshState();
shoulder.surfaceType = 'shoulder';
for (let i = 0; i < 60; i++) stepCar(shoulder, idleInput(), flatLocation, 1 / 60);
assert(offroad.surfaceGrip < shoulder.surfaceGrip && shoulder.surfaceGrip < asphalt.surfaceGrip,
  'Surface grip ordering failed');
const bike = freshState();
bike.suspensionCompression = [0.35, 0.35];
bike.suspensionVelocity = [0, 0];
stepBike(bike, { ...idleInput(), steer: 0.6 }, flatLocation, 1 / 60);
assert(bike.steerAngle < 0 && bike.leanAngle > 0, 'Bike counter-steering initiation failed');
for (let i = 0; i < 30; i++) stepBike(bike, { ...idleInput(), steer: 0.6 }, flatLocation, 1 / 60);
assert(bike.leanAngle > 0 && bike.leanAngle <= Math.PI / 4 &&
  bike.suspensionCompression.length === 2, 'Bike lean or suspension failed');
const parkedBike = { ...bike, speed: 0, leanAngle: 0.65, yawRate: 0, lateralSpeed: 0, lateralG: 0 };
for (let i = 0; i < 90; i++) stepBike(parkedBike, { ...idleInput(), steer: 1 }, flatLocation, 1 / 60);
assert(Math.abs(parkedBike.leanAngle) < 1e-6 && Math.abs(parkedBike.yawRate) < 1e-8,
  'Stationary bike failed to return upright');
const boosted = freshState(), normal = freshState();
normal.speed = boosted.speed = 0;
let accelerationRatio = 0;
for (let i = 0; i < 1800; i++) {
  stepCar(boosted, { ...straight, boost: true }, flatLocation, 1 / 60);
  stepCar(normal, straight, flatLocation, 1 / 60);
  if (i === 59) {
    accelerationRatio = boosted.speed / normal.speed;
    assert(accelerationRatio > 1.4, 'Boost acceleration too weak');
  }
}
assert(boosted.speed > normal.speed * 1.15 && boosted.speed <= carConfig.maxSpeed * 1.180001,
  'Boost top speed too low or too high');
const releaseSpeed = boosted.speed;
stepCar(boosted, straight, flatLocation, 1 / 60);
assert(boosted.speed < releaseSpeed && boosted.speed > normal.speed, 'Boost release snapped speed');
const boostedBike = { ...freshState(), speed: 0, suspensionCompression: [0.35, 0.35], suspensionVelocity: [0, 0] };
const normalBike = { ...boostedBike, suspensionCompression: [0.35, 0.35], suspensionVelocity: [0, 0] };
for (let i = 0; i < 1800; i++) {
  stepBike(boostedBike, { ...straight, boost: true }, flatLocation, 1 / 60);
  stepBike(normalBike, straight, flatLocation, 1 / 60);
}
assert(boostedBike.speed > normalBike.speed * 1.15 && boostedBike.speed * 3.6 < 280, 'Bike boost top speed failed');
if (applyDeadzone(0.1) !== 0 || applyDeadzone(1) !== 1) throw new Error('Gamepad deadzone failed');

// Exercise the integrated simulation at speed on the actual banked, graded spline.
const highSpeed = new MechanicsEngine();
let highPeak = 0, bankSamples = 0, gradeSamples = 0, previousZ = highSpeed.getTelemetry().position.z;
for (let i = 0; i < 1500; i++) {
  if (i >= 900 && i % 12 === 0) highSpeed.setVehicleType(i % 24 === 0 ? 'bike' : 'car');
  highSpeed.step(1 / 60, { ...idleInput(), throttle: 1, boost: i < 900,
    steer: i < 600 ? 0 : i < 900 ? 0.06 * Math.sin(i / 30) : (i % 4 < 2 ? 0.7 : -0.7),
    brake: i >= 900 && i % 90 < 6 ? 0.7 : 0, handbrake: i >= 900 && i % 120 < 3 });
  const t = highSpeed.getTelemetry();
  const p = sampleTrack(-t.position.z);
  if (Math.abs(p.bankAngle) > 0.04) bankSamples++;
  if (Math.abs(p.tangent.y) > 0.03) gradeSamples++;
  highPeak = Math.max(highPeak, t.speedKmh);
  assert([...Object.values(t.position), ...Object.values(t.rotation), ...Object.values(t.gForce),
    ...t.suspensionCompression, t.speedKmh, t.rpm, t.steerAngle, t.leanAngle].every(Number.isFinite) &&
    t.speedKmh < 280 && Math.abs(t.position.z - previousZ) < 2 &&
    t.suspensionCompression.length === (t.vehicleType === 'car' ? 4 : 2), `High-speed instability at ${i}`);
  previousZ = t.position.z;
}
assert(highPeak > 150 && bankSamples > 0 && gradeSamples > 0, 'High-speed track coverage failed');
console.log(`High-speed bank/grade and rapid-switch run: peak ${highPeak.toFixed(1)} km/h, ${bankSamples} bank and ${gradeSamples} grade samples; ${contacts} sustained rail contacts.`);
console.log(`Physics passed 600 frames; peak speed ${maxSpeed.toFixed(1)} km/h.`);
console.log(`Rail boundary: ${railCases} speed/side cases and 69 km/h deflection passed. Low-speed car and parked bike stable.`);
console.log(`Vehicle peaks: car ${peakByVehicle.car.toFixed(1)} km/h, bike ${peakByVehicle.bike.toFixed(1)} km/h. Regression checks passed.`);
console.log(`Flat-road car top speed: normal ${(normal.speed * 3.6).toFixed(1)} km/h, boost ${(releaseSpeed * 3.6).toFixed(1)} km/h.`);
console.log(`Flat-road bike top speed: normal ${(normalBike.speed * 3.6).toFixed(1)} km/h, boost ${(boostedBike.speed * 3.6).toFixed(1)} km/h. Car 1s boost speed ratio: ${accelerationRatio.toFixed(2)}x.`);
