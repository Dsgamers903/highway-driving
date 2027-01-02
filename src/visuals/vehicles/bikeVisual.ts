// Realistic Sportbike visual model bound strictly to Telemetry.
// Faces -Z (front nose fairing at -Z, upswept tail & taillight at +Z).
// Lean pivot sits on y = 0 so cornering lean keeps tires grounded on the asphalt.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Telemetry } from '../types';
import { createContactShadow } from './contactShadow';
import { createAutomotiveMaterials } from './materials';
import type { VehicleVisualInstance } from './carVisual';

function createSportBikeWheel(
  radius: number,
  tubeRadius: number,
  twinDiscs: boolean,
  mats: ReturnType<typeof createAutomotiveMaterials>,
): { assembly: THREE.Group; spinGroup: THREE.Group } {
  const assembly = new THREE.Group();
  const spinGroup = new THREE.Group();
  assembly.add(spinGroup);

  const majorRadius = radius - tubeRadius;
  const tireGeo = new THREE.TorusGeometry(majorRadius, tubeRadius, 18, 36);
  tireGeo.rotateY(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, mats.tire);
  tire.castShadow = true;
  tire.receiveShadow = true;
  spinGroup.add(tire);

  // Inner rim barrel
  const barrelGeo = new THREE.TorusGeometry(majorRadius - tubeRadius * 0.65, 0.024, 10, 28);
  barrelGeo.rotateY(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, mats.darkTrim);
  spinGroup.add(barrel);

  // Subtle metallic rim stripe
  const stripeGeo = new THREE.TorusGeometry(majorRadius - tubeRadius * 0.52, 0.008, 6, 28);
  stripeGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(stripeGeo, mats.paint);
    stripe.position.x = side * 0.048;
    spinGroup.add(stripe);
  }

  // 5 Y-split spokes
  for (let i = 0; i < 5; i += 1) {
    const baseAngle = (i / 5) * Math.PI * 2;
    for (const s of [-0.14, 0.14]) {
      const a = baseAngle + s * 0.5;
      const spokeGeo = new THREE.BoxGeometry(0.022, majorRadius * 0.86, 0.018);
      const spoke = new THREE.Mesh(spokeGeo, mats.alloyRim);
      spoke.position.set(0, Math.cos(a) * majorRadius * 0.44, Math.sin(a) * majorRadius * 0.44);
      spoke.rotation.x = -a;
      spinGroup.add(spoke);
    }
  }

  // Axle hub
  const hubGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 14);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, mats.alloyRim);
  spinGroup.add(hub);

  // Brake discs
  const discSides = twinDiscs ? [-0.088, 0.088] : [-0.088];
  const discRadius = twinDiscs ? radius * 0.48 : radius * 0.36;
  const discGeo = new THREE.CylinderGeometry(discRadius, discRadius, 0.012, 22);
  discGeo.rotateZ(Math.PI / 2);
  for (const dx of discSides) {
    const disc = new THREE.Mesh(discGeo, mats.brakeDisc);
    disc.position.x = dx;
    spinGroup.add(disc);

    // Stationary caliper
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.085, 0.065), mats.caliper);
    caliper.position.set(dx, 0.02, twinDiscs ? 0.12 : -0.09);
    assembly.add(caliper);
  }

  return { assembly, spinGroup };
}

