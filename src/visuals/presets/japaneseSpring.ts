// Preset 3: 'japanese-spring' (Upgraded Authentic Touge)
// Inspiration: Winding Japanese mountain pass (touge) in peak sakura season.
// Uses real CC0 Poly Haven HDRI ('horn-koppe_spring'), 'bark_brown_02' bark,
// 'concrete_moss' retaining walls, realistic alpha-cutout cherry blossom
// branch cards (NO sphere blobs!), mixed Japanese cedar/pine forest,
// reflector delineators, stone lanterns, vermilion torii gates, dappled
// canopy sunlight, and fluttering sakura petals swirling with slipstream.

import * as THREE from 'three';
import type { RenderPipeline } from '../pipeline';
import type { GraphicsConfig, Telemetry, TrackChunk } from '../types';
import type { WorldVisualManager } from '../world';
import { loadPBRTextureSet, loadPresetHDRI } from '../world/assetLibrary';
import { createPresetPropScatter } from '../world/propScatter';
import { sampleContinuousTerrainY, sampleGlobalHintWeights } from '../world/terrainField';
import type { ActivePresetRuntime, VisualPresetModule } from './types';

function createJapaneseSpeedSignTexture(limit = '40'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d92626';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.39, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#152a6b';
  ctx.font = 'bold 112px -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(limit, size / 2, size / 2 + 6);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCurveWarningSignTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f5bf1a';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#1e1c1a';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, size - 20, size - 20);
  // Crisp S-curve black arrow silhouette
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 24;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.35, size * 0.8);
  ctx.bezierCurveTo(size * 0.35, size * 0.55, size * 0.65, size * 0.52, size * 0.65, size * 0.25);
  ctx.stroke();
  ctx.fillStyle = '#181818';
  ctx.beginPath();
  ctx.moveTo(size * 0.65, size * 0.14);
  ctx.lineTo(size * 0.82, size * 0.36);
  ctx.lineTo(size * 0.48, size * 0.36);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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
  grad.addColorStop(0.0, '#448cd6');
  grad.addColorStop(0.28, '#81bdf0');
  grad.addColorStop(0.43, '#cde0f2');
  grad.addColorStop(0.485, '#eee5ec');
  grad.addColorStop(0.52, '#f9e6e4');
  grad.addColorStop(0.58, '#d4ddd7');
  grad.addColorStop(1.0, '#819779');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** High-resolution alpha-cutout sakura cherry-blossom branch spray texture (no blob spheres!). */
