import { channelDefault, easings, sampleClip } from './animation.ts';
import { lerp } from './math.ts';
import type { Clip } from './schema.ts';
import { type Pose, emptyPose } from './skeleton.ts';

export interface MixerEvent {
  track: number;
  clip: string;
  /** "complete" when a one-shot clip reaches its end, otherwise a clip event name. */
  name: string;
  /** Token of the play() call that produced the event — lets listeners ignore stale events. */
  token: number;
}

interface Snapshot {
  channels: Record<string, number>;
  attachments: Record<string, string | null>;
  opacity: Record<string, number>;
}

interface TrackState {
  clip: Clip | null;
  time: number;
  timeScale: number;
  weight: number;
  hold: boolean;
  completed: boolean;
  mixTime: number;
  mixDuration: number;
  from: Snapshot | null;
  token: number;
  last: Snapshot;
}

export interface PlayOptions {
  mix?: number;
  /** Keep the final frame of a one-shot clip instead of fading back to the tracks below. */
  hold?: boolean;
  timeScale?: number;
  weight?: number;
  /** Start time inside the clip (seconds). */
  startTime?: number;
}

/**
 * Layered animation mixer.
 * - Tracks are evaluated in ascending index order; higher tracks override lower ones per channel.
 * - Switching clips cross-fades from a frozen snapshot of the track's previous output.
 * - One-shot clips emit "complete" once and then (unless hold) fade back to lower tracks.
 * - Additive clips add offsets on top of the result so far.
 */
export class Mixer {
  private tracks: (TrackState | undefined)[] = [];
  private tokenCounter = 0;

  constructor(public clips: Record<string, Clip>) {}

  has(name: string): boolean {
    return name in this.clips;
  }

  play(track: number, clipName: string, opts: PlayOptions = {}): number {
    const clip = this.clips[clipName];
    if (!clip) throw new Error(`Unknown clip "${clipName}"`);
    const prev = this.tracks[track];
    const token = ++this.tokenCounter;
    this.tracks[track] = {
      clip,
      time: opts.startTime ?? 0,
      timeScale: opts.timeScale ?? 1,
      weight: opts.weight ?? prev?.weight ?? 1,
      hold: opts.hold ?? false,
      completed: false,
      mixTime: 0,
      mixDuration: prev ? (opts.mix ?? 0.25) : 0,
      from: prev ? cloneSnap(prev.last) : null,
      token,
      last: emptySnap(),
    };
    return token;
  }

  /** Fade a track out so lower tracks take over. */
  stop(track: number, mix = 0.25): void {
    const prev = this.tracks[track];
    if (!prev) return;
    if (mix <= 0) {
      this.tracks[track] = undefined;
      return;
    }
    this.tracks[track] = {
      ...prev,
      clip: null,
      mixTime: 0,
      mixDuration: mix,
      from: cloneSnap(prev.last),
      token: ++this.tokenCounter,
      last: emptySnap(),
    };
  }

  setWeight(track: number, weight: number): void {
    const t = this.tracks[track];
    if (t) t.weight = weight;
  }

  current(track: number): { clip: string | null; time: number; completed: boolean; token: number } | null {
    const t = this.tracks[track];
    return t ? { clip: t.clip?.name ?? null, time: t.time, completed: t.completed, token: t.token } : null;
  }

  /** Jump every active track to an absolute time (used for deterministic preview rendering). */
  seek(track: number, time: number): void {
    const t = this.tracks[track];
    if (t) {
      t.time = time;
      t.mixTime = t.mixDuration;
      t.from = null;
    }
  }

  update(dt: number): MixerEvent[] {
    const events: MixerEvent[] = [];
    this.tracks.forEach((t, index) => {
      if (!t) return;
      t.mixTime += dt;
      if (!t.clip) {
        if (t.mixTime >= t.mixDuration) this.tracks[index] = undefined;
        return;
      }
      const clip = t.clip;
      const prev = t.time;
      t.time += dt * t.timeScale;
      const d = clip.duration;
      if (d > 0) {
        for (const ev of clip.events) {
          if (crossed(prev, t.time, ev.t, d, clip.loop)) {
            events.push({ track: index, clip: clip.name, name: ev.name, token: t.token });
          }
        }
      }
      if (!clip.loop && !t.completed && t.time >= d && d > 0) {
        t.completed = true;
        events.push({ track: index, clip: clip.name, name: 'complete', token: t.token });
        if (!t.hold) this.stop(index, Math.min(0.35, Math.max(0.15, t.mixDuration || 0.25)));
      }
      if (t.from && t.mixTime >= t.mixDuration) t.from = null;
    });
    return events;
  }

