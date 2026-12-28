import type { VehicleId } from '../core/types';
import { createBikeRig } from './bikeModel';
import { createCarRig } from './carModel';
import type { VehicleRig } from './types';

// Future vehicles (e.g., trucks, more cars & bikes) register here.
export function createVehicleRig(id: VehicleId): VehicleRig {
  switch (id) {
    case 'car':
      return createCarRig();
    case 'bike':
      return createBikeRig();
    default:
      throw new Error(`Vehicle "${id}" is not implemented yet.`);
  }
}

export type { VehicleRig } from './types';
