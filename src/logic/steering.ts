import { add, dist, len, norm, scale, sub, type Vec } from './vec';

/** Desired velocity toward a target, slowing down inside `slowRadius`. */
export function arrive(pos: Vec, target: Vec, maxSpeed: number, slowRadius = 0): Vec {
  const to = sub(target, pos);
  const d = len(to);
  if (d < 1e-3) return { x: 0, y: 0 };
  const speed = slowRadius > 0 && d < slowRadius ? maxSpeed * (d / slowRadius) : maxSpeed;
  return scale(norm(to), speed);
}

/** Desired velocity to hold a ring at `preferred` distance from a target, circling it. */
export function orbit(pos: Vec, target: Vec, preferred: number, maxSpeed: number, clockwise: boolean): Vec {
  const away = sub(pos, target);
  const d = len(away) || 1;
  const radial = scale(norm(away), (preferred - d) / Math.max(preferred, 1));
  const tangent = clockwise ? { x: -away.y / d, y: away.x / d } : { x: away.y / d, y: -away.x / d };
  return scale(norm(add(scale(radial, 2.2), scale(tangent, 0.8))), maxSpeed);
}

/** Push away from neighbors closer than `radius`. */
export function separation(pos: Vec, neighbors: readonly Vec[], radius: number): Vec {
  let fx = 0;
  let fy = 0;
  for (const n of neighbors) {
    const d = dist(pos, n);
    if (d > 0 && d < radius) {
      const k = (radius - d) / radius;
      fx += ((pos.x - n.x) / d) * k;
      fy += ((pos.y - n.y) / d) * k;
    }
  }
  return { x: fx, y: fy };
}

/** Steering that pushes a point out of a circle (used by scouts to avoid tower light). */
export function avoidCircle(pos: Vec, center: Vec, radius: number, margin: number): Vec {
  const d = dist(pos, center);
  if (d >= radius + margin) return { x: 0, y: 0 };
  const strength = 1 - Math.max(0, d - radius) / margin;
  return scale(norm(sub(pos, center)), Math.min(1.6, strength + (d < radius ? 1 : 0)));
}

/** Smoothly turns current velocity toward desired. */
export function steer(current: Vec, desired: Vec, maxForce: number, dt: number): Vec {
  const change = sub(desired, current);
  const l = len(change);
  const maxChange = maxForce * dt;
  return l > maxChange ? add(current, scale(change, maxChange / l)) : desired;
}
