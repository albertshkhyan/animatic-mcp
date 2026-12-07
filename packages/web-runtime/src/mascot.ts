import {
  type Character,
  type Clip,
  type StateDef,
  type StateMachineDef,
  StateMachine,
  generateCrack,
  generateTalkClip,
  presets,
} from '@animatic/core';
import { BUBBLE_CSS, DialogueBubble } from './dialogue-ui.ts';
import { ScreenBreakEffect } from './effects.ts';
import { CharacterPlayer, TRACK } from './player.ts';
import { CharacterRenderer, el } from './renderer.ts';

/** Stage layout, stored in the state machine file under `stage`. All values in stage units. */
export interface StageConfig {
  width: number;
  height: number;
  character: { x: number; y: number; scale: number };
  /** Opening the character emerges from (character is masked to it + everything above clipAboveY). */
  hole?: { center: [number, number]; holeRadius: number; crackRadius: number; seed: number; rays?: number; aspect?: number };
  clipAboveY?: number;
  /** Bubble box: left/top/width in stage units. */
  bubble: { x: number; y: number; width: number };
}

export type MascotEvent =
  | { type: 'state'; state: string; from: string | null; event: string | null }
  | { type: 'app'; name: string }
  | { type: 'link'; id: string }
  | { type: 'dialogue'; id: string; phase: 'start' | 'end' }
  | { type: 'ready' };

export interface MascotOptions {
  container: HTMLElement;
  character: Character;
  stateMachine: StateMachineDef & { stage?: StageConfig };
  /** Base URL that layer `src` paths are relative to. */
  assetBaseUrl: string;
  initialState?: string;
  onEvent?: (e: MascotEvent) => void;
  /** true / false, or "auto" to follow prefers-reduced-motion (default). */
  reducedMotion?: boolean | 'auto';
  cursorTracking?: boolean;
  locale?: string;
  /** "low" disables particles, hair springs and look-at (fallback for weak devices). */
  quality?: 'high' | 'low';
  /** Pause the loop while the container is offscreen (default true). */
  pauseOffscreen?: boolean;
}

/** Clips skipped (replaced by a fade) when reduced motion is on. */
const REDUCED_SKIP = new Set(['PeekOut', 'Hide', 'Excited', 'Surprised']);

export class MascotController {
  readonly sm: StateMachine;
  readonly player: CharacterPlayer;
  readonly bubble: DialogueBubble;
  readonly svg: SVGSVGElement;
  private stage: StageConfig;
  private wrap: SVGGElement;
  private shake: SVGGElement;
  private charGroup: SVGGElement;
  private effect: ScreenBreakEffect | null = null;
  private raf = 0;
  private last = 0;
  private paused = false;
  private offscreen = false;
  private destroyed = false;
  private pendingEnd: { token: number; at: number } | null = null;
  private gestureToken = -1;
  private pointer: { x: number; y: number } | null = null;
  private cleanups: (() => void)[] = [];
  private frameTimes: number[] = [];
  private seed: number;
  readonly reducedMotion: boolean;
  private tracking: boolean;
  private root: HTMLDivElement;

