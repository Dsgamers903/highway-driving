// Coastal pine/cedar foliage using layered alpha-cutout pine-bough foliage cards
// (no flat solid cones!) + real CC0 Poly Haven 'bark_brown_02' PBR bark + vertex
// wind sway and sun-facing leaf translucency (subsurface scattering).

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadPBRTextureSet } from './assetLibrary';

function createPineBoughCardTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  let s = 3107;
  const rand = (): number => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Central woody stem
  ctx.strokeStyle = '#3b2e22';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.lineTo(size * 0.5, size * 0.14);
  ctx.stroke();

  // Layered evergreen needle sprays radiating upward & outward
  for (let b = 0; b < 110; b += 1) {
    const t = b / 110;
    const cy = size * (0.92 - t * 0.78);
    const maxSpread = size * (0.44 * (1 - t * 0.78) + 0.06);
    const side = rand() > 0.5 ? 1 : -1;
    const len = maxSpread * (0.45 + rand() * 0.6);
    const ang = -Math.PI * 0.5 + side * (0.35 + rand() * 0.85);
    const ex = size * 0.5 + Math.cos(ang) * len;
    const ey = cy + Math.sin(ang) * len * 0.65;

    const shade = Math.floor(62 + rand() * 48 + t * 38);
    ctx.strokeStyle = `rgb(${Math.floor(shade * 0.62)}, ${shade}, ${Math.floor(shade * 0.48)})`;
    ctx.lineWidth = 4.5 + rand() * 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(size * 0.5 + (rand() - 0.5) * 14, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }

  // Fine tip needles for natural feathery silhouette
  for (let n = 0; n < 240; n += 1) {
    const t = rand();
    const cy = size * (0.88 - t * 0.74);
    const spread = size * (0.42 * (1 - t * 0.75) + 0.05);
    const x = size * 0.5 + (rand() - 0.5) * 2 * spread;
    const r = 3 + rand() * 5;
    const g = Math.floor(85 + rand() * 65 + t * 30);
    ctx.fillStyle = `rgb(${Math.floor(g * 0.65)}, ${g}, ${Math.floor(g * 0.46)})`;
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  return tex;
}

function createCrossedBoughTreeGeometry(): THREE.BufferGeometry {
  // Build crossed radial alpha-card foliage tiers (16 angled bough cards across 4 tiers for fuller crowns)
  const cards: Array<{ y: number; w: number; h: number; yaw: number; tilt: number }> = [];
  const tiers = [
    { y: 2.5, w: 5.0, h: 3.1, count: 4, tilt: 0.5 },
    { y: 4.0, w: 4.3, h: 2.9, count: 4, tilt: 0.44 },
    { y: 5.4, w: 3.4, h: 2.6, count: 4, tilt: 0.38 },
    { y: 6.7, w: 2.4, h: 2.1, count: 4, tilt: 0.3 },
  ];

  for (let ti = 0; ti < tiers.length; ti += 1) {
    const tier = tiers[ti];
    for (let k = 0; k < tier.count; k += 1) {
      cards.push({
        y: tier.y + (k % 2) * 0.25,
        w: tier.w,
        h: tier.h,
        yaw: (k / tier.count) * Math.PI + ti * 0.4,
        tilt: tier.tilt,
      });
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const heights: number[] = [];
  const indices: number[] = [];
  let offset = 0;

  const mat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (const c of cards) {
    const plane = new THREE.PlaneGeometry(c.w, c.h, 1, 1);
    euler.set(c.tilt, c.yaw, 0, 'YXZ');
    quat.setFromEuler(euler);
    mat.compose(new THREE.Vector3(0, c.y, 0), quat, new THREE.Vector3(1, 1, 1));

    const pAttr = plane.getAttribute('position');
    const nAttr = plane.getAttribute('normal');
    const uAttr = plane.getAttribute('uv');
    const idx = plane.getIndex()!;

    for (let i = 0; i < pAttr.count; i += 1) {
      v.fromBufferAttribute(pAttr, i).applyMatrix4(mat);
      positions.push(v.x, v.y, v.z);
      n.fromBufferAttribute(nAttr, i).applyQuaternion(quat).normalize();
      // Bias normal slightly upward for lush ambient crown shading
      n.y = Math.max(0.35, Math.abs(n.y) + 0.35);
      n.normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(uAttr.getX(i), uAttr.getY(i));
      heights.push(THREE.MathUtils.clamp((v.y - 1.2) / 6.5, 0, 1));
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

function createCrossedShrubGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const heights: number[] = [];
  const indices: number[] = [];
  let offset = 0;

  for (let k = 0; k < 3; k += 1) {
    const plane = new THREE.PlaneGeometry(2.1, 1.35, 1, 1);
    const yaw = (k / 3) * Math.PI;
    const m = new THREE.Matrix4()
      .makeRotationY(yaw)
      .premultiply(new THREE.Matrix4().makeTranslation(0, 0.58, 0));
    const pAttr = plane.getAttribute('position');
    const uAttr = plane.getAttribute('uv');
    const idx = plane.getIndex()!;

    for (let i = 0; i < pAttr.count; i += 1) {
      const v = new THREE.Vector3().fromBufferAttribute(pAttr, i).applyMatrix4(m);
      positions.push(v.x, v.y, v.z);
      normals.push(0, 1, 0);
      uvs.push(uAttr.getX(i), uAttr.getY(i));
      heights.push(THREE.MathUtils.clamp(v.y / 1.3, 0, 1));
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

export interface FoliageController {
  readonly canopyMaterial: THREE.ShaderMaterial;
  readonly trunkMaterial: THREE.MeshStandardMaterial;
  readonly lodMaterial: THREE.ShaderMaterial;
  readonly treeCanopyGeo: THREE.BufferGeometry;
  readonly treeTrunkGeo: THREE.BufferGeometry;
  readonly treeLodGeo: THREE.BufferGeometry;
  readonly shrubGeo: THREE.BufferGeometry;
  readonly lodSwapDistance: number;
  isLodReady(): boolean;
  setTime(elapsedTime: number): void;
  setSun(dir: THREE.Vector3, colorHex: string, hemiSkyHex: string): void;
  setFog(colorHex: string, density: number, heightBase: number, heightFalloff: number): void;
  setColors(baseHex: string, tipHex: string, sssHex: string): void;
  dispose(): void;
}

export function createFoliageController(): FoliageController {
  const boughTex = createPineBoughCardTexture(256);

  const uniforms = {
    uMap: { value: boughTex },
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.42, 0.34, -0.84).normalize() },
    uSunColor: { value: new THREE.Color('#ffe5b4') },
    uHemiSky: { value: new THREE.Color('#9ec9f2') },
    uBaseColor: { value: new THREE.Color('#4d6b43') },
    uTipColor: { value: new THREE.Color('#9ab868') },
    uSssColor: { value: new THREE.Color('#b6d663') },
    uFogColor: { value: new THREE.Color('#dce9f2') },
    uFogDensity: { value: 0.0022 },
    uFogHeightBase: { value: 8.0 },
    uFogHeightFalloff: { value: 0.045 },
  };

  const canopyMaterial = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aHeightNorm;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vHeightNorm;
      uniform float uTime;

      void main() {
        vUv = uv;
        vHeightNorm = aHeightNorm;

        vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          instOrigin = instanceMatrix * instOrigin;
        #endif

        float phase = instOrigin.x * 0.17 + instOrigin.z * 0.13;
        float swayAmp = aHeightNorm * aHeightNorm * 0.24;
        vec3 localPos = position;
        localPos.x += sin(uTime * 1.45 + phase) * swayAmp;
        localPos.z += cos(uTime * 1.18 + phase * 1.3) * swayAmp * 0.65;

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
      uniform vec3 uBaseColor;
      uniform vec3 uTipColor;
      uniform vec3 uSssColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogHeightBase;
      uniform float uFogHeightFalloff;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vHeightNorm;

      void main() {
        vec4 card = texture2D(uMap, vUv);
        if (card.a < 0.42) discard;

        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        vec3 tint = mix(uBaseColor, uTipColor, smoothstep(0.1, 0.9, vHeightNorm));
        // When using a warm/sakura tint (e.g. Japanese Spring), derive card brightness from luminance
        // so green needle channels do not cancel pink blossoms into olive-brown (V5).
        float luma = dot(card.rgb, vec3(0.299, 0.587, 0.114));
        float isBlossom = smoothstep(0.05, 0.18, uTipColor.r - uTipColor.g);
        vec3 cardBase = mix(card.rgb, vec3(min(1.0, luma * 1.38)), isBlossom);
        // Balanced albedo multiplier prevents overly bright flat lime pines (V8)
        vec3 albedo = cardBase * tint * mix(1.18, 1.32, isBlossom);

        float NdotL = clamp((dot(N, L) + 0.34) / 1.34, 0.0, 1.0);
        vec3 hemi = mix(vec3(0.12, 0.16, 0.11), uHemiSky * 0.54, N.y * 0.5 + 0.5);

        float backLight = pow(clamp(dot(V, -L), 0.0, 1.0), 2.8);
        vec3 translucency = uSssColor * uSunColor * backLight * (0.4 + 0.6 * vHeightNorm) * 0.42;

        vec3 lit = albedo * (hemi + uSunColor * NdotL * 0.92) + translucency;

        float dist = length(cameraPosition - vWorldPos);
        float heightFactor = exp(-max(0.0, vWorldPos.y - uFogHeightBase) * uFogHeightFalloff);
        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45) * (0.65 + heightFactor * 0.7));
        fogAmt = clamp(fogAmt, 0.0, 1.0);

        gl_FragColor = vec4(mix(lit, uFogColor, fogAmt), 1.0);
      }
    `,
  });

  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: '#8e7562',
    roughness: 0.94,
    metalness: 0.0,
  });

  let disposed = false;
  void loadPBRTextureSet('bark_brown_02').then((set) => {
    if (disposed || !set) return;
    trunkMaterial.map = set.albedo;
    trunkMaterial.normalMap = set.normal;
    trunkMaterial.roughnessMap = set.roughness;
    trunkMaterial.color.set('#d2bfb0');
    trunkMaterial.needsUpdate = true;
  });

  const treeCanopyGeo = createCrossedBoughTreeGeometry();
  const treeTrunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.4, 8);
  treeTrunkGeo.translate(0, 2.0, 0);
  const shrubGeo = createCrossedShrubGeometry();

  // Far-distance LOD geometry hydrated from Blender-exported pine_lod.glb (188 tris)
  // Shares exact preset tint & exponential height fog uniforms so distant trees blend into mist (V8).
  const treeLodGeo = new THREE.ConeGeometry(2.1, 7.2, 7, 1);
  treeLodGeo.translate(0, 3.4, 0);
  const lodIsBark = new Float32Array(treeLodGeo.getAttribute('position').count);
  treeLodGeo.setAttribute('aIsBark', new THREE.BufferAttribute(lodIsBark, 1));
  treeLodGeo.userData.shared = true;

  const lodMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aIsBark;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vIsBark;
      varying float vHeightNorm;

      void main() {
        vIsBark = aIsBark;
        vHeightNorm = clamp(position.y / 7.5, 0.0, 1.0);
        vec4 mvPos = vec4(position, 1.0);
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
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogHeightBase;
      uniform float uFogHeightFalloff;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vIsBark;
      varying float vHeightNorm;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 foliageCol = mix(uBaseColor, uTipColor, smoothstep(0.15, 0.9, vHeightNorm)) * 0.72;
        vec3 barkCol = vec3(0.28, 0.21, 0.16);
        vec3 albedo = mix(foliageCol, barkCol, vIsBark);

        float NdotL = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
        vec3 hemi = mix(vec3(0.14, 0.17, 0.13), uHemiSky * 0.52, N.y * 0.5 + 0.5);
        vec3 lit = albedo * (hemi + uSunColor * NdotL * 0.88);

        float dist = length(cameraPosition - vWorldPos);
        float heightFactor = exp(-max(0.0, vWorldPos.y - uFogHeightBase) * uFogHeightFalloff);
        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45) * (0.65 + heightFactor * 0.7));
        fogAmt = clamp(fogAmt, 0.0, 1.0);

        gl_FragColor = vec4(mix(lit, uFogColor, fogAmt), 1.0);
      }
    `,
  });

  let lodLoaded = false;
  new GLTFLoader().load(
    '/assets/models/pine_lod.glb',
    (gltf) => {
      if (disposed) return;
      const positions: number[] = [];
      const normals: number[] = [];
      const isBarkAttr: number[] = [];
      const tmpV = new THREE.Vector3();
      const tmpN = new THREE.Vector3();
      const nMat = new THREE.Matrix3();

      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const g = obj.geometry.clone();
        g.applyMatrix4(obj.matrixWorld);
        const nonIdx = g.index ? g.toNonIndexed() : g;
        const p = nonIdx.getAttribute('position');
        const n = nonIdx.getAttribute('normal');
        const isBark =
          obj.name.includes('trunk') ||
          (obj.material instanceof THREE.Material && obj.material.name.includes('bark'));
        nMat.getNormalMatrix(obj.matrixWorld);

        for (let i = 0; i < p.count; i += 1) {
          tmpV.fromBufferAttribute(p, i);
          positions.push(tmpV.x, tmpV.y, tmpV.z);
          if (n) {
            tmpN.fromBufferAttribute(n, i).normalize();
            normals.push(tmpN.x, tmpN.y, tmpN.z);
          } else {
            normals.push(0, 1, 0);
          }
          isBarkAttr.push(isBark ? 1.0 : 0.0);
        }
        g.dispose();
        if (nonIdx !== g) nonIdx.dispose();
      });

      if (positions.length > 0) {
        treeLodGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        treeLodGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        treeLodGeo.setAttribute('aIsBark', new THREE.Float32BufferAttribute(isBarkAttr, 1));
        treeLodGeo.setIndex(null);
        treeLodGeo.computeBoundingSphere();
        lodLoaded = true;
      }
    },
    undefined,
    () => {
      // Retain lightweight fallback cone geometry on error
    },
  );

  return {
    canopyMaterial,
    trunkMaterial,
    lodMaterial,
    treeCanopyGeo,
    treeTrunkGeo,
    treeLodGeo,
    shrubGeo,
    lodSwapDistance: 135,
    isLodReady: () => lodLoaded,
    setTime(elapsedTime: number): void {
      uniforms.uTime.value = elapsedTime;
    },
    setSun(dir, colorHex, hemiSkyHex): void {
      uniforms.uSunDir.value.copy(dir).normalize();
      uniforms.uSunColor.value.set(colorHex);
      uniforms.uHemiSky.value.set(hemiSkyHex);
    },
    setFog(colorHex, density, heightBase, heightFalloff): void {
      uniforms.uFogColor.value.set(colorHex);
      uniforms.uFogDensity.value = density;
      uniforms.uFogHeightBase.value = heightBase;
      uniforms.uFogHeightFalloff.value = heightFalloff;
    },
    setColors(baseHex, tipHex, sssHex): void {
      uniforms.uBaseColor.value.set(baseHex);
      uniforms.uTipColor.value.set(tipHex);
      uniforms.uSssColor.value.set(sssHex);
    },
    dispose(): void {
      disposed = true;
      boughTex.dispose();
      canopyMaterial.dispose();
      trunkMaterial.dispose();
      lodMaterial.dispose();
      treeCanopyGeo.dispose();
      treeTrunkGeo.dispose();
      treeLodGeo.dispose();
      shrubGeo.dispose();
    },
  };
}
