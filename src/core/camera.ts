import * as THREE from 'three';
import type { VehiclePhysicsConfig, VehicleState } from './types';

export class ChaseCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly currentPos = new THREE.Vector3(0, 4, 10);
  private readonly currentLook = new THREE.Vector3(0, 1, -10);
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public reset(state: VehicleState, config: VehiclePhysicsConfig): void {
    this.initialized = false;
    this.update(state, config, 1 / 60);
  }

  public update(state: VehicleState, config: VehiclePhysicsConfig, dt: number): void {
    const forwardX = -Math.sin(state.heading);
    const forwardZ = -Math.cos(state.heading);

    const speedRatio = Math.min(1, Math.abs(state.speed) / config.maxSpeed);
    const dynamicDist = config.cameraDistance + speedRatio * 1.1;

    const desiredPos = new THREE.Vector3(
      state.x - forwardX * dynamicDist,
      state.y + config.cameraHeight + speedRatio * 0.25,
      state.z - forwardZ * dynamicDist,
    );

    const desiredLook = new THREE.Vector3(
      state.x + forwardX * config.cameraLookAhead,
      state.y + config.cameraLookHeight,
      state.z + forwardZ * config.cameraLookAhead,
    );

    if (!this.initialized) {
      this.currentPos.copy(desiredPos);
      this.currentLook.copy(desiredLook);
      this.initialized = true;
    } else {
      const posAlpha = 1 - Math.exp(-8 * dt);
      const lookAlpha = 1 - Math.exp(-12 * dt);
      this.currentPos.lerp(desiredPos, posAlpha);
      this.currentLook.lerp(desiredLook, lookAlpha);
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);

    // Subtle speed FOV feel
    const targetFov = 58 + speedRatio * 10;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-5 * dt));
      this.camera.updateProjectionMatrix();
    }
  }
}
