import type { VehiclePhysicsConfig } from '../core/types';
import type { TrackGenerator, TrackLocation } from './trackGenerator';
import type { SimulationState, SurfaceType } from './types';
import { wrapAngle } from './vehicles/shared';

export function detectSurface(location: TrackLocation): SurfaceType {
  const distance = Math.abs(location.offset);
  const roadEdge = location.point.roadWidth / 2;
  if (distance <= roadEdge) return 'asphalt';
  if (distance <= roadEdge + location.point.shoulderWidth) return 'shoulder';
  return 'offroad';
}

/** Constrain the vehicle to the rail and remove outward velocity on impact. */
export function resolveCollision(state: SimulationState, config: VehiclePhysicsConfig, track: TrackGenerator): TrackLocation {
  let location = track.locate(state.x, state.z);
  const limit = location.point.roadWidth / 2 + location.point.shoulderWidth + 0.14 - config.halfWidth;
  if (Math.abs(location.offset) > limit) {
    const side = Math.sign(location.offset);
    const tangent = location.point.tangent;
    const horizontal = Math.hypot(tangent.x, tangent.z);
    const rightX = -tangent.z / horizontal, rightZ = tangent.x / horizontal;
    const trackHeading = Math.atan2(-tangent.x, -tangent.z);
    const relativeHeading = wrapAngle(state.heading - trackHeading);
    const outward = side * (-Math.sin(relativeHeading) * state.speed + Math.cos(relativeHeading) * state.lateralSpeed);
    state.x = location.point.pos.x + rightX * side * limit;
    state.z = location.point.pos.z + rightZ * side * limit;
    if (outward > 0) {
      state.speed *= 1 - Math.min(0.14, outward * 0.012);
      state.lateralSpeed *= 0.35;
      state.heading = wrapAngle(state.heading - relativeHeading * Math.min(0.65, outward * 0.06));
      state.yawRate *= 0.5;
    }
    location = track.locate(state.x, state.z);
  }
  // Positive bank rotates the right edge downward around the forward tangent.
  state.y = location.point.pos.y - location.offset * Math.tan(location.point.bankAngle);
  state.surfaceType = detectSurface(location);
  return location;
}
