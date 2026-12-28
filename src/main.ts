import * as THREE from 'three';
import './style.css';
import { ChaseCamera } from './core/camera';
import { InputManager } from './core/input';
import type { VehicleId } from './core/types';
import { getEnvironment } from './environments';
import { createVehicleRig, type VehicleRig } from './vehicles';
import { createInitialVehicleState, stepVehiclePhysics } from './vehicles/vehicleController';
import { createWorld } from './world';

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
if (!canvas) {
  throw new Error('Missing #game-canvas element');
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 1000);
const chaseCamera = new ChaseCamera(camera);

// Active mode selection (more environments & worlds plug in cleanly later)
const environmentPreset = getEnvironment('chill-morning');
const environmentRuntime = environmentPreset.apply(scene, renderer);
const world = createWorld('highway', scene);

const modeLabel = document.querySelector<HTMLElement>('#mode-label');
const speedEl = document.querySelector<HTMLElement>('#speed-value');
const distanceEl = document.querySelector<HTMLElement>('#distance-value');
const btnCar = document.querySelector<HTMLButtonElement>('#btn-car');
const btnBike = document.querySelector<HTMLButtonElement>('#btn-bike');

if (modeLabel) {
  modeLabel.textContent = `${world.label} · ${environmentPreset.label}`;
}

let vehicleState = createInitialVehicleState();
let activeVehicle: VehicleRig = createVehicleRig('car');
scene.add(activeVehicle.root);
activeVehicle.syncVisuals(vehicleState);
chaseCamera.reset(vehicleState, activeVehicle.config);

function updateVehicleButtons(id: VehicleId): void {
  btnCar?.classList.toggle('active', id === 'car');
  btnBike?.classList.toggle('active', id === 'bike');
}

function switchVehicle(id: VehicleId): void {
  if (activeVehicle.id === id) return;
  scene.remove(activeVehicle.root);
  activeVehicle.dispose();

  activeVehicle = createVehicleRig(id);
  scene.add(activeVehicle.root);
  vehicleState.leanAngle = 0;
  vehicleState.pitchAngle = 0;
  activeVehicle.syncVisuals(vehicleState);
  updateVehicleButtons(id);
}

function resetRun(): void {
  vehicleState = createInitialVehicleState();
  world.reset();
  activeVehicle.syncVisuals(vehicleState);
  chaseCamera.reset(vehicleState, activeVehicle.config);
}

const input = new InputManager({
  onSelectVehicle: switchVehicle,
  onReset: resetRun,
});

btnCar?.addEventListener('click', () => switchVehicle('car'));
btnBike?.addEventListener('click', () => switchVehicle('bike'));

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();
const tempPos = new THREE.Vector3();

function animate(now: number): void {
  requestAnimationFrame(animate);

  // Clamp dt to keep physics stable across tab switches
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  const inputState = input.getState();
  stepVehiclePhysics(vehicleState, inputState, activeVehicle.config, world.maxLateralOffset, dt);
  activeVehicle.syncVisuals(vehicleState);

  world.update(vehicleState.z);
  tempPos.set(vehicleState.x, vehicleState.y, vehicleState.z);
  environmentRuntime.update(tempPos);
  chaseCamera.update(vehicleState, activeVehicle.config, dt);

  if (speedEl) {
    speedEl.textContent = String(Math.round(Math.abs(vehicleState.speed) * 3.6));
  }
  if (distanceEl) {
    distanceEl.textContent = `${(vehicleState.distanceTraveled / 1000).toFixed(2)} km`;
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
