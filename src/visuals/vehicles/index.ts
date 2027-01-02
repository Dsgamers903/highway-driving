// Vehicle visual manager: switches between Car and Bike strictly from
// telemetry.vehicleType and drives dynamic CubeCamera reflections.

import * as THREE from 'three';
import type { GraphicsConfig, Telemetry, VisualVehicleType } from '../types';
import { createBikeVisual } from './bikeVisual';
import { createCarVisual, type VehicleVisualInstance } from './carVisual';

export interface CubeProbeStats {
  calls: number;
  triangles: number;
  updatedThisFrame: boolean;
  resolution: number;
}

export interface VehicleVisualManager {
  readonly activeType: VisualVehicleType;
  readonly activeRoot: THREE.Group;
  readonly lastProbeStats: CubeProbeStats;
  sync(
    telemetry: Telemetry,
    dt: number,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    config: GraphicsConfig,
    fallbackEnvMap: THREE.Texture | null,
  ): void;
  applyFallbackEnv(envMap: THREE.Texture | null): void;
  dispose(): void;
}

export function createVehicleVisualManager(scene: THREE.Scene): VehicleVisualManager {
  const car = createCarVisual();
  const bike = createBikeVisual();

  let activeType: VisualVehicleType = 'car';
  let active: VehicleVisualInstance = car;
  scene.add(car.root);
  scene.add(bike.root);
  bike.root.visible = false;

  // Real-time 512px HalfFloat CubeCamera for crisp paint, glass, and chrome reflections
  const cubeRT = new THREE.WebGLCubeRenderTarget(512, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType,
  });
  const cubeCamera = new THREE.CubeCamera(0.4, 800, cubeRT);
  scene.add(cubeCamera);

  let frameCounter = 0;
  const lastReflectPos = new THREE.Vector3(99999, 99999, 99999);
  let hasDynamicEnv = false;
  const lastProbeStats: CubeProbeStats = {
    calls: 0,
    triangles: 0,
    updatedThisFrame: false,
    resolution: 512,
  };

  return {
    get activeType() {
      return activeType;
    },
    get activeRoot() {
      return active.root;
    },
    lastProbeStats,
    applyFallbackEnv(envMap: THREE.Texture | null): void {
      if (!hasDynamicEnv) {
        car.setEnvMap(envMap);
        bike.setEnvMap(envMap);
      }
    },
    sync(
      telemetry: Telemetry,
      dt: number,
      renderer: THREE.WebGLRenderer,
      targetScene: THREE.Scene,
      config: GraphicsConfig,
      fallbackEnvMap: THREE.Texture | null,
    ): void {
      if (telemetry.vehicleType !== activeType) {
        activeType = telemetry.vehicleType;
        active = activeType === 'bike' ? bike : car;
        car.root.visible = activeType === 'car';
        bike.root.visible = activeType === 'bike';
        lastReflectPos.set(99999, 99999, 99999);
      }

      active.syncTelemetry(telemetry, dt);

      frameCounter += 1;
      lastProbeStats.updatedThisFrame = false;
      if (config.enableDynamicReflections) {
        const curPos = active.root.position;
        const movedSq = curPos.distanceToSquared(lastReflectPos);
        // Smooth 512px probe update every 6 frames or >3m travel (sharp with bounded GPU cost)
        if (!hasDynamicEnv || frameCounter % 6 === 0 || movedSq > 9) {
          active.reflectTarget.getWorldPosition(cubeCamera.position);
          const prevVis = active.root.visible;
          const prevAutoReset = renderer.info.autoReset;
          active.root.visible = false;
          renderer.info.autoReset = false;
          renderer.info.reset();
          cubeCamera.update(renderer, targetScene);
          lastProbeStats.calls = renderer.info.render.calls;
          lastProbeStats.triangles = renderer.info.render.triangles;
          lastProbeStats.updatedThisFrame = true;
          renderer.info.autoReset = prevAutoReset;
          active.root.visible = prevVis;

          active.setEnvMap(cubeRT.texture);
          hasDynamicEnv = true;
          lastReflectPos.copy(curPos);
        }
      } else if (hasDynamicEnv) {
        hasDynamicEnv = false;
        car.setEnvMap(fallbackEnvMap);
        bike.setEnvMap(fallbackEnvMap);
      }
    },
    dispose(): void {
      scene.remove(car.root, bike.root, cubeCamera);
      car.dispose();
      bike.dispose();
      cubeRT.dispose();
    },
  };
}
