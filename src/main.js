// Entry point bridge between Mechanics (src/mechanics/index.js) and
// Visuals (src/visuals/index.js), coupled through the read-only contract
// in src/shared/contracts.js.
//
// Expected Mechanics interface (src/mechanics/index.js):
//   import { init, step, getTelemetry, getActiveTrackChunks, setVehicleType } from './mechanics/index.js';
//   const mechanics = init();
//   mechanics.step(dt);            // fixed-timestep physics step
//   const telemetry = mechanics.getTelemetry(); // exact contracts.js shape
//   const chunks = mechanics.getActiveTrackChunks(); // TrackChunk[]
//   mechanics.setVehicleType('car' | 'bike');
//
// Expected Visuals interface (src/visuals/index.js):
//   import { init, render, setPreset, updateGraphicsConfig, syncTrackChunks } from './visuals/index.js';
//   const visuals = init(containerElement, initialTrackChunks);
//   render(visuals, telemetry, dt);
//
// Wiring note: index.html currently loads /src/main.ts (the existing prototype).
// To activate this bridge, change the script src to "/src/main.js" and ensure
// index.html contains a full-screen <div id="app"></div> for Visuals to mount into.

import { createEmptyTelemetry } from './shared/contracts.js';
import { init, step, getTelemetry } from './mechanics/index.js';
import { init as initVisuals, render } from './visuals/index.js';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app element in index.html — add <div id="app"></div> to activate the bridge.');
}

const mechanics = init();
const visuals = initVisuals(app, []);

let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);

  // Clamp dt to keep physics stable across tab switches
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  // Mechanics owns all simulation state; Visuals only reads telemetry
  step(dt);
  const telemetry = getTelemetry();
  render(visuals, telemetry, dt);
}

requestAnimationFrame(animate);
