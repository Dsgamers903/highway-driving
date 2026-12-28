import type { PresetId } from '../types';
import { chillMorningPreset } from './chillMorning';
import { japaneseSpringPreset } from './japaneseSpring';
import { nightDystopianPreset } from './nightDystopian';
import type { VisualPresetModule } from './types';

const PRESET_REGISTRY: Record<PresetId, VisualPresetModule> = {
  'chill-morning': chillMorningPreset,
  'night-dystopian': nightDystopianPreset,
  'japanese-spring': japaneseSpringPreset,
};

export function getVisualPreset(id: PresetId): VisualPresetModule {
  return PRESET_REGISTRY[id] ?? chillMorningPreset;
}

export function listVisualPresets(): Array<{ id: PresetId; label: string; implemented: boolean }> {
  return (Object.keys(PRESET_REGISTRY) as PresetId[]).map((id) => ({
    id,
    label: PRESET_REGISTRY[id].label,
    implemented: PRESET_REGISTRY[id].implemented,
  }));
}

export type { ActivePresetRuntime, VisualPresetModule } from './types';
