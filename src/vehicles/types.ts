import * as THREE from 'three';
import type { VehicleId, VehiclePhysicsConfig, VehicleState } from '../core/types';

export interface VehicleRig {
  readonly id: VehicleId;
  readonly label: string;
  readonly root: THREE.Group;
  readonly config: VehiclePhysicsConfig;
  syncVisuals(state: VehicleState): void;
  dispose(): void;
}
