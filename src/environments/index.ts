import type { EnvironmentId } from '../core/types';
import { chillMorningEnvironment } from './chillMorning';
import type { EnvironmentPreset } from './types';

// Future presets ('night-dystopian', 'japanese-spring') register here.
const environments: Partial<Record<EnvironmentId, EnvironmentPreset>> = {
  'chill-morning': chillMorningEnvironment,
};

export function getEnvironment(id: EnvironmentId): EnvironmentPreset {
  const preset = environments[id];
  if (!preset) {
    throw new Error(`Environment "${id}" is not implemented yet.`);
  }
  return preset;
}

export type { EnvironmentPreset, EnvironmentRuntime } from './types';
