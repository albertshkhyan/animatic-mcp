import { type Mat2D, type Vec2, IDENTITY, apply, invert, multiply, rotate, scale, translate } from './math.ts';
import type { Bone, Character } from './schema.ts';

/** Flat pose: channel key "boneId.rotation" → value; slot attachment overrides; slot opacity. */
export interface Pose {
  channels: Record<string, number>;
  attachments: Record<string, string | null>;
  opacity: Record<string, number>;
}

export const CHANNEL_DEFAULTS: Record<string, number> = { rotation: 0, x: 0, y: 0, scaleX: 1, scaleY: 1 };

export function emptyPose(): Pose {
  return { channels: {}, attachments: {}, opacity: {} };
}

export function channel(pose: Pose, bone: string, prop: string): number {
  const v = pose.channels[`${bone}.${prop}`];
  return v === undefined ? (CHANNEL_DEFAULTS[prop] ?? 0) : v;
}

export interface Skeleton {
  bones: Bone[];
  /** Bones sorted so parents come before children. */
  order: Bone[];
  byId: Map<string, Bone>;
  /** Inverse bind world matrices. */
  inverseBind: Map<string, Mat2D>;
}

export function buildSkeleton(character: Pick<Character, 'bones'>): Skeleton {
  const byId = new Map(character.bones.map((b) => [b.id, b] as const));
  const order: Bone[] = [];
  const visiting = new Set<string>();
  const done = new Set<string>();
  const visit = (b: Bone) => {
    if (done.has(b.id)) return;
    if (visiting.has(b.id)) throw new Error(`Bone hierarchy has a cycle at "${b.id}"`);
    visiting.add(b.id);
    if (b.parent !== null) {
      const p = byId.get(b.parent);
      if (!p) throw new Error(`Bone "${b.id}" references missing parent "${b.parent}"`);
      visit(p);
    }
    visiting.delete(b.id);
    done.add(b.id);
    order.push(b);
  };
  character.bones.forEach(visit);
  const inverseBind = new Map<string, Mat2D>();
  for (const b of order) inverseBind.set(b.id, translate(-b.pivot[0], -b.pivot[1]));
  return { bones: character.bones, order, byId, inverseBind };
}

/**
 * World matrix of every bone for a pose.
 * local = T(pivot - parentPivot + offset) · R(rotation) · S(scale)
 */
export function computeWorld(skel: Skeleton, pose: Pose, root: Mat2D = IDENTITY): Map<string, Mat2D> {
  const world = new Map<string, Mat2D>();
  for (const b of skel.order) {
    const parent = b.parent === null ? undefined : skel.byId.get(b.parent);
    const px = parent ? parent.pivot[0] : 0;
    const py = parent ? parent.pivot[1] : 0;
    const local = multiply(
      multiply(
        translate(b.pivot[0] - px + channel(pose, b.id, 'x'), b.pivot[1] - py + channel(pose, b.id, 'y')),
        rotate(channel(pose, b.id, 'rotation')),
      ),
      scale(channel(pose, b.id, 'scaleX'), channel(pose, b.id, 'scaleY')),
    );
    const parentWorld = b.parent === null ? root : world.get(b.parent)!;
    world.set(b.id, multiply(parentWorld, local));
  }
  return world;
}

/** Matrix that maps a layer drawn in bind-pose character space to its posed position. */
export function skinMatrices(skel: Skeleton, world: Map<string, Mat2D>): Map<string, Mat2D> {
  const out = new Map<string, Mat2D>();
  for (const [id, w] of world) out.set(id, multiply(w, skel.inverseBind.get(id)!));
  return out;
}

export function bonePivotWorld(world: Map<string, Mat2D>, id: string): Vec2 {
  const m = world.get(id);
  if (!m) throw new Error(`Unknown bone "${id}"`);
  return [m[4], m[5]];
}

/** Posed tip of a bone (if a tip is authored). */
export function boneTipWorld(skel: Skeleton, world: Map<string, Mat2D>, id: string): Vec2 | null {
  const b = skel.byId.get(id);
  if (!b?.tip) return null;
  const w = world.get(id)!;
  return apply(w, [b.tip[0] - b.pivot[0], b.tip[1] - b.pivot[1]]);
}

export { invert };
