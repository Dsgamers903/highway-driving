// Realistic Coastal GT Coupe visual model bound strictly to Telemetry.
// Faces -Z (front nose at -Z, rear diffuser/taillights at +Z).
// Wheels rest flush on y = 0 with independent steering, spin, and suspension travel.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Telemetry } from '../types';
import { createContactShadow } from './contactShadow';
import { createAutomotiveMaterials } from './materials';

export interface VehicleVisualInstance {
  readonly root: THREE.Group;
  readonly reflectTarget: THREE.Object3D;
  syncTelemetry(telemetry: Telemetry, dt: number): void;
  setEnvMap(envMap: THREE.Texture | null): void;
  dispose(): void;
}

function createExtrudedSideProfile(
  points2D: Array<[number, number]>,
  width: number,
  bevelSize = 0.06,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points2D[0][0], points2D[0][1]);
  for (let i = 1; i < points2D.length; i += 1) {
    shape.lineTo(points2D[i][0], points2D[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 8,
  });

  // Extrude runs along +Z; center on X, orient profile X->Z (front -Z, rear +Z)
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createCarWheel(
  radius: number,
  width: number,
  isLeft: boolean,
  mats: ReturnType<typeof createAutomotiveMaterials>,
): { assembly: THREE.Group; spinGroup: THREE.Group } {
  const assembly = new THREE.Group();
  const spinGroup = new THREE.Group();
  assembly.add(spinGroup);

  // Rounded shoulder tire
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 32);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, mats.tire);
  tire.castShadow = true;
  tire.receiveShadow = true;
  spinGroup.add(tire);

  // Outer sidewall lip
  const rimOuterRadius = radius * 0.68;
  const barrelGeo = new THREE.CylinderGeometry(rimOuterRadius, rimOuterRadius, width + 0.015, 24);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, mats.darkTrim);
  spinGroup.add(barrel);

  // Machined alloy outer lip ring
  const lipGeo = new THREE.TorusGeometry(rimOuterRadius * 0.96, 0.018, 8, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, mats.alloyRim);
  lip.position.x = (isLeft ? -1 : 1) * (width * 0.51);
  spinGroup.add(lip);

  // 5 twin-spoke forged wheel (flush outside dark barrel so spokes read crisply)
  const faceX = (isLeft ? -1 : 1) * (width * 0.52);
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2;
    for (const offset of [-0.09, 0.09]) {
      const spokeGeo = new THREE.BoxGeometry(0.022, rimOuterRadius * 0.88, 0.026);
      const spoke = new THREE.Mesh(spokeGeo, mats.alloyRim);
      const a = angle + offset;
      spoke.position.set(faceX, Math.cos(a) * rimOuterRadius * 0.46, Math.sin(a) * rimOuterRadius * 0.46);
      spoke.rotation.x = -a;
      spinGroup.add(spoke);
    }
  }

  // Center cap
  const hubGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, mats.chrome);
  hub.position.x = (isLeft ? -1 : 1) * (width * 0.47);
  spinGroup.add(hub);

  // Perforated brake disc inside wheel (spins with wheel)
  const discGeo = new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, 0.028, 20);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, mats.brakeDisc);
  disc.position.x = (isLeft ? -1 : 1) * (width * 0.16);
  spinGroup.add(disc);

  // Stationary red brake caliper attached to assembly (does not spin)
  const caliperGeo = new THREE.BoxGeometry(0.075, 0.14, 0.09);
  const caliper = new THREE.Mesh(caliperGeo, mats.caliper);
  caliper.position.set((isLeft ? -1 : 1) * (width * 0.18), 0.04, 0.14);
  assembly.add(caliper);

  return { assembly, spinGroup };
}

