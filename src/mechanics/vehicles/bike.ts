import { BIKE_PHYSICS_CONFIG } from '../../vehicles/bikeModel';
import type { DriverInput } from '../input';
import type { SimulationState } from '../types';
import type { TrackLocation } from '../trackGenerator';
import { stepDynamics } from './shared';
import type { VehicleTuning } from './shared';

export const bikeConfig = BIKE_PHYSICS_CONFIG;
const tuning: VehicleTuning = {
  grip: 1.04, handbrakeGrip: 0.62,
  suspensionRate: 125, suspensionDamping: 19, bike: true,
};

export function stepBike(state: SimulationState, input: DriverInput, location: TrackLocation, dt: number): void {
  stepDynamics(state, input, bikeConfig, tuning, location, dt);
}
