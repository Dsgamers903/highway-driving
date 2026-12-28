// Preset 3: 'japanese-spring' (Milestone 3)
// Inspiration: Winding Japanese mountain pass (touge) in peak sakura season.
// Bright airy pastel-vivid daylight IBL, dappled canopy sunlight across asphalt,
// gentle mountain mist, subtle sun shafts, instanced overhanging cherry-blossom
// trees with petal translucency & wind sway, stone lanterns, and continuous
// falling sakura petals swirling with vehicle slipstream.

import * as THREE from 'three';
import type { RenderPipeline } from '../pipeline';
import type { GraphicsConfig, Telemetry, TrackChunk } from '../types';
import type { WorldVisualManager } from '../world';
import type { ActivePresetRuntime, VisualPresetModule } from './types';

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function createSpringSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, '#4d97e0'); // airy cerulean zenith
  grad.addColorStop(0.28, '#87c2f0'); // pastel-vivid sky blue
  grad.addColorStop(0.43, '#cfe2f6'); // soft periwinkle mist
  grad.addColorStop(0.485, '#f2e6ee'); // delicate blush-white spring horizon
  grad.addColorStop(0.515, '#fbe7e2'); // warm sakura morning glow
  grad.addColorStop(0.56, '#dce0dc'); // mountain valley haze
  grad.addColorStop(1.0, '#90a686'); // mossy lower bounce

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSakuraPetalTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.48, 2, size * 0.5, size * 0.5, size * 0.46);
  grad.addColorStop(0.0, 'rgba(255, 240, 245, 0.96)');
  grad.addColorStop(0.55, 'rgba(255, 186, 208, 0.85)');
  grad.addColorStop(1.0, 'rgba(255, 175, 200, 0.0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.5, size * 0.24, size * 0.42, 0.35, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSakuraCanopyGeometry(): THREE.BufferGeometry {
  // Multi-cluster rounded blossom canopy leaning gracefully inward (+X local)
  const clusters = [
    { x: 1.9, y: 5.5, z: 0.0, rx: 3.1, ry: 1.7, rz: 2.8 },
    { x: 3.6, y: 5.1, z: 0.9, rx: 2.2, ry: 1.35, rz: 2.1 },
    { x: 3.2, y: 5.2, z: -1.1, rx: 2.1, ry: 1.3, rz: 2.0 },
    { x: 0.4, y: 4.8, z: 0.6, rx: 2.3, ry: 1.4, rz: 2.2 },
    { x: 1.2, y: 6.4, z: -0.4, rx: 2.1, ry: 1.2, rz: 1.9 },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const heights: number[] = [];
  const indices: number[] = [];
  let offset = 0;

  for (const cl of clusters) {
    // Smooth indexed sphere geometry merged without flattening normals -> soft fluffy blossom clouds
    const sphere = new THREE.SphereGeometry(1.0, 14, 10);
    sphere.scale(cl.rx, cl.ry, cl.rz);
    sphere.translate(cl.x, cl.y, cl.z);
    const posAttr = sphere.getAttribute('position');
    const normAttr = sphere.getAttribute('normal');
    const idxAttr = sphere.getIndex()!;

    for (let i = 0; i < posAttr.count; i += 1) {
      const y = posAttr.getY(i);
      positions.push(posAttr.getX(i), y, posAttr.getZ(i));
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      heights.push(THREE.MathUtils.clamp((y - 3.6) / 4.2, 0, 1));
    }
    for (let i = 0; i < idxAttr.count; i += 1) {
      indices.push(offset + idxAttr.getX(i));
    }
    offset += posAttr.count;
    sphere.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aHeightNorm', new THREE.Float32BufferAttribute(heights, 1));
  geo.setIndex(indices);
  return geo;
}

function createOverhangingTrunkGeometry(): THREE.BufferGeometry {
  // Gnarled curved sakura trunk anchored deep (-1.4m) so roots stay seated on steep embankments
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -1.4, 0),
    new THREE.Vector3(0.05, 0.0, 0.05),
    new THREE.Vector3(0.28, 1.8, 0.1),
    new THREE.Vector3(0.95, 3.4, -0.05),
    new THREE.Vector3(2.15, 5.0, 0.04),
  ]);
  const geo = new THREE.TubeGeometry(curve, 12, 0.34, 10, false);
  geo.computeVertexNormals();
  return geo;
}

