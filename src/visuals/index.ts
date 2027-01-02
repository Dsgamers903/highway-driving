// Public API for Visuals (Antigravity).
// Matches the src/main.js bridge contract:
//   const visuals = init(containerElement, initialTrackChunks);
//   syncTrackChunks(visuals, trackChunks);
//   render(visuals, telemetry, dt);
//   setPreset(visuals, presetName);
//   updateGraphicsConfig(visuals, partialConfig);
//   dispose(visuals);

import * as THREE from 'three';
import { CameraRig } from './cameraRig';
import { createGraphicsConfig, mergeGraphicsConfig } from './graphicsConfig';
import { createRenderPipeline } from './pipeline';
import { getVisualPreset, type ActivePresetRuntime } from './presets';
import {
  createInitialTelemetry,
  type GraphicsConfig,
  type PresetId,
  type Telemetry,
  type TrackChunk,
  type VisualsHandle,
} from './types';
import { createVehicleVisualManager } from './vehicles';
import { createVehicleParticles } from './particles/vehicleParticles';
import { createWorldVisualManager } from './world';

export type {
  GraphicsConfig,
  LandmarkHint,
  PresetId,
  Telemetry,
  TrackChunk,
  TrackPoint,
  VisualsHandle,
  VisualVehicleType,
} from './types';
export { DEFAULT_GRAPHICS_CONFIG } from './graphicsConfig';
export { createMockDriver, generateMockTrackChunks } from './mockDriver';
export { listVisualPresets } from './presets';

