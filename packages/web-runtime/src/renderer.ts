import {
  type Character,
  type Mat2D,
  type Pose,
  type Skeleton,
  buildSkeleton,
  computeWorld,
  skinMatrices,
} from '@animatic/core';

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

const fmt = (m: Mat2D) => `matrix(${m.map((v) => +v.toFixed(4)).join(' ')})`;

interface SlotNode {
  group: SVGGElement;
  bone: string;
  images: Map<string, SVGImageElement>;
  shown: string | null;
  defaultAttachment: string | null;
  opacity: number;
  transform: string;
}

/**
 * Cut-out renderer: one <g> per slot, one <image> per attachment, a single matrix per slot per
 * frame. Works with PNG/WebP/JPEG/SVG layers. No canvas, no WebGL — cheap for a single mascot.
 */
export class CharacterRenderer {
  readonly root: SVGGElement;
  readonly skeleton: Skeleton;
  private slots: SlotNode[] = [];
  private debug?: SVGGElement;

  constructor(
    public character: Character,
    baseUrl: string,
  ) {
    this.skeleton = buildSkeleton(character);
    this.root = el('g', { class: 'animatic-character' });
    const base = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
    const ordered = [...character.slots].sort((a, b) => a.z - b.z);
    for (const s of ordered) {
      const group = el('g', { 'data-slot': s.id });
      const images = new Map<string, SVGImageElement>();
      for (const [name, a] of Object.entries(s.attachments)) {
        const img = el('image', { href: base + a.src, x: a.x, y: a.y, width: a.width, height: a.height, 'data-attachment': name });
        img.style.display = name === s.defaultAttachment ? '' : 'none';
        group.appendChild(img);
        images.set(name, img);
      }
      this.root.appendChild(group);
      this.slots.push({ group, bone: s.bone, images, shown: s.defaultAttachment, defaultAttachment: s.defaultAttachment, opacity: 1, transform: '' });
    }
  }

  /** Resolve once every layer image has loaded (avoids a half-drawn first frame). */
  ready(): Promise<void> {
    const urls = new Set<string>();
    for (const s of this.slots) for (const img of s.images.values()) urls.add(img.getAttribute('href')!);
    return Promise.all(
      [...urls].map(
        (u) =>
          new Promise<void>((resolve) => {
            const i = new Image();
            i.onload = () => resolve();
            i.onerror = () => resolve();
            i.src = u;
          }),
      ),
    ).then(() => undefined);
  }

  apply(pose: Pose): Map<string, Mat2D> {
    const world = computeWorld(this.skeleton, pose);
    const skin = skinMatrices(this.skeleton, world);
    for (let i = 0; i < this.slots.length; i++) {
      const node = this.slots[i]!;
      const id = node.group.dataset.slot!;
      const want = id in pose.attachments ? pose.attachments[id]! : node.defaultAttachment;
      if (want !== node.shown) {
        if (node.shown) node.images.get(node.shown)!.style.display = 'none';
        if (want && node.images.has(want)) node.images.get(want)!.style.display = '';
        node.shown = want;
      }
      const t = fmt(skin.get(node.bone)!);
      if (t !== node.transform) {
        node.group.setAttribute('transform', t);
        node.transform = t;
      }
      const op = pose.opacity[id] ?? 1;
      if (op !== node.opacity) {
        node.group.setAttribute('opacity', String(op));
        node.opacity = op;
      }
    }
    if (this.debug) this.drawSkeleton(world);
    return world;
  }

  /** Toggle a bone overlay (pivots + hierarchy lines) — used by previews and the inspector. */
  showSkeleton(on: boolean): void {
    if (on && !this.debug) {
      this.debug = el('g', { class: 'animatic-skeleton', 'pointer-events': 'none' });
      this.root.appendChild(this.debug);
    } else if (!on && this.debug) {
      this.debug.remove();
      this.debug = undefined;
    }
  }

  private drawSkeleton(world: Map<string, Mat2D>) {
    const g = this.debug!;
    g.replaceChildren();
    for (const b of this.skeleton.order) {
      const w = world.get(b.id)!;
      if (b.parent) {
        const p = world.get(b.parent)!;
        g.appendChild(el('line', { x1: p[4], y1: p[5], x2: w[4], y2: w[5], stroke: '#ff2d75', 'stroke-width': 2, opacity: 0.8 }));
      }
      g.appendChild(el('circle', { cx: w[4], cy: w[5], r: 4, fill: '#18e0ff', stroke: '#002', 'stroke-width': 1 }));
    }
  }
}
