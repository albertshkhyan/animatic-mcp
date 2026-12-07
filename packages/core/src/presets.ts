import { type Vec2 } from './math.ts';
import { boneAngle, solveTwoBoneIK } from './procedural.ts';
import type { Character, Clip, EaseName } from './schema.ts';

/**
 * Parameterized clip generators for the "humanoid-bust" rig convention.
 *
 * Agents turn natural-language requests into these validated parameters; the generator turns
 * parameters into keyframes. No generated code is executed.
 *
 * Bone ids: root, torso, neck, head, hair?, eye_l?, eye_r?, pupil_l?, pupil_r?, brow_l?, brow_r?,
 *   upper_arm_r, forearm_r, hand_r, upper_arm_l, forearm_l, hand_l
 * Slots: mouth (rest smile open sad AI E O U MBP FV L), hand_r / hand_l (open point fist)
 * "r" = the character's right arm = viewer's LEFT side of the image.
 * Directions are screen angles in degrees (0 = +x, 90 = down) for the character's right side;
 * the left side is mirrored automatically (d → 180 − d).
 */
export const HUMANOID_BUST = {
  requiredBones: ['root', 'torso', 'neck', 'head', 'upper_arm_r', 'forearm_r', 'hand_r', 'upper_arm_l', 'forearm_l', 'hand_l'],
  optionalBones: ['hair', 'eye_l', 'eye_r', 'pupil_l', 'pupil_r', 'brow_l', 'brow_r'],
  mouthShapes: ['rest', 'smile', 'open', 'sad', 'AI', 'E', 'O', 'U', 'MBP', 'FV', 'L'],
  handShapes: ['open', 'point', 'fist'],
};

export type Side = 'r' | 'l';

