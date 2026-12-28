// Spline-driven highway chunk geometry builder.
// Extrudes road asphalt, shoulders, W-beam guardrails, triplanar terrain/cliffs,
// overpass bridge parapets, tunnel arches, and instanced foliage directly from
// TrackChunk spline points and bankAngle so visuals match physics 1:1.

import * as THREE from 'three';
import type { TrackChunk, TrackPoint } from '../types';
import type { FoliageController } from './foliage';

export interface RoadChunkMaterials {
  asphalt: THREE.ShaderMaterial;
  terrain: THREE.ShaderMaterial;
  guardrail: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  markerOrange: THREE.MeshStandardMaterial;
  tunnelLight: THREE.MeshStandardMaterial;
  foliage: FoliageController;
}

interface FrameSample {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  bankAngle: number;
  halfTotalWidth: number;
  roadWidth: number;
  shoulderWidth: number;
  arcLength: number;
  hint: TrackPoint['landmarkHint'];
}

function hashSeed(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function computeFrames(points: TrackPoint[]): FrameSample[] {
  const frames: FrameSample[] = [];
  const upWorld = new THREE.Vector3(0, 1, 0);
  const bankQuat = new THREE.Quaternion();
  let arcLength = 0;

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    const pos = new THREE.Vector3(pt.pos.x, pt.pos.y, pt.pos.z);
    if (i > 0) {
      const prev = points[i - 1].pos;
      arcLength += Math.hypot(pt.pos.x - prev.x, pt.pos.y - prev.y, pt.pos.z - prev.z);
    }

    const tangent = new THREE.Vector3(pt.tangent.x, pt.tangent.y, pt.tangent.z).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    bankQuat.setFromAxisAngle(tangent, pt.bankAngle);
    right.applyQuaternion(bankQuat);
    up.applyQuaternion(bankQuat);

    frames.push({
      pos,
      tangent,
      right,
      up,
      bankAngle: pt.bankAngle,
      halfTotalWidth: pt.roadWidth * 0.5 + pt.shoulderWidth,
      roadWidth: pt.roadWidth,
      shoulderWidth: pt.shoulderWidth,
      arcLength,
      hint: pt.landmarkHint,
    });
  }

  return frames;
}

