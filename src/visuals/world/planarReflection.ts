// Real-time half-resolution masked planar reflection camera for wet night roads.
// Mirrors the active PerspectiveCamera across the local horizontal road plane (y = planeY),
// renders the actual scene (gantries, glowing signs, skyscrapers, lamps, vehicle taillights)
// into a crisp half-res RenderTarget, and feeds texture + screen-projection UV matrix
// straight into asphaltShader.ts masked by the wet puddle roughness field.

import * as THREE from 'three';

export interface PlanarRoadReflector {
  readonly texture: THREE.Texture;
  readonly textureMatrix: THREE.Matrix4;
  update(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    planeY: number,
    hideDuringCapture: THREE.Object3D | null,
  ): void;
  setSize(fullWidth: number, fullHeight: number): void;
  dispose(): void;
}

export function createPlanarRoadReflector(
  initialWidth: number,
  initialHeight: number,
): PlanarRoadReflector {
  const w = Math.max(256, Math.round(initialWidth * 0.5));
  const h = Math.max(144, Math.round(initialHeight * 0.5));

  const renderTarget = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const virtualCamera = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const reflectorPos = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const lookAtPos = new THREE.Vector3();
  const view = new THREE.Vector3();
  const target = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 1, 0);
  const rotMat = new THREE.Matrix4();
  const clipPlane = new THREE.Plane();

  return {
    texture: renderTarget.texture,
    textureMatrix,
    setSize(fullWidth: number, fullHeight: number): void {
      const nw = Math.max(256, Math.round(fullWidth * 0.5));
      const nh = Math.max(144, Math.round(fullHeight * 0.5));
      if (renderTarget.width !== nw || renderTarget.height !== nh) {
        renderTarget.setSize(nw, nh);
      }
    },
    update(
      renderer: THREE.WebGLRenderer,
      scene: THREE.Scene,
      mainCamera: THREE.PerspectiveCamera,
      planeY: number,
      hideDuringCapture: THREE.Object3D | null,
    ): void {
      reflectorPos.set(mainCamera.position.x, planeY, mainCamera.position.z);
      camPos.setFromMatrixPosition(mainCamera.matrixWorld);

      // Only capture when camera is above the road plane
      if (camPos.y <= planeY + 0.1) return;

      view.subVectors(reflectorPos, camPos);
      view.reflect(normal).negate().add(reflectorPos);

      rotMat.extractRotation(mainCamera.matrixWorld);
      lookAtPos.set(0, 0, -1).applyMatrix4(rotMat).add(camPos);

      target.subVectors(reflectorPos, lookAtPos);
      target.reflect(normal).negate().add(reflectorPos);

      virtualCamera.fov = mainCamera.fov;
      virtualCamera.aspect = mainCamera.aspect;
      virtualCamera.near = mainCamera.near;
      virtualCamera.far = mainCamera.far;
      virtualCamera.position.copy(view);
      virtualCamera.up.set(0, 1, 0).applyMatrix4(rotMat).reflect(normal);
      virtualCamera.lookAt(target);
      virtualCamera.updateMatrixWorld();
      virtualCamera.updateProjectionMatrix();

      // Build projective texture matrix for exact perspective-correct screen UV sampling
      textureMatrix.set(
        0.5, 0.0, 0.0, 0.5,
        0.0, 0.5, 0.0, 0.5,
        0.0, 0.0, 0.5, 0.5,
        0.0, 0.0, 0.0, 1.0,
      );
      textureMatrix.multiply(virtualCamera.projectionMatrix);
      textureMatrix.multiply(virtualCamera.matrixWorldInverse);

      // Clip pixels strictly below the road plane to avoid underground back-face artifacts
      clipPlane.set(normal, -planeY + 0.05);
      const prevTarget = renderer.getRenderTarget();
      const prevXr = renderer.xr.enabled;
      const prevShadowAuto = renderer.shadowMap.autoUpdate;
      const prevClip = renderer.clippingPlanes;
      const prevLocalClip = renderer.localClippingEnabled;

      renderer.xr.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.localClippingEnabled = false;
      renderer.clippingPlanes = [clipPlane];

      const prevVis = hideDuringCapture ? hideDuringCapture.visible : true;
      if (hideDuringCapture) hideDuringCapture.visible = false;

      renderer.setRenderTarget(renderTarget);
      renderer.state.buffers.depth.setMask(true);
      renderer.clear();
      renderer.render(scene, virtualCamera);

      if (hideDuringCapture) hideDuringCapture.visible = prevVis;
      renderer.setRenderTarget(prevTarget);
      renderer.xr.enabled = prevXr;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.clippingPlanes = prevClip;
      renderer.localClippingEnabled = prevLocalClip;
    },
    dispose(): void {
      renderTarget.dispose();
    },
  };
}