export function createCarVisual(): VehicleVisualInstance {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Sunlit Pacific Coast Silver-Blue / Deep Metallic Crimson GT paint
  const mats = createAutomotiveMaterials('#b82a2c', '#20262e');

  // Sculpted fastback coupe main lower shell (profile in [x = -z, y])
  // After rotateY(PI/2): local x -> -world z, so positive x is FRONT (-Z)
  const lowerBodyGeo = createExtrudedSideProfile(
    [
      [-2.14, 0.28], // rear diffuser bottom
      [2.12, 0.24],  // front splitter bottom
      [2.19, 0.44],  // front nose tip
      [2.05, 0.68],  // front bumper brow
      [1.36, 0.80],  // sculpted front fender peak
      [0.68, 0.85],  // cowl base
      [-0.78, 0.88], // beltline hip
      [-1.78, 0.88], // rear haunch deck
      [-2.14, 0.82], // rear tail edge
      [-2.18, 0.56], // rear fascia
    ],
    1.78,
    0.07,
  );
  const lowerBody = new THREE.Mesh(lowerBodyGeo, mats.paint);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  bodyPivot.add(lowerBody);

  // Sleek fastback cabin greenhouse (tapered narrower than shoulders)
  const cabinGeo = createExtrudedSideProfile(
    [
      [-1.56, 0.83], // rear deck blend
      [0.86, 0.82],  // windshield base
      [0.24, 1.24],  // windshield top / A-pillar
      [-0.46, 1.26], // roof crest
      [-1.12, 1.12], // fastback slope
      [-1.58, 0.87], // tail base
    ],
    1.36,
    0.055,
  );
  const cabin = new THREE.Mesh(cabinGeo, mats.glass);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  bodyPivot.add(cabin);

  // Painted roof panel sitting cleanly over the glass canopy
  const roofGeo = createExtrudedSideProfile(
    [
      [-0.98, 1.14],
      [0.22, 1.22],
      [-0.46, 1.285],
    ],
    1.22,
    0.032,
  );
  const roof = new THREE.Mesh(roofGeo, mats.paint);
  roof.castShadow = true;
  bodyPivot.add(roof);

  // Sleek integrated rear lip spoiler
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.036, 0.16), mats.carbon);
  spoiler.position.set(0, 0.94, 2.09);
  spoiler.rotation.x = 0.24;
  spoiler.castShadow = true;
  bodyPivot.add(spoiler);

  // Rear carbon diffuser & twin chrome exhaust tips
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.2, 0.16), mats.carbon);
  diffuser.position.set(0, 0.34, 2.16);
  bodyPivot.add(diffuser);

  const finGeo = new THREE.BoxGeometry(0.03, 0.15, 0.18);
  for (const fx of [-0.52, -0.26, 0, 0.26, 0.52]) {
    const fin = new THREE.Mesh(finGeo, mats.darkTrim);
    fin.position.set(fx, 0.31, 2.2);
    bodyPivot.add(fin);
  }

  const tipGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.18, 14);
  tipGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(tipGeo, mats.chrome);
    tip.position.set(side * 0.58, 0.34, 2.22);
    bodyPivot.add(tip);
  }

  // Front carbon splitter & recessed black grille
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.05, 0.32), mats.carbon);
  splitter.position.set(0, 0.21, -2.14);
  splitter.castShadow = true;
  bodyPivot.add(splitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.24, 0.08), mats.darkTrim);
  grille.position.set(0, 0.44, -2.19);
  bodyPivot.add(grille);

  // Side skirts & subtle wide-body rear fender flare blisters
  const skirtGeo = new THREE.BoxGeometry(0.08, 0.12, 2.02);
  const archGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.18, 18, 1, false, 0, Math.PI);
  archGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, mats.carbon);
    skirt.position.set(side * 0.94, 0.26, 0);
    bodyPivot.add(skirt);

    for (const zPos of [-1.36, 1.36]) {
      const arch = new THREE.Mesh(archGeo, mats.paint);
      arch.position.set(side * 0.89, 0.36, zPos);
      arch.rotation.x = Math.PI / 2;
      arch.castShadow = true;
      bodyPivot.add(arch);
    }
  }

  // Side mirrors on stalks
  const mirrorGeo = new THREE.BoxGeometry(0.22, 0.095, 0.14);
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.05), mats.darkTrim);
    stalk.position.set(side * 0.88, 0.9, -0.58);
    bodyPivot.add(stalk);

    const housing = new THREE.Mesh(mirrorGeo, mats.paint);
    housing.position.set(side * 0.99, 0.93, -0.55);
    housing.castShadow = true;
    bodyPivot.add(housing);
  }

  // Sleek LED headlights (front = -Z)
  for (const side of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.085, 0.1), mats.headlight);
    blade.position.set(side * 0.64, 0.62, -2.14);
    blade.rotation.y = side * -0.18;
    bodyPivot.add(blade);
  }

  // Modern full-width LED rear taillight bar + corner housings (rear = +Z)
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.06, 0.06), mats.taillight);
  tailBar.position.set(0, 0.72, 2.2);
  bodyPivot.add(tailBar);

  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.07), mats.taillight);
    pod.position.set(side * 0.66, 0.72, 2.19);
    bodyPivot.add(pod);
  }

  // Dark underbody shadow pan so underneath reads solid
  const underbody = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.08, 4.1), mats.darkTrim);
  underbody.position.set(0, 0.24, 0);
  bodyPivot.add(underbody);

  // 4 detailed wheels resting flush on y = 0
  const wheelRadius = 0.355;
  const wheelWidth = 0.27;
  const trackX = 0.91;
  const frontZ = -1.36;
  const rearZ = 1.36;

  const frontPivots: THREE.Group[] = [];
  const wheelMounts: THREE.Group[] = []; // [FL, FR, RL, RR]
  const spinWheels: THREE.Group[] = [];

  const coords: Array<{ x: number; z: number; front: boolean; left: boolean }> = [
    { x: -trackX, z: frontZ, front: true, left: true },
    { x: trackX, z: frontZ, front: true, left: false },
    { x: -trackX, z: rearZ, front: false, left: true },
    { x: trackX, z: rearZ, front: false, left: false },
  ];

  for (const c of coords) {
    const mount = new THREE.Group();
    mount.position.set(c.x, wheelRadius, c.z);
    root.add(mount);
    wheelMounts.push(mount);

    const { assembly, spinGroup } = createCarWheel(wheelRadius, wheelWidth, c.left, mats);
    mount.add(assembly);
    spinWheels.push(spinGroup);

    if (c.front) {
      frontPivots.push(assembly);
    }
  }

  // Soft radial contact shadow seated flush above road surface (y = 0.02, slope-aligned via root)
  const contactShadow = createContactShadow(2.45, 5.1, 0.72);
  root.add(contactShadow.mesh);

  // Reflection capture anchor roughly centered inside body
  const reflectTarget = new THREE.Object3D();
  reflectTarget.position.set(0, 0.95, 0);
  root.add(reflectTarget);

  // Load original Blender 5.3.0 sculpted GT Coupe GLB asynchronously & swap seamlessly
  let glbActive = false;
  const glbRoot = new THREE.Group();
  glbRoot.visible = false;
  root.add(glbRoot);
  const glbBodyGroup = new THREE.Group();
  glbRoot.add(glbBodyGroup);
  const glbWheelPivots: Array<THREE.Object3D | null> = [null, null, null, null];
  const glbWheelSpins: Array<THREE.Object3D | null> = [null, null, null, null];
  const glbEnvMats: THREE.MeshPhysicalMaterial[] = [];
  const glbBrakeMats: THREE.MeshStandardMaterial[] = [];

  new GLTFLoader().load(
    '/assets/models/gt_coupe.glb',
    (gltf) => {
      const model = gltf.scene;
      const wheelNames = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'];
      const detachedWheels: Array<{ idx: number; node: THREE.Object3D }> = [];

      model.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const m = obj.material;
          if (m instanceof THREE.MeshStandardMaterial) {
            const matName = m.name;
            if (matName.includes('car_paint')) {
              const phys = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color('#a61b20'),
                metalness: 0.62,
                roughness: 0.24,
                clearcoat: 1.0,
                clearcoatRoughness: 0.05,
                normalMap: mats.paint.normalMap,
                normalScale: new THREE.Vector2(0.32, 0.32),
                envMap: mats.paint.envMap,
                envMapIntensity: 1.15,
              });
              obj.material = phys;
              glbEnvMats.push(phys);
            } else if (matName.includes('car_glass')) {
              const glass = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color('#101d28'),
                metalness: 0.1,
                roughness: 0.04,
                clearcoat: 1.0,
                clearcoatRoughness: 0.03,
                transparent: true,
                opacity: 0.84,
                envMap: mats.glass.envMap,
                envMapIntensity: 1.65,
              });
              obj.material = glass;
              glbEnvMats.push(glass);
            } else if (matName.includes('car_carbon')) {
              obj.material = mats.carbon;
            } else if (matName.includes('car_tire')) {
              obj.material = mats.tire;
            } else if (matName.includes('car_trim')) {
              obj.material = mats.darkTrim;
            } else if (matName.includes('car_chrome')) {
              obj.material = mats.chrome;
            } else if (matName.includes('car_rim')) {
              obj.material = mats.alloyRim;
            } else if (matName.includes('car_headlight')) {
              obj.material = mats.headlight;
            } else if (matName.includes('car_taillight') || obj.name.includes('lights_brake')) {
              obj.material = mats.taillight;
              glbBrakeMats.push(mats.taillight);
            }
          }
        }
        const wIdx = wheelNames.indexOf(obj.name);
        if (wIdx >= 0) detachedWheels.push({ idx: wIdx, node: obj });
      });

      glbBodyGroup.add(model);
      for (const dw of detachedWheels) {
        const steerPivot = new THREE.Group();
        steerPivot.position.copy(dw.node.position);
        steerPivot.userData.baseY = dw.node.position.y;
        glbRoot.add(steerPivot);
        dw.node.position.set(0, 0, 0);
        steerPivot.add(dw.node);
        glbWheelPivots[dw.idx] = steerPivot;
        glbWheelSpins[dw.idx] = dw.node;
      }

      bodyPivot.visible = false;
      for (const m of wheelMounts) m.visible = false;
      glbRoot.visible = true;
      glbActive = true;
    },
    undefined,
    () => {
      // Fallback stays on procedural coupe seamlessly
    },
  );

  let smoothPitch = 0;
  let smoothRoll = 0;
  let smoothHeave = 0;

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

      // Suspension travel per corner [FL, FR, RL, RR]
      const susp = telemetry.suspensionCompression;
      let avgSusp = 0;
      for (let i = 0; i < 4; i += 1) {
        const comp = THREE.MathUtils.clamp(susp[i] ?? 0, -0.07, 0.08);
        wheelMounts[i].position.y = wheelRadius + comp * 0.5;
        const gp = glbWheelPivots[i];
        if (gp) gp.position.y = ((gp.userData.baseY as number) ?? wheelRadius) + comp * 0.5;
        avgSusp += comp;
      }
      avgSusp *= 0.25;

      // Body squat/dive/roll driven by G-force
      const targetPitch = THREE.MathUtils.clamp(
        telemetry.gForce.longitudinal * 0.032 - (telemetry.isBraking ? 0.015 : 0),
        -0.055,
        0.045,
      );
      const targetRoll = THREE.MathUtils.clamp(-telemetry.gForce.lateral * 0.042, -0.06, 0.06);
      const targetHeave = -avgSusp * 0.45;

      const alpha = 1 - Math.exp(-10 * safeDt);
      smoothPitch = THREE.MathUtils.lerp(smoothPitch, targetPitch, alpha);
      smoothRoll = THREE.MathUtils.lerp(smoothRoll, targetRoll, alpha);
      smoothHeave = THREE.MathUtils.lerp(smoothHeave, targetHeave, alpha);

      bodyPivot.position.y = smoothHeave;
      bodyPivot.rotation.x = smoothPitch;
      bodyPivot.rotation.z = smoothRoll;
      glbBodyGroup.position.y = smoothHeave;
      glbBodyGroup.rotation.x = smoothPitch;
      glbBodyGroup.rotation.z = smoothRoll;

      // Front steering (-1..1 mapped to max realistic lock ~0.46 rad)
      const steerRad = THREE.MathUtils.clamp(telemetry.steerAngle, -1, 1) * 0.46;
      for (const fp of frontPivots) {
        fp.rotation.y = steerRad;
      }
      if (glbWheelPivots[0]) glbWheelPivots[0].rotation.y = steerRad;
      if (glbWheelPivots[1]) glbWheelPivots[1].rotation.y = steerRad;

      // Wheel spin (forward is -Z, so spin is negative rotation.x)
      for (const sw of spinWheels) {
        sw.rotation.x = -telemetry.wheelSpin;
      }
      for (const gw of glbWheelSpins) {
        if (gw) gw.rotation.x = -telemetry.wheelSpin;
      }

      mats.setBraking(telemetry.isBraking);
      for (const bm of glbBrakeMats) {
        bm.emissiveIntensity = telemetry.isBraking ? 2.6 : 0.65;
      }
      void glbActive;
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
