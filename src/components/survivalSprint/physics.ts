/**
 * Pure, framework-free collision & trigger physics helpers for SURVIVAL SPRINT.
 * Shared by the live 3D engine and automated collision verification tests.
 */

export const SS_PLAYER_RADIUS = 0.36;
export const SS_PLAYER_HEIGHT = 1.75;
export const SS_STEP_TOLERANCE = 0.18;

export interface SSAABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Resolves horizontal cylinder (radius) vs. solid AABB push-out ONLY when the
 * player's vertical span overlaps the box's side height (ignoring thin step lips).
 * Returns whether a collision occurred and the pushed (x, z) + blocked axis normal.
 */
export function resolveHorizontalCircleAABB(
  px: number,
  py: number,
  pz: number,
  radius: number,
  height: number,
  box: SSAABB
): { hit: boolean; x: number; z: number; nx: number; nz: number } {
  // Check vertical overlap (skip tiny bottom step lip so player walks cleanly on top surfaces)
  if (py + SS_STEP_TOLERANCE >= box.maxY || py + height <= box.minY + 0.02) {
    return { hit: false, x: px, z: pz, nx: 0, nz: 0 };
  }

  const closestX = Math.max(box.minX, Math.min(px, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(pz, box.maxZ));
  const dx = px - closestX;
  const dz = pz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { hit: false, x: px, z: pz, nx: 0, nz: 0 };
  }

  // Player center is strictly outside the box — push out along shortest radial vector
  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    const nx = dx / dist;
    const nz = dz / dist;
    return { hit: true, x: px + nx * overlap, z: pz + nz * overlap, nx, nz };
  }

  // Player center is strictly inside the box — push out to nearest face
  const penLeft = px - box.minX;
  const penRight = box.maxX - px;
  const penFront = pz - box.minZ;
  const penBack = box.maxZ - pz;
  const minPen = Math.min(penLeft, penRight, penFront, penBack);

  if (minPen === penLeft) {
    return { hit: true, x: box.minX - radius, z: pz, nx: -1, nz: 0 };
  }
  if (minPen === penRight) {
    return { hit: true, x: box.maxX + radius, z: pz, nx: 1, nz: 0 };
  }
  if (minPen === penFront) {
    return { hit: true, x: px, z: box.minZ - radius, nx: 0, nz: -1 };
  }
  return { hit: true, x: px, z: box.maxZ + radius, nx: 0, nz: 1 };
}

/**
 * Continuous swept vertical top-surface landing check.
 * Guarantees high-velocity falling players cannot tunnel through thin platforms.
 */
export function checkSweptPlatformLanding(
  px: number,
  prevY: number,
  nextY: number,
  vy: number,
  pz: number,
  radius: number,
  box: SSAABB
): boolean {
  if (vy > 0) return false;
  const footMargin = radius * 0.65;
  if (px < box.minX - footMargin || px > box.maxX + footMargin) return false;
  if (pz < box.minZ - footMargin || pz > box.maxZ + footMargin) return false;
  // Swept interval: previous feet above (or within tiny skin) of topY, next feet at or below topY
  return prevY >= box.maxY - 0.28 && nextY <= box.maxY + 0.08;
}

/**
 * Ceiling head-bump check so jumping under a raised dais or wall stops cleanly.
 */
export function checkCeilingBump(
  px: number,
  prevY: number,
  nextY: number,
  vy: number,
  pz: number,
  radius: number,
  height: number,
  box: SSAABB
): boolean {
  if (vy <= 0) return false;
  const margin = radius * 0.45;
  if (px < box.minX - margin || px > box.maxX + margin) return false;
  if (pz < box.minZ - margin || pz > box.maxZ + margin) return false;
  return prevY + height <= box.minY + 0.2 && nextY + height > box.minY;
}

/**
 * Non-physical trigger collider check (player vertical capsule segment vs. sphere).
 * Never pushes the player or clips into geometry.
 */
export function isPointInCapsuleTrigger(
  px: number,
  py: number,
  pz: number,
  tx: number,
  ty: number,
  tz: number,
  triggerRadius: number,
  playerHeight = SS_PLAYER_HEIGHT
): boolean {
  const segMinY = py + 0.22;
  const segMaxY = py + playerHeight - 0.2;
  const clampedY = Math.max(segMinY, Math.min(segMaxY, ty));
  const dx = px - tx;
  const dy = clampedY - ty;
  const dz = pz - tz;
  return dx * dx + dy * dy + dz * dz <= triggerRadius * triggerRadius;
}
