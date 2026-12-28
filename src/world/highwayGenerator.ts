import * as THREE from 'three';
import type { WorldGenerator } from './types';

const CHUNK_LENGTH = 80;
const CHUNKS_AHEAD = 8;
const CHUNKS_BEHIND = 2;
const ROAD_WIDTH = 14; // 3 lanes x 3.8m + generous shoulders
const SHOULDER_EXTRA = 1.6;
const GROUND_WIDTH = 620;

interface RoadChunk {
  index: number;
  group: THREE.Group;
}

export class HighwayGenerator implements WorldGenerator {
  public readonly id = 'highway' as const;
  public readonly label = 'Highway';
  public readonly maxLateralOffset = ROAD_WIDTH / 2 - 0.55;

  private readonly scene: THREE.Scene;
  private readonly chunks = new Map<number, RoadChunk>();
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly sharedMaterials: THREE.Material[] = [];

  private readonly roadGeo: THREE.PlaneGeometry;
  private readonly groundGeo: THREE.PlaneGeometry;
  private readonly shoulderLineGeo: THREE.PlaneGeometry;
  private readonly dashGeo: THREE.PlaneGeometry;
  private readonly railGeo: THREE.BoxGeometry;
  private readonly postGeo: THREE.BoxGeometry;
  private readonly markerPostGeo: THREE.BoxGeometry;

  private readonly asphaltMat: THREE.MeshStandardMaterial;
  private readonly groundMat: THREE.MeshStandardMaterial;
  private readonly lineWhiteMat: THREE.MeshStandardMaterial;
  private readonly railMat: THREE.MeshStandardMaterial;
  private readonly markerMat: THREE.MeshStandardMaterial;

  private lastChunkIndex = Number.NaN;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Plain matte geometries & materials shared across all chunks
    this.roadGeo = this.trackGeo(new THREE.PlaneGeometry(ROAD_WIDTH, CHUNK_LENGTH));
    this.roadGeo.rotateX(-Math.PI / 2);

    this.groundGeo = this.trackGeo(new THREE.PlaneGeometry(GROUND_WIDTH, CHUNK_LENGTH));
    this.groundGeo.rotateX(-Math.PI / 2);

    this.shoulderLineGeo = this.trackGeo(new THREE.PlaneGeometry(0.18, CHUNK_LENGTH));
    this.shoulderLineGeo.rotateX(-Math.PI / 2);

    this.dashGeo = this.trackGeo(new THREE.PlaneGeometry(0.16, 4.2));
    this.dashGeo.rotateX(-Math.PI / 2);

    this.railGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.34, CHUNK_LENGTH));
    this.postGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.85, 0.16));
    this.markerPostGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 1.15, 0.18));

    this.asphaltMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#3f454c',
        roughness: 0.92,
        metalness: 0.04,
      }),
    );

    this.groundMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#88a872',
        roughness: 0.98,
        metalness: 0.0,
      }),
    );

    this.lineWhiteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#eef2f5',
        roughness: 0.78,
        metalness: 0.0,
      }),
    );

    this.railMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#bcc3c9',
        roughness: 0.55,
        metalness: 0.35,
      }),
    );

    this.markerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#d98c3f',
        roughness: 0.65,
        metalness: 0.05,
      }),
    );

    this.update(0);
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.sharedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.sharedMaterials.push(mat);
    return mat;
  }

  private createChunk(index: number): RoadChunk {
    const group = new THREE.Group();
    // Chunk 0 spans z in [-CHUNK_LENGTH, 0] centered at -CHUNK_LENGTH/2
    const centerZ = -(index + 0.5) * CHUNK_LENGTH;
    group.position.set(0, 0, centerZ);

    // Plain grassy terrain plane on both sides of the highway
    const ground = new THREE.Mesh(this.groundGeo, this.groundMat);
    ground.position.y = -0.04;
    ground.receiveShadow = true;
    group.add(ground);

    // Asphalt highway surface
    const road = new THREE.Mesh(this.roadGeo, this.asphaltMat);
    road.position.y = 0;
    road.receiveShadow = true;
    group.add(road);

    // Solid outer edge lines
    const edgeOffset = ROAD_WIDTH / 2 - SHOULDER_EXTRA;
    for (const side of [-1, 1]) {
      const edgeLine = new THREE.Mesh(this.shoulderLineGeo, this.lineWhiteMat);
      edgeLine.position.set(side * edgeOffset, 0.012, 0);
      edgeLine.receiveShadow = true;
      group.add(edgeLine);
    }

    // Dashed lane dividers for 3 clean lanes
    const laneDividerXs = [-1.85, 1.85];
    const dashStep = 10;
    for (const laneX of laneDividerXs) {
      for (let localZ = -CHUNK_LENGTH / 2 + dashStep / 2; localZ < CHUNK_LENGTH / 2; localZ += dashStep) {
        const dash = new THREE.Mesh(this.dashGeo, this.lineWhiteMat);
        dash.position.set(laneX, 0.012, localZ);
        dash.receiveShadow = true;
        group.add(dash);
      }
    }

    // Simple guardrails & posts on both sides for clear boundaries and sense of speed
    const railX = ROAD_WIDTH / 2 + 0.25;
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(this.railGeo, this.railMat);
      rail.position.set(side * railX, 0.62, 0);
      rail.castShadow = true;
      rail.receiveShadow = true;
      group.add(rail);

      for (let localZ = -CHUNK_LENGTH / 2 + 4; localZ < CHUNK_LENGTH / 2; localZ += 8) {
        const post = new THREE.Mesh(this.postGeo, this.railMat);
        post.position.set(side * (railX + side * 0.06), 0.425, localZ);
        post.castShadow = true;
        group.add(post);
      }
    }

    // Plain roadside distance marker every chunk so forward motion reads clearly
    const marker = new THREE.Mesh(this.markerPostGeo, this.markerMat);
    marker.position.set(railX + 1.1, 0.575, -CHUNK_LENGTH / 2 + 12);
    marker.castShadow = true;
    group.add(marker);

    this.scene.add(group);
    return { index, group };
  }

  public update(playerZ: number): void {
    // Player drives toward -Z, so chunk index increases as playerZ decreases
    const currentChunk = Math.floor(-playerZ / CHUNK_LENGTH);
    if (currentChunk === this.lastChunkIndex) {
      return;
    }
    this.lastChunkIndex = currentChunk;

    const minIndex = currentChunk - CHUNKS_BEHIND;
    const maxIndex = currentChunk + CHUNKS_AHEAD;

    for (const [idx, chunk] of this.chunks.entries()) {
      if (idx < minIndex || idx > maxIndex) {
        this.scene.remove(chunk.group);
        this.chunks.delete(idx);
      }
    }

    for (let idx = minIndex; idx <= maxIndex; idx += 1) {
      if (!this.chunks.has(idx)) {
        this.chunks.set(idx, this.createChunk(idx));
      }
    }
  }

  public reset(): void {
    this.lastChunkIndex = Number.NaN;
    this.update(0);
  }

  public dispose(): void {
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.group);
    }
    this.chunks.clear();
    for (const geo of this.sharedGeometries) geo.dispose();
    for (const mat of this.sharedMaterials) mat.dispose();
  }
}
