// Photo-scanned PBR + Parallax Occlusion Mapping (POM) highway asphalt shader.
// Loads real CC0 Poly Haven 'asphalt_02' albedo, normal, and roughness maps
// (with instant neutral fallback while loading asynchronously).
// Uses arc-length UVs so grain, cracks, tire tracks, and markings never stretch.

import * as THREE from 'three';
import { createPlaceholderTexture, loadPBRTextureSet } from './assetLibrary';

export interface AsphaltMaterialController {
  readonly material: THREE.ShaderMaterial;
  setSun(dir: THREE.Vector3, colorHex: string, hemiSkyHex: string, hemiGroundHex: string): void;
  setFog(colorHex: string, density: number, heightBase: number, heightFalloff: number): void;
  setWetness(wetness: number): void;
  setNightNeon(enabled: boolean, cyanHex?: string, magentaHex?: string, sodiumHex?: string): void;
  setPlanarReflection(texture: THREE.Texture | null, matrix: THREE.Matrix4 | null, strength?: number): void;
  setDapple(strength: number, elapsedTime?: number): void;
  setMarkings(whiteHex: string, yellowHex: string, baseDarkScale?: number): void;
  setDoubleCenterLine(enabled: boolean): void;
  dispose(): void;
}

export function createAsphaltPOMMaterial(): AsphaltMaterialController {
  const fallbackAlbedo = createPlaceholderTexture('#565b62', true);
  const fallbackNormal = createPlaceholderTexture('#8080ff', false);
  const fallbackRough = createPlaceholderTexture('#cfcfcf', false);

  const uniforms = {
    uAlbedoMap: { value: fallbackAlbedo as THREE.Texture },
    uNormalMap: { value: fallbackNormal as THREE.Texture },
    uRoughnessMap: { value: fallbackRough as THREE.Texture },
    uSunDir: { value: new THREE.Vector3(0.42, 0.34, -0.84).normalize() },
    uSunColor: { value: new THREE.Color('#ffe7bd') },
    uHemiSky: { value: new THREE.Color('#9ec9f2') },
    uHemiGround: { value: new THREE.Color('#8e8f75') },
    uFogColor: { value: new THREE.Color('#dce9f2') },
    uFogDensity: { value: 0.0022 },
    uFogHeightBase: { value: 8.0 },
    uFogHeightFalloff: { value: 0.045 },
    uWetness: { value: 0.0 },
    uNightNeon: { value: 0.0 },
    uPlanarTex: { value: fallbackAlbedo as THREE.Texture },
    uPlanarMatrix: { value: new THREE.Matrix4() },
    uPlanarStrength: { value: 0.0 },
    uNeonCyan: { value: new THREE.Color('#2de2ff') },
    uNeonMagenta: { value: new THREE.Color('#ff2e97') },
    uNeonSodium: { value: new THREE.Color('#ff9a2e') },
    uDappleStrength: { value: 0.0 },
    uTime: { value: 0.0 },
    uWhiteMarking: { value: new THREE.Color('#e2e5e8') },
    uYellowMarking: { value: new THREE.Color('#d99e28') },
    uBaseDarkScale: { value: 1.0 },
    uDoubleCenter: { value: 1.0 },
    uShoulderRatio: { value: 0.13 },
    uPomScale: { value: 0.014 },
  };

  let disposed = false;
  void loadPBRTextureSet('asphalt_02').then((set) => {
    if (disposed || !set) return;
    uniforms.uAlbedoMap.value = set.albedo;
    uniforms.uNormalMap.value = set.normal;
    uniforms.uRoughnessMap.value = set.roughness;
  });

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aTangent;
      uniform mat4 uPlanarMatrix;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec4 vPlanarUv;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vWorldTangent = normalize(mat3(modelMatrix) * aTangent);
        vPlanarUv = uPlanarMatrix * worldPos;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAlbedoMap;
      uniform sampler2D uNormalMap;
      uniform sampler2D uRoughnessMap;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGround;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogHeightBase;
      uniform float uFogHeightFalloff;
      uniform float uWetness;
      uniform float uNightNeon;
      uniform sampler2D uPlanarTex;
      uniform float uPlanarStrength;
      uniform vec3 uNeonCyan;
      uniform vec3 uNeonMagenta;
      uniform vec3 uNeonSodium;
      uniform float uDappleStrength;
      uniform float uTime;
      uniform vec3 uWhiteMarking;
      uniform vec3 uYellowMarking;
      uniform float uBaseDarkScale;
      uniform float uDoubleCenter;
      uniform float uShoulderRatio;
      uniform float uPomScale;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec4 vPlanarUv;

      // Steep Parallax Occlusion Mapping using photo-scanned roughness inverse as height proxy
      vec2 parallaxOcclusion(vec2 uv, vec3 viewDirTS) {
        const float numLayers = 6.0;
        float layerDepth = 1.0 / numLayers;
        float curDepth = 0.0;
        vec2 p = viewDirTS.xy / max(viewDirTS.z, 0.32) * uPomScale;
        vec2 deltaUv = p / numLayers;
        vec2 curUv = uv;
        float curH = texture2D(uRoughnessMap, curUv).r;
        for (int i = 0; i < 6; i++) {
          if (curDepth >= curH) break;
          curUv -= deltaUv;
          curH = texture2D(uRoughnessMap, curUv).r;
          curDepth += layerDepth;
        }
        return curUv;
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 T = normalize(vWorldTangent - N * dot(N, vWorldTangent));
        vec3 B = normalize(cross(N, T));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        vec3 viewDirTS = vec3(dot(V, T), dot(V, B), dot(V, N));

        // Tile real scanned 1K asphalt_02 texture crisply in meters
        vec2 detailUv = parallaxOcclusion(vUv * vec2(4.2, 4.2), viewDirTS);

        vec3 scannedAlbedo = texture2D(uAlbedoMap, detailUv).rgb;
        vec3 scannedNormal = texture2D(uNormalMap, detailUv).rgb * 2.0 - 1.0;
        scannedNormal.xy *= 0.85;
        vec3 worldN = normalize(T * scannedNormal.x + B * scannedNormal.y + N * scannedNormal.z);

        float scannedRough = texture2D(uRoughnessMap, detailUv).r;

        // Apply subtle dark scale & dusty warm shoulders
        vec3 baseColor = scannedAlbedo * 0.62 * uBaseDarkScale;
        float edgeDist = min(vUv.x, 1.0 - vUv.x);
        float isShoulder = 1.0 - smoothstep(uShoulderRatio - 0.014, uShoulderRatio + 0.014, edgeDist);
        baseColor = mix(baseColor, baseColor * vec3(1.12, 1.08, 1.0) + vec3(0.02, 0.018, 0.014), isShoulder);

        // Tire wear tracks along travel lanes
        float roadU = clamp((vUv.x - uShoulderRatio) / (1.0 - uShoulderRatio * 2.0), 0.0, 1.0);
        float wearA = exp(-pow((roadU - 0.165) * 19.0, 2.0)) + exp(-pow((roadU - 0.335) * 19.0, 2.0));
        float wearB = exp(-pow((roadU - 0.665) * 19.0, 2.0)) + exp(-pow((roadU - 0.835) * 19.0, 2.0));
        float wear = clamp((wearA + wearB) * 0.32, 0.0, 0.38);
        baseColor *= (1.0 - wear * 0.28);

        // Crisp highway markings with asphalt micro-wear peeking through
        float aa = 0.004;
        float solidEdgeL = 1.0 - smoothstep(0.007 - aa, 0.007 + aa, abs(roadU - 0.012));
        float solidEdgeR = 1.0 - smoothstep(0.007 - aa, 0.007 + aa, abs(roadU - 0.988));
        float dashPhase = fract(vUv.y * 1.6);
        float dashMask = step(dashPhase, 0.36);

        float centerL = 1.0 - smoothstep(0.006 - aa, 0.006 + aa, abs(roadU - 0.486));
        float centerR = 1.0 - smoothstep(0.006 - aa, 0.006 + aa, abs(roadU - 0.514));
        float centerSingle = 1.0 - smoothstep(0.007 - aa, 0.007 + aa, abs(roadU - 0.5));
        float yellowMask = mix(centerSingle * dashMask, clamp(centerL + centerR, 0.0, 1.0), uDoubleCenter);

        float laneL = (1.0 - smoothstep(0.0055 - aa, 0.0055 + aa, abs(roadU - 0.25))) * dashMask;
        float laneR = (1.0 - smoothstep(0.0055 - aa, 0.0055 + aa, abs(roadU - 0.75))) * dashMask;
        float whiteMask = clamp(solidEdgeL + solidEdgeR + laneL + laneR, 0.0, 1.0);

        float paintWear = mix(0.82, 1.0, scannedRough);
        baseColor = mix(baseColor, uWhiteMarking * paintWear, whiteMask * 0.9);
        baseColor = mix(baseColor, uYellowMarking * paintWear, yellowMask * 0.9);

        // Subtle rumble grooves on outer shoulders
        float rumbleBand = step(abs(roadU + 0.03), 0.016) + step(abs(roadU - 1.03), 0.016);
        float rumbleWave = step(0.5, fract(vUv.y * 28.0));
        baseColor *= mix(1.0, 0.7, clamp(rumbleBand * rumbleWave, 0.0, 1.0));

        // Wet puddle roughness mapping driven by multi-scale scanned texture + world waves
        float macroPuddle = texture2D(uRoughnessMap, vWorldPos.xz * vec2(0.045, 0.032)).r;
        float microPuddle = texture2D(uRoughnessMap, vWorldPos.xz * vec2(0.11, 0.085) + 0.37).r;
        float puddle = smoothstep(0.36, 0.62, macroPuddle * 0.65 + microPuddle * 0.35) * uWetness;
        float damp = uWetness * 0.55;
        float roughness = mix(clamp(scannedRough - wear * 0.22 - damp * 0.28, 0.25, 0.95), 0.045, puddle);
        worldN = normalize(mix(worldN, N, clamp(puddle * 0.94 + damp * 0.22, 0.0, 0.96)));
        baseColor *= mix(1.0, 0.48, max(puddle, damp * 0.55));

        // Dappled canopy sunlight across winding touge roads (Japanese Spring)
        float sunDapple = 1.0;
        if (uDappleStrength > 0.001) {
          float canopyA = sin(vWorldPos.z * 0.22 + vWorldPos.x * 0.17 + uTime * 0.55);
          float canopyB = cos(vWorldPos.z * 0.11 - vWorldPos.x * 0.25 - uTime * 0.35);
          float edgeShadow = smoothstep(0.08, 0.42, min(roadU, 1.0 - roadU));
          float dap = smoothstep(-0.22, 0.52, canopyA * 0.6 + canopyB * 0.4);
          sunDapple = mix(1.0, mix(0.62, 1.16, dap) * mix(0.72, 1.0, edgeShadow), uDappleStrength);
        }

        // Lighting (Lambert + hemisphere + crisp Fresnel specular)
        float NdotL = max(dot(worldN, L), 0.0);
        vec3 H = normalize(L + V);
        float NdotH = max(dot(worldN, H), 0.0);
        float NdotV = max(dot(worldN, V), 0.001);

        float specPow = mix(12.0, 260.0, 1.0 - roughness);
        float specStrength = mix(0.06, 1.5, 1.0 - roughness);
        float fresnel = pow(1.0 - NdotV, 4.0);
        float spec = pow(NdotH, specPow) * specStrength * (0.25 + fresnel * 0.75);

        vec3 hemi = mix(uHemiGround, uHemiSky, worldN.y * 0.5 + 0.5) * 0.56;
        vec3 lit = baseColor * (hemi + uSunColor * NdotL * 1.15 * sunDapple) + uSunColor * spec * sunDapple;

        // Sharp, crisp overhead cyan/magenta/sodium reflections inside wet puddles (Night Dystopian)
        if (uNightNeon > 0.001) {
          float bandZ = fract(vWorldPos.z * 0.018);
          float poolSodium = exp(-pow((bandZ - 0.18) * 7.8, 2.0));
          float poolCyan = exp(-pow((bandZ - 0.52) * 7.4, 2.0));
          float poolMagenta = exp(-pow((bandZ - 0.84) * 7.4, 2.0));

          float leftSide = 1.0 - smoothstep(0.04, 0.44, roadU);
          float rightSide = smoothstep(0.56, 0.96, roadU);
          float centerMask = clamp(1.0 - abs(roadU - 0.5) * 2.2, 0.1, 1.0);

          vec3 neonPool =
            uNeonSodium * (poolSodium * 0.9 + 0.03) * (0.22 + 0.78 * rightSide) +
            uNeonCyan * (poolCyan * 0.95 + 0.04) * (0.24 + 0.76 * leftSide) +
            uNeonMagenta * (poolMagenta * 0.85 + 0.03) * (0.18 + 0.82 * centerMask);

          // Crisp mirror reflections concentrated inside puddles with zero banding artifacts
          float puddleMask = smoothstep(0.22, 0.88, puddle);
          float mirrorFactor = (0.03 + puddleMask * 0.72) * (0.26 + fresnel * 1.65);
          lit += neonPool * mirrorFactor * (0.72 + 0.28 * microPuddle) * uNightNeon * 0.46;

          // Subtle wet reflective lane lines
          lit += (uWhiteMarking * whiteMask * 0.42 + uYellowMarking * yellowMask * 0.38) * uNightNeon;
        }

        // Crisp live half-res planar reflection of gantries, signs, skyscrapers & taillights in wet puddles
        if (uPlanarStrength > 0.001 && vPlanarUv.w > 0.001) {
          vec2 reflUv = vPlanarUv.xy / vPlanarUv.w;
          vec2 ripple = scannedNormal.xy * mix(0.015, 0.002, puddle);
          reflUv = clamp(reflUv + ripple, 0.002, 0.998);
          vec3 reflCol = texture2D(uPlanarTex, reflUv).rgb;
          float reflMask = clamp((0.12 + puddle * 0.88) * (0.28 + fresnel * 1.45), 0.0, 0.88);
          lit = mix(lit, lit * 0.52 + reflCol * 1.15, reflMask * uPlanarStrength);
        }

        lit += uHemiSky * fresnel * mix(0.05, 0.24, puddle);

        // Exponential distance + valley height fog
        float dist = length(cameraPosition - vWorldPos);
        float heightFactor = exp(-max(0.0, vWorldPos.y - uFogHeightBase) * uFogHeightFalloff);
        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45) * (0.65 + heightFactor * 0.6));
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
    setWetness(wetness): void {
      uniforms.uWetness.value = THREE.MathUtils.clamp(wetness, 0, 1);
    },
    setNightNeon(enabled, cyanHex, magentaHex, sodiumHex): void {
      uniforms.uNightNeon.value = enabled ? 1.0 : 0.0;
      if (cyanHex) uniforms.uNeonCyan.value.set(cyanHex);
      if (magentaHex) uniforms.uNeonMagenta.value.set(magentaHex);
      if (sodiumHex) uniforms.uNeonSodium.value.set(sodiumHex);
    },
    setPlanarReflection(texture, matrix, strength = 0.65): void {
      if (texture && matrix) {
        uniforms.uPlanarTex.value = texture;
        uniforms.uPlanarMatrix.value.copy(matrix);
        uniforms.uPlanarStrength.value = strength;
      } else {
        uniforms.uPlanarTex.value = fallbackAlbedo;
        uniforms.uPlanarStrength.value = 0.0;
      }
    },
    setDapple(strength, elapsedTime): void {
      uniforms.uDappleStrength.value = THREE.MathUtils.clamp(strength, 0, 1);
      if (typeof elapsedTime === 'number') uniforms.uTime.value = elapsedTime;
    },
    setMarkings(whiteHex, yellowHex, baseDarkScale): void {
      uniforms.uWhiteMarking.value.set(whiteHex);
      uniforms.uYellowMarking.value.set(yellowHex);
      if (typeof baseDarkScale === 'number') uniforms.uBaseDarkScale.value = baseDarkScale;
    },
    setDoubleCenterLine(enabled: boolean): void {
      uniforms.uDoubleCenter.value = enabled ? 1.0 : 0.0;
    },
    dispose(): void {
      disposed = true;
      fallbackAlbedo.dispose();
      fallbackNormal.dispose();
      fallbackRough.dispose();
      material.dispose();
    },
  };
}
