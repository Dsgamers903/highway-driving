import { CAR_PHYSICS_CONFIG } from '../../vehicles/carModel';
import type { DriverInput } from '../input';
import type { SimulationState } from '../types';
import type { TrackLocation } from '../trackGenerator';
import { stepDynamics } from './shared';
import type { VehicleTuning } from './shared';

export const carConfig = CAR_PHYSICS_CONFIG;
const tuning: VehicleTuning = {
  grip: 1.12, handbrakeGrip: 0.48,
  suspensionRate: 105, suspensionDamping: 17, bike: false,
};

export function stepCar(state: SimulationState, input: DriverInput, location: TrackLocation, dt: number): void {
  stepDynamics(state, input, carConfig, tuning, location, dt);
}
