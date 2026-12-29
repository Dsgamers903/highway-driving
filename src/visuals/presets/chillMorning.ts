// Preset 1: 'chill-morning' (Milestone 1 — Complete)
// Inspiration: Pacific Coast Highway / Big Sur at early golden hour.
// Extends src/environments/chillMorning.ts (reusing its sky dome, sun light,
// shadow map, hemisphere light, and fog) rather than rebuilding from scratch.

import * as THREE from 'three';
import { chillMorningEnvironment } from '../../environments/chillMorning';
import { createSoftParticleTexture, type RenderPipeline } from '../pipeline';
import type { GraphicsConfig } from '../types';
import type { WorldVisualManager } from '../world';
import { loadPresetHDRI } from '../world/assetLibrary';
import { createPresetPropScatter } from '../world/propScatter';
import type { ActivePresetRuntime, VisualPresetModule } from './types';

function createGoldenHourSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, '#1e5aa8'); // deep crisp Pacific morning zenith
  grad.addColorStop(0.28, '#4a8fd4'); // clear coastal sky blue
  grad.addColorStop(0.43, '#97c7ec'); // sunlit airy mid-sky
  grad.addColorStop(0.485, '#e8e4d4'); // soft golden-hour morning haze
  grad.addColorStop(0.512, '#f9dfc0'); // warm peach-gold coastal horizon glow
  grad.addColorStop(0.545, '#d9d3bc'); // warm ground scatter
  grad.addColorStop(1.0, '#8ba080'); // meadow bounce below horizon

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMorningMoteParticles(
  count: number,
  texture: THREE.Texture,
): { points: THREE.Points; positions: Float32Array; speeds: Float32Array; dispose: () => void } {
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 90;
    positions[i * 3 + 1] = 0.5 + Math.random() * 14;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    speeds[i] = 0.4 + Math.random() * 1.1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    map: texture,
    color: '#ffefc7',
    size: 0.42,
    transparent: true,
    opacity: 0.42,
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

export const chillMorningPreset: VisualPresetModule = {
  id: 'chill-morning',
  label: 'Chill Morning (Big Sur)',
  implemented: true,

  apply(
    scene: THREE.Scene,
    pipeline: RenderPipeline,
    world: WorldVisualManager,
    config: GraphicsConfig,
  ): ActivePresetRuntime {
    // 1. Reuse existing base environment preset (sky dome, sun, hemisphere, shadows, fog)
    const baseRuntime = chillMorningEnvironment.apply(scene, pipeline.renderer);

    // 2. Tune base lighting & sky gently toward golden-hour coastal warmth
    pipeline.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    pipeline.renderer.toneMappingExposure = 1.08;

    const sunDir = new THREE.Vector3(0.42, 0.34, -0.84).normalize();
    const goldenSkyTex = createGoldenHourSkyTexture();

    // Locate the reused sky dome & directional sun created by chillMorningEnvironment
    let baseSkyDome: THREE.Mesh | null = null;
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.SphereGeometry) {
        const mat = obj.material;
        if (mat instanceof THREE.MeshBasicMaterial && mat.side === THREE.BackSide) {
          baseSkyDome = obj;
        }
      } else if (obj instanceof THREE.DirectionalLight) {
        obj.color.set('#ffe4b8');
        obj.intensity = 2.35;
        obj.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
      } else if (obj instanceof THREE.HemisphereLight) {
        obj.color.set('#b7d8f7');
        obj.groundColor.set('#8d9973');
        obj.intensity = 1.05;
      }
    });

    if (baseSkyDome) {
      const mesh = baseSkyDome as THREE.Mesh;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      const oldMap = mat.map;
      mat.map = goldenSkyTex;
      mat.needsUpdate = true;
      if (oldMap) oldMap.dispose();

      // Snap the sky dome's sun disc to match exact sunDir so disc & god-ray halo align
      mesh.children.forEach((child) => {
        if (child instanceof THREE.Mesh) {
          child.position.copy(sunDir).multiplyScalar(610);
          child.lookAt(0, 0, 0);
        }
      });
    }

    // Harmonize scene fog with golden coastal horizon haze (enhanced aerial depth, V8)
    const fogHex = '#e6e4d9';
    scene.background = new THREE.Color(fogHex);
    scene.fog = new THREE.FogExp2(fogHex, 0.0028);

    // Generate fallback PMREM immediately, then swap to real CC0 Poly Haven morning HDRI when loaded
    let envMap: THREE.Texture | null = baseSkyDome ? pipeline.generateEnvFromSky(baseSkyDome) : null;
    scene.environment = envMap;
    let disposed = false;
    void loadPresetHDRI('chill-morning', pipeline.pmremGenerator).then((hdrEnv) => {
      if (disposed || !hdrEnv) return;
      envMap = hdrEnv;
      scene.environment = hdrEnv;
    });

    // 3. Synchronize custom world shaders (photo-scanned POM asphalt, triplanar cliffs, pine bough cards)
    const sunHex = '#ffdfb0';
    const hemiSkyHex = '#a8cef0';
    const hemiGroundHex = '#8d8c6a';
    const fogDensity = 0.0028;
    const fogHeightBase = 11.0;
    const fogHeightFalloff = 0.038;

    world.asphalt.setSun(sunDir, sunHex, hemiSkyHex, hemiGroundHex);
    world.asphalt.setFog(fogHex, fogDensity, fogHeightBase, fogHeightFalloff);
    world.asphalt.setWetness(0.0);
    world.asphalt.setNightNeon(false);
    world.asphalt.setPlanarReflection(null, null, 0);
    world.asphalt.setDapple(0.0);
    world.asphalt.setMarkings('#dce0e4', '#d99e28', 1.0);
    world.asphalt.setDoubleCenterLine(true);

    world.terrain.setSun(sunDir, sunHex, hemiSkyHex, hemiGroundHex);
    world.terrain.setFog(fogHex, fogDensity, fogHeightBase, fogHeightFalloff);
    world.terrain.setPalette('#9bb87e', '#c9b59e', 0.6);

    world.foliage.setSun(sunDir, sunHex, hemiSkyHex);
    world.foliage.setFog(fogHex, fogDensity, fogHeightBase, fogHeightFalloff);
    world.foliage.setColors('#2f4a2b', '#567841', '#95b254');

    world.setFoliageVisible(true);
    world.setStructureStyle('#c4ccd4', 0.58, '#a6a097', '#fff4d4', '#ffd285', 1.6);
    world.setOceanVisible(true, '#1f5a7e');

    // 4. Subtle drifting morning sunlight dust motes (soft depth-faded particles)
    const moteTex = createSoftParticleTexture('rgba(255,244,214,0.85)', 'rgba(255,244,214,0.0)');
    const motes = createMorningMoteParticles(140, moteTex);
    motes.points.visible = config.enableSoftParticles;
    scene.add(motes.points);

    // Place real CC0 Poly Haven glTF shrub_02 & concrete_road_barrier_02 props
    const propScatter = createPresetPropScatter(scene, 'chill-morning', world.getChunks());

    let lastTime = 0;
    let smoothTunnelFade = 0;

    return {
      id: 'chill-morning',
      envMap,
      onChunksChanged(chunks): void {
        propScatter.syncChunks(chunks);
      },
      update(
        playerPos: THREE.Vector3,
        camera: THREE.PerspectiveCamera,
        elapsedTime: number,
        curConfig: GraphicsConfig,
      ): void {
        const dt = Math.min(0.05, Math.max(0, elapsedTime - lastTime));
        lastTime = elapsedTime;

        baseRuntime.update(playerPos);
        world.updateOceanCenter(playerPos);
        world.setTime(elapsedTime);

        // Gently drift golden morning dust motes around player volume
        motes.points.visible = curConfig.enableSoftParticles;
        if (curConfig.enableSoftParticles) {
          motes.points.position.set(playerPos.x, playerPos.y, playerPos.z);
          const posAttr = motes.points.geometry.getAttribute('position') as THREE.BufferAttribute;
          const arr = motes.positions;
          for (let i = 0; i < motes.speeds.length; i += 1) {
            const idx = i * 3;
            arr[idx] += Math.sin(elapsedTime * 0.4 + i) * 0.28 * dt;
            arr[idx + 1] += Math.cos(elapsedTime * 0.3 + i * 0.7) * 0.14 * dt;
            arr[idx + 2] += motes.speeds[i] * dt;
            if (arr[idx + 2] > 45) arr[idx + 2] -= 90;
          }
          posAttr.needsUpdate = true;
        }

        // Smoothly occlude screen-space sun shafts when camera is inside a tunnel vault
        const inTunnel = world.getTunnelOcclusion(camera.position);
        smoothTunnelFade = THREE.MathUtils.lerp(smoothTunnelFade, inTunnel, 1 - Math.exp(-8 * dt));
        const sunVisibility = 1.0 - smoothTunnelFade;

        // Drive subtle low-angle sun shafts & distant asphalt heat haze
        pipeline.setSunAtmosphere(
          sunDir,
          camera,
          curConfig.enableHeatHaze ? 0.55 * sunVisibility : 0.0,
          curConfig.enableGodRays ? 0.85 * sunVisibility : 0.0,
          '#ffe0ad',
          elapsedTime,
        );
      },
      dispose(): void {
        disposed = true;
        propScatter.dispose();
        scene.remove(motes.points);
        motes.dispose();
        moteTex.dispose();
        goldenSkyTex.dispose();
        baseRuntime.dispose();
        if (scene.environment === envMap) {
          scene.environment = null;
        }
      },
    };
  },
};
