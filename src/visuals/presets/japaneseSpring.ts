// Deferred placeholder for Preset 3 ('japanese-spring').
// Scheduled AFTER Milestone 1 ('chill-morning' + Car + Bike + mockDriver) review.

import { chillMorningPreset } from './chillMorning';
import type { VisualPresetModule } from './types';

export const japaneseSpringPreset: VisualPresetModule = {
  id: 'japanese-spring',
  label: 'Japanese Spring (Deferred — Milestone 3)',
  implemented: false,
  apply(scene, pipeline, world, config) {
    console.warn(
      '[visuals] Preset "japanese-spring" is deferred until after Milestone 1 review; falling back to "chill-morning".',
    );
    return chillMorningPreset.apply(scene, pipeline, world, config);
  },
};
