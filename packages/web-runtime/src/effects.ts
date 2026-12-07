import { type CrackGeometry, type Vec2, polygonPath, polylinePath, seededRandom } from '@animatic/core';
import { el } from './renderer.ts';

interface Particle {
  node: SVGElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
  maxLife: number;
  drag: number;
  gravity: number;
  ox: number;
  oy: number;
  grow: number;
}

export interface ScreenBreakOptions {
  /** Seconds. */
  duration?: number;
  reducedMotion?: boolean;
  /** Called when the opening is fully formed (character may emerge). */
  onComplete?: () => void;
  /** Applied to the whole stage while shaking. */
  shakeTarget?: SVGGraphicsElement | HTMLElement;
  seed?: number;
}

/**
 * Screen-crack → break effect. It is a pure visual overlay drawn into the stage SVG; the host
 * page underneath is never modified. Geometry comes from core's deterministic generateCrack().
 */
export class ScreenBreakEffect {
  readonly group: SVGGElement;
  private rays: SVGPathElement[] = [];
  private rings: SVGPathElement[] = [];
  private hole: SVGGElement;
  private cracks!: SVGGElement;
  private flash: SVGCircleElement;
  private particles: Particle[] = [];
  private t = 0;
  private broke = false;
  private done = false;
  private rnd: () => number;
  private duration: number;

