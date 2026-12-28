import type { GraphicsConfig } from './types';

/**
 * Default graphics configuration.
 * Per build instructions, Emissive Bloom and Motion Blur remain FALSE until
 * wired to a Settings UI later.
 */
export const DEFAULT_GRAPHICS_CONFIG: Readonly<GraphicsConfig> = Object.freeze({
  enableBloom: false,
  enableMotionBlur: false,
  enableAmbientOcclusion: true,
  enableDynamicReflections: true,
  enableGodRays: true,
  enableHeatHaze: true,
  enableSoftParticles: true,
  shadowMapSize: 2048,
  maxPixelRatio: 2,
  foliageDensity: 1.0,
});

export function createGraphicsConfig(partial: Partial<GraphicsConfig> = {}): GraphicsConfig {
  return {
    ...DEFAULT_GRAPHICS_CONFIG,
    ...partial,
  };
}

export function mergeGraphicsConfig(
  current: GraphicsConfig,
  partial: Partial<GraphicsConfig>,
): GraphicsConfig {
  return {
    ...current,
    ...partial,
    shadowMapSize:
      partial.shadowMapSize === 1024 ||
      partial.shadowMapSize === 2048 ||
      partial.shadowMapSize === 4096
        ? partial.shadowMapSize
        : current.shadowMapSize,
    maxPixelRatio:
      typeof partial.maxPixelRatio === 'number'
        ? Math.min(3, Math.max(0.5, partial.maxPixelRatio))
        : current.maxPixelRatio,
    foliageDensity:
      typeof partial.foliageDensity === 'number'
        ? Math.min(1, Math.max(0, partial.foliageDensity))
        : current.foliageDensity,
  };
}
