// Core rendering & post-processing pipeline for Visuals.
// Manages WebGLRenderer, ACES Filmic tone mapping, PMREM IBL generation,
// EffectComposer, deferred Bloom/MotionBlur gates, optional subtle horizon
// heat haze, and soft depth-faded particle textures.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GraphicsConfig } from './types';

/**
 * Subtle coastal asphalt heat haze & atmospheric golden vignette shader pass.
 * Keeps sharpness pristine while adding subtle warmth near the distant horizon.
 */
const HeatHazeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uIntensity: { value: 0.0 },
    uSunScreenPos: { value: new THREE.Vector2(0.7, 0.72) },
    uGodRayStrength: { value: 0.0 },
    uSunTint: { value: new THREE.Color('#ffe2b0') },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uIntensity;
    uniform vec2 uSunScreenPos;
    uniform float uGodRayStrength;
    uniform vec3 uSunTint;
    varying vec2 vUv;

    void main() {
      vec2 uv = vUv;

      // Subtle heat shimmer strictly in a thin band near the horizon
      if (uIntensity > 0.0001) {
        float band = exp(-pow((uv.y - 0.505) * 14.0, 2.0));
        float waveA = sin(uv.x * 68.0 + uTime * 3.1 + uv.y * 120.0);
        float waveB = cos(uv.x * 112.0 - uTime * 2.4 + uv.y * 85.0);
        uv.x += (waveA * 0.6 + waveB * 0.4) * band * uIntensity * 0.0014;
        uv.y += waveB * band * uIntensity * 0.00055;
      }

      vec4 base = texture2D(tDiffuse, clamp(uv, 0.001, 0.999));

      // Subtle screen-space low-angle sun halo / gentle god-ray glow
      if (uGodRayStrength > 0.001) {
        vec2 delta = vUv - uSunScreenPos;
        float dist = length(delta);
        float halo = exp(-dist * 3.8) * 0.14;
        float core = exp(-dist * 14.0) * 0.16;

        // Soft directional radial sun shafts (pure analytic, zero artifacts)
        float angle = atan(delta.y, delta.x);
        float rays = pow(max(0.0, 0.5 + 0.5 * sin(angle * 7.0 + uTime * 0.08)), 3.0) *
                     exp(-dist * 2.6) * 0.08;

        base.rgb += uSunTint * (halo + core + rays) * uGodRayStrength;
      }

      // Very soft edge vignette for filmic grounding
      vec2 vig = vUv * (1.0 - vUv.yx);
      float vFactor = pow(max(vig.x * vig.y * 15.0, 0.0), 0.12);
      base.rgb *= mix(0.91, 1.0, vFactor);

      gl_FragColor = base;
    }
  `,
};

/** Deferred radial speed motion-blur shader (inactive while enableMotionBlur === false). */
const MotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uStrength: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      if (uStrength <= 0.001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec2 dir = (vUv - vec2(0.5)) * uStrength * 0.025;
      vec4 acc = vec4(0.0);
      for (int i = 0; i < 6; i++) {
        float t = float(i) / 5.0;
        acc += texture2D(tDiffuse, clamp(vUv - dir * t, 0.001, 0.999));
      }
      gl_FragColor = acc / 6.0;
    }
  `,
};

export interface RenderPassStats {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export interface RenderPipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly composer: EffectComposer;
  readonly heatHazePass: ShaderPass;
  readonly pmremGenerator: THREE.PMREMGenerator;
  readonly lastMainPassStats: RenderPassStats;
  updateSize(width: number, height: number, config: GraphicsConfig): void;
  applyConfig(config: GraphicsConfig): void;
  setSunAtmosphere(
    sunWorldDir: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    heatHazeIntensity: number,
    godRayStrength: number,
    sunTintHex: string,
    elapsedTime: number,
  ): void;
  setMotionBlurSpeed(normalizedSpeed: number, config: GraphicsConfig): void;
  generateEnvFromSky(skyObject: THREE.Object3D): THREE.Texture;
  render(): void;
  dispose(): void;
}