  constructor(
    public geometry: CrackGeometry,
    private opts: ScreenBreakOptions = {},
  ) {
    this.duration = opts.duration ?? 1.4;
    this.rnd = seededRandom(opts.seed ?? geometry.seed + 1);
    this.group = el('g', { class: 'animatic-screen-break', 'pointer-events': 'none' });
    const defs = el('defs');
    const grad = el('radialGradient', { id: `hole-grad-${geometry.seed}`, cx: '50%', cy: '40%', r: '65%' });
    grad.append(el('stop', { offset: '0%', 'stop-color': '#1c2340' }), el('stop', { offset: '70%', 'stop-color': '#0a0d1a' }), el('stop', { offset: '100%', 'stop-color': '#04050b' }));
    defs.appendChild(grad);
    // Once broken, crack lines must not be drawn across the empty opening.
    const mask = el('mask', { id: `hole-mask-${geometry.seed}`, maskUnits: 'userSpaceOnUse', x: -5000, y: -5000, width: 10000, height: 10000 });
    mask.append(el('rect', { x: -5000, y: -5000, width: 10000, height: 10000, fill: '#fff' }), el('path', { d: polygonPath(geometry.hole), fill: '#000' }));
    defs.appendChild(mask);
    this.group.appendChild(defs);

    this.hole = el('g', { opacity: 0 });
    this.hole.append(
      el('path', { d: polygonPath(geometry.hole), fill: `url(#hole-grad-${geometry.seed})` }),
      el('path', { d: polygonPath(geometry.hole), fill: 'none', stroke: '#ffffff', 'stroke-opacity': 0.55, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }),
      el('path', { d: polygonPath(geometry.hole), fill: 'none', stroke: '#000', 'stroke-opacity': 0.35, 'stroke-width': 8, transform: 'translate(0 3)' }),
    );
    this.group.appendChild(this.hole);

    const crackGroup = el('g', { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    const addLine = (pts: Vec2[], list: SVGPathElement[], width: number) => {
      const len = pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1]) : 0), 0);
      const shadow = el('path', { d: polylinePath(pts), stroke: '#141a2a', 'stroke-width': width + 1.2, 'stroke-opacity': 0.85 });
      const hi = el('path', { d: polylinePath(pts), stroke: '#ffffff', 'stroke-width': width * 0.45, 'stroke-opacity': 0.9, transform: 'translate(0.8 0.8)' });
      for (const p of [shadow, hi]) {
        p.setAttribute('stroke-dasharray', `${len} ${len}`);
        p.setAttribute('stroke-dashoffset', String(len));
        p.dataset.len = String(len);
        crackGroup.appendChild(p);
        list.push(p);
      }
    };
    geometry.rays.forEach((r) => addLine(r, this.rays, 2));
    geometry.branches.forEach((r) => addLine(r, this.rays, 1.4));
    geometry.rings.forEach((r) => addLine(r, this.rings, 1.5));
    this.group.appendChild(crackGroup);
    this.cracks = crackGroup;

    this.flash = el('circle', { cx: geometry.center[0], cy: geometry.center[1], r: 4, fill: '#fff', opacity: 0 });
    this.group.appendChild(this.flash);

    if (opts.reducedMotion) this.finishInstantly();
  }

  get finished() {
    return this.done;
  }

  /** Show the final state (open hole, cracks drawn) without motion. */
  finishInstantly() {
    for (const p of [...this.rays, ...this.rings]) p.setAttribute('stroke-dashoffset', '0');
    this.hole.setAttribute('opacity', '1');
    this.cracks.setAttribute('mask', `url(#hole-mask-${this.geometry.seed})`);
    this.broke = true;
    this.t = this.duration;
    if (!this.done) {
      this.done = true;
      queueMicrotask(() => this.opts.onComplete?.());
    }
  }

  update(dt: number) {
    if (this.opts.reducedMotion) return;
    this.t += dt;
    const t = this.t;
    const D = this.duration;
    // Phase 1 (0–30%): impact + small cracks. Phase 2 (30–55%): cracks spread. Phase 3: break.
    const grow = (p: SVGPathElement, amount: number) => {
      const len = Number(p.dataset.len);
      p.setAttribute('stroke-dashoffset', String(len * (1 - Math.min(1, Math.max(0, amount)))));
    };
    const p1 = Math.min(1, t / (0.3 * D));
    const p2 = Math.min(1, Math.max(0, (t - 0.3 * D) / (0.25 * D)));
    this.rays.forEach((p) => grow(p, 0.35 * easeOut(p1) + 0.65 * easeOut(p2)));
    this.rings.forEach((p) => grow(p, easeOut(p2)));
    const f = t / (0.25 * D);
    this.flash.setAttribute('r', String(6 + 90 * Math.min(1, f)));
    this.flash.setAttribute('opacity', String(Math.max(0, 0.7 * (1 - f))));

    if (this.opts.shakeTarget) {
      const s = t < 0.65 * D ? (t < 0.08 * D || (t > 0.55 * D && t < 0.65 * D) ? 6 : 1.5) * (1 - t / D) : 0;
      const x = (this.rnd() - 0.5) * s;
      const y = (this.rnd() - 0.5) * s;
      const target = this.opts.shakeTarget;
      if (target instanceof HTMLElement) target.style.transform = s ? `translate(${x}px, ${y}px)` : '';
      else target.setAttribute('transform', s ? `translate(${x} ${y})` : '');
    }

    if (!this.broke && t >= 0.55 * D) this.breakOpen();
    if (this.broke) this.hole.setAttribute('opacity', String(Math.min(1, (t - 0.55 * D) / (0.08 * D))));
    this.stepParticles(dt);
    if (!this.done && t >= D) {
      this.done = true;
      this.opts.onComplete?.();
    }
  }

  private breakOpen() {
    this.broke = true;
    this.cracks.setAttribute('mask', `url(#hole-mask-${this.geometry.seed})`);
    const [cx, cy] = this.geometry.center;
    for (const s of this.geometry.shards) {
      const pts = s.points.map((p) => [p[0] - s.centroid[0], p[1] - s.centroid[1]] as Vec2);
      const node = el('path', { d: polygonPath(pts), fill: '#eef3ff', 'fill-opacity': 0.9, stroke: '#1b2133', 'stroke-width': 1.5, 'stroke-linejoin': 'round' });
      const dx = s.centroid[0] - cx;
      const dy = s.centroid[1] - cy;
      const d = Math.hypot(dx, dy) || 1;
      const speed = 160 + this.rnd() * 220;
      this.spawn(node, s.centroid[0], s.centroid[1], (dx / d) * speed, (dy / d) * speed - 140, (this.rnd() - 0.5) * 720, 1.1 + this.rnd() * 0.5, 0.6, 900, 0);
    }
    // Small debris chips.
    for (let i = 0; i < 26; i++) {
      const a = this.rnd() * Math.PI * 2;
      const sz = 2 + this.rnd() * 5;
      const node = el('rect', { x: -sz / 2, y: -sz / 2, width: sz, height: sz * (0.5 + this.rnd()), fill: this.rnd() < 0.5 ? '#dfe6f5' : '#3a4256' });
      const sp = 220 + this.rnd() * 320;
      this.spawn(node, cx, cy, Math.cos(a) * sp, Math.sin(a) * sp - 120, (this.rnd() - 0.5) * 1080, 0.8 + this.rnd() * 0.6, 0.8, 1100, 0);
    }
    // Dust puffs: slow, expanding, fading.
    for (let i = 0; i < 16; i++) {
      const a = this.rnd() * Math.PI * 2;
      const r = 8 + this.rnd() * 14;
      const node = el('circle', { r, fill: '#b9bfcc', 'fill-opacity': 0.35 });
      const sp = 40 + this.rnd() * 90;
      const p = this.geometry.hole[Math.floor(this.rnd() * this.geometry.hole.length)]!;
      this.spawn(node, p[0], p[1], Math.cos(a) * sp, Math.sin(a) * sp - 30, 0, 1.2 + this.rnd() * 0.8, 2.2, -20, 1.6);
    }
  }

  private spawn(node: SVGElement, x: number, y: number, vx: number, vy: number, vr: number, life: number, drag: number, gravity: number, grow: number) {
    this.group.appendChild(node);
    this.particles.push({ node, x, y, vx, vy, rot: 0, vr, life, maxLife: life, drag, gravity, ox: x, oy: y, grow });
  }

  private stepParticles(dt: number) {
    for (const p of this.particles) {
      p.life -= dt;
      p.vx *= Math.exp(-p.drag * dt);
      p.vy = p.vy * Math.exp(-p.drag * dt) + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const a = Math.max(0, p.life / p.maxLife);
      const sc = 1 + p.grow * (1 - a);
      p.node.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.rot.toFixed(1)}) scale(${sc.toFixed(3)})`);
      p.node.setAttribute('opacity', a.toFixed(3));
    }
    const dead = this.particles.filter((p) => p.life <= 0);
    for (const p of dead) p.node.remove();
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  /** Mask region the character may occupy: the opening plus everything above `aboveY`. */
  buildClipPath(id: string, aboveY: number, width: number): SVGClipPathElement {
    const clip = el('clipPath', { id });
    clip.append(el('path', { d: polygonPath(this.geometry.hole) }), el('rect', { x: -width, y: -10000, width: width * 3, height: 10000 + aboveY }));
    return clip;
  }

  destroy() {
    this.group.remove();
    if (this.opts.shakeTarget instanceof HTMLElement) this.opts.shakeTarget.style.transform = '';
    this.particles = [];
  }
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
