import type { VehiclePhysicsConfig } from '../core/types';
import type { TrackGenerator, TrackLocation } from './trackGenerator';
import type { SimulationState, SurfaceType } from './types';

export function detectSurface(location: TrackLocation): SurfaceType {
  const distance = Math.abs(location.offset);
  const roadEdge = location.point.roadWidth / 2;
  if (distance <= roadEdge) return 'asphalt';
  if (distance <= roadEdge + location.point.shoulderWidth) return 'shoulder';
  return 'offroad';
}

/** Resolve contact in world space, preserving the vehicle's orientation. */
export function resolveCollision(state: SimulationState, config: VehiclePhysicsConfig, track: TrackGenerator): TrackLocation {
  let location = track.locate(state.x, state.z);
  const limit = location.point.roadWidth / 2 + location.point.shoulderWidth + 0.14 - config.halfWidth;
  if (Math.abs(location.offset) > limit) {
    const side = Math.sign(location.offset);
    const tangent = location.point.tangent;
    const horizontal = Math.hypot(tangent.x, tangent.z);
    const rightX = -tangent.z / horizontal, rightZ = tangent.x / horizontal;
    const normalX = side * rightX, normalZ = side * rightZ;
    const forwardX = -Math.sin(state.heading), forwardZ = -Math.cos(state.heading);
    const bodyRightX = Math.cos(state.heading), bodyRightZ = -Math.sin(state.heading);
    let vx = forwardX * state.speed + bodyRightX * state.lateralSpeed;
    let vz = forwardZ * state.speed + bodyRightZ * state.lateralSpeed;
    const outward = vx * normalX + vz * normalZ;
    const inset = Math.max(0, limit - 0.015);
    state.x = location.point.pos.x + normalX * inset;
    state.z = location.point.pos.z + normalZ * inset;
    if (outward > 0) {
      // Remove the outward component. Friction acts along the rail and grows
      // with the fraction of the impact velocity directed into the barrier.
      const impact = Math.min(1, outward / Math.max(0.001, Math.hypot(vx, vz)));
      vx -= outward * normalX;
      vz -= outward * normalZ;
      const friction = Math.min(0.8, 0.65 * impact ** 2.5);
      vx *= 1 - friction;
      vz *= 1 - friction;
      state.speed = vx * forwardX + vz * forwardZ;
      state.lateralSpeed = vx * bodyRightX + vz * bodyRightZ;
    }
    location = track.locate(state.x, state.z);
  }
  // Positive bank rotates the right edge downward around the forward tangent.
  state.y = location.point.pos.y - location.offset * Math.tan(location.point.bankAngle);
  state.surfaceType = detectSurface(location);
  return location;
}
