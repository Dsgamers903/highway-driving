// Shared automotive PBR materials including Clearcoat Metallic Flake paint
// with procedural micro-flake normal and subtle carbon weave textures.

import * as THREE from 'three';

const vehicleTextureLoader = new THREE.TextureLoader();

function createMetallicFlakeNormalMap(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Deterministic pseudo-random metallic flake micro-normals
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < size * size; i += 1) {
    const isFlake = rand() > 0.62;
    const tiltX = isFlake ? (rand() - 0.5) * 0.42 : (rand() - 0.5) * 0.04;
    const tiltY = isFlake ? (rand() - 0.5) * 0.42 : (rand() - 0.5) * 0.04;
    const nz = Math.sqrt(Math.max(0.01, 1 - tiltX * tiltX - tiltY * tiltY));

    const idx = i * 4;
    data[idx] = Math.round((tiltX * 0.5 + 0.5) * 255);
    data[idx + 1] = Math.round((tiltY * 0.5 + 0.5) * 255);
    data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    data[idx + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function createTyreTreadTextures(size = 256): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#15171a';
  ctx.fillRect(0, 0, size, size);

  const normal = document.createElement('canvas');
  normal.width = size;
  normal.height = size;
  const nctx = normal.getContext('2d')!;
  nctx.fillStyle = 'rgb(128,128,255)';
  nctx.fillRect(0, 0, size, size);

  // Directional tread blocks with sipes and shoulder ribs.
  for (let y = 0; y < size; y += 16) {
    const offset = ((y / 16) % 2) * 8;
    for (let x = -16; x < size; x += 32) {
      const bx = x + offset;
      const dark = ctx.createLinearGradient(bx, y, bx + 28, y + 14);
      dark.addColorStop(0, '#1c1f23');
      dark.addColorStop(0.5, '#262a2f');
      dark.addColorStop(1, '#101215');
      ctx.fillStyle = dark;
      ctx.fillRect(bx + 1, y + 1, 29, 13);
      // Groove shading + normal tilt around each block edge.
      ctx.fillStyle = '#08090a';
      ctx.fillRect(bx, y + 14, 32, 2);
      nctx.fillStyle = 'rgb(150,128,240)';
      nctx.fillRect(bx, y, 2, 15);
      nctx.fillStyle = 'rgb(106,128,240)';
      nctx.fillRect(bx + 29, y, 2, 15);
      nctx.fillStyle = 'rgb(128,128,205)';
      nctx.fillRect(bx + 1, y + 13, 28, 2);
    }
  }
  // Fine rubber grain speckle.
  for (let i = 0; i < 1800; i += 1) {
    const x = (i * 151 + 37) % size;
    const y = (i * 89 + 71) % size;
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 5);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.CanvasTexture(normal);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(5, 5);
  normalMap.colorSpace = THREE.NoColorSpace;
  return { map, normalMap };
}

function createCarbonNormalMap(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(128,128,255)';
  ctx.fillRect(0, 0, size, size);
  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x / cell) + (y / cell)) % 2 === 0;
      ctx.fillStyle = alt ? 'rgb(160,128,235)' : 'rgb(128,156,235)';
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function createCarbonWeaveTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#181b1f';
  ctx.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x / cell) + (y / cell)) % 2 === 0;
      ctx.fillStyle = alt ? '#23282e' : '#14171a';
      ctx.fillRect(x, y, cell - 1, cell - 1);
      ctx.fillStyle = alt ? '#2d333b' : '#1c2026';
      ctx.fillRect(x + 1, y + 1, cell - 3, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface AutomotiveMaterialLibrary {
  readonly paint: THREE.MeshPhysicalMaterial;
  readonly secondaryPaint: THREE.MeshPhysicalMaterial;
  readonly glass: THREE.MeshPhysicalMaterial;
  readonly carbon: THREE.MeshStandardMaterial;
  readonly darkTrim: THREE.MeshStandardMaterial;
  readonly chrome: THREE.MeshStandardMaterial;
  readonly goldAnodized: THREE.MeshStandardMaterial;
  readonly alloyRim: THREE.MeshStandardMaterial;
  readonly brakeDisc: THREE.MeshStandardMaterial;
  readonly caliper: THREE.MeshStandardMaterial;
  readonly tire: THREE.MeshStandardMaterial;
  readonly headlight: THREE.MeshStandardMaterial;
  readonly taillight: THREE.MeshStandardMaterial;
  readonly indicatorAmber: THREE.MeshStandardMaterial;
  setEnvMap(envMap: THREE.Texture | null): void;
  setBraking(isBraking: boolean): void;
  dispose(): void;
}

export function createAutomotiveMaterials(
  primaryHex: string,
  secondaryHex: string,
): AutomotiveMaterialLibrary {
  const flakeNormal = createMetallicFlakeNormalMap();
  const carbonMap = createCarbonWeaveTexture();

  const carbonNormal = createCarbonNormalMap();
  const tyreTextures = createTyreTreadTextures();

  // Photo-scanned CC0 maps from ambientCG (public/assets/textures/vehicle/).
  // They replace the procedural detail when loaded; the procedural maps stay
  // as the first-frame fallback and are still disposed with the rig.
  const loadedTextures: THREE.Texture[] = [];
  let disposed = false;
  const loadVehicleTexture = (
    path: string,
    repeat: number,
    onReady: (tex: THREE.Texture) => void,
    srgb = false,
  ): void => {
    vehicleTextureLoader.load(
      path,
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeat, repeat);
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = 4;
        loadedTextures.push(tex);
        onReady(tex);
      },
      undefined,
      () => { /* keep procedural fallback */ },
    );
  };

  // Clearcoat Metallic Flake automotive paint
  const paint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(primaryHex),
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.055,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    reflectivity: 0.95,
    envMapIntensity: 1.35,
  });

  const secondaryPaint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(secondaryHex),
    metalness: 0.65,
    roughness: 0.26,
    clearcoat: 0.95,
    clearcoatRoughness: 0.07,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    envMapIntensity: 1.25,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#132331'),
    metalness: 0.1,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.82,
    reflectivity: 1.0,
    envMapIntensity: 1.65,
  });

  const carbon = new THREE.MeshStandardMaterial({
    map: carbonMap,
    normalMap: carbonNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: '#d8dee6',
    roughness: 0.38,
    metalness: 0.34,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: '#171a1f',
    roughness: 0.8,
    metalness: 0.18,
  });

  const chrome = new THREE.MeshStandardMaterial({
    color: '#e5ebf2',
    roughness: 0.18,
    metalness: 0.95,
    envMapIntensity: 1.4,
  });

  const goldAnodized = new THREE.MeshStandardMaterial({
    color: '#d4a64a',
    roughness: 0.26,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });

  const alloyRim = new THREE.MeshStandardMaterial({
    color: '#c9d1da',
    roughness: 0.36,
    metalness: 0.86,
    envMapIntensity: 1.25,
  });

  const brakeDisc = new THREE.MeshStandardMaterial({
    color: '#8c949e',
    roughness: 0.35,
    metalness: 0.85,
  });

  const caliper = new THREE.MeshStandardMaterial({
    color: '#d62828',
    roughness: 0.32,
    metalness: 0.3,
  });

  const tire = new THREE.MeshStandardMaterial({
    map: tyreTextures.map,
    normalMap: tyreTextures.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: '#b9bcc2',
    roughness: 0.84,
    metalness: 0.04,
  });

  const headlight = new THREE.MeshStandardMaterial({
    color: '#fffdf2',
    emissive: '#fff4cf',
    emissiveIntensity: 0.9,
    roughness: 0.15,
    metalness: 0.2,
  });

  const taillight = new THREE.MeshStandardMaterial({
    color: '#7a0e12',
    emissive: '#ff1f29',
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.1,
  });

  const indicatorAmber = new THREE.MeshStandardMaterial({
    color: '#ff9d24',
    emissive: '#ff8a00',
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });

  // Clearcoat orange-peel normal for both paint colours.
  loadVehicleTexture('/assets/textures/vehicle/paint_001/normal.jpg', 9, (tex) => {
    paint.clearcoatNormalMap = tex;
    paint.clearcoatNormalScale = new THREE.Vector2(0.35, 0.35);
    paint.needsUpdate = true;
    secondaryPaint.clearcoatNormalMap = tex;
    secondaryPaint.clearcoatNormalScale = new THREE.Vector2(0.3, 0.3);
    secondaryPaint.needsUpdate = true;
  });

  // Carbon-fibre weave: albedo, normal and roughness.
  loadVehicleTexture('/assets/textures/vehicle/fabric_004/albedo.jpg', 8, (tex) => {
    carbon.color.set('#c2c9d1');
    carbon.map = tex;
    carbon.needsUpdate = true;
  }, true);
  loadVehicleTexture('/assets/textures/vehicle/fabric_004/normal.jpg', 8, (tex) => {
    carbon.normalMap = tex;
    carbon.normalScale = new THREE.Vector2(0.7, 0.7);
    carbon.needsUpdate = true;
  });
  loadVehicleTexture('/assets/textures/vehicle/fabric_004/roughness.jpg', 8, (tex) => {
    carbon.roughnessMap = tex;
    carbon.needsUpdate = true;
  });

  // Brushed alloy rims.
  loadVehicleTexture('/assets/textures/vehicle/metal_051a/normal.jpg', 3, (tex) => {
    alloyRim.normalMap = tex;
    alloyRim.normalScale = new THREE.Vector2(0.3, 0.3);
    alloyRim.needsUpdate = true;
  });
  loadVehicleTexture('/assets/textures/vehicle/metal_051a/roughness.jpg', 3, (tex) => {
    alloyRim.roughnessMap = tex;
    alloyRim.needsUpdate = true;
  });

  // Worn black trim plastic.
  loadVehicleTexture('/assets/textures/vehicle/plastic_006/albedo.jpg', 3, (tex) => {
    darkTrim.color.set('#e8edf2');
    darkTrim.map = tex;
    darkTrim.needsUpdate = true;
  }, true);
  loadVehicleTexture('/assets/textures/vehicle/plastic_006/normal.jpg', 3, (tex) => {
    darkTrim.normalMap = tex;
    darkTrim.normalScale = new THREE.Vector2(0.45, 0.45);
    darkTrim.needsUpdate = true;
  });
  loadVehicleTexture('/assets/textures/vehicle/plastic_006/roughness.jpg', 3, (tex) => {
    darkTrim.roughnessMap = tex;
    darkTrim.needsUpdate = true;
  });

  // Fine surface marks on chrome.
  loadVehicleTexture('/assets/textures/vehicle/metal_049a/normal.jpg', 2, (tex) => {
    chrome.normalMap = tex;
    chrome.normalScale = new THREE.Vector2(0.1, 0.1);
    chrome.needsUpdate = true;
  });
  loadVehicleTexture('/assets/textures/vehicle/metal_049a/roughness.jpg', 2, (tex) => {
    chrome.roughnessMap = tex;
    chrome.needsUpdate = true;
  });

  const allMaterials: THREE.Material[] = [
    paint,
    secondaryPaint,
    glass,
    carbon,
    darkTrim,
    chrome,
    goldAnodized,
    alloyRim,
    brakeDisc,
    caliper,
    tire,
    headlight,
    taillight,
    indicatorAmber,
  ];

  return {
    paint,
    secondaryPaint,
    glass,
    carbon,
    darkTrim,
    chrome,
    goldAnodized,
    alloyRim,
    brakeDisc,
    caliper,
    tire,
    headlight,
    taillight,
    indicatorAmber,
    setEnvMap(envMap: THREE.Texture | null): void {
      paint.envMap = envMap;
      secondaryPaint.envMap = envMap;
      glass.envMap = envMap;
      chrome.envMap = envMap;
      alloyRim.envMap = envMap;
      goldAnodized.envMap = envMap;
      carbon.envMap = envMap;
      darkTrim.envMap = envMap;
      brakeDisc.envMap = envMap;
      caliper.envMap = envMap;
      paint.needsUpdate = true;
      glass.needsUpdate = true;
      carbon.needsUpdate = true;
    },
    setBraking(isBraking: boolean): void {
      taillight.emissiveIntensity = isBraking ? 2.4 : 0.55;
    },
    dispose(): void {
      disposed = true;
      flakeNormal.dispose();
      carbonMap.dispose();
      carbonNormal.dispose();
      tyreTextures.map.dispose();
      tyreTextures.normalMap.dispose();
      for (const tex of loadedTextures) tex.dispose();
      loadedTextures.length = 0;
      for (const m of allMaterials) m.dispose();
    },
  };
}
