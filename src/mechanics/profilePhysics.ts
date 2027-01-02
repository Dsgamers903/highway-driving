import { MechanicsEngine } from './engine';
import { idleInput } from './input';
import { sampleTrack, TrackGenerator } from './trackGenerator';
import type { SimulationState } from './types';
import { stepCar } from './vehicles/car';

// Repeatable flat-road calibration run. Speeds are in km/h and lateral G is absolute.
// Baseline (63aeeb0): 151.20 -> 136.64 km/h, 1.076 G, 0.218 rad rear slip.
// Calibrated: 151.20 -> 138.04 km/h, 1.057 G, 0.198 rad rear slip.
const point = sampleTrack(400);
const track = new TrackGenerator();
track.update(-400);
const location = { ...track.locate(point.pos.x, point.pos.z),
  point: { ...point, tangent: { ...point.tangent, y: 0 } } };
const state: SimulationState = {
  ...point.pos, heading: 0, speed: 42, steerAngle: 0, leanAngle: 0, pitchAngle: 0,
  wheelSpin: 0, distanceTraveled: 0, lateralSpeed: 0, yawRate: 0, boostLevel: 0,
  rpm: 0.5, gear: 5, longitudinalG: 0, lateralG: 0, isBraking: false, isDrifting: false,
  surfaceType: 'asphalt', surfaceGrip: 1, surfaceResistance: 1, frontSlip: 0, rearSlip: 0,
  suspensionCompression: [0.35, 0.35, 0.35, 0.35], suspensionVelocity: [0, 0, 0, 0],
};
let peakG = 0, peakSlip = 0, driftFrames = 0;
for (let frame = 0; frame < 120; frame++) {
  stepCar(state, { ...idleInput(), throttle: 0.35, steer: frame < 60 ? 0.6 : 0,
    handbrake: frame >= 30 && frame < 42 }, location, 1 / 60);
  peakG = Math.max(peakG, Math.abs(state.lateralG));
  peakSlip = Math.max(peakSlip, Math.abs(state.rearSlip));
  if (state.isDrifting) driftFrames++;
  if (!Number.isFinite(state.speed + state.lateralG + state.rearSlip)) throw new Error('Non-finite calibration');
}
console.log(`Car calibration: 151.2 -> ${(state.speed * 3.6).toFixed(2)} km/h, peak lateral ${peakG.toFixed(3)} G, peak rear slip ${peakSlip.toFixed(3)} rad, drift ${driftFrames} frames.`);

const engine = new MechanicsEngine();
for (let i = 0; i < 600; i++) engine.step(1 / 60, { ...idleInput(), throttle: 1 });
engine.startStepProfile();
for (let i = 0; i < 3600; i++) {
  if (i % 900 === 450) engine.setVehicleType('bike');
  if (i % 900 === 0) engine.setVehicleType('car');
  engine.step(1 / 60, { ...idleInput(), throttle: i % 240 < 190 ? 1 : 0,
    brake: i % 240 >= 220 ? 0.5 : 0, steer: 0.2 * Math.sin(i / 45), boost: i % 300 < 60 });
}
const profile = engine.stopStepProfile();
console.log(`Fixed-step profile (${profile.steps} ticks): average ${profile.averageMs.toFixed(3)} ms, max ${profile.maxMs.toFixed(3)} ms; 60 Hz budget 16.667 ms.`);