function createSakuraBranchCardTexture(size = 512): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  let s = 20261;
  const rand = (): number => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Delicate dark branching twigs radiating from lower edge
  const drawTwig = (x: number, y: number, ang: number, len: number, width: number, depth: number): void => {
    const ex = x + Math.cos(ang) * len;
    const ey = y + Math.sin(ang) * len;
    ctx.strokeStyle = '#3b2626';
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    if (depth > 0) {
      drawTwig(ex, ey, ang - 0.35 - rand() * 0.25, len * (0.62 + rand() * 0.16), width * 0.68, depth - 1);
      drawTwig(ex, ey, ang + 0.35 + rand() * 0.25, len * (0.62 + rand() * 0.16), width * 0.68, depth - 1);
    }

    // Lush clusters of 5-petal cherry blossoms around mid and outer twigs
    if (depth <= 2) {
      const clusters = depth === 0 ? 11 : 6;
      for (let c = 0; c < clusters; c += 1) {
        const bx = ex + (rand() - 0.5) * (depth === 0 ? 68 : 48);
        const by = ey + (rand() - 0.5) * (depth === 0 ? 52 : 38);
        const r = 10 + rand() * 14;
        const bright = rand();
        const cr = Math.floor(244 + bright * 11);
        const cg = Math.floor(178 + bright * 54);
        const cb = Math.floor(198 + bright * 46);
        const alpha = 0.85 + rand() * 0.14;

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(rand() * Math.PI * 2);
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
        for (let p = 0; p < 5; p += 1) {
          ctx.rotate((Math.PI * 2) / 5);
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.55, r * 0.38, r * 0.58, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // Subtle darker pink stamen center
        ctx.fillStyle = `rgba(218, 96, 134, ${alpha * 0.8})`;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  };

  drawTwig(size * 0.25, size * 0.94, -Math.PI * 0.36, 128, 12, 3);
  drawTwig(size * 0.62, size * 0.95, -Math.PI * 0.58, 135, 11, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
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

/** Realistic alpha-cutout crossed cherry-blossom branch canopy card geometry. */
function createSakuraBranchCanopyGeometry(): THREE.BufferGeometry {
  const cards: Array<{ x: number; y: number; z: number; w: number; h: number; rx: number; ry: number; rz: number }> = [
    { x: 1.8, y: 5.0, z: 0.0, w: 6.2, h: 4.8, rx: 0.35, ry: 0.0, rz: -0.22 },
    { x: 2.3, y: 5.4, z: 0.3, w: 6.0, h: 4.5, rx: -0.28, ry: 1.05, rz: -0.15 },
    { x: 2.0, y: 5.3, z: -0.4, w: 5.8, h: 4.4, rx: 0.22, ry: 2.15, rz: 0.14 },
    { x: 3.6, y: 4.9, z: 0.8, w: 4.6, h: 3.6, rx: 0.52, ry: 0.6, rz: -0.3 },
    { x: 3.2, y: 5.0, z: -1.1, w: 4.5, h: 3.5, rx: -0.48, ry: 1.7, rz: 0.25 },
    { x: 0.4, y: 4.8, z: 0.4, w: 4.2, h: 3.6, rx: 0.2, ry: -0.5, rz: 0.1 },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const heights: number[] = [];
  const indices: number[] = [];
  let offset = 0;

  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();

  for (const c of cards) {
    const plane = new THREE.PlaneGeometry(c.w, c.h, 1, 1);
    e.set(c.rx, c.ry, c.rz, 'YXZ');
    q.setFromEuler(e);
    mat.compose(new THREE.Vector3(c.x, c.y, c.z), q, new THREE.Vector3(1, 1, 1));

    const pAttr = plane.getAttribute('position');
    const uAttr = plane.getAttribute('uv');
    const idx = plane.getIndex()!;

    for (let i = 0; i < pAttr.count; i += 1) {
      v.fromBufferAttribute(pAttr, i).applyMatrix4(mat);
      positions.push(v.x, v.y, v.z);
      normals.push(0.0, 0.88, 0.2);
      uvs.push(uAttr.getX(i), uAttr.getY(i));
      heights.push(THREE.MathUtils.clamp((v.y - 3.0) / 4.8, 0, 1));
    }
    for (let i = 0; i < idx.count; i += 1) {
      indices.push(offset + idx.getX(i));
    }
    offset += pAttr.count;
    plane.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aHeightNorm', new THREE.Float32BufferAttribute(heights, 1));
  geo.setIndex(indices);
  return geo;
}

function createOverhangingTrunkGeometry(): THREE.BufferGeometry {
  // Multi-branch gnarled trunk rooted deeply (-2.2m) and tucked smoothly inside the blossom canopy
  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -2.2, 0),
    new THREE.Vector3(0.05, 0.0, 0.04),
    new THREE.Vector3(0.32, 1.8, 0.08),
    new THREE.Vector3(1.15, 3.6, -0.04),
    new THREE.Vector3(2.15, 4.75, 0.02),
  ]);
  const mainGeo = new THREE.TubeGeometry(mainCurve, 12, 0.28, 9, false);

  const forkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.38, 2.0, 0.04),
    new THREE.Vector3(0.85, 3.2, 0.62),
    new THREE.Vector3(1.65, 4.3, 0.95),
  ]);
  const forkGeo = new THREE.TubeGeometry(forkCurve, 8, 0.15, 7, false);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let offset = 0;

  for (const g of [mainGeo, forkGeo]) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const idx = g.getIndex()!;
    for (let i = 0; i < p.count; i += 1) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      uvs.push(u.getX(i), u.getY(i));
    }
    for (let i = 0; i < idx.count; i += 1) {
      indices.push(offset + idx.getX(i));
    }
    offset += p.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

