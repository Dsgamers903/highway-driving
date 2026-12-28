// Standalone preview harness for Milestone 1 review.
// Runs entirely off mockDriver.ts + src/visuals/index.ts with zero Mechanics dependency.
// Provides a minimal floating toolbar to toggle Car/Bike, camera angle, brake lights, and landmarks.

import type { CameraRig } from './cameraRig';
import {
  createMockDriver,
  init,
  render,
  setPreset as applyVisualPreset,
  syncTrackChunks,
  type PresetId,
  type VisualsHandle,
} from './index';

export interface PreviewController {
  visuals: VisualsHandle;
  setVehicle: (v: 'car' | 'bike') => void;
  setPreset: (preset: PresetId) => void;
  setCameraView: (view: 'chase' | 'rear34' | 'front34' | 'side') => void;
  setOrbitCamera: (yaw: number, pitch: number, distance: number) => void;
  setDistance: (meters: number) => void;
  setBraking: (braking: boolean | null) => void;
  setPaused: (paused: boolean) => void;
  dispose: () => void;
}

export function mountVisualsPreview(container: HTMLElement): PreviewController {
  const driver = createMockDriver({ initialVehicle: 'car', cruiseSpeedKmh: 108, startDistance: 40 });
  const visuals = init(container, driver.getActiveChunks());
  const rig = (visuals as VisualsHandle & { _cameraRig?: CameraRig })._cameraRig;

  let paused = false;
  let disposed = false;
  let rafId = 0;
  let lastTime = performance.now();

  const hud = document.createElement('div');
  hud.style.cssText =
    'position:fixed;top:14px;left:14px;display:flex;gap:6px;flex-wrap:wrap;z-index:20;font-family:-apple-system,Segoe UI,sans-serif;font-size:12px;';
  container.parentElement?.appendChild(hud) ?? document.body.appendChild(hud);

  const info = document.createElement('div');
  info.style.cssText =
    'position:fixed;bottom:14px;right:16px;padding:8px 13px;border-radius:8px;background:rgba(15,24,34,0.6);color:#f4f8fc;font-family:-apple-system,Segoe UI,sans-serif;font-size:13px;font-variant-numeric:tabular-nums;backdrop-filter:blur(6px);z-index:20;';
  document.body.appendChild(info);

  const mkBtn = (label: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.textContent = label;
    b.type = 'button';
    b.style.cssText =
      'padding:6px 10px;border-radius:6px;border:1px solid rgba(255,255,255,0.35);background:rgba(15,24,34,0.58);color:#fff;font-size:12px;font-weight:600;cursor:pointer;backdrop-filter:blur(6px);';
    b.onclick = onClick;
    hud.appendChild(b);
    return b;
  };

  const setCameraView = (view: 'chase' | 'rear34' | 'front34' | 'side'): void => {
    if (!rig) return;
    if (view === 'chase') rig.setPreviewOffset(0, 0, 1);
    else if (view === 'rear34') rig.setPreviewOffset(-0.55, 0.08, 0.88);
    else if (view === 'front34') rig.setPreviewOffset(Math.PI - 0.55, 0.08, 0.92);
    else rig.setPreviewOffset(Math.PI / 2 - 0.08, 0.05, 0.82);
    rig.reset();
  };

  const setVehicle = (v: 'car' | 'bike'): void => {
    driver.setVehicleType(v);
    rig?.reset();
  };

  const setDistance = (meters: number): void => {
    driver.setDistance(meters);
    syncTrackChunks(visuals, driver.getActiveChunks());
    rig?.reset();
  };

  const setPreset = (preset: PresetId): void => {
    applyVisualPreset(visuals, preset);
  };

  const setOrbitCamera = (yaw: number, pitch: number, distance: number): void => {
    rig?.setOrbitState(yaw, pitch, distance);
  };

  mkBtn('Chill Morning', () => setPreset('chill-morning'));
  mkBtn('Night Dystopian', () => setPreset('night-dystopian'));
  mkBtn('Japanese Spring', () => setPreset('japanese-spring'));
  mkBtn('Car', () => setVehicle('car'));
  mkBtn('Bike', () => setVehicle('bike'));
  mkBtn('Chase', () => setCameraView('chase'));
  mkBtn('Free Cam (C)', () => rig?.toggleMode());
  mkBtn('Front 3/4', () => setCameraView('front34'));
  mkBtn('Rear 3/4', () => setCameraView('rear34'));
  mkBtn('Side', () => setCameraView('side'));
  mkBtn('Coastal Cliff', () => setDistance(40));
  mkBtn('Valley', () => setDistance(360));
  mkBtn('Overpass', () => setDistance(550));
  mkBtn('Tunnel', () => setDistance(665));

  const loop = (now: number): void => {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    const { telemetry, chunksChanged } = driver.step(paused ? 0.0 : dt);
    if (chunksChanged) {
      syncTrackChunks(visuals, driver.getActiveChunks());
    }
    render(visuals, telemetry, paused ? 0.016 : dt);

    const camLabel = rig?.getMode() === 'orbit' ? 'ORBIT' : 'CHASE';
    info.textContent = `${visuals.getPreset()} · ${camLabel} · ${telemetry.vehicleType.toUpperCase()} · ${Math.round(telemetry.speedKmh)} km/h · G${telemetry.gear} · lean ${((telemetry.leanAngle * 180) / Math.PI).toFixed(0)}°${telemetry.isBraking ? ' · BRAKE' : ''}`;
  };

  rafId = requestAnimationFrame(loop);

  return {
    visuals,
    setVehicle,
    setPreset,
    setCameraView,
    setOrbitCamera,
    setDistance,
    setBraking: (b) => driver.setBrakingOverride(b),
    setPaused: (p) => {
      paused = p;
    },
    dispose(): void {
      disposed = true;
      cancelAnimationFrame(rafId);
      hud.remove();
      info.remove();
      visuals._internal.dispose();
    },
  };
}
