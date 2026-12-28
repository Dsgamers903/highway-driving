// Procedural Parallax Occlusion Mapping (POM) highway asphalt shader.
// Uses world-arc-length UVs (u across road 0..1, v = arcLength / 16) so
// aggregate grain, micro-cracks, tire tracks, and lane markings never stretch.
// Includes wet-puddle roughness/reflection hook (uWetness) for Night Dystopian later.

import * as THREE from 'three';

function createAsphaltDetailTextures(size = 256): {
  heightMap: THREE.DataTexture;
  albedoNoise: THREE.DataTexture;
} {
  const heightData = new Uint8Array(size * size * 4);
  const albedoData = new Uint8Array(size * size * 4);

  let seed = 42019;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Coarse grid for multi-octave tileable aggregate & micro-cracks
  const grid = 16;
  const coarse = new Float32Array(grid * grid);
  for (let i = 0; i < coarse.length; i += 1) coarse[i] = rand();

  const sampleCoarse = (u: number, v: number): number => {
    const x = ((u % 1) + 1) % 1 * grid;
    const y = ((v % 1) + 1) % 1 * grid;
    const x0 = Math.floor(x) % grid;
    const y0 = Math.floor(y) % grid;
    const x1 = (x0 + 1) % grid;
    const y1 = (y0 + 1) % grid;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = coarse[y0 * grid + x0];
    const n10 = coarse[y0 * grid + x1];
    const n01 = coarse[y1 * grid + x0];
    const n11 = coarse[y1 * grid + x1];
    return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
  };

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const lowFreq = sampleCoarse(u, v);
      const midFreq = sampleCoarse(u * 3.0 + 0.37, v * 3.0 + 0.71);
      const grit = rand();

      // Subtle thin hairline asphalt crack pattern
      const warp = (lowFreq - 0.5) * 0.14;
      const crackLine = Math.abs(Math.sin((u * 2.0 + warp) * Math.PI) * Math.cos((v + warp * 1.4) * Math.PI));
      const crack = crackLine < 0.025 ? (1.0 - crackLine / 0.025) * 0.65 : 0.0;

      const h = Math.max(0, Math.min(1, lowFreq * 0.25 + midFreq * 0.3 + grit * 0.45 - crack * 0.6));
      const hb = Math.round(h * 255);
      heightData[idx] = hb;
      heightData[idx + 1] = hb;
      heightData[idx + 2] = hb;
      heightData[idx + 3] = 255;

      const tone = Math.max(0, Math.min(1, 0.72 + (midFreq - 0.5) * 0.22 + (grit - 0.5) * 0.18 - crack * 0.38));
      const ab = Math.round(tone * 255);
      albedoData[idx] = ab;
      albedoData[idx + 1] = Math.round(tone * 252);
      albedoData[idx + 2] = Math.round(tone * 255);
      albedoData[idx + 3] = 255;
    }
  }

  const heightMap = new THREE.DataTexture(heightData, size, size, THREE.RGBAFormat);
  heightMap.wrapS = THREE.RepeatWrapping;
  heightMap.wrapT = THREE.RepeatWrapping;
  heightMap.magFilter = THREE.LinearFilter;
  heightMap.minFilter = THREE.LinearMipmapLinearFilter;
  heightMap.generateMipmaps = true;
  heightMap.needsUpdate = true;

  const albedoNoise = new THREE.DataTexture(albedoData, size, size, THREE.RGBAFormat);
  albedoNoise.wrapS = THREE.RepeatWrapping;
  albedoNoise.wrapT = THREE.RepeatWrapping;
  albedoNoise.magFilter = THREE.LinearFilter;
  albedoNoise.minFilter = THREE.LinearMipmapLinearFilter;
  albedoNoise.generateMipmaps = true;
  albedoNoise.needsUpdate = true;

  return { heightMap, albedoNoise };
}

export interface AsphaltMaterialController {
  readonly material: THREE.ShaderMaterial;
  setSun(dir: THREE.Vector3, colorHex: string, hemiSkyHex: string, hemiGroundHex: string): void;
  setFog(colorHex: string, density: number, heightBase: number, heightFalloff: number): void;
  setWetness(wetness: number): void;
  setNightNeon(enabled: boolean, cyanHex?: string, magentaHex?: string, sodiumHex?: string): void;
  setDapple(strength: number, elapsedTime?: number): void;
  setMarkings(whiteHex: string, yellowHex: string, baseDarkScale?: number): void;
  dispose(): void;
}

