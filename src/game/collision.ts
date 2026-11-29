import { Obstacle, Vec2 } from './types';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function normalize(x: number, y: number): Vec2 {
  const len = Math.hypot(x, y);
  if (len < 1e-6) return { x: 0, y: 0 };
  return { x: x / len, y: y / len };
}

export function angleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

export function resolveCircleVsRect(
  cx: number,
  cy: number,
  radius: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): Vec2 {
  const closestX = clamp(cx, rx, rx + rw);
  const closestY = clamp(cy, ry, ry + rh);
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { x: cx, y: cy };
  }

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return {
      x: cx + (dx / dist) * push,
      y: cy + (dy / dist) * push,
    };
  }

  // Circle center is inside rectangle: push out along shallowest axis
  const leftPen = cx - rx;
  const rightPen = rx + rw - cx;
  const topPen = cy - ry;
  const bottomPen = ry + rh - cy;
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

  if (minPen === leftPen) return { x: rx - radius, y: cy };
  if (minPen === rightPen) return { x: rx + rw + radius, y: cy };
  if (minPen === topPen) return { x: cx, y: ry - radius };
  return { x: cx, y: ry + rh + radius };
}

export function resolveActorMovement(
  x: number,
  y: number,
  radius: number,
  obstacles: Obstacle[],
  mapWidth: number,
  mapHeight: number
): Vec2 {
  let nx = clamp(x, radius + 16, mapWidth - radius - 16);
  let ny = clamp(y, radius + 16, mapHeight - radius - 16);

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (obs.hp <= 0) continue;
      const resolved = resolveCircleVsRect(nx, ny, radius, obs.x, obs.y, obs.w, obs.h);
      nx = resolved.x;
      ny = resolved.y;
    }
    nx = clamp(nx, radius + 16, mapWidth - radius - 16);
    ny = clamp(ny, radius + 16, mapHeight - radius - 16);
  }

  return { x: nx, y: ny };
}

export interface RayHitResult {
  t: number; // 0..1 along segment
  x: number;
  y: number;
  nx: number;
  ny: number;
}

export function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): RayHitResult | null {
  const dx = x2 - x1;
  const dy = y2 - y1;

  let tMin = 0;
  let tMax = 1;
  let hitNx = 0;
  let hitNy = 0;

  if (Math.abs(dx) < 1e-8) {
    if (x1 < rx || x1 > rx + rw) return null;
  } else {
    const invDx = 1 / dx;
    let t1 = (rx - x1) * invDx;
    let t2 = (rx + rw - x1) * invDx;
    let n = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      n = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      hitNx = n;
      hitNy = 0;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (y1 < ry || y1 > ry + rh) return null;
  } else {
    const invDy = 1 / dy;
    let t1 = (ry - y1) * invDy;
    let t2 = (ry + rh - y1) * invDy;
    let n = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      n = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      hitNx = 0;
      hitNy = n;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (tMin < 0 || tMin > 1) return null;

  return {
    t: tMin,
    x: x1 + dx * tMin,
    y: y1 + dy * tMin,
    nx: hitNx,
    ny: hitNy,
  };
}

export function segmentIntersectsCircle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  r: number
): number | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const fx = x1 - cx;
  const fy = y1 - cy;

  const a = dx * dx + dy * dy;
  if (a < 1e-8) {
    return fx * fx + fy * fy <= r * r ? 0 : null;
  }
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;

  let discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  discriminant = Math.sqrt(discriminant);

  const t1 = (-b - discriminant) / (2 * a);
  const t2 = (-b + discriminant) / (2 * a);

  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1) return t2;
  if (t1 < 0 && t2 > 1) return 0;
  return null;
}

export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  obstacles: Obstacle[],
  ignoreLowCover = true
): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.hp <= 0) continue;
    if (ignoreLowCover && !obs.blocksSight) continue;
    if (!ignoreLowCover && !obs.blocksBullets) continue;
    if (segmentIntersectsRect(x1, y1, x2, y2, obs.x, obs.y, obs.w, obs.h)) {
      return false;
    }
  }
  return true;
}

export function castSightRay(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  obstacles: Obstacle[]
): Vec2 {
  let bestT = 1;
  let bestX = x2;
  let bestY = y2;
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.hp <= 0 || !obs.blocksBullets) continue;
    const hit = segmentIntersectsRect(x1, y1, x2, y2, obs.x, obs.y, obs.w, obs.h);
    if (hit && hit.t < bestT) {
      bestT = hit.t;
      bestX = hit.x;
      bestY = hit.y;
    }
  }
  return { x: bestX, y: bestY };
}

export function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { dist: number; closestX: number; closestY: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) {
    return { dist: Math.hypot(px - x1, py - y1), closestX: x1, closestY: y1 };
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const cx = x1 + dx * t;
  const cy = y1 + dy * t;
  return { dist: Math.hypot(px - cx, py - cy), closestX: cx, closestY: cy };
}

export function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): { x: number; y: number } | null {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-8) return null;

  const u = ((cx - ax) * rY - (cy - ay) * rX) / denom;
  const t = ((cx - ax) * sY - (cy - ay) * sX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: ax + t * rX, y: ay + t * rY };
  }
  return null;
}