function createSakuraCanopyMaterial(
  sunDir: THREE.Vector3,
  fogHex: string,
  fogDensity: number,
  fogHeightBase: number,
  fogHeightFalloff: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uSunColor: { value: new THREE.Color('#fff0dc') },
      uHemiSky: { value: new THREE.Color('#b8daf8') },
      uBaseColor: { value: new THREE.Color('#e38fb0') },
      uTipColor: { value: new THREE.Color('#ffe8ef') },
      uSssColor: { value: new THREE.Color('#ffbfd6') },
      uFogColor: { value: new THREE.Color(fogHex) },
      uFogDensity: { value: fogDensity },
      uFogHeightBase: { value: fogHeightBase },
      uFogHeightFalloff: { value: fogHeightFalloff },
    },
    vertexShader: /* glsl */ `
      attribute float aHeightNorm;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vHeightNorm;

      void main() {
        vHeightNorm = aHeightNorm;
        vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          instOrigin = instanceMatrix * instOrigin;
        #endif

        float phase = instOrigin.x * 0.19 + instOrigin.z * 0.14;
        float sway = (0.25 + 0.75 * aHeightNorm) * 0.28;
        vec3 localPos = position;
        localPos.x += sin(uTime * 1.25 + phase) * sway;
        localPos.y += cos(uTime * 1.65 + phase * 1.2) * sway * 0.25;
        localPos.z += cos(uTime * 1.05 + phase) * sway * 0.55;

        vec4 mvPos = vec4(localPos, 1.0);
        #ifdef USE_INSTANCING
          mvPos = instanceMatrix * mvPos;
        #endif

        vec4 worldPos = modelMatrix * mvPos;
        vWorldPos = worldPos.xyz;

        mat3 nMat = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          nMat = nMat * mat3(instanceMatrix);
        #endif
        vWorldNormal = normalize(nMat * normal);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uBaseColor;
      uniform vec3 uTipColor;
      uniform vec3 uSssColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogHeightBase;
      uniform float uFogHeightFalloff;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vHeightNorm;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Rich pastel-pink shaded base rising into sunlit blush-white blossom tips
        vec3 albedo = mix(uBaseColor, uTipColor, smoothstep(0.08, 0.88, vHeightNorm));

        float wrap = clamp((dot(N, L) + 0.48) / 1.48, 0.0, 1.0);
        vec3 hemi = mix(vec3(0.45, 0.34, 0.38), uHemiSky * 0.65, N.y * 0.5 + 0.5);

        // Warm backlit cherry-blossom petal translucency (subsurface glow)
        float backLight = pow(clamp(dot(V, -L), 0.0, 1.0), 2.4);
        vec3 sss = uSssColor * uSunColor * (backLight * 0.72 + wrap * 0.16) * (0.45 + 0.55 * vHeightNorm);

        vec3 lit = albedo * (hemi + uSunColor * wrap * 0.92) + sss;

        float dist = length(cameraPosition - vWorldPos);
        float heightFactor = exp(-max(0.0, vWorldPos.y - uFogHeightBase) * uFogHeightFalloff);
        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45) * (0.65 + heightFactor * 0.7));
        fogAmt = clamp(fogAmt, 0.0, 1.0);

        gl_FragColor = vec4(mix(lit, uFogColor, fogAmt), 1.0);
      }
    `,
  });
}

