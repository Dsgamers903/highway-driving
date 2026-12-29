// Continuous spline-driven highway chunk geometry builder.
// Uses pure world-space terrain heights (terrainField.ts) so adjacent chunk
// boundaries share bit-identical vertices/heights/normals — zero cracks, zero
// floating ribbons, zero 80m walls, and clean continuous tunnel bores & portals.

import * as THREE from 'three';
import type { TrackChunk, TrackPoint } from '../types';
import type { FoliageController } from './foliage';
import {
  sampleContinuousTerrainNormal,
  sampleContinuousTerrainY,
  sampleGlobalHintWeights,
} from './terrainField';

export interface RoadChunkMaterials {
  asphalt: THREE.ShaderMaterial;
  terrain: THREE.ShaderMaterial;
  guardrail: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  tunnelInterior: THREE.MeshStandardMaterial;
  markerOrange: THREE.MeshStandardMaterial;
  tunnelLight: THREE.MeshStandardMaterial;
  foliage: FoliageController;
}

interface FrameSample {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  flatRight: THREE.Vector3;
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

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    const pos = new THREE.Vector3(pt.pos.x, pt.pos.y, pt.pos.z);
    // Use world -Z directly for seamless UV continuity across chunk boundaries
    const arcLength = -pt.pos.z;

    const tangent = new THREE.Vector3(pt.tangent.x, pt.tangent.y, pt.tangent.z).normalize();
    const flatRight = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
    const right = flatRight.clone();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    bankQuat.setFromAxisAngle(tangent, pt.bankAngle);
    right.applyQuaternion(bankQuat);
    up.applyQuaternion(bankQuat);