function buildRibbonMesh(
  frames: FrameSample[],
  material: THREE.Material,
  includeTangentAttr: boolean,
): THREE.Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const tangents: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const left = f.pos.clone().addScaledVector(f.right, -f.halfTotalWidth);
    const right = f.pos.clone().addScaledVector(f.right, f.halfTotalWidth);
    const vCoord = f.arcLength / 16.0;

    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    normals.push(f.up.x, f.up.y, f.up.z, f.up.x, f.up.y, f.up.z);
    uvs.push(0, vCoord, 1, vCoord);

    if (includeTangentAttr) {
      tangents.push(
        f.right.x, f.right.y, f.right.z,
        f.right.x, f.right.y, f.right.z,
      );
    }

    if (i < frames.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (includeTangentAttr) {
    geo.setAttribute('aTangent', new THREE.Float32BufferAttribute(tangents, 3));
  }
  geo.setIndex(indices);

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

function buildRailRibbon(
  frames: FrameSample[],
  side: -1 | 1,
  height: number,
  thickness: number,
  material: THREE.Material,
): THREE.Mesh {
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const baseOffset = side * (f.halfTotalWidth + 0.14);
    const pBottom = f.pos.clone().addScaledVector(f.right, baseOffset).addScaledVector(f.up, height - thickness * 0.5);
    const pTop = f.pos.clone().addScaledVector(f.right, baseOffset).addScaledVector(f.up, height + thickness * 0.5);

    positions.push(pBottom.x, pBottom.y, pBottom.z, pTop.x, pTop.y, pTop.z);
    if (i < frames.length - 1) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function computeHintWeights(frames: FrameSample[], idx: number): {
  cliff: number;
  valley: number;
  overpass: number;
  tunnel: number;
} {
  // Smooth box kernel across neighboring samples so landmark transitions roll naturally
  const radius = 5;
  let cliff = 0;
  let valley = 0;
  let overpass = 0;
  let tunnel = 0;
  let total = 0;

  for (let k = -radius; k <= radius; k += 1) {
    const clamped = Math.max(0, Math.min(frames.length - 1, idx + k));
    const w = radius + 1 - Math.abs(k);
    const h = frames[clamped].hint;
    if (h === 'coastal_cliff') cliff += w;
    else if (h === 'open_valley') valley += w;
    else if (h === 'overpass') overpass += w;
    else tunnel += w;
    total += w;
  }

  return {
    cliff: cliff / total,
    valley: valley / total,
    overpass: overpass / total,
    tunnel: tunnel / total,
  };
}

/** Single shared terrain height function used by BOTH mesh skirts and foliage placement. */
function sampleTerrainYDelta(
  weights: { cliff: number; valley: number; overpass: number; tunnel: number },
  side: -1 | 1,
  d: number,
  worldZ: number,
  chunkId: number,
): number {
  const edgeDrop = d < 0.5 ? -0.26 : 0;
  if (d <= 0.01) return -0.26;

  const noiseA = Math.sin(worldZ * 0.028 + d * 0.045 + chunkId * 0.04) * 3.4;
  const noiseB = Math.cos(worldZ * 0.062 - d * 0.075) * 1.6;
  const t = Math.min(1, d / 9.0); // smooth taper right next to shoulder

  // coastal_cliff: left rises into Big Sur ridge, right descends toward ocean
  const cliffY =
    side === -1
      ? Math.pow(d, 0.88) * 0.72 + Math.abs(noiseA) * 1.15 * t + noiseB * t
      : -d * 0.25 + noiseA * 0.3 * t - 0.55;

  // open_valley: gentle rolling sunlit hills
  const valleyY = (Math.sin(d * 0.045) * 5.8 + noiseA * 0.95 + d * 0.04 * side) * t - 0.2;

  // overpass: deep scenic drop far below elevated bridge deck
  const overpassY = -12.5 * t - Math.sin(d * 0.055) * 2.2 * t + noiseA * 0.4 * t;

  // tunnel: steep rock hillside wrapping over tunnel portal
  const tunnelY = d * 0.58 + Math.abs(noiseA) * 0.9 * t + 6.5 * Math.min(1, d / 16.0);

  return (
    edgeDrop +
    cliffY * weights.cliff +
    valleyY * weights.valley +
    overpassY * weights.overpass +
    tunnelY * weights.tunnel
  );
}

function buildTerrainSide(
  frames: FrameSample[],
  side: -1 | 1,
  chunkId: number,
  material: THREE.Material,
): THREE.Mesh {
  const crossSteps = 7;
  // Start slightly under the concrete deck (-0.45m) so there is zero seam gap
  const distances = [-0.45, 2.5, 9.0, 20.0, 38.0, 72.0, 125.0];

  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const weights = computeHintWeights(frames, i);
    const edge = f.pos.clone().addScaledVector(f.right, side * (f.halfTotalWidth + 0.05));
    const worldZ = f.pos.z;

    for (let j = 0; j < crossSteps; j += 1) {
      const d = distances[j];
      const lateral = side * d;
      const yDelta = sampleTerrainYDelta(weights, side, Math.max(0, d), worldZ, chunkId);

      const px = edge.x + f.right.x * lateral;
      const py = edge.y + yDelta;
      const pz = edge.z + f.right.z * lateral;
      positions.push(px, py, pz);
    }

    if (i < frames.length - 1) {
      for (let j = 0; j < crossSteps - 1; j += 1) {
        const a = i * crossSteps + j;
        const b = a + 1;
        const c = a + crossSteps;
        const dIdx = c + 1;
        if (side === 1) {
          indices.push(a, b, c, b, dIdx, c);
        } else {
          indices.push(a, c, b, b, c, dIdx);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

function buildContinuousTunnelVault(
  frames: FrameSample[],
  concreteMat: THREE.Material,
  lightMat: THREE.Material,
): THREE.Group {
  const vaultGroup = new THREE.Group();
  const arcSegments = 14;
  const radius = 9.8;

  // Collect contiguous tunnel spans
  let spanStart = -1;
  const flushSpan = (start: number, end: number): void => {
    if (end - start < 1) return;
    const positions: number[] = [];
    const indices: number[] = [];
    const ringStride = arcSegments + 1;

    for (let i = start; i <= end; i += 1) {
      const f = frames[i];
      for (let a = 0; a <= arcSegments; a += 1) {
        const theta = (a / arcSegments) * Math.PI;
        const rx = Math.cos(theta) * radius;
        const ry = Math.sin(theta) * (radius * 0.78);
        const p = f.pos
          .clone()
          .addScaledVector(f.right, rx)
          .addScaledVector(f.up, ry - 0.35);
        positions.push(p.x, p.y, p.z);
      }

      if (i < end) {
        const row = (i - start) * ringStride;
        for (let a = 0; a < arcSegments; a += 1) {
          const p0 = row + a;
          const p1 = p0 + 1;
          const p2 = p0 + ringStride;
          const p3 = p2 + 1;
          // Double-sided concrete vault
          indices.push(p0, p2, p1, p1, p2, p3);
        }
      }
    }

    const vaultGeo = new THREE.BufferGeometry();
    vaultGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    vaultGeo.setIndex(indices);
    vaultGeo.computeVertexNormals();
    const shell = new THREE.Mesh(vaultGeo, concreteMat);
    shell.receiveShadow = true;
    vaultGroup.add(shell);

    // Subtle recessed ceiling strip lights inside the vault
    const lampGeo = new THREE.BoxGeometry(2.6, 0.14, 0.38);
    for (let i = start + 1; i < end; i += 2) {
      const f = frames[i];
      const lamp = new THREE.Mesh(lampGeo, lightMat);
      lamp.position.copy(f.pos).addScaledVector(f.up, radius * 0.74 - 0.35);
      const lookMat = new THREE.Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate());
      lamp.quaternion.setFromRotationMatrix(lookMat);
      vaultGroup.add(lamp);
    }
  };

  for (let i = 0; i < frames.length; i += 1) {
    if (frames[i].hint === 'tunnel') {
      if (spanStart < 0) spanStart = i;
    } else if (spanStart >= 0) {
      flushSpan(spanStart, i - 1);
      spanStart = -1;
    }
  }
  if (spanStart >= 0) flushSpan(spanStart, frames.length - 1);

  return vaultGroup;
}

export function buildTrackChunkVisual(
  chunk: TrackChunk,
  mats: RoadChunkMaterials,
  foliageDensity: number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `track-chunk-${chunk.id}`;

  if (chunk.points.length < 2) {
    return group;
  }

  const frames = computeFrames(chunk.points);

  // 1. Extruded POM highway asphalt ribbon (exact match to TrackChunk spline + bankAngle)
  const roadMesh = buildRibbonMesh(frames, mats.asphalt, true);
  group.add(roadMesh);

  // 2. Concrete road sub-deck apron (gives thickness underneath banked edges & bridges)
  const deckPositions: number[] = [];
  const deckIndices: number[] = [];
  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const hw = f.halfTotalWidth + 0.35;
    const lTop = f.pos.clone().addScaledVector(f.right, -hw);
    const lBot = lTop.clone().addScaledVector(f.up, -1.35);
    const rTop = f.pos.clone().addScaledVector(f.right, hw);
    const rBot = rTop.clone().addScaledVector(f.up, -1.35);
    deckPositions.push(
      lTop.x, lTop.y, lTop.z,
      lBot.x, lBot.y, lBot.z,
      rTop.x, rTop.y, rTop.z,
      rBot.x, rBot.y, rBot.z,
    );
    if (i < frames.length - 1) {
      const b = i * 4;
      // Left wall
      deckIndices.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
      // Right wall
      deckIndices.push(b + 2, b + 3, b + 6, b + 3, b + 7, b + 6);
    }
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPositions, 3));
  deckGeo.setIndex(deckIndices);
  deckGeo.computeVertexNormals();
  const deckMesh = new THREE.Mesh(deckGeo, mats.concrete);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  // 3. Continuous steel guardrails following both edges
  group.add(buildRailRibbon(frames, -1, 0.72, 0.34, mats.guardrail));
  group.add(buildRailRibbon(frames, 1, 0.72, 0.34, mats.guardrail));

  // Instanced guardrail posts + occasional orange mile markers
  const postMatrices: THREE.Matrix4[] = [];
  const markerMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < frames.length; i += 2) {
    const f = frames[i];
    for (const side of [-1, 1] as const) {
      const p = f.pos
        .clone()
        .addScaledVector(f.right, side * (f.halfTotalWidth + 0.22))
        .addScaledVector(f.up, 0.42);
      dummy.position.copy(p);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMatrices.push(dummy.matrix.clone());
    }

    if (i % 8 === 0) {
      const mPos = f.pos
        .clone()
        .addScaledVector(f.right, f.halfTotalWidth + 0.75)
        .addScaledVector(f.up, 0.55);
      dummy.position.copy(mPos);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      markerMatrices.push(dummy.matrix.clone());
    }
  }

  if (postMatrices.length > 0) {
    const postGeo = new THREE.BoxGeometry(0.14, 0.9, 0.14);
    const postInst = new THREE.InstancedMesh(postGeo, mats.guardrail, postMatrices.length);
    postInst.castShadow = true;
    for (let i = 0; i < postMatrices.length; i += 1) postInst.setMatrixAt(i, postMatrices[i]);
    postInst.instanceMatrix.needsUpdate = true;
    group.add(postInst);
  }

  if (markerMatrices.length > 0) {
    const markerGeo = new THREE.BoxGeometry(0.16, 1.1, 0.16);
    const markerInst = new THREE.InstancedMesh(markerGeo, mats.markerOrange, markerMatrices.length);
    markerInst.castShadow = true;
    for (let i = 0; i < markerMatrices.length; i += 1) markerInst.setMatrixAt(i, markerMatrices[i]);
    markerInst.instanceMatrix.needsUpdate = true;
    group.add(markerInst);
  }

  // 4. Triplanar-mapped terrain & coastal cliffs on both sides
  group.add(buildTerrainSide(frames, -1, chunk.id, mats.terrain));
  group.add(buildTerrainSide(frames, 1, chunk.id, mats.terrain));

  // 5. Landmark-driven structural variety (overpass piers & continuous tunnel vault)
  const pierGeo = new THREE.BoxGeometry(1.5, 22, 1.5);
  for (let i = 0; i < frames.length; i += 4) {
    const f = frames[i];
    if (f.hint === 'overpass') {
      for (const side of [-1, 1] as const) {
        const pier = new THREE.Mesh(pierGeo, mats.concrete);
        const pierPos = f.pos
          .clone()
          .addScaledVector(f.right, side * (f.halfTotalWidth * 0.65))
          .add(new THREE.Vector3(0, -12.1, 0));
        pier.position.copy(pierPos);
        pier.castShadow = true;
        pier.receiveShadow = true;
        group.add(pier);
      }
    }
  }
  const tunnelVault = buildContinuousTunnelVault(frames, mats.concrete, mats.tunnelLight);
  if (tunnelVault.children.length > 0) {
    group.add(tunnelVault);
  }

  // 6. Instanced wind-swaying translucent trees & coastal shrubs grounded to exact terrain height
  const treeMatrices: THREE.Matrix4[] = [];
  const shrubMatrices: THREE.Matrix4[] = [];
  const density = THREE.MathUtils.clamp(foliageDensity, 0, 1);

  if (density > 0.01) {
    for (let i = 0; i < frames.length; i += 1) {
      const f = frames[i];
      if (f.hint === 'overpass' || f.hint === 'tunnel') continue;
      const weights = computeHintWeights(frames, i);

      for (const side of [-1, 1] as const) {
        const rBase = chunk.id * 97 + i * 31 + (side === 1 ? 13 : 7);
        const h1 = hashSeed(rBase);
        const h2 = hashSeed(rBase + 1);
        const h3 = hashSeed(rBase + 2);

        // Place trees further back along slopes, grounded directly on sampleTerrainYDelta
        if (h1 < 0.44 * density) {
          const skipCliffSide = f.hint === 'coastal_cliff' && side === -1 && h2 < 0.55;
          if (!skipCliffSide) {
            const dFromEdge = 7.5 + h2 * 24.0;
            const distOut = f.halfTotalWidth + 0.05 + dFromEdge;
            const tPos = f.pos.clone().addScaledVector(f.right, side * distOut);
            tPos.y += sampleTerrainYDelta(weights, side, dFromEdge, f.pos.z, chunk.id) - 0.35;

            const scale = 0.8 + h3 * 0.95;
            dummy.position.copy(tPos);
            dummy.rotation.set(0, h2 * Math.PI * 2, 0);
            dummy.scale.set(scale, scale * (0.9 + h1 * 0.45), scale);
            dummy.updateMatrix();
            treeMatrices.push(dummy.matrix.clone());
          }
        }

        // Low coastal shrubs embedded snugly into slopes (no rounded underside overhang)
        if (h2 < 0.55 * density) {
          const dFromEdge = 2.6 + h3 * 8.5;
          const distOut = f.halfTotalWidth + 0.05 + dFromEdge;
          const sPos = f.pos.clone().addScaledVector(f.right, side * distOut);
          sPos.y += sampleTerrainYDelta(weights, side, dFromEdge, f.pos.z, chunk.id) - 0.42;

          const sScale = 0.72 + h1 * 0.8;
          dummy.position.copy(sPos);
          dummy.rotation.set(0, h3 * Math.PI * 2, 0);
          dummy.scale.set(sScale, sScale * 0.85, sScale);
          dummy.updateMatrix();
          shrubMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  if (treeMatrices.length > 0) {
    const canopyInst = new THREE.InstancedMesh(
      mats.foliage.treeCanopyGeo,
      mats.foliage.canopyMaterial,
      treeMatrices.length,
    );
    const trunkInst = new THREE.InstancedMesh(
      mats.foliage.treeTrunkGeo,
      mats.foliage.trunkMaterial,
      treeMatrices.length,
    );
    for (let i = 0; i < treeMatrices.length; i += 1) {
      canopyInst.setMatrixAt(i, treeMatrices[i]);
      trunkInst.setMatrixAt(i, treeMatrices[i]);
    }
    canopyInst.instanceMatrix.needsUpdate = true;
    trunkInst.instanceMatrix.needsUpdate = true;
    group.add(canopyInst, trunkInst);
  }

  if (shrubMatrices.length > 0) {
    const shrubInst = new THREE.InstancedMesh(
      mats.foliage.shrubGeo,
      mats.foliage.canopyMaterial,
      shrubMatrices.length,
    );
    for (let i = 0; i < shrubMatrices.length; i += 1) {
      shrubInst.setMatrixAt(i, shrubMatrices[i]);
    }
    shrubInst.instanceMatrix.needsUpdate = true;
    group.add(shrubInst);
  }

  // Note: shared geometries/materials live on mats; dispose only chunk-unique geos on removal.
  group.userData.chunkUniqueGeometries = [pierGeo];

  return group;
}

export function disposeTrackChunkGroup(group: THREE.Group): void {
  const uniqueGeos = new Set<THREE.BufferGeometry>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
      if (obj.geometry) {
        uniqueGeos.add(obj.geometry);
      }
    }
  });
  for (const g of uniqueGeos) {
    // Only dispose chunk-owned geometries, never shared foliage/pier templates?
    // Actually foliage templates are shared across chunks, so protect them explicitly via userData.
    if (g.userData.shared === true) continue;
    g.dispose();
  }
}
