// Entry point bridge between Mechanics (src/mechanics/index.js) and
// Visuals (src/visuals/index.js), coupled through the read-only contract
// in src/shared/contracts.js.
//
// Expected Mechanics interface (src/mechanics/index.js):
//   import { createMechanics, stepMechanics } from './mechanics/index.js';
//   const mechanics = createMechanics();
//   stepMechanics(mechanics, dt, telemetry); // mutates telemetry in place
//
// Expected Visuals interface (src/visuals/index.js):
//   import { initVisuals, drawFrame } from './visuals/index.js';
//   const visuals = initVisuals(appRoot, telemetry);
//   drawFrame(visuals, telemetry, dt);
//
// Wiring note: index.html currently loads /src/main.ts (the existing prototype).
// To activate this bridge, change the script src to "/src/main.js" and ensure
// index.html contains a full-screen <div id="app"></div> for Visuals to mount into.

import { createEmptyTelemetry } from './shared/contracts.js';
import { createMechanics, stepMechanics } from './mechanics/index.js';
import { initVisuals, drawFrame } from './visuals/index.js';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app element in index.html — add <div id="app"></div> to activate the bridge.');
}

const telemetry = createEmptyTelemetry();
const mechanics = createMechanics();
const visuals = initVisuals(app, telemetry);

let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);

  // Clamp dt to keep physics stable across tab switches
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  // Mechanics owns all simulation state; Visuals only reads telemetry
  stepMechanics(mechanics, dt, telemetry);
  drawFrame(visuals, telemetry, dt);
}

requestAnimationFrame(animate);
