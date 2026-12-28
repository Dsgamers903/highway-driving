// Vehicle visual manager: switches between Car and Bike strictly from
// telemetry.vehicleType and drives dynamic CubeCamera reflections.

import * as THREE from 'three';
import type { GraphicsConfig, Telemetry, VisualVehicleType } from '../types';
import { createBikeVisual } from './bikeVisual';
import { createCarVisual, type VehicleVisualInstance } from './carVisual';

export interface VehicleVisualManager {
  readonly activeType: VisualVehicleType;
  readonly activeRoot: THREE.Group;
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

  // Real-time 256px HalfFloat CubeCamera for crisp, non-pixelated paint & glass reflections
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, {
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

  return {
    get activeType() {
      return activeType;
    },
    get activeRoot() {
      return active.root;
    },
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
      if (config.enableDynamicReflections) {
        const curPos = active.root.position;
        const movedSq = curPos.distanceToSquared(lastReflectPos);
        // Smooth high-res update every 4 frames or 2m travel so reflections stay sharp and current
        if (!hasDynamicEnv || frameCounter % 4 === 0 || movedSq > 4) {
          active.reflectTarget.getWorldPosition(cubeCamera.position);
          const prevVis = active.root.visible;
          active.root.visible = false;
          cubeCamera.update(renderer, targetScene);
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
