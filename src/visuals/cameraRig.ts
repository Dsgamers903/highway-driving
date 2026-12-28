// Speed-reactive chase camera + smooth mouse-controlled Free/Orbit camera.
// Strictly reads telemetry and never mutates simulation state.
// Controls:
//   - Press C to toggle between Chase (default) and Free/Orbit camera
//   - Drag mouse (left or right button) on canvas to orbit yaw/pitch 360°
//   - Mouse wheel to zoom cleanly in/out
//   - Double-click canvas in Free/Orbit mode to recenter behind vehicle

import * as THREE from 'three';
import type { Telemetry } from './types';

export type CameraMode = 'chase' | 'orbit';

interface VehicleCameraProfile {
  distance: number;
  height: number;
  lookAhead: number;
  lookHeight: number;
  baseFov: number;
  maxFovBoost: number;
  followStiffness: number;
  lookStiffness: number;
}

const CAR_PROFILE: VehicleCameraProfile = {
  distance: 6.4,
  height: 2.35,
  lookAhead: 12.0,
  lookHeight: 1.05,
  baseFov: 54,
  maxFovBoost: 15,
  followStiffness: 9.5,
  lookStiffness: 13.0,
};

const BIKE_PROFILE: VehicleCameraProfile = {
  distance: 4.55,
  height: 1.9,
  lookAhead: 13.0,
  lookHeight: 0.98,
  baseFov: 56,
  maxFovBoost: 17,
  followStiffness: 11.0,
  lookStiffness: 14.5,
};

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  private readonly currentPos = new THREE.Vector3();
  private readonly currentLook = new THREE.Vector3();
  private readonly vehiclePos = new THREE.Vector3();
  private readonly vehicleQuat = new THREE.Quaternion();
  private readonly forward = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();

  private currentRoll = 0;
  private currentSquat = 0;
  private currentDive = 0;
  private currentBob = 0;
  private shakeTime = 0;
  private initialized = false;

  // Free / Orbit camera state
  private mode: CameraMode = 'chase';
  private orbitYaw = 0; // relative to vehicle rear when centered
  private orbitPitch = 0.24; // radians above horizontal
  private orbitDistance = 8.0;
  private targetOrbitYaw = 0;
  private targetOrbitPitch = 0.24;
  private targetOrbitDistance = 8.0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private canvasEl: HTMLCanvasElement | null = null;

  // Optional terrain height sampler so Free/Orbit camera never clips underground
  private terrainHeightSampler: ((wx: number, wz: number) => number | null) | null = null;

  // Optional static preview inspection override
  private previewYawOffset = 0;
  private previewPitchOffset = 0;
  private previewDistanceScale = 1;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public setTerrainHeightSampler(fn: ((wx: number, wz: number) => number | null) | null): void {
    this.terrainHeightSampler = fn;
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public setMode(next: CameraMode): void {
    if (this.mode === next) return;
    this.mode = next;
    if (next === 'orbit') {
      // Seed orbit nicely from behind the vehicle at current preview/chase framing
      this.targetOrbitYaw = this.previewYawOffset;
      this.targetOrbitPitch = 0.26;
      this.targetOrbitDistance = 8.2;
      this.orbitYaw = this.targetOrbitYaw;
      this.orbitPitch = this.targetOrbitPitch;
      this.orbitDistance = this.targetOrbitDistance;
    } else {
      this.previewYawOffset = 0;
      this.previewPitchOffset = 0;
      this.previewDistanceScale = 1;
    }
  }

  public toggleMode(): CameraMode {
    this.setMode(this.mode === 'chase' ? 'orbit' : 'chase');
    return this.mode;
  }

  public recenterOrbit(): void {
    this.targetOrbitYaw = 0;
    this.targetOrbitPitch = 0.24;
    this.targetOrbitDistance = 7.8;
  }

  public setOrbitState(yawRadians: number, pitchRadians: number, distance: number): void {
    this.mode = 'orbit';
    this.targetOrbitYaw = yawRadians;
    this.targetOrbitPitch = THREE.MathUtils.clamp(pitchRadians, 0.04, 1.38);
    this.targetOrbitDistance = THREE.MathUtils.clamp(distance, 3.0, 42.0);
    this.orbitYaw = this.targetOrbitYaw;
    this.orbitPitch = this.targetOrbitPitch;
    this.orbitDistance = this.targetOrbitDistance;
    this.initialized = false;
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.button !== 2) return;
    // Allow right-drag from anywhere on canvas to orbit smoothly; left-drag also enters orbit
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (this.mode === 'chase' && e.button === 2) {
      this.setMode('orbit');
    }
    this.canvasEl?.setPointerCapture?.(e.pointerId);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    // Entering orbit automatically on first deliberate drag
    if (this.mode === 'chase' && Math.hypot(dx, dy) > 1.5) {
      this.setMode('orbit');
    }

    this.targetOrbitYaw -= dx * 0.0068;
    this.targetOrbitPitch = THREE.MathUtils.clamp(
      this.targetOrbitPitch + dy * 0.0056,
      0.04,
      1.38,
    );
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.canvasEl?.releasePointerCapture?.(e.pointerId);
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (this.mode === 'chase') {
      // Scrolling out enters orbit so user can immediately inspect scenery
      this.setMode('orbit');
    }
    e.preventDefault();
    const factor = 1 + Math.sign(e.deltaY) * 0.12;
    this.targetOrbitDistance = THREE.MathUtils.clamp(
      this.targetOrbitDistance * factor,
      3.0,
      44.0,
    );
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onDoubleClick = (): void => {
    if (this.mode === 'orbit') {
      this.recenterOrbit();
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
    ) {
      return;
    }
    if (e.code === 'KeyC') {
      this.toggleMode();
    }
  };

  public attachControls(canvas: HTMLCanvasElement): void {
    if (this.canvasEl === canvas) return;
    this.detachControls();
    this.canvasEl = canvas;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('dblclick', this.onDoubleClick);
    window.addEventListener('keydown', this.onKeyDown);
  }

  public detachControls(): void {
    if (!this.canvasEl) return;
    this.canvasEl.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvasEl.removeEventListener('wheel', this.onWheel);
    this.canvasEl.removeEventListener('contextmenu', this.onContextMenu);
    this.canvasEl.removeEventListener('dblclick', this.onDoubleClick);
    window.removeEventListener('keydown', this.onKeyDown);
    this.canvasEl = null;
    this.isDragging = false;
  }

  public reset(): void {
    this.initialized = false;
    this.currentRoll = 0;
    this.currentSquat = 0;
    this.currentDive = 0;
    this.currentBob = 0;
  }

  /** Optional subtle angle override for preview inspection harnesses. */
  public setPreviewOffset(yawRadians: number, pitchRadians = 0, distanceScale = 1): void {
    this.mode = 'chase';
    this.previewYawOffset = yawRadians;
    this.previewPitchOffset = pitchRadians;
    this.previewDistanceScale = distanceScale;
  }

  public update(telemetry: Telemetry, dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const profile = telemetry.vehicleType === 'bike' ? BIKE_PROFILE : CAR_PROFILE;
    const speedNorm = THREE.MathUtils.clamp(telemetry.normalizedSpeed, 0, 1);

    this.vehiclePos.set(telemetry.position.x, telemetry.position.y, telemetry.position.z);
    this.vehicleQuat.set(
      telemetry.rotation.x,
      telemetry.rotation.y,
      telemetry.rotation.z,
      telemetry.rotation.w,
    );

    this.forward.set(0, 0, -1).applyQuaternion(this.vehicleQuat).normalize();
    this.up.set(0, 1, 0).applyQuaternion(this.vehicleQuat).normalize();
    this.right.set(1, 0, 0).applyQuaternion(this.vehicleQuat).normalize();

    if (this.mode === 'orbit') {
      const damp = 1 - Math.exp(-10 * safeDt);
      this.orbitYaw = THREE.MathUtils.lerp(this.orbitYaw, this.targetOrbitYaw, damp);
      this.orbitPitch = THREE.MathUtils.lerp(this.orbitPitch, this.targetOrbitPitch, damp);
      this.orbitDistance = THREE.MathUtils.lerp(this.orbitDistance, this.targetOrbitDistance, damp);

      // Orbit smoothly around the vehicle's current horizontal heading
      const flatForward = new THREE.Vector3(this.forward.x, 0, this.forward.z);
      if (flatForward.lengthSq() < 1e-4) flatForward.set(0, 0, -1);
      flatForward.normalize();
      const baseYaw = Math.atan2(-flatForward.x, -flatForward.z);
      const totalYaw = baseYaw + this.orbitYaw;

      const cosP = Math.cos(this.orbitPitch);
      const offsetX = Math.sin(totalYaw) * cosP * this.orbitDistance;
      const offsetZ = Math.cos(totalYaw) * cosP * this.orbitDistance;
      const offsetY = Math.sin(this.orbitPitch) * this.orbitDistance;

      this.desiredPos.set(
        this.vehiclePos.x + offsetX,
        this.vehiclePos.y + Math.max(0.55, 0.9 + offsetY),
        this.vehiclePos.z + offsetZ,
      );
      if (this.terrainHeightSampler) {
        const groundY = this.terrainHeightSampler(this.desiredPos.x, this.desiredPos.z);
        if (groundY !== null) {
          this.desiredPos.y = Math.max(this.desiredPos.y, groundY + 1.35);
        }
      }
      this.desiredLook.set(this.vehiclePos.x, this.vehiclePos.y + 0.85, this.vehiclePos.z);

      if (!this.initialized) {
        this.currentPos.copy(this.desiredPos);
        this.currentLook.copy(this.desiredLook);
        this.initialized = true;
      } else {
        this.currentPos.lerp(this.desiredPos, 1 - Math.exp(-14 * safeDt));
        this.currentLook.lerp(this.desiredLook, 1 - Math.exp(-16 * safeDt));
      }

      this.camera.up.set(0, 1, 0);
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);

      if (Math.abs(this.camera.fov - 56) > 0.05) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 56, 1 - Math.exp(-6 * safeDt));
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // ---- Default speed-reactive Chase Camera ----
    const longG = THREE.MathUtils.clamp(telemetry.gForce.longitudinal, -1.5, 1.5);
    const targetSquat = Math.max(0, longG) * 0.42;
    const targetDive = Math.max(0, -longG) * 0.34 + (telemetry.isBraking ? 0.14 : 0);

    const gLerp = 1 - Math.exp(-6.5 * safeDt);
    this.currentSquat = THREE.MathUtils.lerp(this.currentSquat, targetSquat, gLerp);
    this.currentDive = THREE.MathUtils.lerp(this.currentDive, targetDive, gLerp);

    const avgSusp =
      telemetry.suspensionCompression.length > 0
        ? telemetry.suspensionCompression.reduce((sum, v) => sum + v, 0) /
          telemetry.suspensionCompression.length
        : 0;
    this.currentBob = THREE.MathUtils.lerp(
      this.currentBob,
      avgSusp * 0.85,
      1 - Math.exp(-10 * safeDt),
    );

    const dynamicDist =
      (profile.distance + speedNorm * 0.85 + this.currentSquat - this.currentDive * 0.7) *
      this.previewDistanceScale;

    const latSwing = THREE.MathUtils.clamp(telemetry.gForce.lateral * 0.38, -0.55, 0.55);

    const orbitForward = this.forward.clone();
    if (this.previewYawOffset !== 0) {
      orbitForward.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.previewYawOffset);
    }

    const dynamicHeight =
      profile.height +
      speedNorm * 0.16 -
      this.currentDive * 0.24 +
      this.currentSquat * 0.08 +
      this.currentBob +
      Math.sin(this.previewPitchOffset) * dynamicDist * 0.45;

    this.desiredPos
      .copy(this.vehiclePos)
      .addScaledVector(orbitForward, -dynamicDist)
      .addScaledVector(this.right, -latSwing)
      .addScaledVector(this.up, dynamicHeight);

    const lookOffset = this.previewYawOffset !== 0 ? 0.0 : profile.lookAhead;
    const lookY =
      this.previewYawOffset !== 0
        ? 0.78
        : profile.lookHeight - this.currentDive * 0.18 + this.currentBob * 0.5;

    this.desiredLook
      .copy(this.vehiclePos)
      .addScaledVector(this.forward, lookOffset)
      .addScaledVector(this.up, lookY);

    if (!this.initialized) {
      this.currentPos.copy(this.desiredPos);
      this.currentLook.copy(this.desiredLook);
      this.initialized = true;
    } else {
      const posAlpha = 1 - Math.exp(-profile.followStiffness * safeDt);
      const lookAlpha = 1 - Math.exp(-profile.lookStiffness * safeDt);
      this.currentPos.lerp(this.desiredPos, posAlpha);
      this.currentLook.lerp(this.desiredLook, lookAlpha);
    }

    this.shakeTime += safeDt * (16 + speedNorm * 24);
    const surfaceMult =
      telemetry.surfaceType === 'offroad' ? 3.2 : telemetry.surfaceType === 'shoulder' ? 1.9 : 1.0;
    const shakeAmp = (0.002 + speedNorm * speedNorm * 0.022) * surfaceMult;
    const shakeX = Math.sin(this.shakeTime * 1.13) * shakeAmp;
    const shakeY = Math.cos(this.shakeTime * 1.71) * shakeAmp * 0.85;

    this.camera.position.copy(this.currentPos);
    this.camera.position.x += shakeX;
    this.camera.position.y += shakeY;

    const targetRoll =
      telemetry.vehicleType === 'bike'
        ? THREE.MathUtils.clamp(telemetry.leanAngle * 0.24, -0.16, 0.16)
        : THREE.MathUtils.clamp(telemetry.gForce.lateral * 0.018, -0.025, 0.025);
    this.currentRoll = THREE.MathUtils.lerp(this.currentRoll, targetRoll, 1 - Math.exp(-7 * safeDt));

    const rolledUp = new THREE.Vector3(0, 1, 0).applyAxisAngle(
      this.desiredLook.clone().sub(this.camera.position).normalize(),
      -this.currentRoll,
    );
    this.camera.up.copy(rolledUp);
    this.camera.lookAt(this.currentLook);

    const targetFov = profile.baseFov + speedNorm * profile.maxFovBoost + this.currentSquat * 2.2;
    if (Math.abs(this.camera.fov - targetFov) > 0.04) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-5.5 * safeDt));
      this.camera.updateProjectionMatrix();
    }
  }
}