  constructor(private opts: MascotOptions) {
    const { character, stateMachine } = opts;
    this.stage = stateMachine.stage ?? {
      width: character.width,
      height: character.height,
      character: { x: 0, y: 0, scale: 1 },
      bubble: { x: 0, y: 0, width: character.width * 0.6 },
    };
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.reducedMotion = opts.reducedMotion === 'auto' || opts.reducedMotion === undefined ? Boolean(mq?.matches) : opts.reducedMotion;
    const hoverCapable = typeof matchMedia === 'function' ? matchMedia('(hover: hover) and (pointer: fine)').matches : true;
    this.tracking = (opts.cursorTracking ?? true) && hoverCapable && !this.reducedMotion && opts.quality !== 'low';
    this.seed = stateMachine.stage?.hole?.seed ?? 1;

    injectCss();
    this.root = document.createElement('div');
    this.root.className = 'animatic-mascot';
    this.root.style.cssText = `position:relative;width:100%;aspect-ratio:${this.stage.width}/${this.stage.height};`;
    this.root.dataset.reducedMotion = String(this.reducedMotion);
    this.root.dataset.tracking = String(this.tracking);
    opts.container.appendChild(this.root);

    this.svg = el('svg', { viewBox: `0 0 ${this.stage.width} ${this.stage.height}`, class: 'animatic-stage' });
    this.svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none';
    this.shake = el('g');
    this.svg.appendChild(this.shake);
    this.root.appendChild(this.svg);

    const renderer = new CharacterRenderer(character, opts.assetBaseUrl);
    const clips: Record<string, Clip> = { ...(character.clips ?? {}) };
    this.player = new CharacterPlayer(character, renderer, clips, { motionScale: this.reducedMotion ? 0.3 : 1 });

    this.wrap = el('g', { class: 'animatic-character-wrap' });
    this.charGroup = el('g', {
      transform: `translate(${this.stage.character.x} ${this.stage.character.y}) scale(${this.stage.character.scale})`,
      tabindex: 0,
      role: 'button',
      'aria-label': `${character.name}, interactive character`,
    });
    this.charGroup.style.pointerEvents = 'visiblePainted';
    this.charGroup.style.cursor = 'pointer';
    this.charGroup.style.outline = 'none';
    this.charGroup.appendChild(renderer.root);
    this.wrap.appendChild(this.charGroup);
    this.shake.appendChild(this.wrap);
    this.setVisible(false);

    this.bubble = new DialogueBubble({
      onLink: (id) => {
        this.emit({ type: 'link', id });
        this.sm.send({ type: 'ON_LINK', link: id });
        this.sm.send({ type: 'ON_CLICK' });
      },
      onDismiss: () => this.sm.send({ type: 'ON_DISMISS' }),
    });
    const b = this.stage.bubble;
    Object.assign(this.bubble.root.style, {
      left: `${(b.x / this.stage.width) * 100}%`,
      top: `${(b.y / this.stage.height) * 100}%`,
      width: `${(b.width / this.stage.width) * 100}%`,
    });
    this.root.appendChild(this.bubble.root);

    this.sm = new StateMachine(stateMachine);
    if (opts.initialState && stateMachine.states[opts.initialState]) this.sm.state = opts.initialState;
    this.sm.onEnter((name, def, token) => this.enter(name, def, token));
    this.bindInput();
  }

