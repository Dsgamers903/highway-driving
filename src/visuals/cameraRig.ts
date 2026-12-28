// Speed-reactive chase camera rig driven strictly by Telemetry.
// Replaces/extends the prototype ChaseCamera with dynamic FOV, suspension bob,
// road micro-shake, acceleration squat, brake dive, and bike horizon lean.

import * as THREE from 'three';
import type { Telemetry } from './types';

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
  private previewYawOffset = 0;
  private previewPitchOffset = 0;
  private previewDistanceScale = 1;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public reset(): void {
    this.initialized = false;
    this.currentRoll = 0;
    this.currentSquat = 0;
    this.currentDive = 0;
    this.currentBob = 0;
  }

  /** Optional subtle orbit offset for preview inspection harnesses. */
  public setPreviewOffset(yawRadians: number, pitchRadians = 0, distanceScale = 1): void {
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

    // Local vehicle basis (vehicles face -Z)
    this.forward.set(0, 0, -1).applyQuaternion(this.vehicleQuat).normalize();
    this.up.set(0, 1, 0).applyQuaternion(this.vehicleQuat).normalize();
    this.right.set(1, 0, 0).applyQuaternion(this.vehicleQuat).normalize();

    // Acceleration squat (+) and braking dive (-) from longitudinal G
    const longG = THREE.MathUtils.clamp(telemetry.gForce.longitudinal, -1.5, 1.5);
    const targetSquat = Math.max(0, longG) * 0.42;
    const targetDive = Math.max(0, -longG) * 0.34 + (telemetry.isBraking ? 0.14 : 0);

    const gLerp = 1 - Math.exp(-6.5 * safeDt);
    this.currentSquat = THREE.MathUtils.lerp(this.currentSquat, targetSquat, gLerp);
    this.currentDive = THREE.MathUtils.lerp(this.currentDive, targetDive, gLerp);

    // Subtle suspension bobbing from telemetry suspension compression
    const avgSusp =
      telemetry.suspensionCompression.length > 0
        ? telemetry.suspensionCompression.reduce((sum, v) => sum + v, 0) /
          telemetry.suspensionCompression.length
        : 0;
    this.currentBob = THREE.MathUtils.lerp(this.currentBob, avgSusp * 0.85, 1 - Math.exp(-10 * safeDt));

    // Dynamic chase distance: widens on accel/speed, tightens slightly on braking
    const dynamicDist =
      (profile.distance + speedNorm * 0.85 + this.currentSquat - this.currentDive * 0.7) *
      this.previewDistanceScale;

    // Slight lateral swing into corners for cinematic road sightline
    const latSwing = THREE.MathUtils.clamp(telemetry.gForce.lateral * 0.38, -0.55, 0.55);

    // Apply optional preview orbit rotation around vehicle up axis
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

    // Road micro-shake driven by normalized speed and surface roughness
    this.shakeTime += safeDt * (16 + speedNorm * 24);
    const surfaceMult =
      telemetry.surfaceType === 'offroad' ? 3.2 : telemetry.surfaceType === 'shoulder' ? 1.9 : 1.0;
    const shakeAmp = (0.002 + speedNorm * speedNorm * 0.022) * surfaceMult;
    const shakeX = Math.sin(this.shakeTime * 1.13) * shakeAmp;
    const shakeY = Math.cos(this.shakeTime * 1.71) * shakeAmp * 0.85;

    this.camera.position.copy(this.currentPos);
    this.camera.position.x += shakeX;
    this.camera.position.y += shakeY;

    // Horizon lean: subtle roll on bikes proportional to leanAngle, very gentle road-bank tracking on cars
    const targetRoll =
      telemetry.vehicleType === 'bike'
        ? THREE.MathUtils.clamp(telemetry.leanAngle * 0.24, -0.16, 0.16)
        : THREE.MathUtils.clamp(telemetry.gForce.lateral * 0.018, -0.025, 0.025);
    this.currentRoll = THREE.MathUtils.lerp(this.currentRoll, targetRoll, 1 - Math.exp(-7 * safeDt));

    // Align camera up vector smoothly with world up + horizon roll
    const rolledUp = new THREE.Vector3(0, 1, 0).applyAxisAngle(
      this.desiredLook.clone().sub(this.camera.position).normalize(),
      -this.currentRoll,
    );
    this.camera.up.copy(rolledUp);
    this.camera.lookAt(this.currentLook);

    // Dynamic FOV widening with speed
    const targetFov = profile.baseFov + speedNorm * profile.maxFovBoost + this.currentSquat * 2.2;
    if (Math.abs(this.camera.fov - targetFov) > 0.04) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-5.5 * safeDt));
      this.camera.updateProjectionMatrix();
    }
  }
}
