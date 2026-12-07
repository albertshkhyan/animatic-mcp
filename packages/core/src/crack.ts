import { DEG, type Vec2, seededRandom } from './math.ts';

export interface CrackOptions {
  seed: number;
  center: Vec2;
  /** Radius of the hole that breaks open (px). */
  holeRadius: number;
  /** Max length of radial cracks (px). */
  crackRadius: number;
  rays?: number;
  /** Vertical squash of the hole (1 = round). */
  aspect?: number;
}

export interface CrackGeometry {
  seed: number;
  center: Vec2;
  /** Radial crack polylines, ordered by angle; each starts at the center. */
  rays: Vec2[][];
  /** Short branch cracks. */
  branches: Vec2[][];
  /** Concentric connecting segments (spider-web rings). */
  rings: Vec2[][];
  /** Polygon of the opening. */
  hole: Vec2[];
  /** Triangular shards that fill the hole and get blown out when the screen breaks. */
  shards: { points: Vec2[]; centroid: Vec2 }[];
}

/**
 * Deterministic procedural crack pattern (same seed → identical geometry).
 * Technique: jittered radial rays + concentric connectors (glass impact pattern); the hole is the
 * polygon through each ray at a jittered radius, triangulated into shards around the center.
 */
export function generateCrack(o: CrackOptions): CrackGeometry {
  const rnd = seededRandom(o.seed);
  const n = o.rays ?? 11;
  const aspect = o.aspect ?? 0.78;
  const [cx, cy] = o.center;
  const angles: number[] = [];
  for (let i = 0; i < n; i++) angles.push(((i + (rnd() - 0.5) * 0.6) / n) * 360);

  const rays: Vec2[][] = [];
  const branches: Vec2[][] = [];
  const at = (ang: number, r: number): Vec2 => [cx + Math.cos(ang * DEG) * r, cy + Math.sin(ang * DEG) * r * aspect];

  for (const a of angles) {
    const len = o.crackRadius * (0.55 + rnd() * 0.45);
    const pts: Vec2[] = [[cx, cy]];
    let ang = a;
    const segs = 6 + Math.floor(rnd() * 4);
    for (let s = 1; s <= segs; s++) {
      ang += (rnd() - 0.5) * 14;
      pts.push(at(ang, (len * s) / segs));
      if (s > 2 && rnd() < 0.22) {
        const bAng = ang + (rnd() < 0.5 ? -1 : 1) * (20 + rnd() * 25);
        const start = pts[pts.length - 1]!;
        const bl = len * (0.12 + rnd() * 0.18);
        branches.push([
          start,
          [start[0] + Math.cos(bAng * DEG) * bl * 0.5, start[1] + Math.sin(bAng * DEG) * bl * 0.5 * aspect],
          [start[0] + Math.cos((bAng + (rnd() - 0.5) * 20) * DEG) * bl, start[1] + Math.sin(bAng * DEG) * bl * aspect],
        ]);
      }
    }
    rays.push(pts);
  }

  const ringRadii = [o.holeRadius, o.holeRadius * 1.55, o.holeRadius * 2.2];
  const ringPoints = ringRadii.map((r) => angles.map((a) => at(a + (rnd() - 0.5) * 4, r * (0.85 + rnd() * 0.3))));
  const rings: Vec2[][] = [];
  ringPoints.forEach((pts, ri) => {
    for (let i = 0; i < pts.length; i++) {
      if (ri > 0 && rnd() < 0.35) continue; // outer rings are incomplete
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const mid: Vec2 = [(a[0] + b[0]) / 2 + (rnd() - 0.5) * 8, (a[1] + b[1]) / 2 + (rnd() - 0.5) * 8];
      rings.push([a, mid, b]);
    }
  });

  const hole = ringPoints[0]!;
  const shards = hole.map((p, i) => {
    const q = hole[(i + 1) % hole.length]!;
    const points: Vec2[] = [[cx, cy], p, q];
    const centroid: Vec2 = [(cx + p[0] + q[0]) / 3, (cy + p[1] + q[1]) / 3];
    return { points, centroid };
  });

  return { seed: o.seed, center: o.center, rays, branches, rings, hole, shards };
}

const pathOf = (pts: Vec2[], close = false) =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + (close ? ' Z' : '');

/** Static SVG rendering of the crack pattern (for previews, assets and docs). */
export function crackToSVG(g: CrackGeometry, width: number, height: number, opts: { showHole?: boolean } = {}): string {
  const lines = [...g.rays, ...g.branches, ...g.rings].map((p) => pathOf(p)).join(' ');
  const hole = opts.showHole
    ? `<path d="${pathOf(g.hole, true)}" fill="#0b0d14"/><path d="${pathOf(g.hole, true)}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${hole}<path d="${lines}" fill="none" stroke="#1d2433" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="${lines}" fill="none" stroke="#ffffff" stroke-opacity=".75" stroke-width="0.8" transform="translate(1 1)"/></svg>`;
}

export function polygonPath(pts: Vec2[]): string {
  return pathOf(pts, true);
}
export function polylinePath(pts: Vec2[]): string {
  return pathOf(pts);
}
