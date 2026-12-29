import type * as THREE from 'three';
import type { RenderPipeline } from '../pipeline';
import type { GraphicsConfig, PresetId, Telemetry, TrackChunk } from '../types';
import type { WorldVisualManager } from '../world';

import type { PlanarReflectionStats } from '../world/planarReflection';

export interface ActivePresetRuntime {
  readonly id: PresetId;
  readonly envMap: THREE.Texture | null;
  getPlanarStats?(): PlanarReflectionStats | null;
  onChunksChanged?(chunks: TrackChunk[], config: GraphicsConfig): void;
  update(
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    elapsedTime: number,
    config: GraphicsConfig,
    telemetry?: Telemetry,
  ): void;
  dispose(): void;
}

export interface VisualPresetModule {
  readonly id: PresetId;
  readonly label: string;
  readonly implemented: boolean;
  apply(
    scene: THREE.Scene,
    pipeline: RenderPipeline,
    world: WorldVisualManager,
    config: GraphicsConfig,
  ): ActivePresetRuntime;
}
