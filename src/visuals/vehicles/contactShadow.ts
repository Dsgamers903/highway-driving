// Soft radial-gradient contact shadow decal anchored directly beneath vehicles (V4).
// Attached to vehicle root at y = 0.02 so it inherits exact road slope & bridge bank roll.

import * as THREE from 'three';

export interface ContactShadowHandle {
  readonly mesh: THREE.Mesh;
  dispose(): void;
}

export function createContactShadow(
  width: number,
  length: number,
  opacity = 0.68,
): ContactShadowHandle {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.08, half, half, half * 0.96);
  grad.addColorStop(0.0, 'rgba(6, 8, 12, 0.94)');
  grad.addColorStop(0.42, 'rgba(8, 10, 14, 0.72)');
  grad.addColorStop(0.72, 'rgba(10, 12, 16, 0.28)');
  grad.addColorStop(1.0, 'rgba(10, 12, 16, 0.0)');

  ctx.save();
  ctx.translate(half, half);
  ctx.scale(0.86, 1.0);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, half * 0.96, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const geometry = new THREE.PlaneGeometry(width, length);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'vehicle-contact-shadow';
  mesh.position.y = 0.02;
  mesh.renderOrder = 2;

  return {
    mesh,
    dispose(): void {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