export function init(
  containerElement: HTMLElement,
  initialTrackChunks: TrackChunk[] = [],
  initialConfig: Partial<GraphicsConfig> = {},
): VisualsHandle {
  const width = Math.max(1, containerElement.clientWidth || window.innerWidth);
  const height = Math.max(1, containerElement.clientHeight || window.innerHeight);

  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  containerElement.innerHTML = '';
  containerElement.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, width / height, 0.15, 1100);
  const cameraRig = new CameraRig(camera);
  cameraRig.attachControls(canvas);

  let graphicsConfig = createGraphicsConfig(initialConfig);
  const pipeline = createRenderPipeline(canvas, scene, camera, width, height, graphicsConfig);
  const world = createWorldVisualManager(scene);
  cameraRig.setTerrainHeightSampler((wx, wz) => world.sampleTerrainHeightAt(wx, wz));
  const vehicles = createVehicleVisualManager(scene);
  const vehicleParticles = createVehicleParticles(scene);

  let activePresetId: PresetId = 'chill-morning';
  let activePresetRuntime: ActivePresetRuntime = getVisualPreset(activePresetId).apply(
    scene,
    pipeline,
    world,
    graphicsConfig,
  );
  vehicles.applyFallbackEnv(activePresetRuntime.envMap);

  let lastChunks: TrackChunk[] = initialTrackChunks;
  if (initialTrackChunks.length > 0) {
    world.syncChunks(initialTrackChunks, graphicsConfig.foliageDensity);
  }

  let elapsedTime = 0;
  let frameCount = 0;
  let disposed = false;
  let lastTelemetry: Telemetry = createInitialTelemetry();
  const playerPos = new THREE.Vector3();

  const onResize = (): void => {
    if (disposed) return;
    const w = Math.max(1, containerElement.clientWidth || window.innerWidth);
    const h = Math.max(1, containerElement.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pipeline.updateSize(w, h, graphicsConfig);
  };
  window.addEventListener('resize', onResize);

  const handleSyncTrackChunks = (chunks: TrackChunk[]): void => {
    if (disposed) return;
    lastChunks = chunks;
    world.syncChunks(chunks, graphicsConfig.foliageDensity);
    activePresetRuntime.onChunksChanged?.(chunks, graphicsConfig);
  };

  const handleSetPreset = (presetName: PresetId): void => {
    if (disposed || presetName === activePresetId) return;
    activePresetRuntime.dispose();
    activePresetId = presetName;
    activePresetRuntime = getVisualPreset(presetName).apply(scene, pipeline, world, graphicsConfig);
    vehicles.applyFallbackEnv(activePresetRuntime.envMap);
  };

  const handleUpdateGraphicsConfig = (partial: Partial<GraphicsConfig>): void => {
    if (disposed) return;
    graphicsConfig = mergeGraphicsConfig(graphicsConfig, partial);
    pipeline.applyConfig(graphicsConfig);
    pipeline.updateSize(
      containerElement.clientWidth || window.innerWidth,
      containerElement.clientHeight || window.innerHeight,
      graphicsConfig,
    );
    world.syncChunks(lastChunks, graphicsConfig.foliageDensity);
    activePresetRuntime.onChunksChanged?.(lastChunks, graphicsConfig);
  };

  const handleRenderFrame = (telemetry: Telemetry, dt: number): void => {
    if (disposed) return;
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    elapsedTime += safeDt;
    frameCount += 1;
    lastTelemetry = telemetry;

    vehicles.sync(
      telemetry,
      safeDt,
      pipeline.renderer,
      scene,
      graphicsConfig,
      activePresetRuntime.envMap,
    );

    vehicleParticles.update(telemetry, safeDt, cameraRig.camera, pipeline.renderer, graphicsConfig.enableSoftParticles);
    cameraRig.update(telemetry, safeDt);

    playerPos.set(telemetry.position.x, telemetry.position.y, telemetry.position.z);
    activePresetRuntime.update(playerPos, camera, elapsedTime, graphicsConfig, telemetry);
    pipeline.setMotionBlurSpeed(telemetry.normalizedSpeed, graphicsConfig);

    pipeline.render();
  };

  const handleDispose = (): void => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('resize', onResize);
    cameraRig.detachControls();
    activePresetRuntime.dispose();
    vehicles.dispose();
    vehicleParticles.dispose();
    world.dispose();
    pipeline.dispose();
    if (canvas.parentElement === containerElement) {
      containerElement.removeChild(canvas);
    }
  };

  const handle: VisualsHandle = {
    container: containerElement,
    canvas,
    renderer: pipeline.renderer,
    scene,
    camera,
    getPreset: () => activePresetId,
    getGraphicsConfig: () => ({ ...graphicsConfig }),
    _internal: {
      get activePreset() {
        return activePresetId;
      },
      get graphicsConfig() {
        return graphicsConfig;
      },
      disposeCallbacks: [() => handleDispose()],
      get elapsedTime() {
        return elapsedTime;
      },
      get lastTelemetry() {
        return lastTelemetry;
      },
      get frameCount() {
        return frameCount;
      },
      get disposed() {
        return disposed;
      },
      syncTrackChunks: handleSyncTrackChunks,
      renderFrame: handleRenderFrame,
      setPreset: handleSetPreset,
      updateGraphicsConfig: handleUpdateGraphicsConfig,
      dispose: handleDispose,
    },
  };

  // Expose non-destructive helpers for preview & real per-pass reflection profiling
  const ext = handle as VisualsHandle & {
    _cameraRig?: CameraRig;
    getRenderProfile?: () => {
      preset: PresetId;
      mainPass: { calls: number; triangles: number; geometries: number; textures: number };
      cubeProbe: { calls: number; triangles: number; updatedThisFrame: boolean; resolution: number };
      planarReflection: {
        calls: number;
        triangles: number;
        width: number;
        height: number;
        rendered: boolean;
      } | null;
    };
  };
  ext._cameraRig = cameraRig;
  ext.getRenderProfile = () => ({
    preset: activePresetId,
    mainPass: { ...pipeline.lastMainPassStats },
    cubeProbe: { ...vehicles.lastProbeStats },
    planarReflection: activePresetRuntime.getPlanarStats?.() ?? null,
  });

  return handle;
}

export function syncTrackChunks(visuals: VisualsHandle, trackChunks: TrackChunk[]): void {
  visuals._internal.syncTrackChunks(trackChunks);
}

export function render(visuals: VisualsHandle, telemetry: Telemetry, dt: number): void {
  visuals._internal.renderFrame(telemetry, dt);
}

export function setPreset(visuals: VisualsHandle, presetName: PresetId): void {
  visuals._internal.setPreset(presetName);
}

export function updateGraphicsConfig(
  visuals: VisualsHandle,
  partialConfig: Partial<GraphicsConfig>,
): void {
  visuals._internal.updateGraphicsConfig(partialConfig);
}

export function dispose(visuals: VisualsHandle): void {
  visuals._internal.dispose();
}
