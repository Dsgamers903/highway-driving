// Central loader & cache for CC0 Poly Haven photo-scanned PBR textures,
// HDRIs (PMREM), and lightweight glTF prop models under public/assets/.
// Gracefully falls back when assets are still loading so frame 1 never stalls.

import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { PresetId } from '../types';

export interface PBRTextureSet {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  roughness: THREE.Texture;
}

export interface LoadedPropModel {
  scene: THREE.Group;
  meshes: THREE.Mesh[];
}

const textureLoader = new THREE.TextureLoader();
const rgbeLoader = new RGBELoader();
const gltfLoader = new GLTFLoader();
// Attach lightweight MeshoptDecoder (24.3 KB) so Meshopt-compressed GLBs work natively
// with zero external WASM hosting; uncompressed GLBs continue loading unchanged.
try {
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);
} catch {
  // Safe fallback if decoder init is unsupported in the current environment
}

const pbrCache = new Map<string, Promise<PBRTextureSet | null>>();
const hdriCache = new Map<string, Promise<THREE.Texture | null>>();
const gltfCache = new Map<string, Promise<LoadedPropModel | null>>();

function configureRepeatingTexture(
  tex: THREE.Texture,
  isColor: boolean,
  maxAnisotropy: number,
): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function loadSingleTexture(
  url: string,
  isColor: boolean,
  maxAnisotropy: number,
): Promise<THREE.Texture | null> {
  return new Promise((resolve) => {
    textureLoader.load(
      url,
      (tex) => resolve(configureRepeatingTexture(tex, isColor, maxAnisotropy)),
      undefined,
      () => resolve(null),
    );
  });
}

export function loadPBRTextureSet(
  slug: string,
  maxAnisotropy = 8,
): Promise<PBRTextureSet | null> {
  const existing = pbrCache.get(slug);
  if (existing) return existing;

  const base = `/assets/textures/${slug}`;
  const promise = Promise.all([
    loadSingleTexture(`${base}/albedo.jpg`, true, maxAnisotropy),
    loadSingleTexture(`${base}/normal.jpg`, false, maxAnisotropy),
    loadSingleTexture(`${base}/roughness.jpg`, false, maxAnisotropy),
  ]).then(([albedo, normal, roughness]) => {
    if (!albedo || !normal || !roughness) {
      albedo?.dispose();
      normal?.dispose();
      roughness?.dispose();
      return null;
    }
    return { albedo, normal, roughness };
  });

  pbrCache.set(slug, promise);
  return promise;
}

const PRESET_HDRI_MAP: Record<PresetId, string> = {
  'chill-morning': '/assets/hdri/chill_morning.hdr',
  'night-dystopian': '/assets/hdri/night_dystopian.hdr',
  'japanese-spring': '/assets/hdri/japanese_spring.hdr',
};

export function loadPresetHDRI(
  presetId: PresetId,
  pmremGenerator: THREE.PMREMGenerator,
): Promise<THREE.Texture | null> {
  const url = PRESET_HDRI_MAP[presetId];
  const existing = hdriCache.get(url);
  if (existing) return existing;

  const promise = new Promise<THREE.Texture | null>((resolve) => {
    rgbeLoader.load(
      url,
      (hdrEquirect) => {
        hdrEquirect.mapping = THREE.EquirectangularReflectionMapping;
        const envRT = pmremGenerator.fromEquirectangular(hdrEquirect);
        hdrEquirect.dispose();
        resolve(envRT.texture);
      },
      undefined,
      () => resolve(null),
    );
  });

  hdriCache.set(url, promise);
  return promise;
}

export function loadPropModel(slug: string): Promise<LoadedPropModel | null> {
  const existing = gltfCache.get(slug);
  if (existing) return existing;

  const url = `/assets/models/${slug}/${slug}.gltf`;
  const promise = new Promise<LoadedPropModel | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf: GLTF) => {
        const meshes: THREE.Mesh[] = [];
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            meshes.push(obj);
          }
        });
        resolve({ scene: gltf.scene, meshes });
      },
      undefined,
      () => resolve(null),
    );
  });

  gltfCache.set(slug, promise);
  return promise;
}

export function createPlaceholderTexture(hex = '#808080', isColor = false): THREE.DataTexture {
  const c = new THREE.Color(hex);
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
