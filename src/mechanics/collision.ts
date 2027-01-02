import type { VehiclePhysicsConfig } from '../core/types';
import type { TrackGenerator, TrackLocation } from './trackGenerator';
import type { SimulationState, SurfaceType } from './types';

const CONTACT_SKIN = 0.025;
const RAIL_RESTITUTION = 0.02;
const RAIL_FRICTION = 0.18;

export function detectSurface(location: TrackLocation): SurfaceType {
  const distance = Math.abs(location.offset);
  const roadEdge = location.point.roadWidth / 2;
  if (distance <= roadEdge) return 'asphalt';
  if (distance <= roadEdge + location.point.shoulderWidth) return 'shoulder';
  return 'offroad';
}

/** Resolve the continuous road-edge boundary without changing vehicle heading. */
export function resolveCollision(state: SimulationState, config: VehiclePhysicsConfig, track: TrackGenerator): TrackLocation {
  let location = track.locate(state.x, state.z);
  for (let iteration = 0; iteration < 3; iteration++) {
    const limit = location.point.roadWidth / 2 + location.point.shoulderWidth + 0.14 - config.halfWidth;
    if (Math.abs(location.offset) <= limit - CONTACT_SKIN) break;
    const side = Math.sign(location.offset);
    const tangent = location.point.tangent;
    const horizontal = Math.hypot(tangent.x, tangent.z);
    const normalX = side * -tangent.z / horizontal, normalZ = side * tangent.x / horizontal;
    const forwardX = -Math.sin(state.heading), forwardZ = -Math.cos(state.heading);
    const bodyRightX = Math.cos(state.heading), bodyRightZ = -Math.sin(state.heading);
    let vx = forwardX * state.speed + bodyRightX * state.lateralSpeed;
    let vz = forwardZ * state.speed + bodyRightZ * state.lateralSpeed;
    const outward = vx * normalX + vz * normalZ;
    // Project only the excess, then re-locate on the varying-width curve.
    const correction = Math.abs(location.offset) - Math.max(0, limit - CONTACT_SKIN);
    state.x -= normalX * correction;
    state.z -= normalZ * correction;
    if (outward > 0) {
      const normalImpulse = (1 + RAIL_RESTITUTION) * outward;
      vx -= normalImpulse * normalX;
      vz -= normalImpulse * normalZ;
      const tangentX = -normalZ, tangentZ = normalX;
      const along = vx * tangentX + vz * tangentZ;
      const scrub = Math.min(Math.abs(along), RAIL_FRICTION * normalImpulse) * Math.sign(along);
      vx -= scrub * tangentX;
      vz -= scrub * tangentZ;
      state.speed = vx * forwardX + vz * forwardZ;
      state.lateralSpeed = vx * bodyRightX + vz * bodyRightZ;
      const severity = normalImpulse / Math.max(1, Math.hypot(vx, vz) + normalImpulse);
      state.yawRate *= 1 - 0.18 * Math.min(1, severity);
    }
    location = track.locate(state.x, state.z);
  }
  state.y = location.point.pos.y - location.offset * Math.tan(location.point.bankAngle);
  // The outer tyre can reach the shoulder while the center remains bounded.
  state.surfaceType = detectSurface({
    ...location,
    offset: Math.sign(location.offset) * (Math.abs(location.offset) + config.halfWidth),
  });
  return location;
}
