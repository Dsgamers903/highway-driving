// Vehicle-bound particle effects driven strictly by telemetry:
// - tyre smoke on drift and hard braking
// - surface dust on the shoulder and off-road
// - guardrail sparks on hard side contact
// Uses pooled GPU point sprites with soft depth-faded textures.

import * as THREE from 'three';
import type { Telemetry } from '../types';

const MAX_PUFFS = 240;
const MAX_SPARKS = 90;

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  size: number; grow: number;
  r: number; g: number; b: number;
  alpha: number;
  gravity: number;
  drag: number;
}

interface Pool {
  particles: Particle[];
  cursor: number;
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  alphas: Float32Array;
  geometry: THREE.BufferGeometry;
  points: THREE.Points;
  material: THREE.ShaderMaterial;
}

function makeParticle(): Particle {
  return {
    x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0,
    life: 0, maxLife: 1, size: 0.2, grow: 0,
    r: 1, g: 1, b: 1, alpha: 0, gravity: 0, drag: 1,
  };
}

function createSoftSpriteTexture(kind: 'smoke' | 'spark'): THREE.CanvasTexture {
  const size = kind === 'smoke' ? 128 : 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  if (kind === 'smoke') {
    // Layered soft puffs so smoke does not look like flat circles.
    const puffs: Array<[number, number, number]> = [
      [0.5, 0.5, 0.46], [0.38, 0.42, 0.28], [0.62, 0.44, 0.3],
      [0.44, 0.6, 0.28], [0.6, 0.62, 0.24], [0.5, 0.34, 0.22],
    ];
    for (const [cx, cy, r] of puffs) {
      const g = ctx.createRadialGradient(cx * size, cy * size, 1, cx * size, cy * size, r * size);
      g.addColorStop(0, 'rgba(255,255,255,0.55)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
  } else {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,236,170,0.9)');
    g.addColorStop(0.55, 'rgba(255,170,50,0.35)');
    g.addColorStop(1, 'rgba(255,120,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPool(scene: THREE.Scene, max: number, map: THREE.Texture, additive: boolean): Pool {
  const particles: Particle[] = Array.from({ length: max }, () => makeParticle());
  const positions = new Float32Array(max * 3);
  const colors = new Float32Array(max * 3);
  const sizes = new Float32Array(max);
  const alphas = new Float32Array(max);
  positions.fill(-999);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uScale: { value: 600 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uScale;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 0.0, 420.0);
        vAlpha = aAlpha;
        vColor = aColor;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        float a = t.a * vAlpha;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vColor * t.rgb, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = additive ? 12 : 11;
  scene.add(points);
  return { particles, cursor: 0, positions, colors, sizes, alphas, geometry, points, material };
}

function spawn(pool: Pool, p: Particle): void {
  const slot = pool.particles[pool.cursor];
  Object.assign(slot, p);
  pool.cursor = (pool.cursor + 1) % pool.particles.length;
}

export interface VehicleParticles {
  update(telemetry: Telemetry, dt: number, camera: THREE.Camera, renderer: THREE.WebGLRenderer, enabled: boolean): void;
  dispose(): void;
}

export function createVehicleParticles(scene: THREE.Scene): VehicleParticles {
  const smokeTex = createSoftSpriteTexture('smoke');
  const sparkTex = createSoftSpriteTexture('spark');
  const puffs = createPool(scene, MAX_PUFFS, smokeTex, false);
  const sparks = createPool(scene, MAX_SPARKS, sparkTex, true);
  const q = new THREE.Quaternion();
  const right = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const spawnPoint = new THREE.Vector3();
  const bufferSize = new THREE.Vector2();
  let smokeAccum = 0;
  let dustAccum = 0;
  let sparkAccum = 0;
  let seed = 90210;

  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  function emitPuff(
    telemetry: Telemetry,
    localX: number, localY: number, localZ: number,
    color: [number, number, number],
    baseSize: number, grow: number, life: number, alpha: number,
    upSpeed: number, spread: number,
  ): void {
    q.set(telemetry.rotation.x, telemetry.rotation.y, telemetry.rotation.z, telemetry.rotation.w);
    right.set(1, 0, 0).applyQuaternion(q);
    forward.set(0, 0, -1).applyQuaternion(q);
    spawnPoint.set(telemetry.position.x, telemetry.position.y, telemetry.position.z)
      .addScaledVector(right, localX);
    spawnPoint.y += localY;
    spawnPoint.addScaledVector(forward, -localZ);
    const carSpeed = Math.abs(telemetry.speedKmh) / 3.6;
    spawn(puffs, {
      x: spawnPoint.x + (rand() - 0.5) * 0.15,
      y: spawnPoint.y + rand() * 0.08,
      z: spawnPoint.z + (rand() - 0.5) * 0.15,
      vx: -forward.x * carSpeed * 0.08 + (rand() - 0.5) * spread,
      vy: upSpeed + rand() * 0.5,
      vz: -forward.z * carSpeed * 0.08 + (rand() - 0.5) * spread,
      life: 0, maxLife: life * (0.75 + rand() * 0.5),
      size: baseSize * (0.7 + rand() * 0.6), grow,
      r: color[0], g: color[1], b: color[2], alpha,
      gravity: 0.15, drag: 1.6,
    });
  }

  function emitSparks(telemetry: Telemetry, localX: number, side: number): void {
    q.set(telemetry.rotation.x, telemetry.rotation.y, telemetry.rotation.z, telemetry.rotation.w);
    right.set(1, 0, 0).applyQuaternion(q);
    forward.set(0, 0, -1).applyQuaternion(q);
    spawnPoint.set(telemetry.position.x, telemetry.position.y + 0.25, telemetry.position.z)
      .addScaledVector(right, localX)
      .addScaledVector(forward, 1.1);
    const carSpeed = Math.abs(telemetry.speedKmh) / 3.6;
    const outward = 2.5 + rand() * 4;
    spawn(sparks, {
      x: spawnPoint.x, y: spawnPoint.y + rand() * 0.15, z: spawnPoint.z,
      vx: -forward.x * carSpeed * 0.55 + right.x * side * outward + (rand() - 0.5) * 2,
      vy: 0.8 + rand() * 2.6,
      vz: -forward.z * carSpeed * 0.55 + right.z * side * outward + (rand() - 0.5) * 2,
      life: 0, maxLife: 0.22 + rand() * 0.34,
      size: 0.055 + rand() * 0.07, grow: -0.05,
      r: 1.0, g: 0.72 + rand() * 0.2, b: 0.32, alpha: 1,
      gravity: 9.8, drag: 0.6,
    });
  }

  function stepPool(pool: Pool, dt: number): void {
    const { particles, positions, colors, sizes, alphas } = pool;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.life >= p.maxLife) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }
      p.life += dt;
      const t = p.life / p.maxLife;
      if (t >= 1) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }
      p.vy -= p.gravity * dt;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      if (p.gravity > 0) p.vy *= Math.exp(-p.drag * 0.2 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05 && p.gravity > 0) {
        p.y = 0.05;
        p.vy = Math.abs(p.vy) * 0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      const size = Math.max(0.01, p.size + p.grow * p.life);
      const fadeIn = Math.min(1, t * 8);
      const fadeOut = 1 - t;
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      colors[i * 3] = p.r;
      colors[i * 3 + 1] = p.g;
      colors[i * 3 + 2] = p.b;
      sizes[i] = size;
      alphas[i] = p.alpha * fadeIn * fadeOut * fadeOut;
    }
    pool.geometry.attributes.position.needsUpdate = true;
    pool.geometry.attributes.aColor.needsUpdate = true;
    pool.geometry.attributes.aSize.needsUpdate = true;
    pool.geometry.attributes.aAlpha.needsUpdate = true;
  }

  return {
    update(telemetry, dt, camera, renderer, enabled): void {
      puffs.points.visible = enabled;
      sparks.points.visible = enabled;
      if (!enabled) {
        for (const p of puffs.particles) p.life = p.maxLife;
        for (const p of sparks.particles) p.life = p.maxLife;
      }
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      renderer.getDrawingBufferSize(bufferSize);
      const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 56;
      const scale = bufferSize.y / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
      puffs.material.uniforms.uScale.value = scale;
      sparks.material.uniforms.uScale.value = scale;

      if (enabled) {
        const speed = Math.abs(telemetry.speedKmh) / 3.6;
        const isBike = telemetry.vehicleType === 'bike';
        const rearX = isBike ? 0.12 : 0.82;
        const rearZ = isBike ? 0.75 : 1.35;
        const frontZ = isBike ? -0.72 : -1.35;

        // Tyre smoke: drift or hard braking at speed.
        const smoking = speed > 6 && (telemetry.isDrifting || (telemetry.isBraking && speed > 14));
        if (smoking) {
          smokeAccum += (telemetry.isDrifting ? 52 : 24) * safeDt;
          while (smokeAccum >= 1) {
            smokeAccum -= 1;
            const side = rand() < 0.5 ? -1 : 1;
            emitPuff(telemetry, side * rearX, 0.16, rearZ,
              [0.62, 0.63, 0.66], 0.34, 1.5, 0.85, telemetry.isDrifting ? 0.5 : 0.32, 0.55, 0.65);
          }
        } else {
          smokeAccum = 0;
        }

        // Dust and gravel spray on shoulder / offroad.
        if (telemetry.surfaceType !== 'asphalt' && speed > 4) {
          const rate = (telemetry.surfaceType === 'offroad' ? 34 : 20) * Math.min(1, speed / 12);
          dustAccum += rate * safeDt;
          while (dustAccum >= 1) {
            dustAccum -= 1;
            const side = rand() < 0.5 ? -1 : 1;
            const front = rand() < 0.4;
            const color: [number, number, number] = telemetry.surfaceType === 'offroad'
              ? [0.52, 0.44, 0.32] : [0.6, 0.56, 0.48];
            emitPuff(telemetry, side * (isBike ? 0.1 : 0.86), 0.12, front ? frontZ : rearZ,
              color, 0.26, 1.0, 0.75, 0.38, 0.4 + rand() * 0.5, 0.9);
          }
        } else {
          dustAccum = 0;
        }

        // Sparks when the body scrapes the rail at speed (strong lateral load near the edge).
        const scraping = telemetry.surfaceType === 'shoulder' && speed > 14 &&
          Math.abs(telemetry.gForce.lateral) > 0.78;
        if (scraping) {
          sparkAccum += 95 * safeDt;
          while (sparkAccum >= 1) {
            sparkAccum -= 1;
            const side = telemetry.gForce.lateral > 0 ? -1 : 1;
            emitSparks(telemetry, side * (isBike ? 0.32 : 0.94), side);
          }
        } else {
          sparkAccum = 0;
        }
      }

      stepPool(puffs, safeDt);
      stepPool(sparks, safeDt);
    },
    dispose(): void {
      scene.remove(puffs.points, sparks.points);
      puffs.geometry.dispose();
      sparks.geometry.dispose();
      puffs.material.dispose();
      sparks.material.dispose();
      smokeTex.dispose();
      sparkTex.dispose();
    },
  };
}
