// Deferred placeholder for Preset 2 ('night-dystopian').
// Scheduled AFTER Milestone 1 ('chill-morning' + Car + Bike + mockDriver) review.

import { chillMorningPreset } from './chillMorning';
import type { VisualPresetModule } from './types';

export const nightDystopianPreset: VisualPresetModule = {
  id: 'night-dystopian',
  label: 'Night Dystopian (Deferred — Milestone 2)',
  implemented: false,
  apply(scene, pipeline, world, config) {
    console.warn(
      '[visuals] Preset "night-dystopian" is deferred until after Milestone 1 review; falling back to "chill-morning".',
    );
    return chillMorningPreset.apply(scene, pipeline, world, config);
  },
};
