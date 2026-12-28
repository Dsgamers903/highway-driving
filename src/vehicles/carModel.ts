import * as THREE from 'three';
import type { VehiclePhysicsConfig, VehicleState } from '../core/types';
import type { VehicleRig } from './types';

export const CAR_PHYSICS_CONFIG: VehiclePhysicsConfig = {
  maxSpeed: 50, // ~180 km/h
  maxReverseSpeed: 12,
  acceleration: 15,
  brakeDeceleration: 24,
  coastDrag: 4.5,
  handbrakeDeceleration: 30,
  steerSpeed: 3.4,
  maxSteerAngle: 0.42,
  wheelbase: 2.72,
  halfWidth: 1.0,
  maxLeanAngle: 0.045, // subtle suspension body roll
  cameraDistance: 7.4,
  cameraHeight: 2.9,
  cameraLookAhead: 9.5,
  cameraLookHeight: 1.15,
};

function createWheelMesh(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
): THREE.Group {
  const wheel = new THREE.Group();

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  const rimGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheel.add(rim);

  // Simple crossbar spoke so spinning reads clearly
  const spokeGeo = new THREE.BoxGeometry(width + 0.035, radius * 1.08, 0.055);
  const spokeA = new THREE.Mesh(spokeGeo, rimMat);
  const spokeB = new THREE.Mesh(spokeGeo, rimMat);
  spokeB.rotation.x = Math.PI / 2;
  wheel.add(spokeA, spokeB);

  return wheel;
}

export function createCarRig(): VehicleRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#d6453a',
    roughness: 0.42,
    metalness: 0.25,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#252a30',
    roughness: 0.78,
    metalness: 0.1,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#2f4558',
    roughness: 0.2,
    metalness: 0.5,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#1c1f22',
    roughness: 0.9,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#cfd5dc',
    roughness: 0.35,
    metalness: 0.65,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff9df',
    emissive: '#fff4c2',
    emissiveIntensity: 0.6,
    roughness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#a81e1e',
    emissive: '#d62828',
    emissiveIntensity: 0.5,
    roughness: 0.3,
  });

  // Lower body chassis (facing -Z)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.58, 4.25), bodyMat);
  chassis.position.set(0, 0.58, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyPivot.add(chassis);

  // Subtle front bumper & rear diffuser trim
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 0.16), trimMat);
  frontBumper.position.set(0, 0.36, -2.14);
  frontBumper.castShadow = true;
  bodyPivot.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 0.16), trimMat);
  rearBumper.position.set(0, 0.36, 2.14);
  rearBumper.castShadow = true;
  bodyPivot.add(rearBumper);

  // Cabin upper block (flush roof + pillars over glass band)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.52, 2.08), bodyMat);
  cabin.position.set(0, 1.11, 0.2);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  bodyPivot.add(cabin);

  // Simple glass band (windshield, rear window, side glass)
  const glassBand = new THREE.Mesh(new THREE.BoxGeometry(1.59, 0.34, 1.94), glassMat);
  glassBand.position.set(0, 1.07, 0.2);
  bodyPivot.add(glassBand);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.38, 0.08), glassMat);
  windshield.position.set(0, 1.09, -0.82);
  windshield.rotation.x = 0.26;
  bodyPivot.add(windshield);

  const rearWindow = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.38, 0.08), glassMat);
  rearWindow.position.set(0, 1.09, 1.22);
  rearWindow.rotation.x = -0.24;
  bodyPivot.add(rearWindow);

  // Headlights (front = -Z)
  const headlightGeo = new THREE.BoxGeometry(0.42, 0.16, 0.08);
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(headlightGeo, headlightMat);
    lamp.position.set(side * 0.62, 0.66, -2.12);
    bodyPivot.add(lamp);
  }

  // Taillights (rear = +Z)
  const taillightGeo = new THREE.BoxGeometry(0.48, 0.15, 0.08);
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(taillightGeo, taillightMat);
    lamp.position.set(side * 0.62, 0.68, 2.12);
    bodyPivot.add(lamp);
  }

  // Simple side mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.24, 0.12, 0.14);
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(mirrorGeo, bodyMat);
    mirror.position.set(side * 0.94, 0.96, -0.58);
    mirror.castShadow = true;
    bodyPivot.add(mirror);
  }

  // 4 wheels resting flush on y = 0
  const wheelRadius = 0.36;
  const wheelWidth = 0.26;
  const trackX = 0.9;
  const frontZ = -1.36;
  const rearZ = 1.36;

  const frontWheelPivots: THREE.Group[] = [];
  const allWheels: THREE.Group[] = [];

  for (const side of [-1, 1]) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(side * trackX, wheelRadius, frontZ);
    const wheel = createWheelMesh(wheelRadius, wheelWidth, tireMat, rimMat);
    steerPivot.add(wheel);
    root.add(steerPivot);
    frontWheelPivots.push(steerPivot);
    allWheels.push(wheel);
  }

  for (const side of [-1, 1]) {
    const wheel = createWheelMesh(wheelRadius, wheelWidth, tireMat, rimMat);
    wheel.position.set(side * trackX, wheelRadius, rearZ);
    root.add(wheel);
    allWheels.push(wheel);
  }

  return {
    id: 'car',
    label: 'Car',
    root,
    config: CAR_PHYSICS_CONFIG,
    syncVisuals(state: VehicleState): void {
      root.position.set(state.x, state.y, state.z);
      root.rotation.y = state.heading;

      // Subtle body roll outward on turns + pitch on accel/brake
      bodyPivot.rotation.z = -state.leanAngle;
      bodyPivot.rotation.x = state.pitchAngle;

      for (const pivot of frontWheelPivots) {
        pivot.rotation.y = state.steerAngle;
      }
      for (const wheel of allWheels) {
        wheel.rotation.x = -state.wheelSpin;
      }
    },
    dispose(): void {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    },
  };
}