    frames.push({
      pos,
      tangent,
      right,
      up,
      flatRight,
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
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const baseOffset = side * (f.halfTotalWidth + 0.14);
    const pBottom = f.pos
      .clone()
      .addScaledVector(f.right, baseOffset)
      .addScaledVector(f.up, height - thickness * 0.5);
    const pTop = f.pos
      .clone()
      .addScaledVector(f.right, baseOffset)
      .addScaledVector(f.up, height + thickness * 0.5);

    positions.push(pBottom.x, pBottom.y, pBottom.z, pTop.x, pTop.y, pTop.z);
    const u = f.arcLength / 6.0;
    uvs.push(u, 0, u, 1);

    if (i < frames.length - 1) {
      const b = i * 2;
      // Double-sided via mirrored indices so guardrails stay visible from both sides
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds one continuous terrain skirt on side (-1 left or +1 right).
 * Strictly uses world-space coordinates + sampleContinuousTerrainY so adjacent
 * chunks share EXACT boundary vertices and NEVER form cracks or vertical fins.
 */
function buildTerrainSide(
  frames: FrameSample[],
  side: -1 | 1,
  material: THREE.Material,
): THREE.Mesh {
  const distances = [-0.4, 1.5, 4.5, 10.0, 18.0, 30.0, 48.0, 74.0, 110.0, 160.0];
  const crossSteps = distances.length;

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const edgeX = f.pos.x + f.flatRight.x * side * (f.halfTotalWidth + 0.04);
    const edgeZ = f.pos.z + f.flatRight.z * side * (f.halfTotalWidth + 0.04);

    for (let j = 0; j < crossSteps; j += 1) {
      const d = distances[j];
      const wx = edgeX + f.flatRight.x * side * d;
      const wz = edgeZ + f.flatRight.z * side * d;
      const safeD = Math.max(0, d);
      const wy = sampleContinuousTerrainY(wx, wz, f.pos.y, safeD, side, f.hint);
      const [nx, ny, nz] = sampleContinuousTerrainNormal(
        wx,
        wz,
        f.pos.y,
        safeD,
        side,
        f.flatRight.x,
        f.flatRight.z,
        f.hint,
      );
      positions.push(wx, wy, wz);
      normals.push(nx, ny, nz);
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

  // Downward seam skirts at chunk boundary rows (i = 0, i = last) & far edge to hide sub-pixel cracks
  const skirtDrop = 4.5;
  const addSkirtAlongRow = (rowIdx: number): void => {
    const baseVertexCount = positions.length / 3;
    const f = frames[rowIdx];
    const edgeX = f.pos.x + f.flatRight.x * side * (f.halfTotalWidth + 0.04);
    const edgeZ = f.pos.z + f.flatRight.z * side * (f.halfTotalWidth + 0.04);

    for (let j = 0; j < crossSteps; j += 1) {
      const d = distances[j];
      const wx = edgeX + f.flatRight.x * side * d;
      const wz = edgeZ + f.flatRight.z * side * d;
      const wy = sampleContinuousTerrainY(wx, wz, f.pos.y, Math.max(0, d), side, f.hint);
      positions.push(wx, wy, wz, wx, wy - skirtDrop, wz);
      normals.push(0, 1, 0, 0, 1, 0);
      if (j < crossSteps - 1) {
        const p = baseVertexCount + j * 2;
        indices.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
      }
    }
  };
  addSkirtAlongRow(0);
  addSkirtAlongRow(frames.length - 1);

  // Far-edge downward skirt (prevents sky gaps under terrain silhouette at wide free-cam zoom)
  const farBase = positions.length / 3;
  const lastD = distances[crossSteps - 1];
  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const edgeX = f.pos.x + f.flatRight.x * side * (f.halfTotalWidth + 0.04);
    const edgeZ = f.pos.z + f.flatRight.z * side * (f.halfTotalWidth + 0.04);
    const wx = edgeX + f.flatRight.x * side * lastD;
    const wz = edgeZ + f.flatRight.z * side * lastD;
    const wy = sampleContinuousTerrainY(wx, wz, f.pos.y, lastD, side, f.hint);
    positions.push(wx, wy, wz, wx, wy - 18.0, wz);
    normals.push(f.flatRight.x * side, 0, f.flatRight.z * side, f.flatRight.x * side, 0, f.flatRight.z * side);
    if (i < frames.length - 1) {
      const p = farBase + i * 2;
      indices.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds clean concrete tunnel bores with vertical lower retaining walls,
 * smooth arched vault ceiling, recessed ceiling strip lighting, and solid
 * portal collar frames at open tunnel entrances/exits.
 */
function buildTunnelBore(
  frames: FrameSample[],
  interiorMat: THREE.Material,
  portalMat: THREE.Material,
  lightMat: THREE.Material,
): THREE.Group {
  const grp = new THREE.Group();
  const arcSegments = 16;

  // Detect contiguous tunnel spans inside this chunk
  let spanStart = -1;
  const flushSpan = (start: number, end: number): void => {
    if (end - start < 1) return;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const ringStride = arcSegments + 1;

    for (let i = start; i <= end; i += 1) {
      const f = frames[i];
      const innerHalfW = f.halfTotalWidth + 0.55;
      const archH = 7.2;

      for (let a = 0; a <= arcSegments; a += 1) {
        const t = a / arcSegments;
        const theta = t * Math.PI; // 0 (right) -> PI (left)
        const rx = Math.cos(theta) * innerHalfW;
        const ry = Math.sin(theta) * archH + 0.1;
        const p = f.pos.clone().addScaledVector(f.right, rx).addScaledVector(f.up, ry);
        positions.push(p.x, p.y, p.z);
        uvs.push(t * 4.0, f.arcLength / 10.0);
      }

      if (i < end) {
        const row = (i - start) * ringStride;
        for (let a = 0; a < arcSegments; a += 1) {
          const p0 = row + a;
          const p1 = p0 + 1;
          const p2 = p0 + ringStride;
          const p3 = p2 + 1;
          // Inside-facing normal + outside-facing normal for crisp double-walled vault
          indices.push(p0, p2, p1, p1, p2, p3);
          indices.push(p0, p1, p2, p1, p3, p2);
        }
      }
    }

    const vaultGeo = new THREE.BufferGeometry();
    vaultGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    vaultGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    vaultGeo.setIndex(indices);
    vaultGeo.computeVertexNormals();

    const shell = new THREE.Mesh(vaultGeo, interiorMat);
    shell.receiveShadow = true;
    grp.add(shell);

    // Solid concrete portal headwall + flared retaining wing walls + lit portal rim beacons
    const addPortalHeadwall = (idx: number, isEntrance: boolean): void => {
      const f = frames[idx];
      const hw = f.halfTotalWidth + 0.6;
      const archH = 7.3;

      // Single closed U-shaped arch portal polygon (no hole touching bottom edge -> guaranteed open bore!)
      const shape = new THREE.Shape();
      const outerW = hw + 3.4;
      const outerH = archH + 2.8;
      shape.moveTo(-outerW, -0.4);
      shape.lineTo(-hw, -0.4);
      for (let a = 18; a >= 0; a -= 1) {
        const th = (a / 18) * Math.PI;
        shape.lineTo(Math.cos(th) * hw, Math.sin(th) * archH + 0.05);
      }
      shape.lineTo(hw, -0.4);
      shape.lineTo(outerW, -0.4);
      shape.lineTo(outerW, outerH);
      shape.lineTo(-outerW, outerH);
      shape.closePath();

      const wallGeo = new THREE.ExtrudeGeometry(shape, {
        depth: 1.4,
        bevelEnabled: true,
        bevelThickness: 0.14,
        bevelSize: 0.12,
        bevelSegments: 2,
      });
      wallGeo.translate(0, 0, -0.7);
      const wall = new THREE.Mesh(wallGeo, portalMat);
      wall.position.copy(f.pos);
      const lookMat = new THREE.Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate());
      wall.quaternion.setFromRotationMatrix(lookMat);
      wall.castShadow = true;
      wall.receiveShadow = true;
      grp.add(wall);

      // Flared concrete retaining wing walls guiding the road into/out of the bore
      const wingGeo = new THREE.BoxGeometry(0.9, 5.2, 7.5);
      for (const side of [-1, 1] as const) {
        const wing = new THREE.Mesh(wingGeo, portalMat);
        const dirSign = isEntrance ? -1 : 1;
        wing.position
          .copy(f.pos)
          .addScaledVector(f.right, side * (hw + 2.2))
          .addScaledVector(f.tangent, dirSign * 3.6)
          .addScaledVector(f.up, 2.2);
        wing.quaternion.copy(wall.quaternion);
        wing.rotateY(side * dirSign * -0.28);
        wing.castShadow = true;
        wing.receiveShadow = true;
        grp.add(wing);
      }

      // Lit portal brow marker bar (keeps night-dystopian tunnel entrances readable, never black blobs!)
      const browGeo = new THREE.BoxGeometry(hw * 1.45, 0.28, 0.28);
      const brow = new THREE.Mesh(browGeo, lightMat);
      brow.position
        .copy(f.pos)
        .addScaledVector(f.up, archH + 0.85)
        .addScaledVector(f.tangent, isEntrance ? -0.78 : 0.78);
      brow.quaternion.copy(wall.quaternion);
      grp.add(brow);
    };

    if (start > 0) addPortalHeadwall(start, true);
    if (end < frames.length - 1) addPortalHeadwall(end, false);

    // Continuous warm ceiling light fixtures inside tunnel bore
    const lampGeo = new THREE.BoxGeometry(2.2, 0.16, 1.6);
    for (let i = start; i <= end; i += 2) {
      const f = frames[i];
      const lamp = new THREE.Mesh(lampGeo, lightMat);
      lamp.position.copy(f.pos).addScaledVector(f.up, 7.05);
      const lookMat = new THREE.Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate());
      lamp.quaternion.setFromRotationMatrix(lookMat);
      grp.add(lamp);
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

  return grp;
}

export function buildTrackChunkVisual(
  chunk: TrackChunk,
  mats: RoadChunkMaterials,
  foliageDensity: number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `track-chunk-${chunk.id}`;
  if (chunk.points.length < 2) return group;

  const frames = computeFrames(chunk.points);

  // 1. Extruded photo-scanned POM asphalt road ribbon
  const roadMesh = buildRibbonMesh(frames, mats.asphalt, true);
  group.add(roadMesh);

  // 2. Concrete road deck skirt (eliminates any visible underside or edge gap)
  const deckPositions: number[] = [];
  const deckUvs: number[] = [];
  const deckIndices: number[] = [];
  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    const hw = f.halfTotalWidth + 0.35;
    const lTop = f.pos.clone().addScaledVector(f.right, -hw);
    const lBot = lTop.clone().addScaledVector(f.up, -1.65);
    const rTop = f.pos.clone().addScaledVector(f.right, hw);
    const rBot = rTop.clone().addScaledVector(f.up, -1.65);
    const vCoord = f.arcLength / 6.0;
    deckPositions.push(
      lTop.x, lTop.y, lTop.z,
      lBot.x, lBot.y, lBot.z,
      rTop.x, rTop.y, rTop.z,
      rBot.x, rBot.y, rBot.z,
    );
    deckUvs.push(0, vCoord, 1, vCoord, 0, vCoord, 1, vCoord);
    if (i < frames.length - 1) {
      const b = i * 4;
      deckIndices.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
      deckIndices.push(b + 2, b + 3, b + 6, b + 3, b + 7, b + 6);
    }
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPositions, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUvs, 2));
  deckGeo.setIndex(deckIndices);
  deckGeo.computeVertexNormals();
  const deckMesh = new THREE.Mesh(deckGeo, mats.concrete);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  // 3. Continuous steel W-beam guardrails
  group.add(buildRailRibbon(frames, -1, 0.72, 0.34, mats.guardrail));
  group.add(buildRailRibbon(frames, 1, 0.72, 0.34, mats.guardrail));

  const postMatrices: THREE.Matrix4[] = [];
  const markerMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < frames.length; i += 2) {
    const f = frames[i];
    for (const side of [-1, 1] as const) {
      const p = f.pos
        .clone()
        .addScaledVector(f.right, side * (f.halfTotalWidth + 0.2))
        .addScaledVector(f.up, 0.42);
      dummy.position.copy(p);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMatrices.push(dummy.matrix.clone());
    }

    if (i % 4 === 0) {
      const mPos = f.pos
        .clone()
        .addScaledVector(f.right, f.halfTotalWidth + 0.72)
        .addScaledVector(f.up, 0.56);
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
    const markerGeo = new THREE.BoxGeometry(0.14, 1.05, 0.14);
    const markerInst = new THREE.InstancedMesh(markerGeo, mats.markerOrange, markerMatrices.length);
    markerInst.castShadow = true;
    for (let i = 0; i < markerMatrices.length; i += 1) markerInst.setMatrixAt(i, markerMatrices[i]);
    markerInst.instanceMatrix.needsUpdate = true;
    group.add(markerInst);
  }

  // 4. Continuous world-space triplanar terrain skirts on both sides (zero chunk seams!)
  group.add(buildTerrainSide(frames, -1, mats.terrain));
  group.add(buildTerrainSide(frames, 1, mats.terrain));

  // 5. Overpass piers & clean continuous tunnel bore/portal
  const pierGeo = new THREE.BoxGeometry(1.6, 24, 1.6);
  for (let i = 0; i < frames.length; i += 3) {
    const f = frames[i];
    if (sampleGlobalHintWeights(f.pos.z, f.hint).overpass > 0.55) {
      for (const side of [-1, 1] as const) {
        const pier = new THREE.Mesh(pierGeo, mats.concrete);
        const pierPos = f.pos
          .clone()
          .addScaledVector(f.flatRight, side * (f.halfTotalWidth * 0.65))
          .add(new THREE.Vector3(0, -13.2, 0));
        pier.position.copy(pierPos);
        pier.castShadow = true;
        pier.receiveShadow = true;
        group.add(pier);
      }
    }
  }

  const tunnelBore = buildTunnelBore(frames, mats.tunnelInterior, mats.concrete, mats.tunnelLight);
  if (tunnelBore.children.length > 0) {
    group.add(tunnelBore);
  }

  // 6. Instanced wind-swaying foliage grounded strictly via sampleContinuousTerrainY
  const treeMatrices: THREE.Matrix4[] = [];
  const shrubMatrices: THREE.Matrix4[] = [];
  const density = THREE.MathUtils.clamp(foliageDensity, 0, 1);

  if (density > 0.01) {
    for (let i = 0; i < frames.length; i += 1) {
      const f = frames[i];
      const weights = sampleGlobalHintWeights(f.pos.z, f.hint);
      if (weights.overpass > 0.4 || weights.tunnel > 0.4) continue;

      for (const side of [-1, 1] as const) {
        const rBase = Math.round(-f.pos.z) * 19 + (side === 1 ? 13 : 7);
        const h1 = hashSeed(rBase);
        const h2 = hashSeed(rBase + 1);
        const h3 = hashSeed(rBase + 2);

        if (h1 < 0.48 * density) {
          const dFromEdge = 6.5 + h2 * 22.0;
          const distOut = f.halfTotalWidth + 0.04 + dFromEdge;
          const tx = f.pos.x + f.flatRight.x * side * distOut;
          const tz = f.pos.z + f.flatRight.z * side * distOut;
          const ty = sampleContinuousTerrainY(tx, tz, f.pos.y, dFromEdge, side, f.hint) - 0.35;

          const scale = 0.8 + h3 * 0.95;
          dummy.position.set(tx, ty, tz);
          dummy.rotation.set(0, h2 * Math.PI * 2, 0);
          dummy.scale.set(scale, scale * (0.9 + h1 * 0.45), scale);
          dummy.updateMatrix();
          treeMatrices.push(dummy.matrix.clone());
        }

        if (h2 < 0.52 * density) {
          const dFromEdge = 2.4 + h3 * 8.5;
          const distOut = f.halfTotalWidth + 0.04 + dFromEdge;
          const sx = f.pos.x + f.flatRight.x * side * distOut;
          const sz = f.pos.z + f.flatRight.z * side * distOut;
          const sy = sampleContinuousTerrainY(sx, sz, f.pos.y, dFromEdge, side, f.hint) - 0.28;

          const sScale = 0.72 + h1 * 0.78;
          dummy.position.set(sx, sy, sz);
          dummy.rotation.set(0, h3 * Math.PI * 2, 0);
          dummy.scale.set(sScale, sScale * 0.85, sScale);
          dummy.updateMatrix();
          shrubMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  if (treeMatrices.length > 0) {
    // High-detail instanced alpha-card bough pine + bark_brown_02 trunk (near camera)
    const highGroup = new THREE.Group();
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
    // Far-distance LOD: Blender pine_lod.glb (188 tris/tree, single draw call)
    const lodInst = new THREE.InstancedMesh(
      mats.foliage.treeLodGeo,
      mats.foliage.lodMaterial,
      treeMatrices.length,
    );
    for (let i = 0; i < treeMatrices.length; i += 1) {
      canopyInst.setMatrixAt(i, treeMatrices[i]);
      trunkInst.setMatrixAt(i, treeMatrices[i]);
      lodInst.setMatrixAt(i, treeMatrices[i]);
    }
    canopyInst.instanceMatrix.needsUpdate = true;
    trunkInst.instanceMatrix.needsUpdate = true;
    lodInst.instanceMatrix.needsUpdate = true;
    highGroup.add(canopyInst, trunkInst);

    const chunkMid = frames[Math.floor(frames.length / 2)].pos;
    const lod = new THREE.LOD();
    lod.position.copy(chunkMid);
    // Offset child meshes back into world coordinates relative to chunk midpoint
    highGroup.position.copy(chunkMid).negate();
    lodInst.position.copy(chunkMid).negate();
    lod.addLevel(highGroup, 0);
    lod.addLevel(lodInst, mats.foliage.lodSwapDistance);
    group.add(lod);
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

  return group;
}
