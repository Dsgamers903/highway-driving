import * as THREE from 'three';
import type { EnvironmentPreset, EnvironmentRuntime } from './types';

function createClearMorningSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0.0, '#2e74c4'); // deep crisp zenith blue
  gradient.addColorStop(0.36, '#5ea1e0'); // clear morning sky blue
  gradient.addColorStop(0.47, '#a9d2f2'); // soft sky blue above horizon
  gradient.addColorStop(0.505, '#e8f1f8'); // bright clean morning haze
  gradient.addColorStop(0.535, '#f4efe2'); // subtle warm morning glow
  gradient.addColorStop(1.0, '#c8d6be'); // muted ground bounce below horizon

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export const chillMorningEnvironment: EnvironmentPreset = {
  id: 'chill-morning',
  label: 'Chill Morning',
  apply(scene: THREE.Scene, renderer: THREE.WebGLRenderer): EnvironmentRuntime {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const fogColor = new THREE.Color('#dfedf7');
    scene.background = fogColor;
    scene.fog = new THREE.Fog(fogColor, 110, 390);

    // Clear sky dome that follows the player
    const skyTexture = createClearMorningSkyTexture();
    const skyGeo = new THREE.SphereGeometry(750, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTexture,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // Soft morning sun disc centered low in the forward-right sky
    const sunDiscGeo = new THREE.CircleGeometry(20, 32);
    const sunDiscMat = new THREE.MeshBasicMaterial({
      color: '#fff8e4',
      fog: false,
      depthWrite: false,
    });
    const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
    const sunOffset = new THREE.Vector3(175, 130, -560);
    sunDisc.position.copy(sunOffset);
    sunDisc.lookAt(0, 0, 0);
    skyDome.add(sunDisc);

    // Ambient hemisphere light (sky blue top, soft meadow bounce)
    const hemiLight = new THREE.HemisphereLight('#c7e4ff', '#8ea17b', 0.95);
    scene.add(hemiLight);

    // Soft warm morning directional sun with shadow frustum tracking the player
    const sunLight = new THREE.DirectionalLight('#fff2d6', 2.0);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 220;
    const frustum = 48;
    sunLight.shadow.camera.left = -frustum;
    sunLight.shadow.camera.right = frustum;
    sunLight.shadow.camera.top = frustum;
    sunLight.shadow.camera.bottom = -frustum;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;

    const sunTarget = new THREE.Object3D();
    scene.add(sunLight);
    scene.add(sunTarget);
    sunLight.target = sunTarget;

    const sunLightOffset = new THREE.Vector3(45, 52, -35);

    return {
      update(targetPosition: THREE.Vector3): void {
        skyDome.position.set(targetPosition.x, 0, targetPosition.z);
        sunTarget.position.set(targetPosition.x, 0, targetPosition.z - 12);
        sunLight.position.set(
          sunTarget.position.x + sunLightOffset.x,
          sunLightOffset.y,
          sunTarget.position.z + sunLightOffset.z,
        );
      },
      dispose(): void {
        scene.remove(skyDome, hemiLight, sunLight, sunTarget);
        skyGeo.dispose();
        skyMat.dispose();
        skyTexture.dispose();
        sunDiscGeo.dispose();
        sunDiscMat.dispose();
      },
    };
  },
};
