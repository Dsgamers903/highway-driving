import * as THREE from 'three';
import type { WorldModeId } from '../core/types';
import { HighwayGenerator } from './highwayGenerator';
import type { WorldGenerator } from './types';

// Future world modes ('city') register here.
export function createWorld(id: WorldModeId, scene: THREE.Scene): WorldGenerator {
  switch (id) {
    case 'highway':
      return new HighwayGenerator(scene);
    default:
      throw new Error(`World mode "${id}" is not implemented yet.`);
  }
}

export type { WorldGenerator } from './types';