export function createRenderPipeline(
  canvas: HTMLCanvasElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  initialConfig: GraphicsConfig,
): RenderPipeline {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, initialConfig.maxPixelRatio));
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const composer = new EffectComposer(renderer);
  const lastMainPassStats: RenderPassStats = {
    calls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
  };
  const renderPass = new RenderPass(scene, camera);
  const origRenderPassFn = renderPass.render.bind(renderPass);
  renderPass.render = (r, writeBuffer, readBuffer, deltaTime, maskActive): void => {
    const prevAutoReset = r.info.autoReset;
    r.info.autoReset = false;
    r.info.reset();
    origRenderPassFn(r, writeBuffer, readBuffer, deltaTime, maskActive);
    lastMainPassStats.calls = r.info.render.calls;
    lastMainPassStats.triangles = r.info.render.triangles;
    lastMainPassStats.geometries = r.info.memory.geometries;
    lastMainPassStats.textures = r.info.memory.textures;
    r.info.autoReset = prevAutoReset;
  };
  composer.addPass(renderPass);

  // Deferred Bloom pass — created disabled while enableBloom is false
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
    0.32,
    0.55,
    0.88,
  );
  bloomPass.enabled = initialConfig.enableBloom;
  composer.addPass(bloomPass);

  // Subtle coastal heat haze + analytic sun shafts + soft vignette
  const heatHazePass = new ShaderPass(HeatHazeShader);
  composer.addPass(heatHazePass);

  // Deferred Motion Blur pass — disabled while enableMotionBlur is false
  const motionBlurPass = new ShaderPass(MotionBlurShader);
  motionBlurPass.enabled = initialConfig.enableMotionBlur;
  composer.addPass(motionBlurPass);

  // Output pass applies ACESFilmicToneMapping + sRGB conversion consistently
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  let currentEnvRT: THREE.WebGLRenderTarget | null = null;
  const projectedSun = new THREE.Vector3();

  function applyConfig(config: GraphicsConfig): void {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, config.maxPixelRatio));
    bloomPass.enabled = config.enableBloom;
    motionBlurPass.enabled = config.enableMotionBlur;
    if (!config.enableHeatHaze) {
      heatHazePass.uniforms.uIntensity.value = 0;
    }
    if (!config.enableGodRays) {
      heatHazePass.uniforms.uGodRayStrength.value = 0;
    }
  }

  function updateSize(w: number, h: number, config: GraphicsConfig): void {
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, config.maxPixelRatio));
    renderer.setSize(safeW, safeH, false);
    composer.setSize(safeW, safeH);
    bloomPass.setSize(safeW, safeH);
  }

  function generateEnvFromSky(skyObject: THREE.Object3D): THREE.Texture {
    const envScene = new THREE.Scene();
    const skyClone = skyObject.clone();
    skyClone.position.set(0, 0, 0);
    envScene.add(skyClone);

    // Subtle ground hemisphere reflector so lower reflections carry warm road/meadow tone
    const groundDiscGeo = new THREE.CircleGeometry(500, 24);
    groundDiscGeo.rotateX(-Math.PI / 2);
    const groundDiscMat = new THREE.MeshBasicMaterial({ color: '#8f9c85' });
    const groundDisc = new THREE.Mesh(groundDiscGeo, groundDiscMat);
    groundDisc.position.y = -20;
    envScene.add(groundDisc);

    if (currentEnvRT) {
      currentEnvRT.dispose();
    }
    currentEnvRT = pmremGenerator.fromScene(envScene, 0.025);
    groundDiscGeo.dispose();
    groundDiscMat.dispose();
    return currentEnvRT.texture;
  }

  function setSunAtmosphere(
    sunWorldDir: THREE.Vector3,
    cam: THREE.PerspectiveCamera,
    heatHazeIntensity: number,
    godRayStrength: number,
    sunTintHex: string,
    elapsedTime: number,
  ): void {
    heatHazePass.uniforms.uTime.value = elapsedTime;
    heatHazePass.uniforms.uIntensity.value = heatHazeIntensity;
    heatHazePass.uniforms.uSunTint.value.set(sunTintHex);

    projectedSun.copy(cam.position).addScaledVector(sunWorldDir, 600);
    projectedSun.project(cam);

    // Fade sun shafts cleanly when sun is off-screen or behind camera
    const behind = projectedSun.z > 1.0 ? 0.0 : 1.0;
    const screenX = projectedSun.x * 0.5 + 0.5;
    const screenY = projectedSun.y * 0.5 + 0.5;
    const offscreenFade = THREE.MathUtils.clamp(
      1.0 - Math.max(Math.abs(screenX - 0.5) - 0.35, Math.abs(screenY - 0.5) - 0.35) * 1.4,
      0.0,
      1.0,
    );

    heatHazePass.uniforms.uSunScreenPos.value.set(screenX, screenY);
    heatHazePass.uniforms.uGodRayStrength.value = godRayStrength * behind * offscreenFade;
  }

  function setMotionBlurSpeed(normalizedSpeed: number, config: GraphicsConfig): void {
    motionBlurPass.enabled = config.enableMotionBlur;
    motionBlurPass.uniforms.uStrength.value = config.enableMotionBlur
      ? Math.max(0, normalizedSpeed - 0.35) * 1.4
      : 0;
  }

  return {
    renderer,
    composer,
    heatHazePass,
    pmremGenerator,
    lastMainPassStats,
    updateSize,
    applyConfig,
    setSunAtmosphere,
    setMotionBlurSpeed,
    generateEnvFromSky,
    render(): void {
      composer.render();
    },
    dispose(): void {
      if (currentEnvRT) {
        currentEnvRT.dispose();
        currentEnvRT = null;
      }
      bloomPass.dispose();
      composer.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
    },
  };
}

/** Creates a soft radial canvas texture suitable for atmospheric dust, mist, or petals. */
export function createSoftParticleTexture(
  innerColor = 'rgba(255,248,230,0.75)',
  outerColor = 'rgba(255,248,230,0.0)',
): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, innerColor);
  grad.addColorStop(0.45, innerColor.replace(/[\d.]+\)$/, '0.28)'));
  grad.addColorStop(1.0, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