class ClipBuilder {
  bones: Clip['bones'] = {};
  slots: Clip['slots'] = {};
  events: Clip['events'] = [];
  key(bone: string, prop: 'rotation' | 'x' | 'y' | 'scaleX' | 'scaleY', t: number, v: number, ease?: EaseName) {
    const tr = (this.bones[bone] ??= {});
    const ks = (tr[prop] ??= []);
    ks.push({ t: r3(t), v: r3(v), ...(ease ? { ease } : {}) });
    return this;
  }
  att(slot: string, t: number, attachment: string | null) {
    const tr = (this.slots[slot] ??= {});
    (tr.attachment ??= []).push({ t: r3(t), attachment });
    return this;
  }
  event(t: number, name: string) {
    this.events.push({ t: r3(t), name });
    return this;
  }
  build(name: string, duration: number, loop: boolean, meta: Record<string, unknown>, additive = false): Clip {
    for (const tr of Object.values(this.bones))
      for (const ks of Object.values(tr)) ks?.sort((a, b) => a.t - b.t);
    for (const tr of Object.values(this.slots)) tr.attachment?.sort((a, b) => a.t - b.t);
    return { name, duration: r3(duration), loop, additive, bones: this.bones, slots: this.slots, events: this.events, meta };
  }
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export class RigInfo {
  constructor(public character: Character) {}
  has(id: string) {
    return this.character.bones.some((b) => b.id === id);
  }
  bone(id: string) {
    const b = this.character.bones.find((x) => x.id === id);
    if (!b) throw new Error(`Rig is missing bone "${id}" (humanoid-bust convention)`);
    return b;
  }
  hasSlot(id: string) {
    return this.character.slots.some((s) => s.id === id);
  }
  slotHas(id: string, attachment: string) {
    return Boolean(this.character.slots.find((s) => s.id === id)?.attachments[attachment]);
  }
  /** Bind-pose world direction of a bone (pivot → tip, or pivot → first child pivot). */
  bindAngle(id: string): number {
    const b = this.bone(id);
    const tip = b.tip ?? this.character.bones.find((c) => c.parent === id)?.pivot;
    if (!tip) return 90;
    return boneAngle(b.pivot, tip);
  }
  length(id: string): number {
    const b = this.bone(id);
    const tip = b.tip ?? this.character.bones.find((c) => c.parent === id)?.pivot;
    return tip ? Math.hypot(tip[0] - b.pivot[0], tip[1] - b.pivot[1]) : 0;
  }
  /** Local rotations that put the arm segments at the given world directions (right-side frame). */
  arm(side: Side, dirs: { upper: number; lower: number; hand?: number }) {
    const m = (d: number) => (side === 'r' ? d : 180 - d);
    const u = `upper_arm_${side}`;
    const f = `forearm_${side}`;
    const h = `hand_${side}`;
    const upper = m(dirs.upper) - this.bindAngle(u);
    const fore = m(dirs.lower) - this.bindAngle(f) - upper;
    const hand = m(dirs.hand ?? dirs.lower) - this.bindAngle(h) - upper - fore;
    return { [u]: upper, [f]: fore, [h]: hand } as Record<string, number>;
  }
  /** Rest directions (bind pose) for the right-side frame. */
  restDirs(side: Side) {
    const m = (d: number) => (side === 'r' ? d : 180 - d);
    return {
      upper: m(this.bindAngle(`upper_arm_${side}`)),
      lower: m(this.bindAngle(`forearm_${side}`)),
      hand: m(this.bindAngle(`hand_${side}`)),
    };
  }
}

function armKeys(b: ClipBuilder, rot: Record<string, number>, t: number, ease?: EaseName) {
  for (const [bone, v] of Object.entries(rot)) b.key(bone, 'rotation', t, v, ease);
}

const other = (s: Side): Side => (s === 'r' ? 'l' : 'r');
/** +1 when the side is on the viewer's left. Head tilts / looks are signed with this. */
const screenSign = (s: Side) => (s === 'r' ? -1 : 1);

// ------------------------------------------------------------------ generators

export interface WaveParams {
  duration?: number;
  side?: Side;
  waves?: number;
  /** Forearm swing in degrees. */
  amplitude?: number;
  anticipation?: boolean;
}

export function wave(c: Character, p: WaveParams = {}): Clip {
  const rig = new RigInfo(c);
  const d = p.duration ?? 2.1;
  const side = p.side ?? 'r';
  const waves = Math.max(1, Math.round(p.waves ?? 2));
  const amp = p.amplitude ?? 20;
  const b = new ClipBuilder();
  const rest = rig.arm(side, rig.restDirs(side));
  const up = { upper: 212, lower: 262, hand: 266 };
  // Raise takes ~0.55 s: faster reads as a snap (QA flags >45 px/frame hand speed).
  const tA = p.anticipation === false ? 0 : 0.1 * d;
  const tUp = 0.36 * d;
  const tEnd = 0.7 * d;
  armKeys(b, rest, 0);
  if (tA > 0) armKeys(b, rig.arm(side, { upper: rig.restDirs(side).upper - 10, lower: rig.restDirs(side).lower - 4 }), tA, 'sineInOut');
  // Raise with overshoot (follow-through) — backOut.
  armKeys(b, rig.arm(side, up), tUp, 'sineInOut');
  // Waves: forearm swings, hand lags a quarter cycle (overlapping action).
  const cycle = (tEnd - tUp) / waves;
  for (let i = 0; i < waves; i++) {
    const t0 = tUp + i * cycle;
    armKeys(b, rig.arm(side, { ...up, lower: up.lower - amp, hand: up.hand - amp * 1.4 }), t0 + cycle * 0.25, 'sineInOut');
    armKeys(b, rig.arm(side, { ...up, lower: up.lower + amp * 0.7, hand: up.hand + amp * 1.2 }), t0 + cycle * 0.75, 'sineInOut');
  }
  armKeys(b, rig.arm(side, up), tEnd, 'sineInOut');
  armKeys(b, rest, d);
  // Hand shape and body support.
  if (rig.slotHas(`hand_${side}`, 'open')) b.att(`hand_${side}`, 0, 'open');
  const s = screenSign(side);
  b.key('head', 'rotation', 0, 0).key('head', 'rotation', tUp, 4 * s, 'sineInOut').key('head', 'rotation', tEnd, 3 * s).key('head', 'rotation', d, 0);
  b.key('torso', 'rotation', 0, 0).key('torso', 'rotation', tA || 0.01, 1 * s).key('torso', 'rotation', tUp, -2 * s, 'sineInOut').key('torso', 'rotation', d, 0);
  b.event(tUp, 'raised');
  return b.build('WaveHello', d, false, { generator: 'wave', params: { duration: d, side, waves, amplitude: amp } });
}

export interface PointParams {
  /** Screen direction preset or explicit angle (deg, screen). */
  direction?: 'down' | 'left' | 'right' | 'up' | number;
  side?: Side;
  duration?: number;
  /** One-shot raise that holds (default) or a looping hold with subtle motion. */
  mode?: 'raise' | 'hold';
  name?: string;
}

function pointDirs(direction: PointParams['direction'], side: Side) {
  // Directions expressed in the right-side frame (mirrored later for the left arm).
  const m = (d: number) => (side === 'r' ? d : 180 - d);
  const screen: Record<string, number> = { down: 145, left: 178, right: 2, up: 225 };
  const angle = typeof direction === 'number' ? direction : (screen[direction ?? 'down'] ?? 145);
  // Convert the desired SCREEN angle into the right-side frame.
  const a = m(angle);
  // Upper arm leads a bit lower than the forearm; slight elbow bend reads more natural.
  return { upper: a - 12, lower: a + 2, hand: a + 4 };
}

export function point(c: Character, p: PointParams = {}): Clip {
  const rig = new RigInfo(c);
  const side = p.side ?? (p.direction === 'right' ? 'l' : 'r');
  const dirs = pointDirs(p.direction, side);
  const target = rig.arm(side, dirs);
  const b = new ClipBuilder();
  const s = screenSign(side);
  const name = p.name ?? `Point${typeof p.direction === 'string' ? p.direction[0]!.toUpperCase() + p.direction.slice(1) : ''}`;
  if (p.mode === 'hold') {
    const d = p.duration ?? 3.2;
    const wob = (k: number) =>
      rig.arm(side, { upper: dirs.upper + k * 1.6, lower: dirs.lower + k * 2.4, hand: dirs.hand + k * 5 });
    armKeys(b, target, 0, 'sineInOut');
    armKeys(b, wob(1), d * 0.3, 'sineInOut');
    armKeys(b, target, d * 0.5, 'sineInOut');
    armKeys(b, wob(-0.6), d * 0.75, 'sineInOut');
    armKeys(b, target, d);
    b.att(`hand_${side}`, 0, 'point');
    b.key('head', 'rotation', 0, 4 * s).key('head', 'rotation', d * 0.5, 5.5 * s, 'sineInOut').key('head', 'rotation', d, 4 * s);
    return b.build(name, d, true, { generator: 'point', params: { ...p, side } });
  }
  const d = p.duration ?? 0.9;
  const rest = rig.arm(side, rig.restDirs(side));
  armKeys(b, rest, 0);
  // Anticipation: pull back slightly.
  armKeys(b, rig.arm(side, { upper: rig.restDirs(side).upper + 6, lower: rig.restDirs(side).lower + 12 }), d * 0.2, 'easeOut');
  armKeys(b, target, d * 0.75, 'backOut');
  armKeys(b, target, d);
  if (rig.slotHas(`hand_${side}`, 'point')) b.att(`hand_${side}`, 0, 'open').att(`hand_${side}`, d * 0.4, 'point');
  b.key('head', 'rotation', 0, 0).key('head', 'rotation', d * 0.75, 4 * s, 'sineInOut');
  b.key('torso', 'rotation', 0, 0).key('torso', 'rotation', d * 0.75, 1.5 * s, 'sineInOut');
  if (rig.has(`pupil_${side}`)) for (const e of ['l', 'r']) b.key(`pupil_${e}`, 'x', 0, 0).key(`pupil_${e}`, 'x', d * 0.6, 3 * s);
  return b.build(name, d, false, { generator: 'point', params: { ...p, side } });
}

/** Point at a world-space target using two-bone IK (e.g. a DOM element mapped to character space). */
export function pointAt(c: Character, target: Vec2, p: { side?: Side; duration?: number; name?: string } = {}): Clip {
  const rig = new RigInfo(c);
  const side = p.side ?? 'r';
  const sh = rig.bone(`upper_arm_${side}`).pivot;
  const ik = solveTwoBoneIK(sh, target, rig.length(`upper_arm_${side}`), rig.length(`forearm_${side}`), side === 'r' ? 1 : -1);
  // IK gives absolute screen angles; express them in the right-side frame for rig.arm.
  const toFrame = (a: number) => (side === 'r' ? a : 180 - a);
  const clip = point(c, { side, duration: p.duration, name: p.name ?? 'PointAt' });
  const dirs = { upper: toFrame(ik.upper), lower: toFrame(ik.lower), hand: toFrame(ik.lower) };
  const rot = rig.arm(side, dirs);
  for (const [bone, v] of Object.entries(rot)) {
    const ks = clip.bones[bone]?.rotation;
    if (ks) for (const k of ks.slice(-2)) k.v = r3(v);
  }
  // IK was solved for the bind-pose shoulder; a torso lean would move the shoulder off target.
  delete clip.bones.torso;
  clip.meta = { ...clip.meta, generator: 'pointAt', target, reached: ik.reached };
  return clip;
}

export function idle(c: Character, p: { duration?: number; intensity?: number } = {}): Clip {
  const rig = new RigInfo(c);
  const d = p.duration ?? 4;
  const k = p.intensity ?? 1;
  const b = new ClipBuilder();
  /** Exact sine via two keys (peak, trough) + sineInOut + loop-wrapped sampling. */
  const sine = (bone: string, prop: 'rotation' | 'x' | 'y' | 'scaleY', amp: number, phase: number, base = 0) => {
    const tp = (((phase % 1) + 1) % 1) * d;
    const tt = (tp + d / 2) % d;
    b.key(bone, prop, tp, base + amp, 'sineInOut').key(bone, prop, tt, base - amp, 'sineInOut');
  };
  sine('torso', 'rotation', 1.1 * k, 0);
  sine('head', 'rotation', 1.4 * k, 0.15);
  sine('torso', 'scaleY', 0.012 * k, 0.1, 1);
  sine('root', 'y', 1.2 * k, 0.35);
  for (const side of ['r', 'l'] as Side[]) {
    const s = side === 'r' ? 1 : -1;
    sine(`upper_arm_${side}`, 'rotation', 1.5 * k * s, 0.25);
    sine(`forearm_${side}`, 'rotation', 1.2 * k * s, 0.35);
  }
  if (rig.has('pupil_l')) {
    // Occasional glance: pupils drift and return (not a perfect sine, to avoid robotic repetition).
    for (const e of ['l', 'r']) {
      b.key(`pupil_${e}`, 'x', 0, 0).key(`pupil_${e}`, 'x', d * 0.55, 0, 'easeInOut').key(`pupil_${e}`, 'x', d * 0.62, 2.5 * k, 'easeInOut').key(`pupil_${e}`, 'x', d * 0.85, 2.5 * k, 'easeInOut').key(`pupil_${e}`, 'x', d, 0);
    }
  }
  return b.build('Idle', d, true, { generator: 'idle', params: { duration: d, intensity: k } });
}

export function breathing(c: Character, p: { duration?: number; intensity?: number } = {}): Clip {
  void c;
  const d = p.duration ?? 3.6;
  const k = p.intensity ?? 1;
  const b = new ClipBuilder();
  b.key('torso', 'scaleY', 0, 1, 'sineInOut').key('torso', 'scaleY', d * 0.45, 1 + 0.015 * k, 'sineInOut').key('torso', 'scaleY', d, 1);
  b.key('neck', 'y', 0, 0, 'sineInOut').key('neck', 'y', d * 0.45, -1 * k, 'sineInOut').key('neck', 'y', d, 0);
  return b.build('Breathing', d, true, { generator: 'breathing', params: p }, true);
}

export function blink(c: Character, p: { duration?: number } = {}): Clip {
  const rig = new RigInfo(c);
  const d = p.duration ?? 0.18;
  const b = new ClipBuilder();
  for (const e of ['l', 'r']) {
    if (!rig.has(`eye_${e}`)) continue;
    b.key(`eye_${e}`, 'scaleY', 0, 1, 'easeIn').key(`eye_${e}`, 'scaleY', d * 0.4, 0.08, 'step').key(`eye_${e}`, 'scaleY', d * 0.55, 0.08, 'easeOut').key(`eye_${e}`, 'scaleY', d, 1);
    if (rig.has(`brow_${e}`)) b.key(`brow_${e}`, 'y', 0, 0).key(`brow_${e}`, 'y', d * 0.45, 1.5).key(`brow_${e}`, 'y', d, 0);
  }
  return b.build('Blink', d, false, { generator: 'blink', params: { duration: d } }, true);
}

export function excited(c: Character, p: { duration?: number; jumps?: number } = {}): Clip {
  const rig = new RigInfo(c);
  const d = p.duration ?? 1.9;
  const jumps = Math.max(1, Math.round(p.jumps ?? 2));
  const b = new ClipBuilder();
  const restR = rig.arm('r', rig.restDirs('r'));
  const restL = rig.arm('l', rig.restDirs('l'));
  const upR = rig.arm('r', { upper: 230, lower: 255, hand: 262 });
  const upL = rig.arm('l', { upper: 230, lower: 255, hand: 262 });
  const pumpR = rig.arm('r', { upper: 215, lower: 245, hand: 250 });
  const pumpL = rig.arm('l', { upper: 215, lower: 245, hand: 250 });
  const tA = 0.15 * d;
  armKeys(b, { ...restR, ...restL }, 0, 'sineInOut');
  // Anticipation squat (squash).
  b.key('root', 'y', 0, 0).key('root', 'y', tA, 10, 'easeOut');
  b.key('torso', 'scaleY', 0, 1).key('torso', 'scaleY', tA, 0.965, 'easeOut');
  armKeys(b, { ...rig.arm('r', { upper: 118, lower: 140, hand: 150 }), ...rig.arm('l', { upper: 118, lower: 140, hand: 150 }) }, tA, 'sineInOut');
  const span = (0.85 * d - tA) / jumps;
  for (let i = 0; i < jumps; i++) {
    const t0 = tA + i * span;
    b.key('root', 'y', t0 + span * 0.45, -18, 'easeIn').key('root', 'y', t0 + span, i === jumps - 1 ? 0 : 4, 'easeOut');
    b.key('torso', 'scaleY', t0 + span * 0.45, 1.03, 'easeInOut').key('torso', 'scaleY', t0 + span, 0.985, 'easeInOut');
    armKeys(b, { ...upR, ...upL }, t0 + span * 0.45, 'backOut');
    armKeys(b, { ...pumpR, ...pumpL }, t0 + span * 0.9, 'sineInOut');
  }
  armKeys(b, { ...restR, ...restL }, d, 'easeInOut');
  b.key('root', 'y', d, 0);
  b.key('torso', 'scaleY', d, 1);
  b.key('head', 'rotation', 0, 0).key('head', 'rotation', d * 0.4, -3).key('head', 'rotation', d * 0.7, 3).key('head', 'rotation', d, 0);
  for (const s of ['r', 'l']) if (rig.slotHas(`hand_${s}`, 'fist')) b.att(`hand_${s}`, 0, 'open').att(`hand_${s}`, tA, 'fist').att(`hand_${s}`, d * 0.92, 'open');
  return b.build('Excited', d, false, { generator: 'excited', params: { duration: d, jumps } });
}

/** Character rises from below (e.g. through a hole in the screen). Head leads, torso follows. */
export function peekOut(c: Character, p: { duration?: number; depth?: number } = {}): Clip {
  const rig = new RigInfo(c);
  const d = p.duration ?? 1.7;
  const depth = p.depth ?? c.height * 0.8;
  const b = new ClipBuilder();
  b.key('root', 'y', 0, depth, 'easeOut').key('root', 'y', 0.65 * d, -12, 'sineInOut').key('root', 'y', 0.85 * d, 3, 'sineInOut').key('root', 'y', d, 0);
  // Head leads: tilted and stretched forward early, then settles with overlapping action.
  b.key('head', 'rotation', 0, -8, 'sineInOut').key('head', 'rotation', 0.45 * d, 5, 'sineInOut').key('head', 'rotation', 0.75 * d, -2, 'sineInOut').key('head', 'rotation', d, 0);
  b.key('torso', 'rotation', 0, 4, 'sineInOut').key('torso', 'rotation', 0.6 * d, -2, 'sineInOut').key('torso', 'rotation', d, 0);
  // Arms push up through the opening, then drop to rest with follow-through.
  const push = (side: Side) => rig.arm(side, { upper: 245, lower: 268, hand: 272 });
  const brace = (side: Side) => rig.arm(side, { upper: 200, lower: 255, hand: 262 });
  const rest = (side: Side) => rig.arm(side, rig.restDirs(side));
  armKeys(b, { ...push('r'), ...push('l') }, 0, 'sineInOut');
  armKeys(b, { ...brace('r'), ...brace('l') }, 0.45 * d, 'easeInOut');
  armKeys(b, { ...rest('r'), ...rest('l') }, 0.85 * d, 'backOut');
  armKeys(b, { ...rest('r'), ...rest('l') }, d);
  for (const s of ['r', 'l']) if (rig.slotHas(`hand_${s}`, 'open')) b.att(`hand_${s}`, 0, 'open');
  b.event(0.65 * d, 'emerged');
  return b.build('PeekOut', d, false, { generator: 'peekOut', params: { duration: d, depth } });
}

export function hide(c: Character, p: { duration?: number; depth?: number } = {}): Clip {
  const d = p.duration ?? 0.8;
  const depth = p.depth ?? c.height * 0.85;
  const b = new ClipBuilder();
  b.key('root', 'y', 0, 0, 'easeOut').key('root', 'y', d * 0.2, -10, 'easeIn').key('root', 'y', d, depth);
  b.key('head', 'rotation', 0, 0).key('head', 'rotation', d * 0.3, -5);
  return b.build('Hide', d, false, { generator: 'hide', params: { duration: d, depth } });
}

export function look(c: Character, p: { direction: 'left' | 'right'; duration?: number }): Clip {
  const rig = new RigInfo(c);
  const d = p.duration ?? 0.6;
  const s = p.direction === 'left' ? -1 : 1;
  const b = new ClipBuilder();
  b.key('head', 'rotation', 0, 0).key('head', 'rotation', d, 6 * s, 'backOut');
  b.key('torso', 'rotation', 0, 0).key('torso', 'rotation', d, 1.5 * s, 'sineInOut');
  for (const e of ['l', 'r']) if (rig.has(`pupil_${e}`)) b.key(`pupil_${e}`, 'x', 0, 0).key(`pupil_${e}`, 'x', d * 0.5, 5 * s, 'easeOut');
  const name = p.direction === 'left' ? 'LookLeft' : 'LookRight';
  return b.build(name, d, false, { generator: 'look', params: p });
}

export function thinking(c: Character, p: { duration?: number } = {}): Clip {
  const rig = new RigInfo(c);
  const d = p.duration ?? 1;
  const b = new ClipBuilder();
  const rest = rig.arm('l', rig.restDirs('l'));
  // Hand to chin (left arm, viewer-right side) — folded up in front of the torso.
  const chin = rig.arm('l', { upper: 120, lower: 235, hand: 260 });
  armKeys(b, rest, 0);
  armKeys(b, chin, d * 0.7, 'backOut');
  armKeys(b, chin, d);
  if (rig.slotHas('hand_l', 'fist')) b.att('hand_l', 0, 'open').att('hand_l', d * 0.4, 'fist');
  b.key('head', 'rotation', 0, 0).key('head', 'rotation', d * 0.7, -5, 'sineInOut');
  for (const e of ['l', 'r']) if (rig.has(`pupil_${e}`)) b.key(`pupil_${e}`, 'x', 0, 0).key(`pupil_${e}`, 'x', d * 0.6, -3).key(`pupil_${e}`, 'y', 0, 0).key(`pupil_${e}`, 'y', d * 0.6, -3);
  return b.build('Thinking', d, false, { generator: 'thinking', params: p });
}

export function surprised(c: Character, p: { duration?: number } = {}): Clip {
  const rig = new RigInfo(c);
  const d = p.duration ?? 0.9;
  const b = new ClipBuilder();
  b.key('root', 'y', 0, 0).key('root', 'y', d * 0.25, -10, 'easeOut').key('root', 'y', d, 0, 'sineInOut');
  b.key('head', 'rotation', 0, 0).key('head', 'rotation', d * 0.25, -3, 'easeOut').key('head', 'rotation', d, 0);
  for (const e of ['l', 'r']) if (rig.has(`eye_${e}`)) b.key(`eye_${e}`, 'scaleY', 0, 1).key(`eye_${e}`, 'scaleY', d * 0.25, 1.15, 'easeOut').key(`eye_${e}`, 'scaleY', d, 1.08);
  const out = (side: Side) => rig.arm(side, { upper: 120, lower: 150, hand: 160 });
  const rest = (side: Side) => rig.arm(side, rig.restDirs(side));
  armKeys(b, { ...rest('r'), ...rest('l') }, 0);
  armKeys(b, { ...out('r'), ...out('l') }, d * 0.3, 'backOut');
  armKeys(b, { ...rest('r'), ...rest('l') }, d, 'easeInOut');
  return b.build('Surprised', d, false, { generator: 'surprised', params: p });
}

/** Additive arm wobble layered over a held gesture ("occasionally adjust the pointing gesture"). */
export function gestureWobble(c: Character, p: { side?: Side; duration?: number; amount?: number } = {}): Clip {
  void c;
  const side = p.side ?? 'r';
  const d = p.duration ?? 5;
  const k = (p.amount ?? 1) * (side === 'r' ? 1 : -1);
  const b = new ClipBuilder();
  // Mostly still, with one small re-adjustment per loop: avoids constant repetitive motion.
  const ks: [number, number, number, number][] = [
    [0, 0, 0, 0],
    [0.55, 0, 0, 0],
    [0.65, 2.5, 4, -8],
    [0.75, -1, -1.5, 6],
    [0.85, 0, 0, 0],
  ];
  for (const [t, u, f, h] of ks) {
    b.key(`upper_arm_${side}`, 'rotation', t * d, u * k, 'sineInOut');
    b.key(`forearm_${side}`, 'rotation', t * d, f * k, 'sineInOut');
    b.key(`hand_${side}`, 'rotation', t * d, h * k, 'sineInOut');
  }
  return b.build('PointWobble', d, true, { generator: 'gestureWobble', params: p }, true);
}

export const EXPRESSIONS = ['neutral', 'happy', 'curious', 'excited', 'surprised', 'thinking', 'confused', 'sad'] as const;
export type Expression = (typeof EXPRESSIONS)[number];

/** Static facial pose on the expression track (brows, eye squint, base mouth shape). */
export function expression(c: Character, name: Expression): Clip {
  const rig = new RigInfo(c);
  const b = new ClipBuilder();
  const table: Record<Expression, { mouth: string; brow: [number, number, number, number]; eye: number }> = {
    // brow: [l.y, l.rot, r.y, r.rot]
    neutral: { mouth: 'rest', brow: [0, 0, 0, 0], eye: 1 },
    happy: { mouth: 'smile', brow: [-3, 0, -3, 0], eye: 0.9 },
    curious: { mouth: 'smile', brow: [0, 0, -7, 6], eye: 1.04 },
    excited: { mouth: 'open', brow: [-6, 0, -6, 0], eye: 1.05 },
    surprised: { mouth: 'O', brow: [-9, 0, -9, 0], eye: 1.12 },
    thinking: { mouth: 'MBP', brow: [-5, -6, 2, 0], eye: 0.95 },
    confused: { mouth: 'L', brow: [-6, -8, 2, -6], eye: 1 },
    sad: { mouth: 'sad', brow: [-2, -10, -2, 10], eye: 0.88 },
  };
  const e = table[name];
  if (rig.hasSlot('mouth')) b.att('mouth', 0, rig.slotHas('mouth', e.mouth) ? e.mouth : 'rest');
  if (rig.has('brow_l')) b.key('brow_l', 'y', 0, e.brow[0]).key('brow_l', 'rotation', 0, e.brow[1]);
  if (rig.has('brow_r')) b.key('brow_r', 'y', 0, e.brow[2]).key('brow_r', 'rotation', 0, e.brow[3]);
  for (const s of ['l', 'r']) if (rig.has(`eye_${s}`)) b.key(`eye_${s}`, 'scaleY', 0, e.eye);
  return b.build(`Expr_${name}`, 0, true, { generator: 'expression', params: { name } });
}

/** All standard clips the showcase needs, generated for a character. */
export function standardClipSet(c: Character): Record<string, Clip> {
  const clips: Clip[] = [
    idle(c),
    breathing(c),
    blink(c),
    wave(c),
    point(c, { direction: 'down', name: 'PointDown' }),
    point(c, { direction: 'down', mode: 'hold', name: 'PointHold' }),
    point(c, { direction: 'left', name: 'PointLeft' }),
    point(c, { direction: 'right', name: 'PointRight' }),
    excited(c),
    peekOut(c),
    hide(c),
    look(c, { direction: 'left' }),
    look(c, { direction: 'right' }),
    thinking(c),
    surprised(c),
    gestureWobble(c),
    ...EXPRESSIONS.map((e) => expression(c, e)),
  ];
  return Object.fromEntries(clips.map((cl) => [cl.name, cl]));
}

export { other };
