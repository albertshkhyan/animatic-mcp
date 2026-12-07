import { lerp } from './math.ts';
import type { Clip, EaseName, Key } from './schema.ts';
import { CHANNEL_DEFAULTS, type Pose, emptyPose } from './skeleton.ts';

export const easings: Record<EaseName, (t: number) => number> = {
  linear: (t) => t,
  step: () => 0,
  easeIn: (t) => t * t * t,
  easeOut: (t) => 1 - Math.pow(1 - t, 3),
  easeInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  sineInOut: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  backOut: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  backIn: (t) => {
    const c1 = 1.70158;
    return (c1 + 1) * t * t * t - c1 * t * t;
  },
  elasticOut: (t) =>
    t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
};

/**
 * Sample a keyframe curve at time t (keys sorted by t).
 * With `loopDuration`, times before the first / after the last key interpolate across the loop
 * boundary (last key → first key + duration), so looping clips are seamless by construction.
 */
export function sampleKeys(keys: Key[], t: number, loopDuration?: number): number {
  const first = keys[0];
  if (!first) return NaN;
  const last = keys[keys.length - 1]!;
  if (loopDuration && keys.length > 1 && (t < first.t || t >= last.t)) {
    const span = first.t + loopDuration - last.t;
    if (span > 0) {
      const local = t >= last.t ? t - last.t : t + loopDuration - last.t;
      return lerp(last.v, first.v, easings[last.ease ?? 'easeInOut'](Math.min(1, local / span)));
    }
  }
  if (t <= first.t) return first.v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;
    if (t < b.t) {
      const span = b.t - a.t;
      const u = span <= 0 ? 1 : (t - a.t) / span;
      return lerp(a.v, b.v, easings[a.ease ?? 'easeInOut'](u));
    }
  }
  return last.v;
}

export function sampleAttachment(keys: { t: number; attachment: string | null }[], t: number): string | null | undefined {
  let current = keys[0];
  for (const k of keys) {
    if (k.t <= t + 1e-9) current = k;
    else break;
  }
  return current?.attachment;
}

/** Normalize a time into the clip's range (wrap for loops, clamp for one-shots). */
export function clipTime(clip: Clip, time: number): number {
  if (clip.duration <= 0) return 0;
  if (clip.loop) return ((time % clip.duration) + clip.duration) % clip.duration;
  return Math.min(Math.max(time, 0), clip.duration);
}

/** Sample every channel the clip animates at time t. Only animated channels appear in the pose. */
export function sampleClip(clip: Clip, time: number): Pose {
  const t = clipTime(clip, time);
  const pose = emptyPose();
  for (const [bone, track] of Object.entries(clip.bones)) {
    for (const [prop, keys] of Object.entries(track)) {
      if (keys && keys.length) pose.channels[`${bone}.${prop}`] = sampleKeys(keys, t, clip.loop ? clip.duration : undefined);
    }
  }
  for (const [slot, track] of Object.entries(clip.slots)) {
    if (track.attachment?.length) {
      const a = sampleAttachment(track.attachment, t);
      if (a !== undefined) pose.attachments[slot] = a;
    }
    if (track.opacity?.length) pose.opacity[slot] = sampleKeys(track.opacity, t, clip.loop ? clip.duration : undefined);
  }
  return pose;
}

/** Sort keys and drop exact duplicates; used when agents submit keyframes out of order. */
export function normalizeClip(clip: Clip): Clip {
  const sortKeys = <T extends { t: number }>(ks: T[] | undefined) =>
    ks ? [...ks].sort((a, b) => a.t - b.t) : ks;
  const bones: Clip['bones'] = {};
  for (const [b, tr] of Object.entries(clip.bones)) {
    bones[b] = Object.fromEntries(Object.entries(tr).map(([p, ks]) => [p, sortKeys(ks)]));
  }
  const slots: Clip['slots'] = {};
  for (const [s, tr] of Object.entries(clip.slots)) {
    slots[s] = { attachment: sortKeys(tr.attachment), opacity: sortKeys(tr.opacity) };
    if (!slots[s]!.attachment) delete slots[s]!.attachment;
    if (!slots[s]!.opacity) delete slots[s]!.opacity;
  }
  return { ...clip, bones, slots, events: [...clip.events].sort((a, b) => a.t - b.t) };
}

export function channelDefault(key: string): number {
  const prop = key.slice(key.lastIndexOf('.') + 1);
  return CHANNEL_DEFAULTS[prop] ?? 0;
}
