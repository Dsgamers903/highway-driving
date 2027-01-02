// World chunk visual manager: owns shared photo-scanned PBR materials,
// animated sea-level (y = 0) Fresnel ocean shader with road-corridor safety
// masking so water NEVER covers roads or tunnels, and syncs TrackChunk meshes.

import * as THREE from 'three';
import type { TrackChunk } from '../types';
import { createAsphaltPOMMaterial, type AsphaltMaterialController } from './asphaltShader';
import { loadPBRTextureSet } from './assetLibrary';
import { createFoliageController, type FoliageController } from './foliage';
import { buildTrackChunkVisual, type RoadChunkMaterials } from './roadBuilder';
import { SEA_LEVEL_Y, sampleContinuousTerrainY } from './terrainField';
import { createTriplanarTerrainMaterial, type TerrainMaterialController } from './terrainShader';

export interface WorldVisualManager {
  readonly root: THREE.Group;
  readonly asphalt: AsphaltMaterialController;
  readonly terrain: TerrainMaterialController;
  readonly foliage: FoliageController;
  syncChunks(chunks: TrackChunk[], foliageDensity: number): void;
  getChunks(): TrackChunk[];
  sampleTerrainHeightAt(wx: number, wz: number): number | null;
  updateOceanCenter(playerPos: THREE.Vector3): void;
  setOceanVisible(visible: boolean, colorHex?: string): void;
  setFoliageVisible(visible: boolean): void;
  setStructureStyle(
    guardrailHex: string,
    guardrailMetalness: number,
    concreteHex: string,
    tunnelLightHex: string,
    tunnelLightEmissiveHex: string,
    tunnelLightIntensity: number,
  ): void;
  getTunnelOcclusion(pos: THREE.Vector3): number;
  setTime(elapsedTime: number): void;
  dispose(): void;
}

function createOceanWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWaterColor: { value: new THREE.Color('#1d5678') },
      uHorizonColor: { value: new THREE.Color('#dce9f2') },
      uSunDir: { value: new THREE.Vector3(0.42, 0.34, -0.84).normalize() },
      uSunColor: { value: new THREE.Color('#ffebc2') },
      uPlayerPos: { value: new THREE.Vector3(0, 12, 0) },
      uRoadSafeX: { value: 0 },
      uRoadMinY: { value: 12 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uWaterColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uPlayerPos;
      uniform float uRoadSafeX;
      uniform float uRoadMinY;

      varying vec3 vWorldPos;

      void main() {
        // Keep ocean strictly on the distant coastal side (+X) whenever nearby road approaches sea level
        float lateralFromRoad = vWorldPos.x - uRoadSafeX;
        if (lateralFromRoad < 18.0 || (uRoadMinY < 2.2 && lateralFromRoad < 85.0)) {
          discard;
        }

        vec3 V = normalize(cameraPosition - vWorldPos);
        float w1 = sin(vWorldPos.x * 0.14 + uTime * 1.1 + vWorldPos.z * 0.08);
        float w2 = cos(vWorldPos.x * 0.07 - uTime * 0.85 + vWorldPos.z * 0.19);
        vec3 N = normalize(vec3(w1 * 0.045, 1.0, w2 * 0.045));

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        vec3 H = normalize(normalize(uSunDir) + V);
        float sunSpec = pow(max(dot(N, H), 0.0), 140.0) * 0.95;

        vec3 col = mix(uWaterColor, uHorizonColor * 0.72, fresnel * 0.65) + uSunColor * sunSpec;

        // Soft shoreline edge fade + far horizon fog
        float edgeFade = smoothstep(18.0, 48.0, lateralFromRoad);
        float dist = length(cameraPosition - vWorldPos);
        float fogAmt = smoothstep(140.0, 580.0, dist);
        col = mix(col, uHorizonColor, max(fogAmt, 1.0 - edgeFade * 0.99));

        gl_FragColor = vec4(col, edgeFade);
      }
    `,
    transparent: true,
    depthWrite: true,
  });
}

export function createWorldVisualManager(scene: THREE.Scene): WorldVisualManager {
  const root = new THREE.Group();
  root.name = 'visuals-world-root';
  scene.add(root);

  const asphalt = createAsphaltPOMMaterial();
  const terrain = createTriplanarTerrainMaterial();
  const foliage = createFoliageController();

  foliage.treeCanopyGeo.userData.shared = true;
  foliage.treeTrunkGeo.userData.shared = true;
  foliage.shrubGeo.userData.shared = true;

  const guardrail = new THREE.MeshStandardMaterial({
    color: '#c8d0d8',
    roughness: 0.42,
    metalness: 0.62,
  });
  const concrete = new THREE.MeshStandardMaterial({
    color: '#aba59c',
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.FrontSide,
  });
  const tunnelInterior = new THREE.MeshStandardMaterial({
    color: '#88857f',
    roughness: 0.9,
    metalness: 0.05,
    side: THREE.FrontSide,
  });
  const gravelShoulder = new THREE.MeshStandardMaterial({
    color: '#8a7e6b',
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const markerOrange = new THREE.MeshStandardMaterial({
    color: '#df7b2c',
    emissive: '#a84f0f',
    emissiveIntensity: 0.18,
    roughness: 0.55,
  });
  const tunnelLight = new THREE.MeshStandardMaterial({
    color: '#fff4d8',
    emissive: '#ffd182',
    emissiveIntensity: 1.55,
    roughness: 0.25,
  });
  const tunnelLightHousing = new THREE.MeshStandardMaterial({
    color: '#25282c',
    roughness: 0.65,
    metalness: 0.55,
  });

  // Soft additive radial glow texture for warm tunnel luminaire light falloff (V3)
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gCtx = glowCanvas.getContext('2d')!;
  const gGrad = gCtx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gGrad.addColorStop(0.0, 'rgba(255, 224, 160, 0.55)');
  gGrad.addColorStop(0.35, 'rgba(255, 198, 120, 0.22)');
  gGrad.addColorStop(1.0, 'rgba(255, 180, 100, 0.0)');
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 128, 128);
  const tunnelGlowTex = new THREE.CanvasTexture(glowCanvas);
  tunnelGlowTex.colorSpace = THREE.SRGBColorSpace;
  const tunnelLightGlow = new THREE.MeshBasicMaterial({
    map: tunnelGlowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  // Soft radial alpha mask for feathered gravel/dirt road-to-grass verge
  const vergeCanvas = document.createElement('canvas');
  vergeCanvas.width = 128;
  vergeCanvas.height = 128;
  const vCtx = vergeCanvas.getContext('2d')!;
  const vGrad = vCtx.createLinearGradient(0, 0, 128, 0);
  vGrad.addColorStop(0.0, 'rgba(138, 122, 98, 0.95)');
  vGrad.addColorStop(0.32, 'rgba(128, 114, 92, 0.88)');
  vGrad.addColorStop(0.68, 'rgba(110, 102, 82, 0.48)');
  vGrad.addColorStop(1.0, 'rgba(92, 90, 72, 0.0)');
  vCtx.fillStyle = vGrad;
  vCtx.fillRect(0, 0, 128, 128);
  // Subtle gravel/pebble speckle grain
  for (let p = 0; p < 480; p += 1) {
    const px = Math.random() * 116;
    const py = Math.random() * 128;
    const fade = 1 - px / 128;
    const bright = 80 + Math.floor(Math.random() * 95);
    vCtx.fillStyle = `rgba(${bright}, ${Math.floor(bright * 0.92)}, ${Math.floor(bright * 0.8)}, ${0.42 * fade})`;
    vCtx.fillRect(px, py, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  const vergeAlphaTex = new THREE.CanvasTexture(vergeCanvas);
  vergeAlphaTex.colorSpace = THREE.SRGBColorSpace;
  vergeAlphaTex.wrapS = THREE.ClampToEdgeWrapping;
  vergeAlphaTex.wrapT = THREE.RepeatWrapping;
  gravelShoulder.map = vergeAlphaTex;

  // Bind real CC0 Poly Haven PBR textures onto guardrails & concrete structures asynchronously
  let disposed = false;
  void loadPBRTextureSet('metal_plate_02').then((set) => {
    if (disposed || !set) return;
    guardrail.map = set.albedo;
    guardrail.normalMap = set.normal;
    guardrail.roughnessMap = set.roughness;
    guardrail.needsUpdate = true;
  });
  void loadPBRTextureSet('brushed_concrete').then((set) => {
    if (disposed || !set) return;
    concrete.map = set.albedo;
    concrete.normalMap = set.normal;
    concrete.roughnessMap = set.roughness;
    concrete.needsUpdate = true;
    // Clone tiled texture handles for crisp tiled tunnel concrete vault walls
    const tAlb = set.albedo.clone();
    const tNor = set.normal.clone();
    const tRgh = set.roughness.clone();
    tAlb.repeat.set(3, 1);
    tNor.repeat.set(3, 1);
    tRgh.repeat.set(3, 1);
    tAlb.needsUpdate = true;
    tNor.needsUpdate = true;
    tRgh.needsUpdate = true;
    tunnelInterior.map = tAlb;
    tunnelInterior.normalMap = tNor;
    tunnelInterior.roughnessMap = tRgh;
    tunnelInterior.normalScale.set(0.85, 0.85);
    tunnelInterior.needsUpdate = true;
  });

  const sharedMats: RoadChunkMaterials = {
    asphalt: asphalt.material,
    terrain: terrain.material,
    guardrail,
    concrete,
    tunnelInterior,
    gravelShoulder,
    markerOrange,
    tunnelLight,
    tunnelLightHousing,
    tunnelLightGlow,
    foliage,
  };

  // Animated Fresnel coastal ocean plane anchored strictly at sea level y = 0
  const oceanGeo = new THREE.PlaneGeometry(1100, 1400);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = createOceanWaterMaterial();
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(420, SEA_LEVEL_Y, -220);
  root.add(oceanMesh);

  const chunkGroups = new Map<number, THREE.Group>();
  let lastChunks: TrackChunk[] = [];
  let lastDensity = -1;
  let foliageVisible = true;

  function applyFoliageVisibility(group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh && obj.geometry.userData.shared === true) {
        obj.visible = foliageVisible;
      }
    });
  }

  function disposeChunkGroup(group: THREE.Group): void {
    const geos = new Set<THREE.BufferGeometry>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        if (obj.geometry && obj.geometry.userData.shared !== true) {
          geos.add(obj.geometry);
        }
      }
    });
    for (const g of geos) g.dispose();
  }

  function rebuildAllIfDensityChanged(chunks: TrackChunk[], density: number): void {
    if (Math.abs(density - lastDensity) < 0.01) return;
    lastDensity = density;
    for (const g of chunkGroups.values()) {
      root.remove(g);
      disposeChunkGroup(g);
    }
    chunkGroups.clear();
    for (const c of chunks) {
      const grp = buildTrackChunkVisual(c, sharedMats, density);
      applyFoliageVisibility(grp);
      chunkGroups.set(c.id, grp);
      root.add(grp);
    }
  }

  function computeMinRoadYNear(playerZ: number): { minY: number; roadX: number } {
    let minY = 999;
    let roadX = 0;
    let closestDz = 999;
    for (const chunk of lastChunks) {
      for (const pt of chunk.points) {
        const dz = Math.abs(pt.pos.z - playerZ);
        if (dz < 160 && pt.pos.y < minY) minY = pt.pos.y;
        if (dz < closestDz) {
          closestDz = dz;
          roadX = pt.pos.x;
        }
      }
    }
    return { minY: minY === 999 ? 12 : minY, roadX };
  }

  return {
    root,
    asphalt,
    terrain,
    foliage,
    syncChunks(chunks: TrackChunk[], foliageDensity: number): void {
      lastChunks = chunks;

      if (lastDensity >= 0 && Math.abs(foliageDensity - lastDensity) >= 0.01) {
        rebuildAllIfDensityChanged(chunks, foliageDensity);
        return;
      }
      lastDensity = foliageDensity;

      const activeIds = new Set(chunks.map((c) => c.id));
      for (const [id, grp] of chunkGroups.entries()) {
        if (!activeIds.has(id)) {
          root.remove(grp);
          disposeChunkGroup(grp);
          chunkGroups.delete(id);
        }
      }

      for (const chunk of chunks) {
        if (!chunkGroups.has(chunk.id)) {
          const grp = buildTrackChunkVisual(chunk, sharedMats, foliageDensity);
          applyFoliageVisibility(grp);
          chunkGroups.set(chunk.id, grp);
          root.add(grp);
        }
      }
    },
    getChunks(): TrackChunk[] {
      return lastChunks;
    },
    sampleTerrainHeightAt(wx: number, wz: number): number | null {
      let bestDistSq = Infinity;
      let bestPt: TrackChunk['points'][number] | null = null;
      for (const chunk of lastChunks) {
        for (const pt of chunk.points) {
          const dz = pt.pos.z - wz;
          if (Math.abs(dz) > 60) continue;
          const dx = pt.pos.x - wx;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestPt = pt;
          }
        }
      }
      if (!bestPt) return null;
      const halfTotal = bestPt.roadWidth * 0.5 + bestPt.shoulderWidth;
      const dx = wx - bestPt.pos.x;
      const dz = wz - bestPt.pos.z;
      const horiz = Math.hypot(bestPt.tangent.x, bestPt.tangent.z) || 1;
      const rightX = -bestPt.tangent.z / horiz;
      const rightZ = bestPt.tangent.x / horiz;
      const signedLat = dx * rightX + dz * rightZ;
      const side: -1 | 1 = signedLat >= 0 ? 1 : -1;
      const dFromEdge = Math.abs(signedLat) - halfTotal;
      if (dFromEdge <= 0) {
        return bestPt.pos.y;
      }
      return sampleContinuousTerrainY(wx, wz, bestPt.pos.y, dFromEdge, side, bestPt.landmarkHint);
    },
    updateOceanCenter(playerPos: THREE.Vector3): void {
      const { minY, roadX } = computeMinRoadYNear(playerPos.z);
      oceanMesh.position.set(roadX + 460, SEA_LEVEL_Y, playerPos.z - 220);
      oceanMat.uniforms.uPlayerPos.value.copy(playerPos);
      oceanMat.uniforms.uRoadSafeX.value = roadX;
      oceanMat.uniforms.uRoadMinY.value = minY;
    },
    setOceanVisible(visible: boolean, colorHex?: string): void {
      oceanMesh.visible = visible;
      if (colorHex) {
        oceanMat.uniforms.uWaterColor.value.set(colorHex);
      }
    },
    setFoliageVisible(visible: boolean): void {
      foliageVisible = visible;
      for (const grp of chunkGroups.values()) {
        applyFoliageVisibility(grp);
      }
    },
    setStructureStyle(
      guardrailHex: string,
      guardrailMetalness: number,
      concreteHex: string,
      tunnelLightHex: string,
      tunnelLightEmissiveHex: string,
      tunnelLightIntensity: number,
    ): void {
      guardrail.color.set(guardrailHex);
      guardrail.metalness = guardrailMetalness;
      concrete.color.set(concreteHex);
      tunnelLight.color.set(tunnelLightHex);
      tunnelLight.emissive.set(tunnelLightEmissiveHex);
      tunnelLight.emissiveIntensity = tunnelLightIntensity;
      tunnelLightGlow.color.set(tunnelLightEmissiveHex);
    },
    getTunnelOcclusion(pos: THREE.Vector3): number {
      for (const chunk of lastChunks) {
        for (const pt of chunk.points) {
          if (pt.landmarkHint !== 'tunnel') continue;
          const dz = Math.abs(pt.pos.z - pos.z);
          if (dz < 11.5) {
            const dx = Math.abs(pt.pos.x - pos.x);
            const dy = pos.y - pt.pos.y;
            if (dx < pt.roadWidth * 0.68 + pt.shoulderWidth && dy > -2.0 && dy < 9.5) {
              return 1.0;
            }
          }
        }
      }
      return 0.0;
    },
    setTime(elapsedTime: number): void {
      foliage.setTime(elapsedTime);
      oceanMat.uniforms.uTime.value = elapsedTime;
    },
    dispose(): void {
      disposed = true;
      for (const grp of chunkGroups.values()) {
        root.remove(grp);
        disposeChunkGroup(grp);
      }
      chunkGroups.clear();
      lastChunks = [];
      scene.remove(root);
      oceanGeo.dispose();
      oceanMat.dispose();
      asphalt.dispose();
      terrain.dispose();
      foliage.dispose();
      guardrail.dispose();
      concrete.dispose();
      tunnelInterior.map?.dispose();
      tunnelInterior.normalMap?.dispose();
      tunnelInterior.roughnessMap?.dispose();
      tunnelInterior.dispose();
      vergeAlphaTex.dispose();
      gravelShoulder.dispose();
      markerOrange.dispose();
      tunnelLight.dispose();
      tunnelLightHousing.dispose();
      tunnelGlowTex.dispose();
      tunnelLightGlow.dispose();
    },
  };
}