  /** Load images, enter the initial state and start the loop. */
  async start(): Promise<void> {
    await this.player.renderer.ready();
    if (this.destroyed) return;
    this.player.update(0);
    this.root.dataset.ready = 'true';
    this.emit({ type: 'ready' });
    const initial = this.opts.initialState ?? this.sm.def.initial;
    this.sm.state = initial;
    this.enter(initial, this.sm.def.states[initial]!, this.sm.token);
    this.sm.send({ type: 'ON_INIT' });
    this.last = performance.now();
    const loop = (now: number) => {
      if (this.destroyed) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (this.paused || this.offscreen) return;
      const t0 = performance.now();
      this.tick(dt);
      this.frameTimes.push(performance.now() - t0);
      if (this.frameTimes.length > 240) this.frameTimes.shift();
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Advance everything by dt seconds (also usable for deterministic stepping in tests). */
  tick(dt: number) {
    if (this.tracking && this.pointer) {
      const r = this.charGroup.getBoundingClientRect();
      if (r.width > 0) {
        const hx = r.left + r.width * 0.5;
        const hy = r.top + r.height * 0.3;
        this.player.lookAt({ x: (this.pointer.x - hx) / (innerWidth * 0.5), y: (this.pointer.y - hy) / (innerHeight * 0.5) });
      }
    }
    const events = this.player.update(dt);
    for (const e of events) {
      if (e.name === 'complete' && e.track === TRACK.gesture && e.token === this.gestureToken) {
        this.sm.send({ type: 'ON_ANIMATION_END', token: this.sm.token });
      }
    }
    if (this.pendingEnd) {
      this.pendingEnd.at -= dt;
      if (this.pendingEnd.at <= 0) {
        const tok = this.pendingEnd.token;
        this.pendingEnd = null;
        this.sm.send({ type: 'ON_ANIMATION_END', token: tok });
      }
    }
    if (this.bubble.update(dt) === 'end') {
      this.emit({ type: 'dialogue', id: this.bubble.line!.id, phase: 'end' });
      this.sm.send({ type: 'ON_DIALOGUE_END', token: this.sm.token });
    }
    if (this.effect && this.opts.quality !== 'low') this.effect.update(dt);
    else if (this.effect && !this.effect.finished) this.effect.finishInstantly();
    this.sm.update(dt);
  }

  send(type: string, extra: { link?: string } = {}): boolean {
    return this.sm.send({ type, ...extra });
  }

  get state(): string {
    return this.sm.state;
  }

  pause() {
    this.paused = true;
  }
  resume() {
    this.paused = false;
    this.last = performance.now();
  }

  /** Measured per-frame update cost (ms) — not a guarantee of FPS. */
  stats() {
    const s = [...this.frameTimes].sort((a, b) => a - b);
    const p = (q: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : 0);
    return { samples: s.length, medianMs: +p(0.5).toFixed(3), p95Ms: +p(0.95).toFixed(3), maxMs: +p(1).toFixed(3) };
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    for (const c of this.cleanups) c();
    this.effect?.destroy();
    this.root.remove();
  }

  // ------------------------------------------------------------------ internals

  private emit(e: MascotEvent) {
    this.opts.onEvent?.(e);
  }

  private setVisible(v: boolean) {
    this.wrap.style.display = v ? '' : 'none';
  }

  private enter(name: string, def: StateDef, token: number) {
    const prev = this.sm.history[this.sm.history.length - 1];
    this.root.dataset.state = name;
    this.emit({ type: 'state', state: name, from: prev?.from ?? null, event: prev?.event ?? null });
    this.pendingEnd = null;
    const p = this.player;
    const m = p.mixer;

    if (def.visible !== undefined) this.setVisible(def.visible);
    if (def.visible === false) {
      // Fully reset when hiding so a replay starts clean.
      m.stop(TRACK.gesture, 0);
      m.stop(TRACK.overlay, 0);
      m.stop(TRACK.talk, 0);
    }
    if (!m.current(TRACK.idle) && m.has('Idle')) m.play(TRACK.idle, 'Idle', { mix: 0 });

    if (def.effect === 'screenBreak') this.startScreenBreak(token);

    if (def.expression && m.has(`Expr_${def.expression}`)) m.play(TRACK.expression, `Expr_${def.expression}`, { mix: 0.25 });

    if (def.additive === null) m.stop(TRACK.overlay, 0.4);
    else if (def.additive && m.has(def.additive)) m.play(TRACK.overlay, def.additive, { mix: 0.4 });

    // Dialogue first, so a pointAt target exists in the layout.
    if (def.dialogue === 'clear') this.bubble.hide();
    else if (def.dialogue) {
      const line = this.sm.def.dialogue.find((d) => d.id === def.dialogue);
      if (line) {
        this.bubble.show(line, { instant: this.reducedMotion, locale: this.opts.locale });
        this.emit({ type: 'dialogue', id: line.id, phase: 'start' });
        if (!this.reducedMotion && this.bubble.typingDuration > 0) {
          const talk = generateTalkClip(this.opts.locale && line.i18n?.[this.opts.locale] ? line.i18n[this.opts.locale]! : line.text, { charsPerSecond: this.bubble.charsPerSecond, restAttachment: 'smile' });
          talk.name = `Talk_${line.id}`;
          p.addClip(talk);
          m.play(TRACK.talk, talk.name, { mix: 0.05 });
        }
      }
    }

    if (def.clip === null) {
      m.stop(TRACK.gesture, def.mix ?? 0.35);
    } else if (def.clip !== undefined || def.pointAt) {
      let clipName = def.clip ?? undefined;
      if (def.pointAt === 'dialogue-link') {
        const dyn = this.pointAtLinkClip();
        if (dyn) {
          p.addClip(dyn);
          clipName = dyn.name;
        }
      }
      if (clipName && m.has(clipName)) {
        if (this.reducedMotion && REDUCED_SKIP.has(clipName)) {
          m.stop(TRACK.gesture, 0);
          this.fadeIn();
          this.pendingEnd = { token, at: 0.3 };
        } else {
          this.gestureToken = m.play(TRACK.gesture, clipName, { mix: def.mix ?? 0.3, hold: def.hold ?? false });
        }
      } else if (clipName) {
        // Missing clip: never stall a state machine waiting for an animation that cannot play.
        this.pendingEnd = { token, at: 0 };
      }
    }

    for (const ev of def.emit ?? []) this.emit({ type: 'app', name: ev });
  }

  private fadeIn() {
    this.wrap.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  }

  private startScreenBreak(token: number) {
    const hole = this.stage.hole;
    if (!hole) {
      queueMicrotask(() => this.sm.send({ type: 'ON_EFFECT_END', token }));
      return;
    }
    this.effect?.destroy();
    const geometry = generateCrack({ seed: this.seed++, center: hole.center, holeRadius: hole.holeRadius, crackRadius: hole.crackRadius, rays: hole.rays, aspect: hole.aspect });
    this.effect = new ScreenBreakEffect(geometry, {
      reducedMotion: this.reducedMotion,
      shakeTarget: this.opts.quality === 'low' ? undefined : this.shake,
      onComplete: () => this.sm.send({ type: 'ON_EFFECT_END', token }),
    });
    this.shake.insertBefore(this.effect.group, this.wrap);
    const old = this.svg.querySelector('defs.animatic-clip');
    old?.remove();
    const defs = el('defs', { class: 'animatic-clip' });
    const id = `animatic-hole-${Math.random().toString(36).slice(2, 8)}`;
    defs.appendChild(this.effect.buildClipPath(id, this.stage.clipAboveY ?? hole.center[1], this.stage.width));
    this.svg.insertBefore(defs, this.shake);
    this.wrap.setAttribute('clip-path', `url(#${id})`);
  }

  /** Build a two-bone-IK pointing clip aimed at the current dialogue link. */
  private pointAtLinkClip(): Clip | null {
    const rect = this.bubble.linkRect();
    const ctm = this.charGroup.getScreenCTM();
    if (!rect || !ctm || rect.width === 0) return null;
    // Aim along the shoulder → link ray with a nearly straight arm (natural pointing), stopping
    // the wrist before the bubble edge so the hand is not hidden under the (HTML) bubble.
    const inv = ctm.inverse();
    const L = new DOMPoint(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5).matrixTransform(inv);
    const bubble = this.bubble.root.getBoundingClientRect();
    const edgeX = new DOMPoint(bubble.right, 0).matrixTransform(inv).x;
    const rig = new presets.RigInfo(this.opts.character);
    const S = rig.bone('upper_arm_r').pivot;
    const maxReach = rig.length('upper_arm_r') + rig.length('forearm_r');
    const handLen = rig.length('hand_r') || 40;
    const dx = L.x - S[0];
    const dy = L.y - S[1];
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const tEdge = ux < -1e-3 ? (edgeX - S[0]) / ux : d;
    const reach = Math.min(0.97 * maxReach, Math.max(0.7 * maxReach, Math.min(d, tEdge) - handLen - 6));
    const pt = { x: S[0] + ux * reach, y: S[1] + uy * reach };
    const clip = presets.pointAt(this.opts.character, [pt.x, pt.y], { side: 'r', name: 'PointAtLink' });
    return clip;
  }

  private bindInput() {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') this.pointer = { x: e.clientX, y: e.clientY };
    };
    const onLeave = () => {
      this.pointer = null;
      this.player.lookAt(null);
    };
    const onClick = (e: Event) => {
      e.stopPropagation();
      this.sm.send({ type: 'ON_CLICK' });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.sm.send({ type: 'ON_CLICK' });
      }
    };
    const onHover = () => this.sm.send({ type: 'ON_HOVER' });
    let scrollQueued = false;
    const onScroll = () => {
      if (scrollQueued) return;
      scrollQueued = true;
      requestAnimationFrame(() => {
        scrollQueued = false;
        this.sm.send({ type: 'ON_SCROLL' });
      });
    };
    const onVis = () => (document.hidden ? this.pause() : this.resume());
    addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    this.charGroup.addEventListener('click', onClick);
    this.charGroup.addEventListener('keydown', onKey);
    this.charGroup.addEventListener('pointerenter', onHover);
    this.cleanups.push(() => {
      removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVis);
    });
    if (this.opts.pauseOffscreen !== false && typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver((entries) => {
        this.offscreen = !entries.some((e) => e.isIntersecting);
        this.root.dataset.offscreen = String(this.offscreen);
        if (!this.offscreen) this.last = performance.now();
      });
      io.observe(this.root);
      this.cleanups.push(() => io.disconnect());
    }
  }
}

let cssInjected = false;
function injectCss() {
  if (cssInjected || typeof document === 'undefined') return;
  cssInjected = true;
  const style = document.createElement('style');
  style.dataset.animatic = 'true';
  style.textContent = BUBBLE_CSS;
  document.head.appendChild(style);
}
