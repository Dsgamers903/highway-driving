import * as THREE from 'three';
import type { VehiclePhysicsConfig, VehicleState } from '../core/types';
import type { VehicleRig } from './types';

export const BIKE_PHYSICS_CONFIG: VehiclePhysicsConfig = {
  maxSpeed: 58, // ~209 km/h
  maxReverseSpeed: 5,
  acceleration: 21,
  brakeDeceleration: 28,
  coastDrag: 4.0,
  handbrakeDeceleration: 26,
  steerSpeed: 4.4,
  maxSteerAngle: 0.36,
  wheelbase: 1.48,
  halfWidth: 0.48,
  maxLeanAngle: 0.58, // ~33 deg lean into turns
  cameraDistance: 5.0,
  cameraHeight: 2.25,
  cameraLookAhead: 10.0,
  cameraLookHeight: 1.05,
};

function createBikeWheel(
  radius: number,
  tubeRadius: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
): THREE.Group {
  const wheel = new THREE.Group();

  const tireGeo = new THREE.TorusGeometry(radius - tubeRadius, tubeRadius, 12, 28);
  tireGeo.rotateY(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  const hubGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.14, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  wheel.add(hub);

  // Simple spokes so spin reads clearly
  const spokeGeo = new THREE.BoxGeometry(0.035, (radius - tubeRadius) * 1.9, 0.035);
  const spokeA = new THREE.Mesh(spokeGeo, rimMat);
  const spokeB = new THREE.Mesh(spokeGeo, rimMat);
  spokeB.rotation.x = Math.PI / 2;
  wheel.add(spokeA, spokeB);

  return wheel;
}

export function createBikeRig(): VehicleRig {
  const root = new THREE.Group();
  // Grounded lean pivot at y = 0 so leaning tilts around tire contact patch
  const leanPivot = new THREE.Group();
  root.add(leanPivot);

  const frameMat = new THREE.MeshStandardMaterial({
    color: '#2d333a',
    roughness: 0.55,
    metalness: 0.45,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#2c7be5',
    roughness: 0.38,
    metalness: 0.25,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: '#1e2124',
    roughness: 0.9,
    metalness: 0.02,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#1a1d20',
    roughness: 0.92,
    metalness: 0.04,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#c4cbd2',
    roughness: 0.32,
    metalness: 0.72,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff9df',
    emissive: '#fff4c2',
    emissiveIntensity: 0.7,
    roughness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#a81e1e',
    emissive: '#e02f2f',
    emissiveIntensity: 0.6,
    roughness: 0.3,
  });

  const wheelRadius = 0.33;
  const tubeRadius = 0.068;
  const frontZ = -0.74;
  const rearZ = 0.74;

  // Rear wheel & swingarm
  const rearWheel = createBikeWheel(wheelRadius, tubeRadius, tireMat, metalMat);
  rearWheel.position.set(0, wheelRadius, rearZ);
  leanPivot.add(rearWheel);

  const swingarmGeo = new THREE.BoxGeometry(0.06, 0.08, 0.62);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(swingarmGeo, frameMat);
    arm.position.set(side * 0.12, 0.36, 0.44);
    arm.castShadow = true;
    leanPivot.add(arm);
  }

  // Main engine block / lower frame
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.62), frameMat);
  engine.position.set(0, 0.5, 0.04);
  engine.castShadow = true;
  leanPivot.add(engine);

  // Fuel tank (facing -Z)
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.6), bodyMat);
  tank.position.set(0, 0.8, -0.18);
  tank.rotation.x = 0.1;
  tank.castShadow = true;
  leanPivot.add(tank);

  // Seat (sits flush between tank and tail)
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.56), seatMat);
  seat.position.set(0, 0.74, 0.28);
  seat.castShadow = true;
  leanPivot.add(seat);

  // Subframe connecting seat/tail down into main engine frame
  const subframe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.52), frameMat);
  subframe.position.set(0, 0.64, 0.42);
  subframe.castShadow = true;
  leanPivot.add(subframe);

  // Rear tail cowl (flush with rear of seat)
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.46), bodyMat);
  tail.position.set(0, 0.78, 0.66);
  tail.rotation.x = -0.14;
  tail.castShadow = true;
  leanPivot.add(tail);

  // Taillight
  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.05), taillightMat);
  taillight.position.set(0, 0.8, 0.89);
  leanPivot.add(taillight);

  // Exhaust pipe along right side
  const exhaustGeo = new THREE.CylinderGeometry(0.045, 0.052, 0.88, 10);
  exhaustGeo.rotateX(Math.PI / 2 - 0.12);
  const exhaust = new THREE.Mesh(exhaustGeo, metalMat);
  exhaust.position.set(0.22, 0.4, 0.45);
  exhaust.castShadow = true;
  leanPivot.add(exhaust);

  // Front steering assembly (forks + handlebars + headlight + front wheel)
  const frontPivot = new THREE.Group();
  frontPivot.position.set(0, 0, frontZ);
  leanPivot.add(frontPivot);

  const forkGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.72, 8);
  for (const side of [-1, 1]) {
    const fork = new THREE.Mesh(forkGeo, metalMat);
    fork.position.set(side * 0.11, 0.64, 0.1);
    fork.rotation.x = 0.32;
    fork.castShadow = true;
    frontPivot.add(fork);
  }

  // Handlebar
  const barGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.68, 8);
  barGeo.rotateZ(Math.PI / 2);
  const bar = new THREE.Mesh(barGeo, frameMat);
  bar.position.set(0, 0.98, 0.22);
  bar.castShadow = true;
  frontPivot.add(bar);

  // Small front headlight housing
  const headlampCasing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.14), frameMat);
  headlampCasing.position.set(0, 0.85, 0.05);
  headlampCasing.castShadow = true;
  frontPivot.add(headlampCasing);

  const headlampLens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.04), headlightMat);
  headlampLens.position.set(0, 0.85, -0.02);
  frontPivot.add(headlampLens);

  // Front wheel centered at pivot origin (local z = 0)
  const frontWheel = createBikeWheel(wheelRadius, tubeRadius, tireMat, metalMat);
  frontWheel.position.set(0, wheelRadius, 0);
  frontPivot.add(frontWheel);

  return {
    id: 'bike',
    label: 'Bike',
    root,
    config: BIKE_PHYSICS_CONFIG,
    syncVisuals(state: VehicleState): void {
      root.position.set(state.x, state.y, state.z);
      root.rotation.y = state.heading;

      // Positive leanAngle = turning left -> tilt top toward -X (+rotation.z)
      leanPivot.rotation.z = state.leanAngle;
      leanPivot.rotation.x = state.pitchAngle;

      frontPivot.rotation.y = state.steerAngle;
      frontWheel.rotation.x = -state.wheelSpin;
      rearWheel.rotation.x = -state.wheelSpin;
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