function createFallingPetalsSystem(
  count: number,
  texture: THREE.Texture,
): {
  points: THREE.Points;
  positions: Float32Array;
  phases: Float32Array;
  speeds: Float32Array;
  dispose: () => void;
} {
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 62;
    positions[i * 3 + 1] = 0.3 + Math.random() * 14;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 64 - 8;
    phases[i] = Math.random() * Math.PI * 2;
    speeds[i] = 1.15 + Math.random() * 1.45;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    map: texture,
    color: '#ffdce8',
    size: 0.48,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  return {
    points,
    positions,
    phases,
    speeds,
    dispose(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}

export const japaneseSpringPreset: VisualPresetModule = {
  id: 'japanese-spring',
  label: 'Japanese Spring (Sakura Touge)',
  implemented: true,

  apply(
    scene: THREE.Scene,
    pipeline: RenderPipeline,
    world: WorldVisualManager,
    config: GraphicsConfig,
  ): ActivePresetRuntime {
    pipeline.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    pipeline.renderer.toneMappingExposure = 1.06;

    const fogHex = '#ece8ef';
    scene.background = new THREE.Color(fogHex);
    scene.fog = new THREE.FogExp2(fogHex, 0.0024);

    // 1. Bright airy pastel-vivid Japanese spring sky dome
    const skyTex = createSpringSkyTexture();
    const skyGeo = new THREE.SphereGeometry(760, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    const sunDir = new THREE.Vector3(0.38, 0.42, -0.82).normalize();
    const sunDiscGeo = new THREE.CircleGeometry(22, 32);
    const sunDiscMat = new THREE.MeshBasicMaterial({
      color: '#fff9ed',
      fog: false,
      depthWrite: false,
    });
    const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
    sunDisc.position.copy(sunDir).multiplyScalar(610);
    sunDisc.lookAt(0, 0, 0);
    skyDome.add(sunDisc);

    const envMap = pipeline.generateEnvFromSky(skyDome);
    scene.environment = envMap;

    // 2. Soft spring daylight rig
    const hemiLight = new THREE.HemisphereLight('#c4e0fc', '#a89fa0', 1.15);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff1de', 2.25);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 220;
    const frustum = 48;
    sunLight.shadow.camera.left = -frustum;
    sunLight.shadow.camera.right = frustum;
    sunLight.shadow.camera.top = frustum;
    sunLight.shadow.camera.bottom = -frustum;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    const sunTarget = new THREE.Object3D();
    sunLight.target = sunTarget;
    scene.add(sunLight, sunTarget);

    // 3. Configure touge road shaders (dappled canopy sunlight, lush cedar/moss hills, no ocean)
    world.setFoliageVisible(false); // replaced by instanced overhanging sakura trees below
    world.setOceanVisible(false);
    world.setStructureStyle('#d8d4cf', 0.25, '#928c88', '#fff0e6', '#ffcfb0', 1.4);

    const fogDensity = 0.0024;
    const fogHeightBase = 12.0;
    const fogHeightFalloff = 0.04;

    world.asphalt.setSun(sunDir, '#ffecd4', '#bdd8f5', '#928d88');
    world.asphalt.setFog(fogHex, fogDensity, fogHeightBase, fogHeightFalloff);
    world.asphalt.setWetness(0.0);
    world.asphalt.setNightNeon(false);
    world.asphalt.setDapple(0.88, 0);
    world.asphalt.setMarkings('#eef0f2', '#e0a938', 0.94);

    world.terrain.setSun(sunDir, '#ffeed9', '#bdd8f5', '#87947a');
    world.terrain.setFog(fogHex, fogDensity, fogHeightBase, fogHeightFalloff);
    world.terrain.setPalette('#4b7a48', '#839162', '#7e7975', '#a9a098');

    // 4. Instanced overhanging cherry-blossom trees, fallen petal banks, stone lanterns & vermilion markers
    const decorRoot = new THREE.Group();
    decorRoot.name = 'preset-japanese-spring-decor';
    scene.add(decorRoot);

    const sakuraCanopyGeo = createSakuraCanopyGeometry();
    const sakuraTrunkGeo = createOverhangingTrunkGeometry();
    const petalBankGeo = new THREE.CircleGeometry(1.0, 12);
    petalBankGeo.rotateX(-Math.PI / 2);
    const lanternBaseGeo = new THREE.BoxGeometry(0.55, 1.3, 0.55);
    const lanternCapGeo = new THREE.ConeGeometry(0.52, 0.42, 4);
    const lanternGlowGeo = new THREE.BoxGeometry(0.32, 0.34, 0.32);
    const toriiPostGeo = new THREE.CylinderGeometry(0.24, 0.28, 7.6, 10);
    const toriiBeamGeo = new THREE.BoxGeometry(18.8, 0.48, 0.44);

    const sakuraCanopyMat = createSakuraCanopyMaterial(
      sunDir,
      fogHex,
      fogDensity,
      fogHeightBase,
      fogHeightFalloff,
    );
    const barkMat = new THREE.MeshStandardMaterial({
      color: '#3f2e2b',
      roughness: 0.92,
      metalness: 0.02,
    });
    const petalBankMat = new THREE.MeshStandardMaterial({
      color: '#f7c5d7',
      roughness: 0.88,
      metalness: 0.0,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#9b968e',
      roughness: 0.92,
      metalness: 0.02,
    });
    const lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#fff6e0',
      emissive: '#ffcf86',
      emissiveIntensity: 1.15,
      roughness: 0.4,
    });
    const vermilionMat = new THREE.MeshStandardMaterial({
      color: '#c93a2b',
      roughness: 0.46,
      metalness: 0.08,
    });

    const chunkDecorGroups = new Map<number, THREE.Group>();
    const upWorld = new THREE.Vector3(0, 1, 0);

    function buildSpringChunkDecor(chunk: TrackChunk, curConfig: GraphicsConfig): THREE.Group {
      const grp = new THREE.Group();
      const pts = chunk.points;
      if (pts.length < 2) return grp;

      const bankQuat = new THREE.Quaternion();
      const dummy = new THREE.Object3D();
      const treeMatrices: THREE.Matrix4[] = [];
      const petalBankMatrices: THREE.Matrix4[] = [];
      const density = Math.max(0.35, curConfig.foliageDensity);

      for (let i = 0; i < pts.length; i += 1) {
        const pt = pts[i];
        const pos = new THREE.Vector3(pt.pos.x, pt.pos.y, pt.pos.z);
        const tangent = new THREE.Vector3(pt.tangent.x, pt.tangent.y, pt.tangent.z).normalize();
        const right = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
        const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
        bankQuat.setFromAxisAngle(tangent, pt.bankAngle);
        right.applyQuaternion(bankQuat);
        up.applyQuaternion(bankQuat);

        const basisMat = new THREE.Matrix4().makeBasis(right, up, tangent.clone().negate());
        const basisQuat = new THREE.Quaternion().setFromRotationMatrix(basisMat);
        const halfTotal = pt.roadWidth * 0.5 + pt.shoulderWidth;

        // Instanced overhanging cherry-blossom trees framing both edges of the touge
        if (pt.landmarkHint !== 'tunnel' && pt.landmarkHint !== 'overpass') {
          for (const side of [-1, 1] as const) {
            const seed = chunk.id * 89 + i * 29 + (side === 1 ? 11 : 5);
            const r1 = hash(seed);
            const r2 = hash(seed + 1);
            const r3 = hash(seed + 2);

            if (r1 < 0.42 * density) {
              // Keep trunks seated closely behind the guardrail on the embankment edge
              const distOut = halfTotal + 0.95 + r2 * 0.85;
              const tPos = pos.clone().addScaledVector(right, side * distOut);
              tPos.y -= 0.05;

              const scale = 0.88 + r3 * 0.46;
              // Orient +X of tree geometry inward toward road center so canopies arch over asphalt
              const inwardYaw = side === -1 ? 0 : Math.PI;
              dummy.position.copy(tPos);
              dummy.quaternion.copy(basisQuat);
              dummy.rotateY(inwardYaw + (r2 - 0.5) * 0.35);
              dummy.scale.set(scale, scale * (0.92 + r1 * 0.25), scale);
              dummy.updateMatrix();
              treeMatrices.push(dummy.matrix.clone());
            }

            // Soft organic windblown pink petal drifts hugging the outer shoulder gutter
            if (i % 2 === 0 && r2 > 0.28) {
              const pPos = pos
                .clone()
                .addScaledVector(right, side * (halfTotal - 0.7))
                .addScaledVector(up, 0.025);
              dummy.position.copy(pPos);
              dummy.quaternion.copy(basisQuat);
              dummy.scale.set(0.65 + r3 * 0.45, 1, 2.2 + r1 * 1.4);
              dummy.updateMatrix();
              petalBankMatrices.push(dummy.matrix.clone());
            }
          }

          // Stone Japanese pass lanterns (tōrō) seated directly on flat outer shoulder
          if (i % 8 === 0) {
            for (const side of [-1, 1] as const) {
              const lPos = pos.clone().addScaledVector(right, side * (halfTotal + 0.52));
              const lantern = new THREE.Group();
              lantern.position.copy(lPos);
              lantern.quaternion.copy(basisQuat);

              const base = new THREE.Mesh(lanternBaseGeo, stoneMat);
              base.position.y = 0.65;
              base.castShadow = true;
              lantern.add(base);

              const glow = new THREE.Mesh(lanternGlowGeo, lanternGlowMat);
              glow.position.y = 1.44;
              lantern.add(glow);

              const cap = new THREE.Mesh(lanternCapGeo, stoneMat);
              cap.position.y = 1.82;
              cap.rotation.y = Math.PI * 0.25;
              cap.castShadow = true;
              lantern.add(cap);

              grp.add(lantern);
            }
          }
        }

        // Occasional vermilion torii-style mountain pass portal at chunk midpoint
        if (
          Math.abs(chunk.id) % 3 === 1 &&
          i === Math.floor(pts.length * 0.5) &&
          pt.landmarkHint !== 'tunnel'
        ) {
          const gate = new THREE.Group();
          gate.position.copy(pos);
          gate.quaternion.copy(basisQuat);

          for (const side of [-1, 1] as const) {
            const p = new THREE.Mesh(toriiPostGeo, vermilionMat);
            p.position.set(side * (halfTotal + 0.7), 3.6, 0);
            p.castShadow = true;
            gate.add(p);
          }

          const lowerBeam = new THREE.Mesh(toriiBeamGeo, vermilionMat);
          lowerBeam.position.set(0, 6.2, 0);
          lowerBeam.scale.set(0.95, 0.75, 0.85);
          gate.add(lowerBeam);

          const upperBeam = new THREE.Mesh(toriiBeamGeo, vermilionMat);
          upperBeam.position.set(0, 7.3, 0);
          upperBeam.scale.set(1.06, 1.1, 1.1);
          upperBeam.castShadow = true;
          gate.add(upperBeam);

          grp.add(gate);
        }
      }

      if (treeMatrices.length > 0) {
        const canopyInst = new THREE.InstancedMesh(
          sakuraCanopyGeo,
          sakuraCanopyMat,
          treeMatrices.length,
        );
        const trunkInst = new THREE.InstancedMesh(sakuraTrunkGeo, barkMat, treeMatrices.length);
        for (let i = 0; i < treeMatrices.length; i += 1) {
          canopyInst.setMatrixAt(i, treeMatrices[i]);
          trunkInst.setMatrixAt(i, treeMatrices[i]);
        }
        canopyInst.instanceMatrix.needsUpdate = true;
        trunkInst.instanceMatrix.needsUpdate = true;
        canopyInst.castShadow = false;
        trunkInst.castShadow = true;
        grp.add(canopyInst, trunkInst);
      }

      if (petalBankMatrices.length > 0) {
        const bankInst = new THREE.InstancedMesh(
          petalBankGeo,
          petalBankMat,
          petalBankMatrices.length,
        );
        for (let i = 0; i < petalBankMatrices.length; i += 1) {
          bankInst.setMatrixAt(i, petalBankMatrices[i]);
        }
        bankInst.instanceMatrix.needsUpdate = true;
        grp.add(bankInst);
      }

      return grp;
    }

    function syncDecorChunks(chunks: TrackChunk[], curConfig: GraphicsConfig): void {
      const activeIds = new Set(chunks.map((c) => c.id));
      for (const [id, grp] of chunkDecorGroups.entries()) {
        if (!activeIds.has(id)) {
          decorRoot.remove(grp);
          chunkDecorGroups.delete(id);
        }
      }
      for (const chunk of chunks) {
        if (!chunkDecorGroups.has(chunk.id)) {
          const grp = buildSpringChunkDecor(chunk, curConfig);
          chunkDecorGroups.set(chunk.id, grp);
          decorRoot.add(grp);
        }
      }
    }

    syncDecorChunks(world.getChunks(), config);

    // 5. Continuous falling sakura petals swirling with vehicle slipstream
    const petalTex = createSakuraPetalTexture();
    const petals = createFallingPetalsSystem(320, petalTex);
    petals.points.visible = config.enableSoftParticles;
    scene.add(petals.points);

    let lastTime = 0;
    let smoothTunnelFade = 0;

    return {
      id: 'japanese-spring',
      envMap,
      onChunksChanged(chunks: TrackChunk[], curConfig: GraphicsConfig): void {
        syncDecorChunks(chunks, curConfig);
      },
      update(
        playerPos: THREE.Vector3,
        camera: THREE.PerspectiveCamera,
        elapsedTime: number,
        curConfig: GraphicsConfig,
        telemetry?: Telemetry,
      ): void {
        const dt = Math.min(0.05, Math.max(0, elapsedTime - lastTime));
        lastTime = elapsedTime;

        skyDome.position.set(playerPos.x, 0, playerPos.z);
        sunTarget.position.set(playerPos.x, playerPos.y, playerPos.z - 12);
        sunLight.position.set(
          playerPos.x + sunDir.x * 65,
          playerPos.y + sunDir.y * 65,
          playerPos.z + sunDir.z * 65,
        );

        sakuraCanopyMat.uniforms.uTime.value = elapsedTime;
        world.asphalt.setDapple(0.88, elapsedTime);
        world.setTime(elapsedTime);

        // Animate continuous falling sakura petals swirling outward/backward with vehicle slipstream
        petals.points.visible = curConfig.enableSoftParticles;
        if (curConfig.enableSoftParticles) {
          const speedNorm = telemetry ? telemetry.normalizedSpeed : 0.4;
          const latG = telemetry ? telemetry.gForce.lateral : 0;

          petals.points.position.set(playerPos.x, playerPos.y, playerPos.z);
          const pAttr = petals.points.geometry.getAttribute('position') as THREE.BufferAttribute;
          const arr = petals.positions;

          for (let i = 0; i < petals.speeds.length; i += 1) {
            const idx = i * 3;
            const ph = petals.phases[i];
            const px = arr[idx];
            const py = arr[idx + 1];

            // Slipstream vortex push outward from centerline when close to the vehicle
            const distFromLane = Math.abs(px);
            const slipFactor = distFromLane < 4.5 && py < 3.5 ? speedNorm * 6.5 : 0.0;
            const pushSign = px >= 0 ? 1 : -1;

            arr[idx] += (Math.sin(elapsedTime * 1.3 + ph) * 1.35 + pushSign * slipFactor - latG * 0.6) * dt;
            arr[idx + 1] -= petals.speeds[i] * dt;
            arr[idx + 2] += (1.2 + speedNorm * 14.0 + Math.cos(elapsedTime * 0.9 + ph) * 0.6) * dt;

            if (arr[idx + 1] < -0.5 || arr[idx + 2] > 28) {
              arr[idx] = (Math.random() - 0.5) * 62;
              arr[idx + 1] = 8.5 + Math.random() * 6.5;
              arr[idx + 2] = -38 + Math.random() * 24;
            }
          }
          pAttr.needsUpdate = true;
        }

        const inTunnel = world.getTunnelOcclusion(camera.position);
        smoothTunnelFade = THREE.MathUtils.lerp(smoothTunnelFade, inTunnel, 1 - Math.exp(-8 * dt));
        const sunVis = 1.0 - smoothTunnelFade;

        pipeline.setSunAtmosphere(
          sunDir,
          camera,
          0.0,
          curConfig.enableGodRays ? 0.68 * sunVis : 0.0,
          '#ffe6e8',
          elapsedTime,
        );
      },
      dispose(): void {
        scene.remove(skyDome, hemiLight, sunLight, sunTarget, decorRoot, petals.points);

        skyGeo.dispose();
        skyMat.dispose();
        skyTex.dispose();
        sunDiscGeo.dispose();
        sunDiscMat.dispose();

        petals.dispose();
        petalTex.dispose();

        sakuraCanopyGeo.dispose();
        sakuraTrunkGeo.dispose();
        petalBankGeo.dispose();
        lanternBaseGeo.dispose();
        lanternCapGeo.dispose();
        lanternGlowGeo.dispose();
        toriiPostGeo.dispose();
        toriiBeamGeo.dispose();

        sakuraCanopyMat.dispose();
        barkMat.dispose();
        petalBankMat.dispose();
        stoneMat.dispose();
        lanternGlowMat.dispose();
        vermilionMat.dispose();

        chunkDecorGroups.clear();

        if (scene.environment === envMap) {
          scene.environment = null;
        }
      },
    };
  },
};
