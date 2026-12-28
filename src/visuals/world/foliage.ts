// Instanced coastal foliage with custom vertex-shader wind sway and
// leaf translucency (subsurface scattering glow when facing low-angle sun).

import * as THREE from 'three';

export interface FoliageController {
  readonly canopyMaterial: THREE.ShaderMaterial;
  readonly trunkMaterial: THREE.MeshStandardMaterial;
  readonly treeCanopyGeo: THREE.BufferGeometry;
  readonly treeTrunkGeo: THREE.BufferGeometry;
  readonly shrubGeo: THREE.BufferGeometry;
  setTime(elapsedTime: number): void;
  setSun(dir: THREE.Vector3, colorHex: string, hemiSkyHex: string): void;
  setFog(colorHex: string, density: number, heightBase: number, heightFalloff: number): void;
  setColors(baseHex: string, tipHex: string, sssHex: string): void;
  dispose(): void;
}

function createLayeredPineCanopyGeometry(): THREE.BufferGeometry {
  // Merge 3 tapered cone tiers manually so each tree is 1 instanced draw call
  const tiers = [
    { r: 2.35, h: 3.4, y: 3.1 },
    { r: 1.8, h: 3.1, y: 4.8 },
    { r: 1.15, h: 2.6, y: 6.4 },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const heights: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  for (const tier of tiers) {
    const cone = new THREE.ConeGeometry(tier.r, tier.h, 8, 1);
    cone.translate(0, tier.y, 0);
    const nonIdx = cone.toNonIndexed();
    const posAttr = nonIdx.getAttribute('position');
    const normAttr = nonIdx.getAttribute('normal');

    for (let i = 0; i < posAttr.count; i += 1) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      positions.push(x, y, z);
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      heights.push(THREE.MathUtils.clamp((y - 1.4) / 6.3, 0, 1));
      indices.push(vertexOffset + i);
    }
    vertexOffset += posAttr.count;
    cone.dispose();
    nonIdx.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aHeightNorm', new THREE.Float32BufferAttribute(heights, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createShrubGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.95, 1);
  geo.scale(1.25, 0.72, 1.15);
  geo.translate(0, 0.45, 0);
  const posAttr = geo.getAttribute('position');
  const heights = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i += 1) {
    heights[i] = THREE.MathUtils.clamp(posAttr.getY(i) / 1.2, 0, 1);
  }
  geo.setAttribute('aHeightNorm', new THREE.BufferAttribute(heights, 1));
  geo.computeVertexNormals();
  return geo;
}

export function createFoliageController(): FoliageController {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.48, -0.75).normalize() },
    uSunColor: { value: new THREE.Color('#ffe5b4') },
    uHemiSky: { value: new THREE.Color('#9ec9f2') },
    uBaseColor: { value: new THREE.Color('#27472a') },
    uTipColor: { value: new THREE.Color('#5f8745') },
    uSssColor: { value: new THREE.Color('#b6d663') },
    uFogColor: { value: new THREE.Color('#dce9f2') },
    uFogDensity: { value: 0.0022 },
    uFogHeightBase: { value: 8.0 },
    uFogHeightFalloff: { value: 0.045 },
  };

  const canopyMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aHeightNorm;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vHeightNorm;
      uniform float uTime;

      void main() {
        vHeightNorm = aHeightNorm;

        // Instance world origin used as wind phase offset so trees sway organically out of phase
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

        // Rich darker interior base fading to sunlit tips
        vec3 albedo = mix(uBaseColor, uTipColor, smoothstep(0.1, 0.9, vHeightNorm));

        // Wrap diffuse lighting so foliage stays soft and lush
        float NdotL = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
        vec3 hemi = mix(vec3(0.16, 0.22, 0.14), uHemiSky * 0.55, N.y * 0.5 + 0.5);

        // Subsurface leaf translucency: glowing warm rim when looking toward sun
        float backLight = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0);
        float sssMask = (0.35 + 0.65 * vHeightNorm) * (0.45 + 0.55 * (1.0 - max(N.y, 0.0)));
        vec3 translucency = uSssColor * uSunColor * backLight * sssMask * 0.95;

        vec3 lit = albedo * (hemi + uSunColor * NdotL * 1.05) + translucency;

        // Height fog
        float dist = length(cameraPosition - vWorldPos);
        float heightFactor = exp(-max(0.0, vWorldPos.y - uFogHeightBase) * uFogHeightFalloff);
        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45) * (0.65 + heightFactor * 0.7));
        fogAmt = clamp(fogAmt, 0.0, 1.0);

        gl_FragColor = vec4(mix(lit, uFogColor, fogAmt), 1.0);
      }
    `,
  });

  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: '#4e3b2d',
    roughness: 0.92,
    metalness: 0.0,
  });

  const treeCanopyGeo = createLayeredPineCanopyGeometry();
  const treeTrunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.8, 7);
  treeTrunkGeo.translate(0, 1.2, 0);
  const shrubGeo = createShrubGeometry();

  return {
    canopyMaterial,
    trunkMaterial,
    treeCanopyGeo,
    treeTrunkGeo,
    shrubGeo,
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
      canopyMaterial.dispose();
      trunkMaterial.dispose();
      treeCanopyGeo.dispose();
      treeTrunkGeo.dispose();
      shrubGeo.dispose();
    },
  };
}
