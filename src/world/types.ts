import type { WorldModeId } from '../core/types';

export interface WorldGenerator {
  readonly id: WorldModeId;
  readonly label: string;
  /** Maximum lateral distance from road center (X = 0) before soft guardrail limit. */
  readonly maxLateralOffset: number;
  update(playerZ: number): void;
  reset(): void;
  dispose(): void;
}
