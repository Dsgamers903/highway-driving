import * as THREE from 'three';
import type { EnvironmentId } from '../core/types';

export interface EnvironmentPreset {
  id: EnvironmentId;
  label: string;
  apply(scene: THREE.Scene, renderer: THREE.WebGLRenderer): EnvironmentRuntime;
}

export interface EnvironmentRuntime {
  update(targetPosition: THREE.Vector3): void;
  dispose(): void;
}
