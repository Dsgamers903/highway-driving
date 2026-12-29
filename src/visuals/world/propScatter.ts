// Places the 4 downloaded CC0 Poly Haven glTF prop models into the active scene:
//   - shrub_02                 -> Chill Morning & Japanese Spring embankments
//   - concrete_road_barrier_02 -> Chill Morning approaches & Night Dystopian expressway
//   - street_lamp_01           -> Night Dystopian elevated expressway
//   - wooden_lantern_01        -> Japanese Spring touge shrine/scenic pullouts
// Models load asynchronously once, are ground-aligned via bounding box, and
// sync/dispose cleanly with TrackChunk streaming and preset switches.

import * as THREE from 'three';
import type { PresetId, TrackChunk } from '../types';
import { loadPropModel, type LoadedPropModel } from './assetLibrary';
import { sampleContinuousTerrainY, sampleGlobalHintWeights } from './terrainField';

export type PropSlug =
  | 'shrub_02'
  | 'concrete_road_barrier_02'
  | 'street_lamp_01'
  | 'wooden_lantern_01';

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

interface NormalizedProp {
  template: THREE.Group;
  yOffset: number;
  targetScale: number;
}

const TARGET_HEIGHT: Record<PropSlug, number> = {
  shrub_02: 1.35,
  concrete_road_barrier_02: 0.92,
  street_lamp_01: 6.2,
  wooden_lantern_01: 0.72,
};

const normalizedCache = new Map<PropSlug, Promise<NormalizedProp | null>>();

function getNormalizedProp(slug: PropSlug): Promise<NormalizedProp | null> {
  const existing = normalizedCache.get(slug);
  if (existing) return existing;

  const p = loadPropModel(slug).then((loaded: LoadedPropModel | null) => {
    if (!loaded) return null;
    // shrub_02.gltf packs 4 full LOD0 shrubs side-by-side (27,254 tris total).
    // Extract the single lightest variant (shrub_02_b, 5,242 tris) and re-center it.
    let template: THREE.Group = loaded.scene;
    if (slug === 'shrub_02') {
      const single = loaded.scene.getObjectByName('shrub_02_b');
      if (single) {
        const wrapper = new THREE.Group();
        const clone = single.clone(true);
        const sBox = new THREE.Box3().setFromObject(clone);
        const sCenter = new THREE.Vector3();
        sBox.getCenter(sCenter);
        clone.position.x -= sCenter.x;
        clone.position.z -= sCenter.z;
        wrapper.add(clone);
        template = wrapper;
      }
    }
    const box = new THREE.Box3().setFromObject(template);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDimY = Math.max(0.05, size.y);
    const targetScale = TARGET_HEIGHT[slug] / maxDimY;
    const yOffset = -box.min.y * targetScale;
    return {
      template,
      yOffset,
      targetScale,
    };
  });

  normalizedCache.set(slug, p);
  return p;
}

export interface PresetPropScatter {
  syncChunks(chunks: TrackChunk[]): void;
  dispose(): void;
}

