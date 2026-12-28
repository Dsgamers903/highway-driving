// Runtime bridge between Mechanics (src/mechanics/index.ts) and
// Visuals (src/visuals/index.ts), coupled through the read-only contract
// in src/shared/contracts.js.
//
// Mechanics owns all simulation state; Visuals only consumes telemetry and
// TrackChunk data. Road-bank roll is layered onto the telemetry quaternion
// here because mechanics' rotation is yaw+pitch and road bank comes from the
// same deterministic track spline that builds the visual road surface.

import './style.css';
import {
  init as initMechanics,
  step,
  getTelemetry,
  getActiveTrackChunks,
  setVehicleType,
  dispose as disposeMechanics,
} from './mechanics/index';
import {
  init as initVisuals,
  render,
  syncTrackChunks,
  setPreset,
  dispose as disposeVisuals,
} from './visuals/index';
import { sampleTrack } from './mechanics/trackGenerator';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app element in index.html — add <div id="app"></div> to activate the bridge.');
}

const speedEl = document.getElementById('speed-value');
const distanceEl = document.getElementById('distance-value');
const modeEl = document.getElementById('mode-label');
const btnCar = document.getElementById('btn-car');
const btnBike = document.getElementById('btn-bike');
const presetButtons = [
  { id: 'chill-morning', label: 'Chill Morning', el: document.getElementById('btn-preset-chill') },
  { id: 'night-dystopian', label: 'Night Dystopian', el: document.getElementById('btn-preset-night') },
  { id: 'japanese-spring', label: 'Japanese Spring', el: document.getElementById('btn-preset-spring') },
];

const mechanics = initMechanics();
const initialChunks = getActiveTrackChunks();
const visuals = initVisuals(app, initialChunks);

let lastChunkKey = initialChunks.map((chunk) => chunk.id).join(',');
let lastVehicle = '';
let distanceMeters = 0;
let lastTime = performance.now();

function updateVehicleButtons(vehicleType) {
  if (vehicleType === lastVehicle) return;
  lastVehicle = vehicleType;
  btnCar?.classList.toggle('active', vehicleType === 'car');
  btnBike?.classList.toggle('active', vehicleType === 'bike');
}

function switchVehicle(vehicleType) {
  setVehicleType(vehicleType);
  updateVehicleButtons(vehicleType);
}

btnCar?.addEventListener('click', () => {
  switchVehicle('car');
  btnCar.blur();
});
btnBike?.addEventListener('click', () => {
  switchVehicle('bike');
  btnBike.blur();
});

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (event.code === 'Digit1' || event.code === 'Numpad1') switchVehicle('car');
  if (event.code === 'Digit2' || event.code === 'Numpad2') switchVehicle('bike');
});

let activePreset = 'chill-morning';

function switchPreset(presetId) {
  if (presetId === activePreset) return;
  setPreset(visuals, presetId);
  activePreset = presetId;
  for (const preset of presetButtons) {
    preset.el?.classList.toggle('active', preset.id === presetId);
    if (preset.id === presetId && modeEl) {
      modeEl.textContent = `Highway · ${preset.label}`;
    }
  }
}

for (const preset of presetButtons) {
  preset.el?.addEventListener('click', () => {
    switchPreset(preset.id);
    preset.el.blur();
  });
}

/** Roll the vehicle around its local forward axis to match road bank. */
function applyRoadBank(telemetry) {
  const bank = sampleTrack(-telemetry.position.z).bankAngle;
  if (Math.abs(bank) < 1e-4) return telemetry;
  const c = Math.cos(bank / 2);
  const s = -Math.sin(bank / 2);
  const q = telemetry.rotation;
  return {
    ...telemetry,
    rotation: {
      x: q.x * c + q.y * s,
      y: q.y * c - q.x * s,
      z: q.w * s + q.z * c,
      w: q.w * c - q.z * s,
    },
  };
}

function animate(now) {
  requestAnimationFrame(animate);

  // Clamp dt to keep physics stable across tab switches
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  step(dt);
  const telemetry = getTelemetry();

  const chunks = getActiveTrackChunks();
  const chunkKey = chunks.map((chunk) => chunk.id).join(',');
  if (chunkKey !== lastChunkKey) {
    lastChunkKey = chunkKey;
    syncTrackChunks(visuals, chunks);
  }

  updateVehicleButtons(telemetry.vehicleType);
  distanceMeters += (telemetry.speedKmh / 3.6) * dt;
  if (speedEl) speedEl.textContent = String(Math.round(telemetry.speedKmh));
  if (distanceEl) distanceEl.textContent = `${(distanceMeters / 1000).toFixed(2)} km`;

  render(visuals, applyRoadBank(telemetry), dt);
}

requestAnimationFrame((now) => {
  lastTime = now;
  animate(now);
});

window.addEventListener('beforeunload', () => {
  disposeVisuals(visuals);
  disposeMechanics();
});
