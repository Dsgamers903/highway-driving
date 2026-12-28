// World chunk visual manager: owns shared road/terrain/foliage materials
// and syncs Three.js meshes cleanly with incoming TrackChunk[] arrays.

import * as THREE from 'three';
import type { TrackChunk } from '../types';
import { createAsphaltPOMMaterial, type AsphaltMaterialController } from './asphaltShader';
import { createFoliageController, type FoliageController } from './foliage';
import { buildTrackChunkVisual, type RoadChunkMaterials } from './roadBuilder';
import { createTriplanarTerrainMaterial, type TerrainMaterialController } from './terrainShader';

export interface WorldVisualManager {
  readonly root: THREE.Group;
  readonly asphalt: AsphaltMaterialController;
  readonly terrain: TerrainMaterialController;
  readonly foliage: FoliageController;
  syncChunks(chunks: TrackChunk[], foliageDensity: number): void;
  getChunks(): TrackChunk[];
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

export function createWorldVisualManager(scene: THREE.Scene): WorldVisualManager {
  const root = new THREE.Group();
  root.name = 'visuals-world-root';
  scene.add(root);

  const asphalt = createAsphaltPOMMaterial();
  const terrain = createTriplanarTerrainMaterial();
  const foliage = createFoliageController();

  // Mark shared instanced geometries so per-chunk disposal skips them
  foliage.treeCanopyGeo.userData.shared = true;
  foliage.treeTrunkGeo.userData.shared = true;
  foliage.shrubGeo.userData.shared = true;

  const guardrail = new THREE.MeshStandardMaterial({
    color: '#c4ccd4',
    roughness: 0.45,
    metalness: 0.58,
  });
  const concrete = new THREE.MeshStandardMaterial({
    color: '#8f8b83',
    roughness: 0.9,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const markerOrange = new THREE.MeshStandardMaterial({
    color: '#df7b2c',
    emissive: '#a84f0f',
    emissiveIntensity: 0.18,
    roughness: 0.55,
  });
  const tunnelLight = new THREE.MeshStandardMaterial({
    color: '#fff4d4',
    emissive: '#ffd285',
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });

  const sharedMats: RoadChunkMaterials = {
    asphalt: asphalt.material,
    terrain: terrain.material,
    guardrail,
    concrete,
    markerOrange,
    tunnelLight,
    foliage,
  };

  // Distant sunlit coastal valley ocean plane for Big Sur horizon depth
  const oceanGeo = new THREE.PlaneGeometry(1400, 1600);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: '#326b91',
    roughness: 0.22,
    metalness: 0.55,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(220, -14, 0);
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
    updateOceanCenter(playerPos: THREE.Vector3): void {
      oceanMesh.position.set(playerPos.x + 260, -14, playerPos.z - 220);
    },
    setOceanVisible(visible: boolean, colorHex?: string): void {
      oceanMesh.visible = visible;
      if (colorHex) oceanMat.color.set(colorHex);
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
    },
    getTunnelOcclusion(pos: THREE.Vector3): number {
      for (const chunk of lastChunks) {
        for (const pt of chunk.points) {
          if (pt.landmarkHint !== 'tunnel') continue;
          const dz = Math.abs(pt.pos.z - pos.z);
          if (dz < 9.5) {
            const dx = Math.abs(pt.pos.x - pos.x);
            if (dx < pt.roadWidth * 0.65 + pt.shoulderWidth) {
              return 1.0;
            }
          }
        }
      }
      return 0.0;
    },
    setTime(elapsedTime: number): void {
      foliage.setTime(elapsedTime);
    },
    dispose(): void {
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
      markerOrange.dispose();
      tunnelLight.dispose();
      void lastChunks;
    },
  };
}