export function createBikeVisual(): VehicleVisualInstance {
  const root = new THREE.Group();
  const leanPivot = new THREE.Group(); // grounded at y = 0 for authentic cornering lean
  const chassisPivot = new THREE.Group(); // receives suspension heave/pitch
  root.add(leanPivot);
  leanPivot.add(chassisPivot);

  // Vivid Sapphire Metallic Pearl paint with anodized gold forks
  const mats = createAutomotiveMaterials('#1e5ec9', '#1c232d');

  const wheelRadius = 0.325;
  const frontTube = 0.062;
  const rearTube = 0.078;
  const frontZ = -0.72;
  const rearZ = 0.72;

  // Rear wheel & swingarm
  const rearMount = new THREE.Group();
  rearMount.position.set(0, wheelRadius, rearZ);
  leanPivot.add(rearMount);
  const rearWheel = createSportBikeWheel(wheelRadius, rearTube, false, mats);
  rearMount.add(rearWheel.assembly);

  // Sculpted dual-sided swingarm
  const armGeo = new THREE.BoxGeometry(0.045, 0.075, 0.62);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(armGeo, mats.alloyRim);
    arm.position.set(side * 0.125, 0.36, 0.42);
    arm.rotation.x = 0.08;
    arm.castShadow = true;
    chassisPivot.add(arm);
  }

  // Rear hugger fender
  const hugger = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.34), mats.carbon);
  hugger.position.set(0, 0.66, 0.56);
  hugger.rotation.x = 0.42;
  chassisPivot.add(hugger);

  // Engine casing & radiator core
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.58), mats.darkTrim);
  engine.position.set(0, 0.48, -0.02);
  engine.castShadow = true;
  chassisPivot.add(engine);

  const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.06), mats.alloyRim);
  radiator.position.set(0, 0.48, -0.34);
  radiator.rotation.x = -0.22;
  chassisPivot.add(radiator);

  // Exposed trellis frame rails
  const frameRailGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8);
  frameRailGeo.rotateX(Math.PI / 2 - 0.18);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(frameRailGeo, mats.alloyRim);
    rail.position.set(side * 0.17, 0.7, -0.14);
    rail.castShadow = true;
    chassisPivot.add(rail);
  }

  // Lower belly fairing pan
  const belly = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.68), mats.carbon);
  belly.position.set(0, 0.27, -0.08);
  belly.castShadow = true;
  chassisPivot.add(belly);

  // Sleek tapered upper side fairings (leave lower engine & trellis frame exposed)
  const upperFairingGeo = new THREE.BoxGeometry(0.045, 0.21, 0.54);
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(upperFairingGeo, mats.paint);
    panel.position.set(side * 0.19, 0.69, -0.34);
    panel.rotation.x = -0.32;
    panel.rotation.y = side * -0.1;
    panel.castShadow = true;
    chassisPivot.add(panel);

    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.18), mats.carbon);
    winglet.position.set(side * 0.23, 0.68, -0.55);
    winglet.rotation.z = side * -0.22;
    chassisPivot.add(winglet);
  }

  // Sculpted fuel tank with rounded shoulders
  const tankShape = new THREE.Shape();
  tankShape.moveTo(-0.34, 0.0);
  tankShape.quadraticCurveTo(-0.18, 0.24, 0.08, 0.26);
  tankShape.quadraticCurveTo(0.28, 0.22, 0.34, 0.02);
  tankShape.lineTo(-0.34, 0.0);
  const tankGeo = new THREE.ExtrudeGeometry(tankShape, {
    depth: 0.32,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.045,
    bevelSegments: 3,
  });
  tankGeo.translate(0, 0, -0.16);
  tankGeo.rotateY(Math.PI / 2);
  const tank = new THREE.Mesh(tankGeo, mats.paint);
  tank.position.set(0, 0.74, -0.14);
  tank.castShadow = true;
  chassisPivot.add(tank);

  // Split rider seat
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.08, 0.46), mats.tire);
  seat.position.set(0, 0.77, 0.3);
  seat.castShadow = true;
  chassisPivot.add(seat);

  // Subframe core connecting seat & tail into chassis
  const subframe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.58), mats.darkTrim);
  subframe.position.set(0, 0.68, 0.48);
  subframe.rotation.x = -0.18;
  chassisPivot.add(subframe);

  // Upswept sportbike tail cowl & pillion pad
  const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.14, 0.48), mats.paint);
  tailCowl.position.set(0, 0.84, 0.7);
  tailCowl.rotation.x = -0.22;
  tailCowl.castShadow = true;
  chassisPivot.add(tailCowl);

  const pillion = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.05, 0.24), mats.tire);
  pillion.position.set(0, 0.91, 0.66);
  pillion.rotation.x = -0.22;
  chassisPivot.add(pillion);

  // Integrated LED brake-reactive taillight bar
  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.04), mats.taillight);
  taillight.position.set(0, 0.88, 0.93);
  chassisPivot.add(taillight);

  // Upswept titanium exhaust header & canister (right side)
  const midPipeGeo = new THREE.CylinderGeometry(0.026, 0.032, 0.52, 10);
  midPipeGeo.rotateX(Math.PI / 2 - 0.18);
  const midPipe = new THREE.Mesh(midPipeGeo, mats.chrome);
  midPipe.position.set(0.19, 0.36, 0.26);
  chassisPivot.add(midPipe);

  const canisterGeo = new THREE.CylinderGeometry(0.048, 0.058, 0.48, 14);
  canisterGeo.rotateX(Math.PI / 2 - 0.32);
  const canister = new THREE.Mesh(canisterGeo, mats.carbon);
  canister.position.set(0.22, 0.48, 0.64);
  canister.castShadow = true;
  chassisPivot.add(canister);

  const capGeo = new THREE.CylinderGeometry(0.042, 0.048, 0.06, 14);
  capGeo.rotateX(Math.PI / 2 - 0.32);
  const exhaustCap = new THREE.Mesh(capGeo, mats.chrome);
  exhaustCap.position.set(0.22, 0.56, 0.87);
  chassisPivot.add(exhaustCap);

  // Front steering assembly (inverted gold forks + fairing nose + bubble screen + clip-ons + front wheel)
  const frontPivot = new THREE.Group();
  frontPivot.position.set(0, 0, frontZ);
  leanPivot.add(frontPivot);

  const frontMount = new THREE.Group();
  frontMount.position.set(0, wheelRadius, 0);
  frontPivot.add(frontMount);
  const frontWheel = createSportBikeWheel(wheelRadius, frontTube, true, mats);
  frontMount.add(frontWheel.assembly);

  // Inverted anodized gold forks meeting axle (0, 0.325, 0) up to triple clamp (0, 0.94, 0.22)
  const forkOuterGeo = new THREE.CylinderGeometry(0.028, 0.026, 0.42, 10);
  const forkInnerGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.32, 10);
  for (const side of [-1, 1]) {
    const outer = new THREE.Mesh(forkOuterGeo, mats.goldAnodized);
    outer.position.set(side * 0.115, 0.75, 0.15);
    outer.rotation.x = 0.34;
    outer.castShadow = true;
    frontPivot.add(outer);

    const inner = new THREE.Mesh(forkInnerGeo, mats.chrome);
    inner.position.set(side * 0.115, 0.46, 0.05);
    inner.rotation.x = 0.34;
    frontPivot.add(inner);
  }

  // Front fender hugging the front tire
  const fFender = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.34), mats.carbon);
  fFender.position.set(0, 0.63, -0.02);
  fFender.rotation.x = -0.15;
  frontPivot.add(fFender);

  // Triple clamp & clip-on handlebars
  const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.11), mats.darkTrim);
  clamp.position.set(0, 0.93, 0.21);
  frontPivot.add(clamp);

  const gripGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8);
  gripGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(gripGeo, mats.darkTrim);
    grip.position.set(side * 0.24, 0.91, 0.25);
    grip.rotation.y = side * -0.22;
    grip.rotation.z = side * -0.12;
    frontPivot.add(grip);
  }

  // Front nose cowl, curved tinted windscreen, dual LED projector headlights
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.36), mats.paint);
  nose.position.set(0, 0.86, 0.06);
  nose.rotation.x = 0.24;
  nose.castShadow = true;
  frontPivot.add(nose);

  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.04), mats.glass);
  windscreen.position.set(0, 1.03, 0.14);
  windscreen.rotation.x = 0.72;
  frontPivot.add(windscreen);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.04), mats.headlight);
    eye.position.set(side * 0.1, 0.84, -0.12);
    eye.rotation.y = side * -0.2;
    frontPivot.add(eye);
  }

  // Minimalist sportbike mirrors mounted to nose fairing
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.06), mats.darkTrim);
    mirror.position.set(side * 0.26, 1.04, 0.06);
    frontPivot.add(mirror);
  }

  // Soft radial contact shadow seated flush above road surface (y = 0.02, slope-aligned via root)
  const contactShadow = createContactShadow(1.08, 2.45, 0.7);
  root.add(contactShadow.mesh);

  const reflectTarget = new THREE.Object3D();
  reflectTarget.position.set(0, 0.82, 0);
  root.add(reflectTarget);

  // Load original Blender 5.3.0 sculpted Sportbike GLB asynchronously & swap seamlessly
  const glbLean = new THREE.Group();
  glbLean.visible = false;
  leanPivot.add(glbLean);
  let glbForkPivot: THREE.Object3D | null = null;
  let glbWheelF: THREE.Object3D | null = null;
  let glbWheelR: THREE.Object3D | null = null;
  const glbEnvMats: THREE.MeshPhysicalMaterial[] = [];
  const glbBrakeMats: THREE.MeshStandardMaterial[] = [];

  new GLTFLoader().load(
    '/assets/models/sport_bike.glb',
    (gltf) => {
      const model = gltf.scene;
      model.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const m = obj.material;
          if (m instanceof THREE.MeshStandardMaterial) {
            const matName = m.name;
            if (matName.includes('bike_paint')) {
              const phys = new THREE.MeshPhysicalMaterial({
                color: m.color,
                metalness: 0.7,
                roughness: 0.22,
                clearcoat: 1.0,
                clearcoatRoughness: 0.05,
                normalMap: mats.paint.normalMap,
                normalScale: new THREE.Vector2(0.32, 0.32),
                envMap: mats.paint.envMap,
                envMapIntensity: 1.45,
              });
              obj.material = phys;
              glbEnvMats.push(phys);
            } else if (matName.includes('bike_carbon')) {
              obj.material = mats.carbon;
            } else if (matName.includes('bike_dark')) {
              obj.material = mats.darkTrim;
            } else if (matName.includes('bike_glass')) {
              obj.material = mats.glass;
            } else if (matName.includes('bike_frame')) {
              obj.material = mats.alloyRim;
            } else if (matName.includes('bike_gold')) {
              obj.material = mats.goldAnodized;
            } else if (matName.includes('bike_tire')) {
              obj.material = mats.tire;
            } else if (matName.includes('bike_headlight')) {
              obj.material = mats.headlight;
            } else if (matName.includes('bike_taillight') || obj.name.includes('lights_brake')) {
              obj.material = mats.taillight;
              glbBrakeMats.push(mats.taillight);
            }
          }
        }
        if (obj.name === 'front_fork') glbForkPivot = obj;
        if (obj.name === 'wheel_F') glbWheelF = obj;
        if (obj.name === 'wheel_R') glbWheelR = obj;
      });
      glbLean.add(model);
      chassisPivot.visible = false;
      rearMount.visible = false;
      frontPivot.visible = false;
      glbLean.visible = true;
    },
    undefined,
    () => {
      // Keep procedural sportbike fallback silently
    },
  );

  let smoothLean = 0;
  let smoothPitch = 0;

  return {
    root,
    reflectTarget,
    syncTelemetry(telemetry: Telemetry, dt: number): void {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));

      root.position.set(telemetry.position.x, telemetry.position.y, telemetry.position.z);
      root.quaternion.set(
        telemetry.rotation.x,
        telemetry.rotation.y,
        telemetry.rotation.z,
        telemetry.rotation.w,
      );

      // Smooth bike cornering lean around grounded contact patch
      const targetLean = THREE.MathUtils.clamp(telemetry.leanAngle, -0.68, 0.68);
      smoothLean = THREE.MathUtils.lerp(smoothLean, targetLean, 1 - Math.exp(-12 * safeDt));
      leanPivot.rotation.z = smoothLean;

      // Front/rear suspension travel ([Front, Rear])
      const fSusp = THREE.MathUtils.clamp(telemetry.suspensionCompression[0] ?? 0, -0.06, 0.07);
      const rSusp = THREE.MathUtils.clamp(telemetry.suspensionCompression[1] ?? 0, -0.06, 0.07);
      frontMount.position.y = wheelRadius + fSusp * 0.45;
      rearMount.position.y = wheelRadius + rSusp * 0.45;

      // Subtle pitch squat/dive
      const targetPitch = THREE.MathUtils.clamp(
        telemetry.gForce.longitudinal * 0.042 - (telemetry.isBraking ? 0.025 : 0),
        -0.075,
        0.06,
      );
      smoothPitch = THREE.MathUtils.lerp(smoothPitch, targetPitch, 1 - Math.exp(-10 * safeDt));
      chassisPivot.rotation.x = smoothPitch;
      chassisPivot.position.y = -(fSusp + rSusp) * 0.25;
      glbLean.rotation.x = smoothPitch * 0.85;
      glbLean.position.y = -(fSusp + rSusp) * 0.22;

      // Steering (counter-steer reduced gently at lean for natural visual)
      const steerRad = THREE.MathUtils.clamp(telemetry.steerAngle, -1, 1) * 0.34;
      frontPivot.rotation.y = steerRad;
      if (glbForkPivot) glbForkPivot.rotation.y = steerRad;

      // Wheel rotation (forward is -Z)
      frontWheel.spinGroup.rotation.x = -telemetry.wheelSpin;
      rearWheel.spinGroup.rotation.x = -telemetry.wheelSpin;
      if (glbWheelF) glbWheelF.rotation.x = -telemetry.wheelSpin;
      if (glbWheelR) glbWheelR.rotation.x = -telemetry.wheelSpin;

      mats.setBraking(telemetry.isBraking);
      for (const bm of glbBrakeMats) {
        bm.emissiveIntensity = telemetry.isBraking ? 2.6 : 0.65;
      }
    },
    setEnvMap(envMap: THREE.Texture | null): void {
      mats.setEnvMap(envMap);
      for (const gm of glbEnvMats) {
        gm.envMap = envMap;
        gm.needsUpdate = true;
      }
    },
    dispose(): void {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj !== contactShadow.mesh) {
          obj.geometry.dispose();
        }
      });
      contactShadow.dispose();
      mats.dispose();
    },
  };
}