  pose(): Pose {
    const out = emptyPose();
    const below = (key: string) => out.channels[key] ?? channelDefault(key);
    for (const t of this.tracks) {
      if (!t) continue;
      const s = t.clip ? sampleClip(t.clip, t.time) : emptyPose();
      const alpha =
        t.from && t.mixDuration > 0 ? easings.sineInOut(Math.min(1, t.mixTime / t.mixDuration)) : 1;
      const w = t.weight;
      const last = emptySnap();

      if (t.clip?.additive) {
        for (const [key, v] of Object.entries(s.channels)) {
          const isScale = key.endsWith('.scaleX') || key.endsWith('.scaleY');
          const fromV = t.from?.channels[key] ?? (isScale ? 1 : 0);
          const val = lerp(fromV, v, alpha);
          last.channels[key] = val;
          out.channels[key] = isScale ? below(key) * lerp(1, val, w) : below(key) + val * w;
        }
        // Additive tracks fading out: blend residual offsets toward zero.
        if (t.from) {
          for (const [key, v] of Object.entries(t.from.channels)) {
            if (key in s.channels) continue;
            const isScale = key.endsWith('.scaleX') || key.endsWith('.scaleY');
            const val = lerp(v, isScale ? 1 : 0, alpha);
            out.channels[key] = isScale ? below(key) * lerp(1, val, w) : below(key) + val * w;
          }
        }
        t.last = last;
        continue;
      }

      const keys = new Set([...Object.keys(s.channels), ...Object.keys(t.from?.channels ?? {})]);
      for (const key of keys) {
        const base = below(key);
        const target = key in s.channels ? s.channels[key]! : base;
        const start = t.from && key in t.from.channels ? t.from.channels[key]! : base;
        const v = lerp(start, target, alpha);
        if (key in s.channels) last.channels[key] = target;
        out.channels[key] = lerp(base, v, w);
      }
      const slots = new Set([...Object.keys(s.attachments), ...Object.keys(t.from?.attachments ?? {})]);
      for (const slot of slots) {
        const hasNew = slot in s.attachments;
        if (hasNew) last.attachments[slot] = s.attachments[slot]!;
        const pick = hasNew && (alpha >= 0.5 || !(slot in (t.from?.attachments ?? {})));
        if (pick) out.attachments[slot] = s.attachments[slot]!;
        else if (t.from && slot in t.from.attachments && alpha < 0.5) out.attachments[slot] = t.from.attachments[slot]!;
      }
      const ops = new Set([...Object.keys(s.opacity), ...Object.keys(t.from?.opacity ?? {})]);
      for (const slot of ops) {
        const base = out.opacity[slot] ?? 1;
        const target = slot in s.opacity ? s.opacity[slot]! : base;
        const start = t.from && slot in t.from.opacity ? t.from.opacity[slot]! : base;
        if (slot in s.opacity) last.opacity[slot] = target;
        out.opacity[slot] = lerp(base, lerp(start, target, alpha), w);
      }
      t.last = last;
    }
    return out;
  }
}

function crossed(prev: number, cur: number, at: number, duration: number, loop: boolean): boolean {
  if (!loop) return (prev < at && cur >= at && at <= duration) || (prev === 0 && at === 0 && cur > 0);
  const loopsPrev = Math.floor(prev / duration);
  const loopsCur = Math.floor(cur / duration);
  for (let l = loopsPrev; l <= loopsCur; l++) {
    const abs = l * duration + at;
    if (abs > prev && abs <= cur) return true;
  }
  return prev === 0 && at === 0 && cur > 0;
}

function emptySnap(): Snapshot {
  return { channels: {}, attachments: {}, opacity: {} };
}
function cloneSnap(s: Snapshot): Snapshot {
  return { channels: { ...s.channels }, attachments: { ...s.attachments }, opacity: { ...s.opacity } };
}
