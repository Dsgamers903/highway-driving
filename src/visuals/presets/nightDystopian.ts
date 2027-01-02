// Preset 2: 'night-dystopian' (Milestone 2)
// Inspiration: Rain-slicked Tokyo Shuto Expressway / elevated brutalist megacity highway.
// High-contrast dark night IBL with cyan / magenta / sodium-orange overhead lighting,
// wet POM asphalt with puddle reflections, overhead gantries & calibrated emissive signs,
// brutalist skyline monoliths, dense moody height smog, and falling rain/ash particles.

import * as THREE from 'three';
import { createSoftParticleTexture, type RenderPipeline } from '../pipeline';
import type { GraphicsConfig, Telemetry, TrackChunk } from '../types';
import type { WorldVisualManager } from '../world';
import { loadPBRTextureSet, loadPresetHDRI } from '../world/assetLibrary';
import { createPlanarRoadReflector } from '../world/planarReflection';
import { createPresetPropScatter } from '../world/propScatter';
import type { ActivePresetRuntime, VisualPresetModule } from './types';

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function createNightSmogSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, '#04060d'); // deep zenith void
  grad.addColorStop(0.28, '#080e1c'); // dark rain-cloud indigo
  grad.addColorStop(0.43, '#111d30'); // slate-cyan smog deck
  grad.addColorStop(0.485, '#1d2538'); // faint urban skyglow
  grad.addColorStop(0.515, '#2b1b2f'); // subtle dystopian magenta-sodium horizon band
  grad.addColorStop(0.55, '#161b26'); // lower dark mist
  grad.addColorStop(1.0, '#07090e'); // abyss below elevated deck

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyscraperWindowTexture(accentHex: string, seedOffset: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c1018';
  ctx.fillRect(0, 0, w, h);

  let s = 9001 + seedOffset * 733;
  const rand = (): number => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Subtle brutalist horizontal concrete band ribs
  ctx.fillStyle = '#131924';
  for (let y = 0; y < h; y += 16) {
    ctx.fillRect(0, y, w, 4);
  }

  for (let y = 6; y < h - 8; y += 16) {
    const floorLit = rand() > 0.35;
    for (let x = 6; x < w - 8; x += 14) {
      const r = rand();
      if (floorLit && r > 0.56) {
        if (r > 0.91) {
          ctx.fillStyle = accentHex;
        } else if (r > 0.8) {
          ctx.fillStyle = '#ffbc6b';
        } else {
          ctx.fillStyle = '#92b8d4';
        }
        ctx.fillRect(x, y, 8, 6);
      } else if (r > 0.25) {
        ctx.fillStyle = '#18212f';
        ctx.fillRect(x, y, 8, 6);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createExpresswaySignTexture(
  primaryLine: string,
  subLine: string,
  borderHex: string,
  bgHex: string,
  arrowDown = true,
): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.fillStyle = '#f2f7ff';
  ctx.font = 'bold 46px -apple-system, Segoe UI, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(primaryLine, 34, 58);

  ctx.fillStyle = borderHex;
  ctx.font = '600 28px -apple-system, Segoe UI, sans-serif';
  ctx.fillText(subLine, 34, 114);

  if (arrowDown) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(432, 38);
    ctx.lineTo(458, 38);
    ctx.lineTo(458, 92);
    ctx.lineTo(476, 92);
    ctx.lineTo(445, 130);
    ctx.lineTo(414, 92);
    ctx.lineTo(432, 92);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRainSystem(count: number): {
  lines: THREE.LineSegments;
  positions: Float32Array;
  speeds: Float32Array;
  dispose: () => void;
} {
  const positions = new Float32Array(count * 6);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const x = (Math.random() - 0.5) * 68;
    const y = Math.random() * 24;
    const z = (Math.random() - 0.5) * 68;
    speeds[i] = 24 + Math.random() * 16;

    const base = i * 6;
    positions[base] = x;
    positions[base + 1] = y;
    positions[base + 2] = z;
    positions[base + 3] = x - 0.14;
    positions[base + 4] = y - 1.35;
    positions[base + 5] = z + 0.35;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.LineBasicMaterial({
    color: '#9fd6ff',
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;

  return {
    lines,
    positions,
    speeds,
    dispose(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}

function createAshMoteSystem(
  count: number,
  texture: THREE.Texture,
): { points: THREE.Points; positions: Float32Array; speeds: Float32Array; dispose: () => void } {
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 80;
    positions[i * 3 + 1] = 0.8 + Math.random() * 16;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 80;
    speeds[i] = 0.8 + Math.random() * 1.4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    map: texture,
    color: '#ff90cf',
    size: 0.34,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  return {
    points,
    positions,
    speeds,
    dispose(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}

export const nightDystopianPreset: VisualPresetModule = {
  id: 'night-dystopian',
  label: 'Night Dystopian (Shuto)',
  implemented: true,

  apply(
    scene: THREE.Scene,
    pipeline: RenderPipeline,
    world: WorldVisualManager,
    config: GraphicsConfig,
  ): ActivePresetRuntime {
    pipeline.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    pipeline.renderer.toneMappingExposure = 1.15;

    const fogHex = '#0d1422';
    scene.background = new THREE.Color(fogHex);
    scene.fog = new THREE.FogExp2(fogHex, 0.0052);

    const nightSkyTex = createNightSmogSkyTexture();
    const skyGeo = new THREE.SphereGeometry(760, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: nightSkyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    let envMap: THREE.Texture | null = pipeline.generateEnvFromSky(skyDome);
    scene.environment = envMap;
    let disposed = false;
    void loadPresetHDRI('night-dystopian', pipeline.pmremGenerator).then((hdrEnv) => {
      if (disposed || !hdrEnv) return;
      envMap = hdrEnv;
      scene.environment = hdrEnv;
    });

    // Cool night hemisphere + subtle directional cyan rim light
    const hemiLight = new THREE.HemisphereLight('#4e7aa8', '#2a1628', 0.78);
    scene.add(hemiLight);

    const moonDir = new THREE.Vector3(-0.35, 0.52, -0.78).normalize();
    const rimLight = new THREE.DirectionalLight('#66b8ff', 0.85);
    rimLight.castShadow = true;
    rimLight.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
    rimLight.shadow.camera.near = 10;
    rimLight.shadow.camera.far = 200;
    const fSize = 44;
    rimLight.shadow.camera.left = -fSize;
    rimLight.shadow.camera.right = fSize;
    rimLight.shadow.camera.top = fSize;
    rimLight.shadow.camera.bottom = -fSize;
    rimLight.shadow.bias = -0.0005;
    const rimTarget = new THREE.Object3D();
    rimLight.target = rimTarget;
    scene.add(rimLight, rimTarget);

    // Moving overhead Shuto lighting pools (cyan, sodium-orange, magenta)
    const cyanPool = new THREE.PointLight('#2de2ff', 68, 46, 1.45);
    const sodiumPool = new THREE.PointLight('#ff9a2e', 72, 50, 1.4);
    const magentaPool = new THREE.PointLight('#ff2e97', 58, 44, 1.45);
    scene.add(cyanPool, sodiumPool, magentaPool);

    // World shaders configured for rain-slicked wet POM asphalt & brutalist concrete
    world.setFoliageVisible(false);
    world.setOceanVisible(true, '#08121e');
    world.setStructureStyle('#4e5866', 0.72, '#2d323b', '#8cf2ff', '#2de2ff', 2.0);

    const fogDensity = 0.0052;
    const fogHeightBase = 4.0;
    const fogHeightFalloff = 0.055;

    world.asphalt.setSun(moonDir, '#5aa8e8', '#223850', '#120d1a');
    world.asphalt.setFog(fogHex, fogDensity, fogHeightBase, fogHeightFalloff);
    world.asphalt.setWetness(0.95);
    world.asphalt.setNightNeon(true, '#2de2ff', '#ff2e97', '#ff9a2e');
    world.asphalt.setDapple(0.0);
    world.asphalt.setMarkings('#dce8f5', '#ffae33', 0.42);
    world.asphalt.setDoubleCenterLine(true);

    world.terrain.setSun(moonDir, '#5a82b0', '#2b4266', '#211c30');
    world.terrain.setFog(fogHex, fogDensity, fogHeightBase, fogHeightFalloff);
    world.terrain.setPalette('#3d4c63', '#49546b', 0.85);

    const decorRoot = new THREE.Group();
    decorRoot.name = 'preset-night-dystopian-decor';
    scene.add(decorRoot);

    const steelMat = new THREE.MeshStandardMaterial({
      color: '#202630',
      roughness: 0.45,
      metalness: 0.78,
    });
    const brutalistConcreteMat = new THREE.MeshStandardMaterial({
      color: '#4e5460',
      roughness: 0.86,
      metalness: 0.1,
    });
    void loadPBRTextureSet('brushed_concrete').then((set) => {
      if (disposed || !set) return;
      brutalistConcreteMat.map = set.albedo;
      brutalistConcreteMat.normalMap = set.normal;
      brutalistConcreteMat.roughnessMap = set.roughness;
      brutalistConcreteMat.needsUpdate = true;
    });
    // Place real CC0 Poly Haven glTF concrete_road_barrier_02 & street_lamp_01 props
    const propScatter = createPresetPropScatter(scene, 'night-dystopian', world.getChunks());
    const planarReflector = createPlanarRoadReflector(
      pipeline.renderer.domElement.clientWidth || 1280,
      pipeline.renderer.domElement.clientHeight || 720,
    );

    const lampCyanMat = new THREE.MeshStandardMaterial({
      color: '#c8f8ff',
      emissive: '#2de2ff',
      emissiveIntensity: 2.1,
      roughness: 0.2,
    });
    const lampSodiumMat = new THREE.MeshStandardMaterial({
      color: '#ffe8c2',
      emissive: '#ff9624',
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });
    const beaconRedMat = new THREE.MeshStandardMaterial({
      color: '#ff99a8',
      emissive: '#ff1f4a',
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const chevronMagentaMat = new THREE.MeshStandardMaterial({
      color: '#ffd0ec',
      emissive: '#ff2e97',
      emissiveIntensity: 1.75,
      roughness: 0.25,
    });

    const signTextures = [
      createExpresswaySignTexture('C1 SHUTO', '都心環状線 · BAYSHORE', '#2de2ff', '#071b2b', true),
      createExpresswaySignTexture('SHINJUKU 4km', '新宿 · ROUTE 4 WEST', '#ff9a2e', '#1c1209', true),
      createExpresswaySignTexture('DAIBA / PORT', '台場 · SECTOR 09', '#ff2e97', '#200a19', false),
    ];
    const signMaterials = signTextures.map(
      (tex) =>
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: '#ffffff',
          emissiveIntensity: 1.15,
          roughness: 0.22,
          metalness: 0.1,
        }),
    );

    const winTexCyan = createSkyscraperWindowTexture('#2de2ff', 1);
    const winTexMagenta = createSkyscraperWindowTexture('#ff2e97', 2);
    const winTexSodium = createSkyscraperWindowTexture('#ff9a2e', 3);
    const towerMats = [winTexCyan, winTexMagenta, winTexSodium].map(
      (tex) =>
        new THREE.MeshStandardMaterial({
          color: '#1b202b',
          map: tex,
          emissiveMap: tex,
          emissive: '#ffffff',
          emissiveIntensity: 0.92,
          roughness: 0.82,
          metalness: 0.15,
        }),
    );

    // Shared geometries (zero per-chunk geometry allocation)
    const poleGeo = new THREE.BoxGeometry(0.24, 9.2, 0.24);
    const armGeo = new THREE.BoxGeometry(3.2, 0.18, 0.2);
    const fixtureGeo = new THREE.BoxGeometry(1.6, 0.16, 0.34);
    const gantryPostGeo = new THREE.BoxGeometry(0.65, 11.2, 0.65);
    const gantryBeamGeo = new THREE.BoxGeometry(19.6, 0.95, 0.85);
    const gantryNeonGeo = new THREE.BoxGeometry(16.8, 0.16, 0.16);
    const signGeo = new THREE.BoxGeometry(6.8, 2.15, 0.22);
    const beaconGeo = new THREE.BoxGeometry(0.22, 0.42, 0.22);
    const towerGeo = new THREE.BoxGeometry(1, 1, 1);
    const rooftopBeaconGeo = new THREE.SphereGeometry(0.85, 8, 8);
    const pillarGeo = new THREE.BoxGeometry(2.2, 34, 2.2);

    const chunkDecorGroups = new Map<number, THREE.Group>();
    const upWorld = new THREE.Vector3(0, 1, 0);

    function buildNightChunkDecor(chunk: TrackChunk): THREE.Group {
      const grp = new THREE.Group();
      const pts = chunk.points;
      if (pts.length < 2) return grp;

      const bankQuat = new THREE.Quaternion();

      for (let i = 0; i < pts.length; i += 2) {
        const pt = pts[i];
        const pos = new THREE.Vector3(pt.pos.x, pt.pos.y, pt.pos.z);
        const tangent = new THREE.Vector3(pt.tangent.x, pt.tangent.y, pt.tangent.z).normalize();
        const right = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
        const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
        bankQuat.setFromAxisAngle(tangent, pt.bankAngle);
        right.applyQuaternion(bankQuat);
        up.applyQuaternion(bankQuat);

        const basisMat = new THREE.Matrix4().makeBasis(right, up, tangent.clone().negate());
        const basisQuat = new THREE.Quaternion().setFromRotationMatrix(basisMat);
        const halfTotal = pt.roadWidth * 0.5 + pt.shoulderWidth;

        // Alternating sodium-orange & cyan overhead streetlamps
        if (i % 4 === 0 && pt.landmarkHint !== 'tunnel') {
          for (const side of [-1, 1] as const) {
            const useCyan = (i / 4 + (side === 1 ? 1 : 0)) % 2 === 0;
            const lampPos = pos.clone().addScaledVector(right, side * (halfTotal + 0.55));

            const pole = new THREE.Mesh(poleGeo, steelMat);
            pole.position.copy(lampPos).addScaledVector(up, 4.4);
            pole.quaternion.copy(basisQuat);
            grp.add(pole);

            const arm = new THREE.Mesh(armGeo, steelMat);
            arm.position
              .copy(lampPos)
              .addScaledVector(right, -side * 1.45)
              .addScaledVector(up, 8.95);
            arm.quaternion.copy(basisQuat);
            grp.add(arm);

            const fix = new THREE.Mesh(fixtureGeo, useCyan ? lampCyanMat : lampSodiumMat);
            fix.position
              .copy(lampPos)
              .addScaledVector(right, -side * 2.55)
              .addScaledVector(up, 8.82);
            fix.quaternion.copy(basisQuat);
            grp.add(fix);
          }
        }

        // Reflective barrier hazard beacons
        for (const side of [-1, 1] as const) {
          const bMat =
            (i + chunk.id) % 4 === 0
              ? chevronMagentaMat
              : side === -1
                ? lampCyanMat
                : lampSodiumMat;
          const bev = new THREE.Mesh(beaconGeo, bMat);
          bev.position
            .copy(pos)
            .addScaledVector(right, side * (halfTotal + 0.16))
            .addScaledVector(up, 1.04);
          bev.quaternion.copy(basisQuat);
          grp.add(bev);
        }

        // Overhead steel gantry + calibrated emissive expressway signage
        if (i === Math.floor(pts.length * 0.5) && pt.landmarkHint !== 'tunnel') {
          const gantry = new THREE.Group();
          gantry.position.copy(pos);
          gantry.quaternion.copy(basisQuat);

          for (const side of [-1, 1] as const) {
            const post = new THREE.Mesh(gantryPostGeo, brutalistConcreteMat);
            post.position.set(side * (halfTotal + 0.9), 5.3, 0);
            gantry.add(post);
          }

          const beam = new THREE.Mesh(gantryBeamGeo, steelMat);
          beam.position.set(0, 9.6, 0);
          gantry.add(beam);

          const signMat = signMaterials[Math.abs(chunk.id) % signMaterials.length];
          const sign = new THREE.Mesh(signGeo, signMat);
          sign.position.set(chunk.id % 2 === 0 ? -2.8 : 2.8, 9.3, 0.52);
          gantry.add(sign);

          const neonBar = new THREE.Mesh(
            gantryNeonGeo,
            Math.abs(chunk.id) % 2 === 0 ? lampCyanMat : chevronMagentaMat,
          );
          neonBar.position.set(0, 9.02, 0.42);
          gantry.add(neonBar);

          grp.add(gantry);
        }

        // Brutalist concrete viaduct piers descending below deck
        if (i % 6 === 0) {
          for (const side of [-1, 1] as const) {
            const pier = new THREE.Mesh(pillarGeo, brutalistConcreteMat);
            pier.position
              .copy(pos)
              .addScaledVector(right, side * (halfTotal * 0.7))
              .add(new THREE.Vector3(0, -17.8, 0));
            grp.add(pier);
          }
        }

        // Flanking brutalist megacity skyscrapers with glowing window grids
        if (i % 4 === 0) {
          for (const side of [-1, 1] as const) {
            const seed = chunk.id * 53 + i * 17 + (side === 1 ? 9 : 3);
            const r1 = hash(seed);
            const r2 = hash(seed + 1);
            const r3 = hash(seed + 2);

            const distOut = halfTotal + 26 + r1 * 48;
            const towerW = 14 + r2 * 20;
            const towerD = 14 + r3 * 22;
            const towerH = 42 + r1 * 78;

            const tPos = pos.clone().addScaledVector(right, side * distOut);
            tPos.y -= 28;

            const tower = new THREE.Mesh(
              towerGeo,
              towerMats[Math.floor(r2 * towerMats.length) % towerMats.length],
            );
            tower.position.set(tPos.x, tPos.y + towerH * 0.5, tPos.z);
            tower.scale.set(towerW, towerH, towerD);
            grp.add(tower);

            if (r3 > 0.48) {
              const beacon = new THREE.Mesh(rooftopBeaconGeo, beaconRedMat);
              beacon.position.set(tPos.x, tPos.y + towerH + 1.2, tPos.z);
              grp.add(beacon);
            }
          }
        }
      }

      return grp;
    }

    function syncDecorChunks(chunks: TrackChunk[]): void {
      const activeIds = new Set(chunks.map((c) => c.id));
      for (const [id, grp] of chunkDecorGroups.entries()) {
        if (!activeIds.has(id)) {
          decorRoot.remove(grp);
          chunkDecorGroups.delete(id);
        }
      }
      for (const chunk of chunks) {
        if (!chunkDecorGroups.has(chunk.id)) {
          const grp = buildNightChunkDecor(chunk);
          chunkDecorGroups.set(chunk.id, grp);
          decorRoot.add(grp);
        }
      }
    }

    syncDecorChunks(world.getChunks());

    const rain = createRainSystem(460);
    rain.lines.visible = config.enableSoftParticles;
    scene.add(rain.lines);

    const ashTex = createSoftParticleTexture('rgba(255,148,214,0.8)', 'rgba(255,148,214,0.0)');
    const ash = createAshMoteSystem(90, ashTex);
    ash.points.visible = config.enableSoftParticles;
    scene.add(ash.points);

    let lastTime = 0;

    return {
      id: 'night-dystopian',
      envMap,
      getPlanarStats() {
        return { ...planarReflector.lastStats };
      },
      onChunksChanged(chunks: TrackChunk[]): void {
        syncDecorChunks(chunks);
        propScatter.syncChunks(chunks);
      },
      update(
        playerPos: THREE.Vector3,
        camera: THREE.PerspectiveCamera,
        elapsedTime: number,
        curConfig: GraphicsConfig,
        telemetry?: Telemetry,
      ): void {
        const dt = Math.min(0.05, Math.max(0, elapsedTime - lastTime));
        lastTime = elapsedTime;

        skyDome.position.set(playerPos.x, 0, playerPos.z);
        world.updateOceanCenter(playerPos);
        world.setTime(elapsedTime);

        rimTarget.position.set(playerPos.x, playerPos.y, playerPos.z - 12);
        rimLight.position.set(
          playerPos.x + moonDir.x * 55,
          playerPos.y + moonDir.y * 55,
          playerPos.z + moonDir.z * 55,
        );

        const driftPhase = (elapsedTime * 18) % 36;
        cyanPool.position.set(playerPos.x - 6.5, playerPos.y + 8.5, playerPos.z - 14 + driftPhase * 0.4);
        sodiumPool.position.set(playerPos.x + 1.5, playerPos.y + 9.2, playerPos.z - 26 + driftPhase * 0.35);
        magentaPool.position.set(playerPos.x + 7.2, playerPos.y + 8.2, playerPos.z - 4 + driftPhase * 0.25);

        const inTunnel =
          world.getTunnelOcclusion(playerPos) > 0.5 ||
          world.getTunnelOcclusion(camera.position) > 0.5;
        const showParticles = curConfig.enableSoftParticles && !inTunnel;
        rain.lines.visible = showParticles;
        ash.points.visible = showParticles;

        if (showParticles) {
          const speedBoost = telemetry ? 1.0 + telemetry.normalizedSpeed * 1.45 : 1.0;

          rain.lines.position.set(playerPos.x, playerPos.y, playerPos.z);
          const rAttr = rain.lines.geometry.getAttribute('position') as THREE.BufferAttribute;
          const rArr = rain.positions;
          for (let i = 0; i < rain.speeds.length; i += 1) {
            const b = i * 6;
            const fall = rain.speeds[i] * dt;
            const slip = 14.0 * speedBoost * dt;
            rArr[b + 1] -= fall;
            rArr[b + 4] -= fall;
            rArr[b + 2] += slip;
            rArr[b + 5] += slip;
            if (rArr[b + 1] < -2 || rArr[b + 2] > 34) {
              const nx = (Math.random() - 0.5) * 68;
              const ny = 18 + Math.random() * 8;
              const nz = (Math.random() - 0.5) * 68 - 10;
              rArr[b] = nx;
              rArr[b + 1] = ny;
              rArr[b + 2] = nz;
              rArr[b + 3] = nx - 0.14;
              rArr[b + 4] = ny - 1.35;
              rArr[b + 5] = nz + 0.35 * speedBoost;
            }
          }
          rAttr.needsUpdate = true;

          ash.points.position.set(playerPos.x, playerPos.y, playerPos.z);
          const aAttr = ash.points.geometry.getAttribute('position') as THREE.BufferAttribute;
          const aArr = ash.positions;
          for (let i = 0; i < ash.speeds.length; i += 1) {
            const idx = i * 3;
            aArr[idx] += Math.sin(elapsedTime * 0.7 + i) * 0.45 * dt;
            aArr[idx + 1] -= ash.speeds[i] * 0.25 * dt;
            aArr[idx + 2] += ash.speeds[i] * 2.0 * speedBoost * dt;
            if (aArr[idx + 1] < 0 || aArr[idx + 2] > 40) {
              aArr[idx] = (Math.random() - 0.5) * 80;
              aArr[idx + 1] = 12 + Math.random() * 6;
              aArr[idx + 2] = -36 + Math.random() * 16;
            }
          }
          aAttr.needsUpdate = true;
        }

        pipeline.setSunAtmosphere(moonDir, camera, 0.0, 0.0, '#2de2ff', elapsedTime);

        // Live masked half-res planar reflection restricted cleanly to wet puddles (V7)
        if (curConfig.enableDynamicReflections) {
          planarReflector.setSize(
            pipeline.renderer.domElement.clientWidth || 1280,
            pipeline.renderer.domElement.clientHeight || 720,
          );
          // Temporarily disable planar sampling while rendering reflection itself
          world.asphalt.setPlanarReflection(null, null, 0);
          planarReflector.update(pipeline.renderer, scene, camera, playerPos.y + 0.02, null);
          world.asphalt.setPlanarReflection(
            planarReflector.texture,
            planarReflector.textureMatrix,
            0.52,
          );
        } else {
          world.asphalt.setPlanarReflection(null, null, 0);
        }
      },
      dispose(): void {
        disposed = true;
        world.asphalt.setPlanarReflection(null, null, 0);
        planarReflector.dispose();
        propScatter.dispose();
        scene.remove(skyDome, hemiLight, rimLight, rimTarget, cyanPool, sodiumPool, magentaPool);
        scene.remove(decorRoot, rain.lines, ash.points);

        skyGeo.dispose();
        skyMat.dispose();
        nightSkyTex.dispose();

        rain.dispose();
        ash.dispose();
        ashTex.dispose();

        for (const t of signTextures) t.dispose();
        for (const m of signMaterials) m.dispose();
        winTexCyan.dispose();
        winTexMagenta.dispose();
        winTexSodium.dispose();
        for (const m of towerMats) m.dispose();

        steelMat.dispose();
        brutalistConcreteMat.dispose();
        lampCyanMat.dispose();
        lampSodiumMat.dispose();
        beaconRedMat.dispose();
        chevronMagentaMat.dispose();

        poleGeo.dispose();
        armGeo.dispose();
        fixtureGeo.dispose();
        gantryPostGeo.dispose();
        gantryBeamGeo.dispose();
        gantryNeonGeo.dispose();
        signGeo.dispose();
        beaconGeo.dispose();
        towerGeo.dispose();
        rooftopBeaconGeo.dispose();
        pillarGeo.dispose();

        chunkDecorGroups.clear();

        if (scene.environment === envMap) {
          scene.environment = null;
        }
      },
    };
  },
};