function createSakuraCanopyMaterial(
  branchTex: THREE.Texture,
  sunDir: THREE.Vector3,
  fogHex: string,
  fogDensity: number,
  fogHeightBase: number,
  fogHeightFalloff: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: branchTex },
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uSunColor: { value: new THREE.Color('#fff1e0') },
      uHemiSky: { value: new THREE.Color('#c2dcf6') },
      uFogColor: { value: new THREE.Color(fogHex) },
      uFogDensity: { value: fogDensity },
      uFogHeightBase: { value: fogHeightBase },
      uFogHeightFalloff: { value: fogHeightFalloff },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aHeightNorm;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vHeightNorm;

      void main() {
        vUv = uv;
        vHeightNorm = aHeightNorm;
        vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          instOrigin = instanceMatrix * instOrigin;
        #endif

        float phase = instOrigin.x * 0.19 + instOrigin.z * 0.14;
        float sway = (0.2 + 0.8 * aHeightNorm) * 0.24;
        vec3 localPos = position;
        localPos.x += sin(uTime * 1.25 + phase) * sway;
        localPos.y += cos(uTime * 1.65 + phase * 1.2) * sway * 0.22;
        localPos.z += cos(uTime * 1.05 + phase) * sway * 0.45;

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
      uniform sampler2D uMap;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogHeightBase;
      uniform float uFogHeightFalloff;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vHeightNorm;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.36) discard;

        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        float wrap = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
        vec3 hemi = mix(vec3(0.45, 0.36, 0.4), uHemiSky * 0.65, N.y * 0.5 + 0.5);
        float backLight = pow(clamp(dot(V, -L), 0.0, 1.0), 2.3);
        vec3 sss = vec3(1.0, 0.78, 0.86) * uSunColor * (backLight * 0.68 + wrap * 0.12) * (0.4 + 0.6 * vHeightNorm);

        vec3 lit = tex.rgb * (hemi + uSunColor * wrap * 0.92) + sss * 0.42;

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
    size: 0.46,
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
    pipeline.renderer.toneMappingExposure = 1.04;

    const fogHex = '#e8e5ec';
    scene.background = new THREE.Color(fogHex);
    scene.fog = new THREE.FogExp2(fogHex, 0.0031);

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

    let envMap: THREE.Texture | null = pipeline.generateEnvFromSky(skyDome);
    scene.environment = envMap;
    let disposed = false;
    void loadPresetHDRI('japanese-spring', pipeline.pmremGenerator).then((hdrEnv) => {
      if (disposed || !hdrEnv) return;
      envMap = hdrEnv;
      scene.environment = hdrEnv;
    });

    const hemiLight = new THREE.HemisphereLight('#c4e0fc', '#9c9794', 1.15);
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

    // V5: Tint hillside & distant forest to lush cherry-blossom sakura pink hues for Japanese Spring!
    world.setFoliageVisible(true);
    world.foliage.setSun(sunDir, '#fff1e2', '#cfe2f8');
    world.foliage.setFog(fogHex, 0.0031, 14.0, 0.036);
    world.foliage.setColors('#9e4e6a', '#f7b4ca', '#ffe0eb');

    world.setOceanVisible(false); // High mountain pass — no ocean!
    world.setStructureStyle('#dcdad6', 0.28, '#95918a', '#fff0e6', '#ffcfb0', 1.45);

    const fogDensity = 0.0031;
    const fogHeightBase = 14.0;
    const fogHeightFalloff = 0.036;

    world.asphalt.setSun(sunDir, '#ffecd4', '#bdd8f5', '#928d88');
    world.asphalt.setFog(fogHex, fogDensity, fogHeightBase, fogHeightFalloff);
    world.asphalt.setWetness(0.0);
    world.asphalt.setNightNeon(false);
    world.asphalt.setPlanarReflection(null, null, 0);
    world.asphalt.setDapple(0.92, 0);
    world.asphalt.setMarkings('#f0f2f4', '#e3aa36', 0.96);
    world.asphalt.setDoubleCenterLine(false); // Authentic single dashed Japanese mountain-pass line

    world.terrain.setSun(sunDir, '#ffeed9', '#bdd8f5', '#87947a');
    world.terrain.setFog(fogHex, fogDensity, fogHeightBase, fogHeightFalloff);
    world.terrain.setPalette('#88a878', '#b8afa4', 0.62);

    const decorRoot = new THREE.Group();
    decorRoot.name = 'preset-japanese-spring-decor';
    scene.add(decorRoot);

    const branchTex = createSakuraBranchCardTexture(512);
    const sakuraCanopyGeo = createSakuraBranchCanopyGeometry();
    const sakuraTrunkGeo = createOverhangingTrunkGeometry();
    const sakuraCanopyMat = createSakuraCanopyMaterial(
      branchTex,
      sunDir,
      fogHex,
      fogDensity,
      fogHeightBase,
      fogHeightFalloff,
    );

    const barkMat = new THREE.MeshStandardMaterial({
      color: '#6e584e',
      roughness: 0.94,
      metalness: 0.02,
    });
    void loadPBRTextureSet('bark_brown_02').then((set) => {
      if (disposed || !set) return;
      barkMat.map = set.albedo;
      barkMat.normalMap = set.normal;
      barkMat.roughnessMap = set.roughness;
      barkMat.color.set('#b8a399');
      barkMat.needsUpdate = true;
    });

    const mossyWallMat = new THREE.MeshStandardMaterial({
      color: '#9b9c8e',
      roughness: 0.92,
      metalness: 0.02,
    });
    void loadPBRTextureSet('concrete_moss').then((set) => {
      if (disposed || !set) return;
      mossyWallMat.map = set.albedo;
      mossyWallMat.normalMap = set.normal;
      mossyWallMat.roughnessMap = set.roughness;
      mossyWallMat.needsUpdate = true;
    });
    // Place real CC0 Poly Haven glTF shrub_02 & wooden_lantern_01 props
    const propScatter = createPresetPropScatter(scene, 'japanese-spring', world.getChunks());

    // Authentic Japanese roadside textures & materials (signs, utility poles, wires, gutters)
    const speedSignTex = createJapaneseSpeedSignTexture('40');
    const curveSignTex = createCurveWarningSignTexture();
    const speedSignMat = new THREE.MeshStandardMaterial({ map: speedSignTex, roughness: 0.4, metalness: 0.1 });
    const curveSignMat = new THREE.MeshStandardMaterial({ map: curveSignTex, roughness: 0.4, metalness: 0.1 });
    const poleSteelMat = new THREE.MeshStandardMaterial({ color: '#707478', roughness: 0.72, metalness: 0.25 });
    const wireMat = new THREE.LineBasicMaterial({ color: '#26282a', transparent: true, opacity: 0.72 });
    const gutterMat = new THREE.MeshStandardMaterial({ color: '#5d605d', roughness: 0.92 });
    const grateMat = new THREE.MeshStandardMaterial({ color: '#2b2e30', roughness: 0.65, metalness: 0.7 });

    const utilityPoleGeo = new THREE.CylinderGeometry(0.14, 0.22, 9.6, 8);
    const crossArmGeo = new THREE.BoxGeometry(2.1, 0.12, 0.12);
    const signPoleGeo = new THREE.CylinderGeometry(0.045, 0.045, 3.0, 8);
    const speedSignGeo = new THREE.CircleGeometry(0.46, 20);
    const curveSignGeo = new THREE.PlaneGeometry(0.72, 0.72);
    const gutterGeo = new THREE.BoxGeometry(0.55, 0.08, 10.2);
    const grateGeo = new THREE.BoxGeometry(0.48, 0.09, 0.85);

    // Distant misty layered mountain ridge ring for genuine aerial perspective depth
    const ridgeRingGeo = new THREE.CylinderGeometry(480, 520, 120, 40, 1, true);
    const rPos = ridgeRingGeo.getAttribute('position');
    for (let i = 0; i < rPos.count; i += 1) {
      if (rPos.getY(i) > 0) {
        const ang = Math.atan2(rPos.getZ(i), rPos.getX(i));
        const peak = Math.sin(ang * 5.0) * 32 + Math.cos(ang * 11.0 + 0.8) * 18 + Math.sin(ang * 19.0) * 9;
        rPos.setY(i, 42 + peak);
      }
    }
    ridgeRingGeo.computeVertexNormals();
    const ridgeMat = new THREE.MeshBasicMaterial({
      color: '#cfd6de',
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      fog: false,
    });
    const ridgeRing = new THREE.Mesh(ridgeRingGeo, ridgeMat);
    scene.add(ridgeRing);

    const lanternBaseGeo = new THREE.BoxGeometry(0.5, 1.35, 0.5);
    const lanternCapGeo = new THREE.ConeGeometry(0.48, 0.36, 4);
    const lanternGlowGeo = new THREE.BoxGeometry(0.28, 0.32, 0.28);
    const delineatorPostGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.95, 8);
    const delineatorReflGeo = new THREE.BoxGeometry(0.11, 0.14, 0.04);
    const retainingWallGeo = new THREE.BoxGeometry(0.65, 2.6, 10.5);
    const toriiPostGeo = new THREE.CylinderGeometry(0.22, 0.26, 7.6, 10);
    const toriiBeamGeo = new THREE.BoxGeometry(19.2, 0.44, 0.42);
    const petalDriftGeo = new THREE.CircleGeometry(0.95, 10);
    petalDriftGeo.rotateX(-Math.PI / 2);

    const lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#fff6e0',
      emissive: '#ffcf86',
      emissiveIntensity: 1.15,
      roughness: 0.4,
    });
    const vermilionMat = new THREE.MeshStandardMaterial({
      color: '#bd3828',
      roughness: 0.48,
      metalness: 0.08,
    });
    const delineatorMat = new THREE.MeshStandardMaterial({
      color: '#ececec',
      roughness: 0.45,
    });
    const reflectorOrangeMat = new THREE.MeshStandardMaterial({
      color: '#ff9624',
      emissive: '#ff7a00',
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    const petalDriftMat = new THREE.MeshStandardMaterial({
      color: '#f7c4d6',
      roughness: 0.94,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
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
      const petalMatrices: THREE.Matrix4[] = [];
      const density = Math.max(0.4, curConfig.foliageDensity);

      for (let i = 0; i < pts.length; i += 1) {
        const pt = pts[i];
        const weights = sampleGlobalHintWeights(pt.pos.z, pt.landmarkHint);
        if (weights.tunnel > 0.35 || weights.overpass > 0.45) continue;

        const pos = new THREE.Vector3(pt.pos.x, pt.pos.y, pt.pos.z);
        const tangent = new THREE.Vector3(pt.tangent.x, pt.tangent.y, pt.tangent.z).normalize();
        const flatRight = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
        const right = flatRight.clone();
        const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
        bankQuat.setFromAxisAngle(tangent, pt.bankAngle);
        right.applyQuaternion(bankQuat);
        up.applyQuaternion(bankQuat);

        const basisMat = new THREE.Matrix4().makeBasis(right, up, tangent.clone().negate());
        const basisQuat = new THREE.Quaternion().setFromRotationMatrix(basisMat);
        const halfTotal = pt.roadWidth * 0.5 + pt.shoulderWidth;

        // Concrete mossy retaining walls + roadside drainage gutter & grates along cut-slope
        if (weights.coastal_cliff > 0.35 && i % 1 === 0) {
          const wall = new THREE.Mesh(retainingWallGeo, mossyWallMat);
          const wx = pos.x - flatRight.x * (halfTotal + 0.6);
          const wz = pos.z - flatRight.z * (halfTotal + 0.6);
          wall.position.set(wx, pos.y + 1.0, wz);
          wall.quaternion.copy(basisQuat);
          wall.receiveShadow = true;
          grp.add(wall);
        }

        // Roadside drainage gutter channel + storm grate slot
        const gutter = new THREE.Mesh(gutterGeo, gutterMat);
        gutter.position
          .copy(pos)
          .addScaledVector(right, -(halfTotal - 0.12))
          .addScaledVector(up, 0.02);
        gutter.quaternion.copy(basisQuat);
        grp.add(gutter);

        if (i % 4 === 0) {
          const grate = new THREE.Mesh(grateGeo, grateMat);
          grate.position
            .copy(pos)
            .addScaledVector(right, -(halfTotal - 0.12))
            .addScaledVector(up, 0.028);
          grate.quaternion.copy(basisQuat);
          grp.add(grate);
        }

        // Authentic Japanese utility poles with crossarms + sagging catenary power wires
        if (i === 0 || i === Math.floor(pts.length * 0.5)) {
          const px = pos.x + flatRight.x * (halfTotal + 1.25);
          const pz = pos.z + flatRight.z * (halfTotal + 1.25);
          const pole = new THREE.Mesh(utilityPoleGeo, poleSteelMat);
          pole.position.set(px, pos.y + 4.6, pz);
          pole.castShadow = true;
          grp.add(pole);

          const arm = new THREE.Mesh(crossArmGeo, poleSteelMat);
          arm.position.set(px, pos.y + 8.9, pz);
          arm.quaternion.copy(basisQuat);
          grp.add(arm);

          // Span sagging power wire to the next pole in chunk if present
          const nextIdx = i === 0 ? Math.floor(pts.length * 0.5) : pts.length - 1;
          if (nextIdx > i) {
            const np = pts[nextIdx];
            const nTang = new THREE.Vector3(np.tangent.x, np.tangent.y, np.tangent.z).normalize();
            const nRight = new THREE.Vector3().crossVectors(nTang, upWorld).normalize();
            const start = new THREE.Vector3(px, pos.y + 8.85, pz);
            const end = new THREE.Vector3(
              np.pos.x + nRight.x * (np.roadWidth * 0.5 + np.shoulderWidth + 1.25),
              np.pos.y + 8.85,
              np.pos.z + nRight.z * (np.roadWidth * 0.5 + np.shoulderWidth + 1.25),
            );
            const mid = start.clone().lerp(end, 0.5);
            mid.y -= 1.05; // authentic catenary sag
            const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
            const wireGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(10));
            grp.add(new THREE.Line(wireGeo, wireMat));
          }
        }

        // Authentic Japanese road signs (40 km/h speed limit & yellow curve warning diamond)
        if (i === 2) {
          const sx = pos.x - right.x * (halfTotal + 0.5);
          const sz = pos.z - right.z * (halfTotal + 0.5);
          const sPole = new THREE.Mesh(signPoleGeo, poleSteelMat);
          sPole.position.set(sx, pos.y + 1.5, sz);
          grp.add(sPole);
          const disc = new THREE.Mesh(speedSignGeo, speedSignMat);
          disc.position.set(sx, pos.y + 2.85, sz + 0.08);
          disc.quaternion.copy(basisQuat);
          grp.add(disc);
        } else if (i === 6) {
          const cx = pos.x + right.x * (halfTotal + 0.5);
          const cz = pos.z + right.z * (halfTotal + 0.5);
          const cPole = new THREE.Mesh(signPoleGeo, poleSteelMat);
          cPole.position.set(cx, pos.y + 1.5, cz);
          grp.add(cPole);
          const diamond = new THREE.Mesh(curveSignGeo, curveSignMat);
          diamond.position.set(cx, pos.y + 2.85, cz + 0.08);
          diamond.quaternion.copy(basisQuat);
          diamond.rotateZ(Math.PI * 0.25);
          grp.add(diamond);
        }

        // Authentic Japanese roadside reflector delineator posts
        if (i % 2 === 0) {
          for (const side of [-1, 1] as const) {
            const dx = pos.x + right.x * side * (halfTotal + 0.25);
            const dz = pos.z + right.z * side * (halfTotal + 0.25);
            const post = new THREE.Mesh(delineatorPostGeo, delineatorMat);
            post.position.set(dx, pos.y + 0.48, dz);
            grp.add(post);

            const ref = new THREE.Mesh(delineatorReflGeo, reflectorOrangeMat);
            ref.position.set(dx, pos.y + 0.85, dz + 0.05);
            ref.quaternion.copy(basisQuat);
            grp.add(ref);
          }
        }

        for (const side of [-1, 1] as const) {
          const seed = Math.round(-pt.pos.z) * 23 + (side === 1 ? 11 : 5);
          const r1 = hash(seed);
          const r2 = hash(seed + 1);
          const r3 = hash(seed + 2);

          // Overhanging multi-branch sakura trees seated via continuous world terrain height
          if (r1 < 0.58 * density) {
            const dFromEdge = 1.6 + r2 * 2.2;
            const distOut = halfTotal + 0.04 + dFromEdge;
            const tx = pos.x + flatRight.x * side * distOut;
            const tz = pos.z + flatRight.z * side * distOut;
            const ty = sampleContinuousTerrainY(tx, tz, pos.y, dFromEdge, side, pt.landmarkHint) - 0.12;

            const scale = 0.92 + r3 * 0.42;
            const inwardYaw = side === -1 ? 0 : Math.PI;
            dummy.position.set(tx, ty, tz);
            dummy.quaternion.copy(basisQuat);
            dummy.rotateY(inwardYaw + (r2 - 0.5) * 0.35);
            dummy.scale.set(scale, scale * (0.95 + r1 * 0.2), scale);
            dummy.updateMatrix();
            treeMatrices.push(dummy.matrix.clone());
          }

          // V5: Additional pink sakura trees climbing the hillside slope so hillsides blossom authentically
          if (r2 < 0.42 * density) {
            const hDist = 8.0 + r3 * 22.0;
            const hx = pos.x + flatRight.x * side * (halfTotal + 0.04 + hDist);
            const hz = pos.z + flatRight.z * side * (halfTotal + 0.04 + hDist);
            const hy = sampleContinuousTerrainY(hx, hz, pos.y, hDist, side, pt.landmarkHint) - 0.25;
            const hScale = 1.0 + r1 * 0.65;
            dummy.position.set(hx, hy, hz);
            dummy.quaternion.copy(basisQuat);
            dummy.rotateY(r2 * Math.PI * 2);
            dummy.scale.set(hScale, hScale * (0.9 + r3 * 0.3), hScale);
            dummy.updateMatrix();
            treeMatrices.push(dummy.matrix.clone());
          }

          // Subtle soft scattered pink petal drifts hugging shoulder edge
          if (i % 2 === 0 && r2 > 0.32) {
            const pPos = pos
              .clone()
              .addScaledVector(right, side * (halfTotal - 0.72))
              .addScaledVector(up, 0.025);
            dummy.position.copy(pPos);
            dummy.quaternion.copy(basisQuat);
            dummy.scale.set(0.55 + r3 * 0.4, 1, 1.8 + r1 * 1.4);
            dummy.updateMatrix();
            petalMatrices.push(dummy.matrix.clone());
          }
        }

        // Stone pass lanterns (tōrō) seated directly onto outer shoulder berm
        if (i === 4 || i === 8) {
          for (const side of [-1, 1] as const) {
            const lx = pos.x + flatRight.x * side * (halfTotal + 0.55);
            const lz = pos.z + flatRight.z * side * (halfTotal + 0.55);
            const lantern = new THREE.Group();
            lantern.position.set(lx, pos.y - 0.05, lz);
            lantern.quaternion.copy(basisQuat);

            const base = new THREE.Mesh(lanternBaseGeo, mossyWallMat);
            base.position.y = 0.65;
            base.castShadow = true;
            lantern.add(base);

            const glow = new THREE.Mesh(lanternGlowGeo, lanternGlowMat);
            glow.position.y = 1.48;
            lantern.add(glow);

            const cap = new THREE.Mesh(lanternCapGeo, mossyWallMat);
            cap.position.y = 1.84;
            cap.rotation.y = Math.PI * 0.25;
            cap.castShadow = true;
            lantern.add(cap);

            grp.add(lantern);
          }
        }

        // Tasteful vermilion torii portal spanning scenic mountain bend
        if (Math.abs(chunk.id) % 3 === 1 && i === Math.floor(pts.length * 0.5)) {
          const gate = new THREE.Group();
          gate.position.copy(pos);
          gate.quaternion.copy(basisQuat);

          for (const side of [-1, 1] as const) {
            const p = new THREE.Mesh(toriiPostGeo, vermilionMat);
            p.position.set(side * (halfTotal + 0.65), 3.6, 0);
            p.castShadow = true;
            gate.add(p);
          }

          const lowerBeam = new THREE.Mesh(toriiBeamGeo, vermilionMat);
          lowerBeam.position.set(0, 6.2, 0);
          lowerBeam.scale.set(0.95, 0.72, 0.85);
          gate.add(lowerBeam);

          const upperBeam = new THREE.Mesh(toriiBeamGeo, vermilionMat);
          upperBeam.position.set(0, 7.3, 0);
          upperBeam.scale.set(1.06, 1.08, 1.1);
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
        trunkInst.castShadow = true;
        grp.add(canopyInst, trunkInst);
      }

      if (petalMatrices.length > 0) {
        const driftInst = new THREE.InstancedMesh(petalDriftGeo, petalDriftMat, petalMatrices.length);
        for (let i = 0; i < petalMatrices.length; i += 1) {
          driftInst.setMatrixAt(i, petalMatrices[i]);
        }
        driftInst.instanceMatrix.needsUpdate = true;
        grp.add(driftInst);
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
        propScatter.syncChunks(chunks);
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
        ridgeRing.position.set(playerPos.x, playerPos.y - 16, playerPos.z);
        sunTarget.position.set(playerPos.x, playerPos.y, playerPos.z - 12);
        sunLight.position.set(
          playerPos.x + sunDir.x * 65,
          playerPos.y + sunDir.y * 65,
          playerPos.z + sunDir.z * 65,
        );

        sakuraCanopyMat.uniforms.uTime.value = elapsedTime;
        world.asphalt.setDapple(0.92, elapsedTime);
        world.setTime(elapsedTime);

        const inTunnel =
          world.getTunnelOcclusion(playerPos) > 0.5 ||
          world.getTunnelOcclusion(camera.position) > 0.5;
        const showPetals = curConfig.enableSoftParticles && !inTunnel;
        petals.points.visible = showPetals;
        if (showPetals) {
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

        const tunnelCam = world.getTunnelOcclusion(camera.position);
        smoothTunnelFade = THREE.MathUtils.lerp(smoothTunnelFade, tunnelCam, 1 - Math.exp(-8 * dt));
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
        disposed = true;
        propScatter.dispose();
        scene.remove(skyDome, ridgeRing, hemiLight, sunLight, sunTarget, decorRoot, petals.points);

        speedSignTex.dispose();
        curveSignTex.dispose();
        speedSignMat.dispose();
        curveSignMat.dispose();
        poleSteelMat.dispose();
        wireMat.dispose();
        gutterMat.dispose();
        grateMat.dispose();
        utilityPoleGeo.dispose();
        crossArmGeo.dispose();
        signPoleGeo.dispose();
        speedSignGeo.dispose();
        curveSignGeo.dispose();
        gutterGeo.dispose();
        grateGeo.dispose();
        ridgeRingGeo.dispose();
        ridgeMat.dispose();

        skyGeo.dispose();
        skyMat.dispose();
        skyTex.dispose();
        sunDiscGeo.dispose();
        sunDiscMat.dispose();

        petals.dispose();
        petalTex.dispose();
        branchTex.dispose();

        sakuraCanopyGeo.dispose();
        sakuraTrunkGeo.dispose();
        lanternBaseGeo.dispose();
        lanternCapGeo.dispose();
        lanternGlowGeo.dispose();
        delineatorPostGeo.dispose();
        delineatorReflGeo.dispose();
        retainingWallGeo.dispose();
        toriiPostGeo.dispose();
        toriiBeamGeo.dispose();
        petalDriftGeo.dispose();

        sakuraCanopyMat.dispose();
        barkMat.dispose();
        mossyWallMat.dispose();
        lanternGlowMat.dispose();
        vermilionMat.dispose();
        delineatorMat.dispose();
        reflectorOrangeMat.dispose();
        petalDriftMat.dispose();

        chunkDecorGroups.clear();

        if (scene.environment === envMap) {
          scene.environment = null;
        }
      },
    };
  },
};