export function createAsphaltPOMMaterial(): AsphaltMaterialController {
  const { heightMap, albedoNoise } = createAsphaltDetailTextures(256);

  const uniforms = {
    uHeightMap: { value: heightMap },
    uAlbedoNoise: { value: albedoNoise },
    uSunDir: { value: new THREE.Vector3(0.45, 0.48, -0.75).normalize() },
    uSunColor: { value: new THREE.Color('#ffe7bd') },
    uHemiSky: { value: new THREE.Color('#9ec9f2') },
    uHemiGround: { value: new THREE.Color('#8e8f75') },
    uFogColor: { value: new THREE.Color('#dce9f2') },
    uFogDensity: { value: 0.0022 },
    uFogHeightBase: { value: 8.0 },
    uFogHeightFalloff: { value: 0.045 },
    uWetness: { value: 0.0 },
    uNightNeon: { value: 0.0 },
    uNeonCyan: { value: new THREE.Color('#2de2ff') },
    uNeonMagenta: { value: new THREE.Color('#ff2e97') },
    uNeonSodium: { value: new THREE.Color('#ff9a2e') },
    uDappleStrength: { value: 0.0 },
    uTime: { value: 0.0 },
    uWhiteMarking: { value: new THREE.Color('#d2d6da') },
    uYellowMarking: { value: new THREE.Color('#d99e28') },
    uBaseDarkScale: { value: 1.0 },
    uShoulderRatio: { value: 0.14 }, // fraction of total width per side
    uPomScale: { value: 0.018 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aTangent;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vWorldTangent = normalize(mat3(modelMatrix) * aTangent);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uHeightMap;
      uniform sampler2D uAlbedoNoise;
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
      uniform vec3 uNeonCyan;
      uniform vec3 uNeonMagenta;
      uniform vec3 uNeonSodium;
      uniform float uDappleStrength;
      uniform float uTime;
      uniform vec3 uWhiteMarking;
      uniform vec3 uYellowMarking;
      uniform float uBaseDarkScale;
      uniform float uShoulderRatio;
      uniform float uPomScale;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;

      // Steep Parallax Occlusion Mapping across tiled asphalt micro-heightfield
      vec2 parallaxOcclusion(vec2 uv, vec3 viewDirTS) {
        const float numLayers = 8.0;
        float layerDepth = 1.0 / numLayers;
        float currentLayerDepth = 0.0;
        vec2 p = viewDirTS.xy / max(viewDirTS.z, 0.28) * uPomScale;
        vec2 deltaUv = p / numLayers;

        vec2 curUv = uv;
        float curHeight = 1.0 - texture2D(uHeightMap, curUv).r;

        for (int i = 0; i < 8; i++) {
          if (currentLayerDepth >= curHeight) break;
          curUv -= deltaUv;
          curHeight = 1.0 - texture2D(uHeightMap, curUv).r;
          currentLayerDepth += layerDepth;
        }

        // Linear interpolation between last two layers for crisp micro-depth
        vec2 prevUv = curUv + deltaUv;
        float afterDepth = curHeight - currentLayerDepth;
        float beforeDepth = (1.0 - texture2D(uHeightMap, prevUv).r) - currentLayerDepth + layerDepth;
        float weight = afterDepth / max(afterDepth - beforeDepth, 0.0001);
        return mix(curUv, prevUv, clamp(weight, 0.0, 1.0));
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 T = normalize(vWorldTangent - N * dot(N, vWorldTangent));
        vec3 B = normalize(cross(N, T));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        vec3 viewDirTS = vec3(dot(V, T), dot(V, B), dot(V, N));

        // Tile aggregate detail tightly along road width and arc length
        vec2 detailScale = vec2(9.5, 9.5);
        vec2 detailUv = parallaxOcclusion(vUv * detailScale, viewDirTS);

        // Micro-normal derived from heightfield finite differences
        float eps = 1.0 / 256.0;
        float hC = texture2D(uHeightMap, detailUv).r;
        float hR = texture2D(uHeightMap, detailUv + vec2(eps, 0.0)).r;
        float hU = texture2D(uHeightMap, detailUv + vec2(0.0, eps)).r;
        vec3 microN = normalize(vec3((hC - hR) * 2.2, (hC - hU) * 2.2, 1.0));
        vec3 worldN = normalize(T * microN.x + B * microN.y + N * microN.z);

        // Base charcoal sun-warmed coastal asphalt tone
        float grain = texture2D(uAlbedoNoise, detailUv).r;
        vec3 baseColor = mix(vec3(0.095, 0.10, 0.112), vec3(0.165, 0.17, 0.18), grain) * uBaseDarkScale;

        // Slightly warmer weathered dust along outer shoulders
        float edgeDist = min(vUv.x, 1.0 - vUv.x);
        float isShoulder = 1.0 - smoothstep(uShoulderRatio - 0.015, uShoulderRatio + 0.015, edgeDist);
        baseColor = mix(baseColor, baseColor * vec3(1.16, 1.12, 1.04) + vec3(0.025, 0.022, 0.016), isShoulder);

        // Subtle dark rubber tire-wear tracks inside main travel lanes
        float roadU = clamp((vUv.x - uShoulderRatio) / (1.0 - uShoulderRatio * 2.0), 0.0, 1.0);
        float wearA = exp(-pow((roadU - 0.165) * 18.0, 2.0)) + exp(-pow((roadU - 0.335) * 18.0, 2.0));
        float wearB = exp(-pow((roadU - 0.665) * 18.0, 2.0)) + exp(-pow((roadU - 0.835) * 18.0, 2.0));
        float wear = clamp((wearA + wearB) * 0.35, 0.0, 0.4);
        baseColor *= (1.0 - wear * 0.24);

        // Crisp painted highway markings (edge lines + subtle dashed lane dividers + rumble notches)
        float aa = 0.004;
        float solidEdgeL = 1.0 - smoothstep(0.007 - aa, 0.007 + aa, abs(roadU - 0.012));
        float solidEdgeR = 1.0 - smoothstep(0.007 - aa, 0.007 + aa, abs(roadU - 0.988));
        float dashPhase = fract(vUv.y * 1.6); // vUv.y is arcLength/16 -> dash cycle ~10m
        float dashMask = step(dashPhase, 0.36);

        // Center double warm yellow highway divider (coastal highway feel)
        float centerL = 1.0 - smoothstep(0.006 - aa, 0.006 + aa, abs(roadU - 0.486));
        float centerR = 1.0 - smoothstep(0.006 - aa, 0.006 + aa, abs(roadU - 0.514));
        float yellowMask = clamp(centerL + centerR, 0.0, 1.0);

        // Outer lane dashed white lines
        float laneL = (1.0 - smoothstep(0.0055 - aa, 0.0055 + aa, abs(roadU - 0.25))) * dashMask;
        float laneR = (1.0 - smoothstep(0.0055 - aa, 0.0055 + aa, abs(roadU - 0.75))) * dashMask;
        float whiteMask = clamp(solidEdgeL + solidEdgeR + laneL + laneR, 0.0, 1.0);

        // Subtle asphalt grain wears slightly through paint
        float paintWear = mix(0.84, 1.0, grain);
        baseColor = mix(baseColor, uWhiteMarking * paintWear, whiteMask * 0.92);
        baseColor = mix(baseColor, uYellowMarking * paintWear, yellowMask * 0.92);

        // Subtle rumble grooves just outside solid white edge lines
        float rumbleBand = step(abs(roadU + 0.032), 0.018) + step(abs(roadU - 1.032), 0.018);
        float rumbleWave = step(0.5, fract(vUv.y * 28.0));
        baseColor *= mix(1.0, 0.72, clamp(rumbleBand * rumbleWave, 0.0, 1.0));

        // Optional wet puddle sheen (0 in Chill Morning; drives crisp reflections in Night Dystopian)
        float puddleNoise = texture2D(uAlbedoNoise, vUv * vec2(1.5, 0.95)).r;
        float puddleDetail = texture2D(uAlbedoNoise, vUv * vec2(3.8, 2.2) + 0.31).r;
        float puddle = smoothstep(0.41, 0.66, puddleNoise * 0.72 + puddleDetail * 0.28) * uWetness;
        float damp = uWetness * 0.55;
        float roughness = mix(0.78 - wear * 0.22 - damp * 0.28, 0.055, puddle);
        worldN = normalize(mix(worldN, N, clamp(puddle * 0.92 + damp * 0.25, 0.0, 0.95)));
        baseColor *= mix(1.0, 0.52, max(puddle, damp * 0.6));

        // Subtle dappled canopy sunlight across winding mountain roads (Japanese Spring)
        float sunDapple = 1.0;
        if (uDappleStrength > 0.001) {
          float canopyA = sin(vWorldPos.z * 0.24 + vWorldPos.x * 0.19 + uTime * 0.65);
          float canopyB = cos(vWorldPos.z * 0.11 - vWorldPos.x * 0.27 - uTime * 0.4);
          float edgeShadow = smoothstep(0.08, 0.42, min(roadU, 1.0 - roadU));
          float dap = smoothstep(-0.25, 0.55, canopyA * 0.6 + canopyB * 0.4);
          sunDapple = mix(1.0, mix(0.62, 1.18, dap) * mix(0.76, 1.0, edgeShadow), uDappleStrength);
        }

        // Physically inspired lighting (Lambert + hemisphere + GGX-like specular + Fresnel)
        float NdotL = max(dot(worldN, L), 0.0);
        vec3 H = normalize(L + V);
        float NdotH = max(dot(worldN, H), 0.0);
        float NdotV = max(dot(worldN, V), 0.001);

        float specPow = mix(12.0, 210.0, 1.0 - roughness);
        float specStrength = mix(0.08, 1.35, 1.0 - roughness);
        float fresnel = pow(1.0 - NdotV, 4.0);
        float spec = pow(NdotH, specPow) * specStrength * (0.25 + fresnel * 0.75);

        vec3 hemi = mix(uHemiGround, uHemiSky, worldN.y * 0.5 + 0.5) * 0.52;
        vec3 lit = baseColor * (hemi + uSunColor * NdotL * 1.15 * sunDapple) + uSunColor * spec * sunDapple;

        // Wet Tokyo Shuto Expressway neon overhead specular reflection streaks in puddles
        if (uNightNeon > 0.001) {
          float bandZ = fract(vWorldPos.z * 0.018);
          float poolSodium = exp(-pow((bandZ - 0.18) * 7.2, 2.0));
          float poolCyan = exp(-pow((bandZ - 0.52) * 6.8, 2.0));
          float poolMagenta = exp(-pow((bandZ - 0.84) * 6.8, 2.0));

          float leftSide = 1.0 - smoothstep(0.05, 0.45, roadU);
          float rightSide = smoothstep(0.55, 0.95, roadU);
          float centerMask = clamp(1.0 - abs(roadU - 0.5) * 2.1, 0.1, 1.0);

          vec3 neonPool =
            uNeonSodium * (poolSodium * 0.85 + 0.04) * (0.28 + 0.72 * rightSide) +
            uNeonCyan * (poolCyan * 0.95 + 0.05) * (0.3 + 0.7 * leftSide) +
            uNeonMagenta * (poolMagenta * 0.8 + 0.03) * (0.22 + 0.78 * centerMask);

          // Crisp dark wet asphalt mirror effect: bright primarily inside puddles & grazing view
          float puddleMask = smoothstep(0.18, 0.85, puddle);
          float mirrorFactor = (0.04 + puddleMask * 0.62) * (0.28 + fresnel * 1.45);
          float organicBreakup = 0.75 + 0.25 * puddleDetail;
          lit += neonPool * mirrorFactor * organicBreakup * uNightNeon * 0.52;

          // Subtle self-glowing lane lines catching wet headlights/gantries
          lit += (uWhiteMarking * whiteMask * 0.46 + uYellowMarking * yellowMask * 0.42) * uNightNeon;
        }

        // Subtle cool night sky sheen grazing across distant asphalt
        lit += uHemiSky * fresnel * mix(0.06, 0.22, puddle);

        // Exponential distance + valley height fog
        float dist = length(cameraPosition - vWorldPos);
        float heightFactor = exp(-max(0.0, vWorldPos.y - uFogHeightBase) * uFogHeightFalloff);
        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45) * (0.65 + heightFactor * 0.6));
        fogAmt = clamp(fogAmt, 0.0, 1.0);

        vec3 finalColor = mix(lit, uFogColor, fogAmt);
        gl_FragColor = vec4(finalColor, 1.0);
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
    setDapple(strength, elapsedTime): void {
      uniforms.uDappleStrength.value = THREE.MathUtils.clamp(strength, 0, 1);
      if (typeof elapsedTime === 'number') {
        uniforms.uTime.value = elapsedTime;
      }
    },
    setMarkings(whiteHex, yellowHex, baseDarkScale): void {
      uniforms.uWhiteMarking.value.set(whiteHex);
      uniforms.uYellowMarking.value.set(yellowHex);
      if (typeof baseDarkScale === 'number') {
        uniforms.uBaseDarkScale.value = baseDarkScale;
      }
    },
    dispose(): void {
      heightMap.dispose();
      albedoNoise.dispose();
      material.dispose();
    },
  };
}
