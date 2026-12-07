import { DEG, type Vec2, clamp } from './math.ts';

/**
 * Analytic two-bone IK in world space.
 * Returns ABSOLUTE world angles (degrees, screen convention) for the upper and lower segment.
 * `bendDirection` 1 / -1 picks which way the elbow bends.
 */
export function solveTwoBoneIK(
  root: Vec2,
  target: Vec2,
  upperLength: number,
  lowerLength: number,
  bendDirection: 1 | -1 = 1,
): { upper: number; lower: number; reached: boolean } {
  const dx = target[0] - root[0];
  const dy = target[1] - root[1];
  const rawDist = Math.hypot(dx, dy);
  const maxReach = upperLength + lowerLength - 1e-6;
  const minReach = Math.abs(upperLength - lowerLength) + 1e-6;
  const d = clamp(rawDist, minReach, maxReach);
  const base = Math.atan2(dy, dx);
  const cosA = clamp((upperLength ** 2 + d ** 2 - lowerLength ** 2) / (2 * upperLength * d), -1, 1);
  const a = Math.acos(cosA);
  const upper = base - bendDirection * a;
  const elbow: Vec2 = [root[0] + Math.cos(upper) * upperLength, root[1] + Math.sin(upper) * upperLength];
  const lower = Math.atan2(root[1] + Math.sin(base) * d - elbow[1], root[0] + Math.cos(base) * d - elbow[0]);
  return { upper: upper / DEG, lower: lower / DEG, reached: rawDist <= maxReach && rawDist >= minReach };
}

/** Angle (deg) of a bind-pose bone from pivot to tip. */
export function boneAngle(pivot: Vec2, tip: Vec2): number {
  return Math.atan2(tip[1] - pivot[1], tip[0] - pivot[0]) / DEG;
}

/** Wrap an angle to (-180, 180]. */
export function wrapAngle(a: number): number {
  let x = ((a + 180) % 360 + 360) % 360 - 180;
  if (x === -180) x = 180;
  return x;
}

/** Critically-damped-ish spring used for secondary motion (hair, clothing) and smoothing. */
export class Spring {
  value: number;
  velocity = 0;
  constructor(
    initial = 0,
    public stiffness = 120,
    public damping = 14,
  ) {
    this.value = initial;
  }
  step(target: number, dt: number): number {
    // Semi-implicit Euler with sub-steps for stability at low frame rates.
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const force = (target - this.value) * this.stiffness - this.velocity * this.damping;
      this.velocity += force * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

/** Exponential smoothing that is frame-rate independent. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}
