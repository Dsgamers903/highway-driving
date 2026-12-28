// Photo-scanned Triplanar terrain, rock & coastal cliff shader.
// Loads real CC0 Poly Haven 'aerial_grass_rock' and 'cliff_side' PBR textures
// (albedo + normal) and projects them in world-space triplanar coordinates so
// steep cliffs, tunnel hills, and embankments have ZERO UV stretching.

import * as THREE from 'three';
import { createPlaceholderTexture, loadPBRTextureSet } from './assetLibrary';

export interface TerrainMaterialController {
  readonly material: THREE.ShaderMaterial;
  setSun(dir: THREE.Vector3, colorHex: string, hemiSkyHex: string, hemiGroundHex: string): void;
  setFog(colorHex: string, density: number, heightBase: number, heightFalloff: number): void;
  setPalette(grassTintHex: string, rockTintHex: string, ambientLift?: number): void;
  dispose(): void;
}

export function createTriplanarTerrainMaterial(): TerrainMaterialController {
  const fallbackGrass = createPlaceholderTexture('#5b7545', true);
  const fallbackRock = createPlaceholderTexture('#7c7368', true);
  const fallbackNormal = createPlaceholderTexture('#8080ff', false);

  const uniforms = {
    uGrassAlbedo: { value: fallbackGrass as THREE.Texture },
    uGrassNormal: { value: fallbackNormal as THREE.Texture },
    uCliffAlbedo: { value: fallbackRock as THREE.Texture },
    uCliffNormal: { value: fallbackNormal as THREE.Texture },
    uSunDir: { value: new THREE.Vector3(0.42, 0.34, -0.84).normalize() },
    uSunColor: { value: new THREE.Color('#ffe5b4') },
    uHemiSky: { value: new THREE.Color('#9ec9f2') },
    uHemiGround: { value: new THREE.Color('#7f8a63') },
    uGrassTint: { value: new THREE.Color('#9fb588') },
    uRockTint: { value: new THREE.Color('#c2b3a0') },
    uAmbientLift: { value: 0.56 },
    uFogColor: { value: new THREE.Color('#dce9f2') },
    uFogDensity: { value: 0.0022 },
    uFogHeightBase: { value: 8.0 },
    uFogHeightFalloff: { value: 0.045 },
  };

  let disposed = false;
  void loadPBRTextureSet('aerial_grass_rock').then((set) => {
    if (disposed || !set) return;
    uniforms.uGrassAlbedo.value = set.albedo;
    uniforms.uGrassNormal.value = set.normal;
  });
  void loadPBRTextureSet('cliff_side').then((set) => {
    if (disposed || !set) return;
    uniforms.uCliffAlbedo.value = set.albedo;
    uniforms.uCliffNormal.value = set.normal;
  });

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uGrassAlbedo;
      uniform sampler2D uGrassNormal;
      uniform sampler2D uCliffAlbedo;
      uniform sampler2D uCliffNormal;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGround;
      uniform vec3 uGrassTint;
      uniform vec3 uRockTint;
      uniform float uAmbientLift;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogHeightBase;
      uniform float uFogHeightFalloff;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      vec3 triplanarSample(sampler2D tex, vec3 wp, vec3 n, float scale) {
        vec3 blend = pow(abs(n), vec3(4.0));
        blend /= max(blend.x + blend.y + blend.z, 0.0001);
        vec3 xP = texture2D(tex, wp.zy * scale).rgb;
        vec3 yP = texture2D(tex, wp.xz * scale).rgb;
        vec3 zP = texture2D(tex, wp.xy * scale).rgb;
        return xP * blend.x + yP * blend.y + zP * blend.z;
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);

        // Two-scale world-space triplanar blending breaks repetition while staying sharp up close
        vec3 grassClose = triplanarSample(uGrassAlbedo, vWorldPos, N, 0.085);
        vec3 grassFar = triplanarSample(uGrassAlbedo, vWorldPos, N, 0.018);
        vec3 grassAlb = mix(grassClose, grassFar, 0.35) * uGrassTint;

        vec3 cliffClose = triplanarSample(uCliffAlbedo, vWorldPos, N, 0.09);
        vec3 cliffFar = triplanarSample(uCliffAlbedo, vWorldPos, N, 0.022);
        vec3 cliffAlb = mix(cliffClose, cliffFar, 0.38) * uRockTint;

        // Subtle triplanar micro-normal relief
        vec3 grassN = triplanarSample(uGrassNormal, vWorldPos, N, 0.085) * 2.0 - 1.0;
        vec3 cliffN = triplanarSample(uCliffNormal, vWorldPos, N, 0.09) * 2.0 - 1.0;

        // Slope-driven blending: flat areas = grass/moss, steep faces = cliff rock
        float slope = clamp(1.0 - abs(N.y), 0.0, 1.0);
        float rockMask = smoothstep(0.24, 0.54, slope + (grassFar.r - 0.45) * 0.22);

        vec3 albedo = mix(grassAlb, cliffAlb, rockMask);
        vec3 detailN = mix(grassN, cliffN, rockMask);
        vec3 perturbedN = normalize(N + detailN * 0.35);

        // Sandy shoreline band near sea level y = 0
        float shore = smoothstep(2.8, 0.0, vWorldPos.y);
        albedo = mix(albedo, vec3(0.46, 0.41, 0.33), shore * 0.52);

        float NdotL = max(dot(perturbedN, L), 0.0);
        float wrapDiff = max((dot(perturbedN, L) + 0.3) / 1.3, 0.0);
        vec3 hemi = mix(uHemiGround, uHemiSky, perturbedN.y * 0.5 + 0.5) * uAmbientLift;
        vec3 lit = albedo * (hemi + uSunColor * mix(wrapDiff, NdotL, 0.68) * 1.15);

        // Exponential distance + valley height fog
        float dist = length(cameraPosition - vWorldPos);
        float heightFactor = exp(-max(0.0, vWorldPos.y - uFogHeightBase) * uFogHeightFalloff);
        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45) * (0.65 + heightFactor * 0.68));
        fogAmt = clamp(fogAmt, 0.0, 1.0);

        gl_FragColor = vec4(mix(lit, uFogColor, fogAmt), 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });

  return {
    material,
    setSun(dir, colorHex, hemiSkyHex, hemiGroundHex): void {
      uniforms.uSunDir.value.copy(dir).normalize();
      uniforms.uSunColor.value.set(colorHex);
      uniforms.uHemiSky.value.set(hemiSkyHex);
      uniforms.uHemiGround.value.set(hemiGroundHex);
    },
    setFog(colorHex, density, heightBase, heightFalloff): void {
      uniforms.uFogColor.value.set(colorHex);
      uniforms.uFogDensity.value = density;
      uniforms.uFogHeightBase.value = heightBase;
      uniforms.uFogHeightFalloff.value = heightFalloff;
    },
    setPalette(grassTintHex, rockTintHex, ambientLift): void {
      uniforms.uGrassTint.value.set(grassTintHex);
      uniforms.uRockTint.value.set(rockTintHex);
      if (typeof ambientLift === 'number') {
        uniforms.uAmbientLift.value = ambientLift;
      }
    },
    dispose(): void {
      disposed = true;
      fallbackGrass.dispose();
      fallbackRock.dispose();
      fallbackNormal.dispose();
      material.dispose();
    },
  };
}
