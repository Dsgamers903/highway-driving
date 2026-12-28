// Triplanar-mapped terrain, rock & coastal cliff shader.
// Blends procedural sandstone strata, granite cliff faces, and golden coastal
// meadow grass using world-space triplanar projections so steep cliffs and
// embankments have ZERO UV stretching.

import * as THREE from 'three';

function createTerrainNoiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let seed = 88211;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const g = 16;
  const grid = new Float32Array(g * g);
  for (let i = 0; i < grid.length; i += 1) grid[i] = rand();

  const noise = (u: number, v: number): number => {
    const x = (((u % 1) + 1) % 1) * g;
    const y = (((v % 1) + 1) % 1) * g;
    const x0 = Math.floor(x) % g;
    const y0 = Math.floor(y) % g;
    const x1 = (x0 + 1) % g;
    const y1 = (y0 + 1) % g;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    return (
      (grid[y0 * g + x0] * (1 - sx) + grid[y0 * g + x1] * sx) * (1 - sy) +
      (grid[y1 * g + x0] * (1 - sx) + grid[y1 * g + x1] * sx) * sy
    );
  };

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const n1 = noise(u, v);
      const n2 = noise(u * 2.0 + 0.13, v * 2.0 + 0.41);
      const n3 = noise(u * 5.0 + 0.61, v * 5.0 + 0.27);
      const strata = 0.5 + 0.5 * Math.sin((v * 14.0 + n1 * 1.8) * Math.PI);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(Math.max(0, Math.min(1, n1 * 0.45 + n2 * 0.35 + n3 * 0.2)) * 255);
      data[idx + 1] = Math.round(strata * 255);
      data[idx + 2] = Math.round(n3 * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export interface TerrainMaterialController {
  readonly material: THREE.ShaderMaterial;
  setSun(dir: THREE.Vector3, colorHex: string, hemiSkyHex: string, hemiGroundHex: string): void;
  setFog(colorHex: string, density: number, heightBase: number, heightFalloff: number): void;
  setPalette(grassHex: string, dryGrassHex: string, rockHex: string, cliffStrataHex: string): void;
  dispose(): void;
}

export function createTriplanarTerrainMaterial(): TerrainMaterialController {
  const noiseTex = createTerrainNoiseTexture(256);

  const uniforms = {
    uNoiseTex: { value: noiseTex },
    uSunDir: { value: new THREE.Vector3(0.45, 0.48, -0.75).normalize() },
    uSunColor: { value: new THREE.Color('#ffe5b4') },
    uHemiSky: { value: new THREE.Color('#9ec9f2') },
    uHemiGround: { value: new THREE.Color('#7f8a63') },
    uGrassColor: { value: new THREE.Color('#5a7a42') },
    uDryGrassColor: { value: new THREE.Color('#8f8b52') },
    uRockColor: { value: new THREE.Color('#7a6f62') },
    uCliffStrataColor: { value: new THREE.Color('#9f8567') },
    uFogColor: { value: new THREE.Color('#dce9f2') },
    uFogDensity: { value: 0.0022 },
    uFogHeightBase: { value: 8.0 },
    uFogHeightFalloff: { value: 0.045 },
  };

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
      uniform sampler2D uNoiseTex;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGround;
      uniform vec3 uGrassColor;
      uniform vec3 uDryGrassColor;
      uniform vec3 uRockColor;
      uniform vec3 uCliffStrataColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogHeightBase;
      uniform float uFogHeightFalloff;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      // World-space triplanar sampling (eliminates UV stretching on steep cliffs)
      vec3 sampleTriplanar(vec3 wp, vec3 n, float scale) {
        vec3 blend = pow(abs(n), vec3(4.0));
        blend /= max(blend.x + blend.y + blend.z, 0.0001);

        vec3 xProj = texture2D(uNoiseTex, wp.zy * scale).rgb;
        vec3 yProj = texture2D(uNoiseTex, wp.xz * scale).rgb;
        vec3 zProj = texture2D(uNoiseTex, wp.xy * scale).rgb;
        return xProj * blend.x + yProj * blend.y + zProj * blend.z;
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);

        vec3 macroSample = sampleTriplanar(vWorldPos, N, 0.022);
        vec3 detailSample = sampleTriplanar(vWorldPos, N, 0.14);

        // Coastal meadow blending (lush green + sunlit golden grass patches)
        vec3 grassCol = mix(uGrassColor, uDryGrassColor, smoothstep(0.32, 0.72, macroSample.r));
        grassCol *= mix(0.82, 1.16, detailSample.r);

        // Sandstone / granite rock strata on vertical cliff surfaces (subtle organic variation)
        float strataBlend = mix(0.35, 0.72, macroSample.g) * 0.55 + macroSample.r * 0.45;
        vec3 rockCol = mix(uRockColor, uCliffStrataColor, smoothstep(0.28, 0.82, strataBlend));
        rockCol *= mix(0.84, 1.14, detailSample.b);

        // Slope mask: flatter areas hold grass, steeper slopes expose triplanar rock
        float slope = clamp(1.0 - abs(N.y), 0.0, 1.0);
        float rockMask = smoothstep(0.26, 0.56, slope + (macroSample.r - 0.5) * 0.16);
        vec3 albedo = mix(grassCol, rockCol, rockMask);

        // Subtle dirt/gravel near lower shoreline elevation
        float shoreBlend = smoothstep(4.5, 0.0, vWorldPos.y);
        albedo = mix(albedo, vec3(0.56, 0.50, 0.39), shoreBlend * 0.45);

        // Natural lighting with warm golden sunlight & sky bounce
        float NdotL = max(dot(N, L), 0.0);
        float wrapDiff = max((dot(N, L) + 0.25) / 1.25, 0.0);
        vec3 hemi = mix(uHemiGround, uHemiSky, N.y * 0.5 + 0.5) * 0.58;
        vec3 lit = albedo * (hemi + uSunColor * mix(wrapDiff, NdotL, 0.72) * 1.1);

        // Exponential valley height fog
        float dist = length(cameraPosition - vWorldPos);
        float heightFactor = exp(-max(0.0, vWorldPos.y - uFogHeightBase) * uFogHeightFalloff);
        float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 1.45) * (0.65 + heightFactor * 0.7));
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
    setPalette(grassHex, dryGrassHex, rockHex, cliffStrataHex): void {
      uniforms.uGrassColor.value.set(grassHex);
      uniforms.uDryGrassColor.value.set(dryGrassHex);
      uniforms.uRockColor.value.set(rockHex);
      uniforms.uCliffStrataColor.value.set(cliffStrataHex);
    },
    dispose(): void {
      noiseTex.dispose();
      material.dispose();
    },
  };
}
