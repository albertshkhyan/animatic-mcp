import { type Character, type Clip, type MixerEvent, type Pose, Mixer, Spring, clamp, damp } from '@animatic/core';
import { CharacterRenderer } from './renderer.ts';

/** Track layout used by the runtime. Higher tracks override/add on top of lower ones. */
export const TRACK = { idle: 0, gesture: 1, expression: 2, overlay: 3, talk: 4, blink: 5 } as const;

export interface PlayerOptions {
  /** 0–1: scales procedural motion (look-at, idle breathing). Reduced motion uses ~0.3. */
  motionScale?: number;
  blink?: boolean;
}

/**
 * Drives a CharacterRenderer: the clip mixer plus procedural layers (cursor look-at,
 * spring-driven hair, randomized blinking). Pure update(dt) — the host owns the clock.
 */
export class CharacterPlayer {
  readonly mixer: Mixer;
  private look = { x: 0, y: 0, tx: 0, ty: 0, enabled: false };
  private hairSpring = new Spring(0, 90, 9);
  private nextBlink = 2;
  private elapsed = 0;
  lastPose: Pose | null = null;
  motionScale: number;
  blinkEnabled: boolean;

  constructor(
    public character: Character,
    public renderer: CharacterRenderer,
    clips: Record<string, Clip>,
    opts: PlayerOptions = {},
  ) {
    this.mixer = new Mixer(clips);
    this.motionScale = opts.motionScale ?? 1;
    this.blinkEnabled = opts.blink ?? true;
  }

  addClip(clip: Clip) {
    this.mixer.clips[clip.name] = clip;
  }

  /** Normalized look direction, -1..1 on each axis (null disables tracking). */
  lookAt(dir: { x: number; y: number } | null) {
    if (!dir) {
      this.look.enabled = false;
      this.look.tx = 0;
      this.look.ty = 0;
      return;
    }
    this.look.enabled = true;
    this.look.tx = clamp(dir.x, -1, 1);
    this.look.ty = clamp(dir.y, -1, 1);
  }

  update(dt: number): MixerEvent[] {
    this.elapsed += dt;
    if (this.blinkEnabled && this.mixer.has('Blink')) {
      this.nextBlink -= dt;
      if (this.nextBlink <= 0) {
        this.mixer.play(TRACK.blink, 'Blink', { mix: 0 });
        // Natural blink interval 2–6 s, occasional double blink.
        this.nextBlink = Math.random() < 0.15 ? 0.25 : 2 + Math.random() * 4;
      }
    }
    const events = this.mixer.update(dt);
    const pose = this.mixer.pose();
    this.applyProcedural(pose, dt);
    this.renderer.apply(pose);
    this.lastPose = pose;
    return events;
  }

  /** Deterministic render of a clip frame (preview/QA): no randomness, no procedural noise. */
  renderClipFrame(clipName: string, time: number, base?: string) {
    const m = new Mixer(this.mixer.clips);
    if (base) m.play(TRACK.idle, base);
    m.play(TRACK.gesture, clipName, { hold: true, mix: 0 });
    if (base) m.seek(TRACK.idle, time);
    m.seek(TRACK.gesture, time);
    const pose = m.pose();
    this.renderer.apply(pose);
    this.lastPose = pose;
    return pose;
  }

  private applyProcedural(pose: Pose, dt: number) {
    const k = this.motionScale;
    const L = this.look;
    L.x = damp(L.x, L.enabled ? L.tx : 0, 6, dt);
    L.y = damp(L.y, L.enabled ? L.ty : 0, 6, dt);
    const add = (key: string, v: number) => {
      pose.channels[key] = (pose.channels[key] ?? 0) + v;
    };
    // Limits keep eye/head motion believable: pupils ≤ 4.5px, head ≤ 7°.
    add('pupil_l.x', L.x * 4.5);
    add('pupil_r.x', L.x * 4.5);
    add('pupil_l.y', L.y * 3);
    add('pupil_r.y', L.y * 3);
    add('head.rotation', L.x * 6 * k - L.y * 0 * k);
    add('neck.y', L.y * 1.5 * k);
    add('torso.rotation', L.x * 1.2 * k);
    // Secondary motion: hair lags behind the head's rotation and overshoots.
    const headRot = pose.channels['head.rotation'] ?? 0;
    const lagged = this.hairSpring.step(headRot, dt);
    add('hair.rotation', clamp((lagged - headRot) * 0.9, -6, 6));
  }
}
