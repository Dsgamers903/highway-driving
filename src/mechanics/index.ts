import type { VehicleId } from '../core/types';
import { MechanicsEngine } from './engine';

let engine: MechanicsEngine | undefined;

export function init(): MechanicsEngine {
  if (!engine) {
    engine = new MechanicsEngine();
    engine.input.attach();
  }
  return engine;
}

export function step(dt: number): void {
  init().step(dt);
}

export function getTelemetry() {
  return init().getTelemetry();
}

export function getActiveTrackChunks() {
  return init().getActiveTrackChunks();
}

export function setVehicleType(vehicle: VehicleId): void {
  init().setVehicleType(vehicle);
}

export function dispose(): void {
  engine?.input.dispose();
  engine = undefined;
}