export function createPresetPropScatter(
  scene: THREE.Scene,
  presetId: PresetId,
  initialChunks: TrackChunk[],
): PresetPropScatter {
  const root = new THREE.Group();
  root.name = `gltf-props-${presetId}`;
  scene.add(root);

  const loadedModels = new Map<PropSlug, NormalizedProp>();
  const chunkGroups = new Map<number, THREE.Group>();
  let latestChunks: TrackChunk[] = initialChunks;
  let disposed = false;

  const neededSlugs: PropSlug[] =
    presetId === 'night-dystopian'
      ? ['concrete_road_barrier_02', 'street_lamp_01']
      : presetId === 'japanese-spring'
        ? ['shrub_02', 'wooden_lantern_01']
        : ['shrub_02', 'concrete_road_barrier_02'];

  const upWorld = new THREE.Vector3(0, 1, 0);

  function cloneProp(slug: PropSlug, scaleJitter = 1.0): THREE.Group | null {
    const entry = loadedModels.get(slug);
    if (!entry) return null;
    const clone = entry.template.clone(true);
    const s = entry.targetScale * scaleJitter;
    clone.scale.setScalar(s);
    clone.userData.yOffset = entry.yOffset * scaleJitter;
    return clone;
  }

  function buildChunkProps(chunk: TrackChunk): THREE.Group {
    const grp = new THREE.Group();
    const pts = chunk.points;
    if (pts.length < 2) return grp;

    const bankQuat = new THREE.Quaternion();

    for (let i = 0; i < pts.length; i += 2) {
      const pt = pts[i];
      const weights = sampleGlobalHintWeights(pt.pos.z, pt.landmarkHint);
      if (weights.tunnel > 0.4) continue;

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

      if (presetId === 'night-dystopian') {
        // Place real CC0 concrete jersey barriers at sparse hero intervals (LOD0 = 23.8K tris each)
        if (i === 4) {
          for (const side of [-1, 1] as const) {
            const barrier = cloneProp('concrete_road_barrier_02', 1.0);
            if (barrier) {
              const bx = pos.x + right.x * side * (halfTotal + 0.12);
              const bz = pos.z + right.z * side * (halfTotal + 0.12);
              barrier.position.set(bx, pos.y + (barrier.userData.yOffset as number), bz);
              barrier.quaternion.copy(basisQuat);
              grp.add(barrier);
            }
          }
        }
        // Place one real CC0 detailed street lamp per chunk (LOD0 = 30.6K tris each)
        if (i === 2) {
          const side: -1 | 1 = Math.abs(chunk.id) % 2 === 0 ? -1 : 1;
          const lamp = cloneProp('street_lamp_01', 1.05);
          if (lamp) {
            const lx = pos.x + right.x * side * (halfTotal + 1.15);
            const lz = pos.z + right.z * side * (halfTotal + 1.15);
            lamp.position.set(lx, pos.y + (lamp.userData.yOffset as number), lz);
            lamp.quaternion.copy(basisQuat);
            lamp.rotateY(side === -1 ? -Math.PI * 0.5 : Math.PI * 0.5);
            grp.add(lamp);
          }
        }
      } else if (presetId === 'japanese-spring') {
        // Real CC0 shrub_02_b hero undergrowth accents (single variant = 5.2K tris)
        if (weights.overpass < 0.35 && (i === 2 || i === 6)) {
          const side: -1 | 1 = i === 2 ? -1 : 1;
          const r = hash(Math.round(-pt.pos.z) * 13 + side * 7);
          const d = 1.9 + r * 4.5;
          const sx = pos.x + flatRight.x * side * (halfTotal + 0.04 + d);
          const sz = pos.z + flatRight.z * side * (halfTotal + 0.04 + d);
          const sy = sampleContinuousTerrainY(sx, sz, pos.y, d, side, pt.landmarkHint);
          const shrub = cloneProp('shrub_02', 0.85 + r * 0.7);
          if (shrub) {
            shrub.position.set(sx, sy + (shrub.userData.yOffset as number) - 0.14, sz);
            shrub.rotation.y = r * Math.PI * 2;
            grp.add(shrub);
          }
        }
        // Real CC0 wooden_lantern_01 atop stone plinths along scenic spots
        if (i === 4) {
          for (const side of [-1, 1] as const) {
            const lantern = cloneProp('wooden_lantern_01', 1.0);
            if (lantern) {
              const lx = pos.x + flatRight.x * side * (halfTotal + 0.55);
              const lz = pos.z + flatRight.z * side * (halfTotal + 0.55);
              lantern.position.set(lx, pos.y + 1.15 + (lantern.userData.yOffset as number), lz);
              lantern.quaternion.copy(basisQuat);
              grp.add(lantern);
            }
          }
        }
      } else {
        // chill-morning: sparse hero shrub_02_b accents + concrete_road_barrier_02 on overpass approaches
        if (weights.overpass < 0.35 && (i === 2 || i === 6)) {
          const side: -1 | 1 = i === 2 ? -1 : 1;
          const r = hash(Math.round(-pt.pos.z) * 17 + side * 11);
          const d = 2.4 + r * 6.5;
          const sx = pos.x + flatRight.x * side * (halfTotal + 0.04 + d);
          const sz = pos.z + flatRight.z * side * (halfTotal + 0.04 + d);
          const sy = sampleContinuousTerrainY(sx, sz, pos.y, d, side, pt.landmarkHint);
          const shrub = cloneProp('shrub_02', 0.9 + r * 0.8);
          if (shrub) {
            shrub.position.set(sx, sy + (shrub.userData.yOffset as number) - 0.18, sz);
            shrub.rotation.y = r * Math.PI * 2;
            grp.add(shrub);
          }
        }
        if (weights.overpass > 0.35 && i === 4) {
          for (const side of [-1, 1] as const) {
            const barrier = cloneProp('concrete_road_barrier_02', 0.95);
            if (barrier) {
              const bx = pos.x + right.x * side * (halfTotal + 0.05);
              const bz = pos.z + right.z * side * (halfTotal + 0.05);
              barrier.position.set(bx, pos.y + (barrier.userData.yOffset as number), bz);
              barrier.quaternion.copy(basisQuat);
              grp.add(barrier);
            }
          }
        }
      }
    }

    return grp;
  }

  function rebuildMissing(chunks: TrackChunk[]): void {
    latestChunks = chunks;
    const activeIds = new Set(chunks.map((c) => c.id));
    for (const [id, grp] of chunkGroups.entries()) {
      if (!activeIds.has(id)) {
        root.remove(grp);
        chunkGroups.delete(id);
      }
    }
    if (loadedModels.size === 0) return;
    for (const chunk of chunks) {
      if (!chunkGroups.has(chunk.id)) {
        const grp = buildChunkProps(chunk);
        chunkGroups.set(chunk.id, grp);
        root.add(grp);
      }
    }
  }

  // Load needed CC0 glTF models asynchronously and populate active chunks once ready
  void Promise.all(
    neededSlugs.map(async (slug) => {
      const prop = await getNormalizedProp(slug);
      if (prop && !disposed) loadedModels.set(slug, prop);
    }),
  ).then(() => {
    if (disposed || loadedModels.size === 0) return;
    // Clear any partial groups & populate cleanly with all loaded props
    for (const grp of chunkGroups.values()) root.remove(grp);
    chunkGroups.clear();
    rebuildMissing(latestChunks);
  });

  return {
    syncChunks(chunks: TrackChunk[]): void {
      if (disposed) return;
      rebuildMissing(chunks);
    },
    dispose(): void {
      disposed = true;
      for (const grp of chunkGroups.values()) root.remove(grp);
      chunkGroups.clear();
      scene.remove(root);
    },
  };
}
