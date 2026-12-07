import { type DialogueLine, textTiming } from '@animatic/core';

export interface BubbleCallbacks {
  onLink: (id: string) => void;
  onDismiss?: () => void;
}

/**
 * Speech bubble with typewriter reveal. The full text is laid out up-front (unrevealed part is
 * `visibility: hidden`) so the bubble never resizes while typing. Links are real <button>s.
 */
export class DialogueBubble {
  readonly root: HTMLDivElement;
  private body: HTMLDivElement;
  private segments: { shown: HTMLElement; hidden: HTMLElement; text: string; start: number; link?: HTMLButtonElement }[] = [];
  private times: number[] = [];
  private t = 0;
  private hold = 0;
  line: DialogueLine | null = null;
  typingDone = false;
  ended = false;
  typingDuration = 0;

  constructor(
    private cb: BubbleCallbacks,
    public charsPerSecond = 28,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'animatic-bubble';
    this.root.setAttribute('role', 'status');
    this.root.setAttribute('aria-live', 'polite');
    this.root.dataset.visible = 'false';
    this.body = document.createElement('div');
    this.body.className = 'animatic-bubble__text';
    this.root.appendChild(this.body);
    if (cb.onDismiss) {
      const close = document.createElement('button');
      close.className = 'animatic-bubble__close';
      close.type = 'button';
      close.setAttribute('aria-label', 'Dismiss');
      close.textContent = '×';
      close.addEventListener('click', (e) => {
        e.stopPropagation();
        cb.onDismiss?.();
      });
      this.root.appendChild(close);
    }
  }

  show(line: DialogueLine, opts: { instant?: boolean; locale?: string } = {}) {
    const text = (opts.locale && line.i18n?.[opts.locale]) || line.text;
    this.line = line;
    this.t = 0;
    this.hold = 0;
    this.ended = false;
    this.typingDone = false;
    this.body.replaceChildren();
    this.segments = [];
    const { chars, duration } = textTiming(text, this.charsPerSecond);
    this.times = chars.map((c) => c.t);
    this.typingDuration = duration;
    // Split text into plain / link segments.
    const ranges: { start: number; end: number; id?: string }[] = [];
    for (const l of line.links ?? []) {
      const i = text.indexOf(l.text);
      if (i >= 0) ranges.push({ start: i, end: i + l.text.length, id: l.id });
    }
    ranges.sort((a, b) => a.start - b.start);
    let pos = 0;
    const pieces: { text: string; start: number; id?: string }[] = [];
    for (const r of ranges) {
      if (r.start > pos) pieces.push({ text: text.slice(pos, r.start), start: pos });
      pieces.push({ text: text.slice(r.start, r.end), start: r.start, id: r.id });
      pos = r.end;
    }
    if (pos < text.length) pieces.push({ text: text.slice(pos), start: pos });
    for (const p of pieces) {
      const shown = document.createElement('span');
      const hidden = document.createElement('span');
      hidden.className = 'animatic-bubble__hidden';
      hidden.setAttribute('aria-hidden', 'true');
      if (p.id) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'animatic-link';
        btn.dataset.link = p.id;
        btn.append(shown, hidden);
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.cb.onLink(p.id!);
        });
        this.body.appendChild(btn);
        this.segments.push({ shown, hidden, text: p.text, start: p.start, link: btn });
      } else {
        this.body.append(shown, hidden);
        this.segments.push({ shown, hidden, text: p.text, start: p.start });
      }
    }
    this.root.setAttribute('aria-label', text);
    this.root.dataset.visible = 'true';
    this.root.dataset.line = line.id;
    this.reveal(opts.instant ? text.length : 0);
    if (opts.instant) {
      this.t = duration;
      this.typingDone = true;
    }
  }

  hide() {
    this.line = null;
    this.root.dataset.visible = 'false';
    delete this.root.dataset.line;
  }

  /** Returns "end" once the line is finished (typed + hold), unless it waits for interaction. */
  update(dt: number): 'end' | null {
    if (!this.line || this.ended) return null;
    if (!this.typingDone) {
      this.t += dt;
      let n = 0;
      while (n < this.times.length && this.times[n]! <= this.t) n++;
      this.reveal(n);
      if (this.t >= this.typingDuration) this.typingDone = true;
      return null;
    }
    if (this.line.waitForInteraction) return null;
    this.hold += dt * 1000;
    if (this.hold >= (this.line.duration ?? 1200)) {
      this.ended = true;
      return 'end';
    }
    return null;
  }

  /** Screen rect of a link button (for IK pointing). */
  linkRect(id?: string): DOMRect | null {
    const s = this.segments.find((x) => x.link && (!id || x.link.dataset.link === id));
    return s?.link ? s.link.getBoundingClientRect() : null;
  }

  private reveal(n: number) {
    for (const s of this.segments) {
      const k = Math.max(0, Math.min(s.text.length, n - s.start));
      s.shown.textContent = s.text.slice(0, k);
      s.hidden.textContent = s.text.slice(k);
      if (s.link) s.link.dataset.revealed = k > 0 ? 'true' : 'false';
    }
  }
}

export const BUBBLE_CSS = `
.animatic-bubble{position:absolute;box-sizing:border-box;padding:.75em 2em .8em 1em;background:#fff;color:#1d2230;border-radius:1.1em;
  font:600 clamp(13px,1.05em,18px)/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 10px 30px rgba(20,25,45,.22),0 0 0 2px #1d2230;
  transform-origin:90% 100%;transition:opacity .22s ease,transform .28s cubic-bezier(.2,1.4,.4,1);pointer-events:auto}
.animatic-bubble[data-visible=false]{opacity:0;transform:scale(.85) translateY(6px);pointer-events:none}
.animatic-bubble[data-visible=true]{opacity:1;transform:none}
.animatic-bubble::after{content:"";position:absolute;right:-12px;bottom:22%;border:9px solid transparent;border-left:14px solid #1d2230}
.animatic-bubble::before{content:"";position:absolute;right:-8px;bottom:calc(22% + 2px);border:7px solid transparent;border-left:11px solid #fff;z-index:1}
.animatic-bubble__hidden{visibility:hidden}
.animatic-bubble__close{position:absolute;top:.25em;right:.35em;border:0;background:none;font-size:1.1em;line-height:1;color:#7a8194;cursor:pointer;padding:.2em .35em}
.animatic-link{all:unset;cursor:pointer;color:#5b3cf5;border-radius:.2em}
.animatic-link>span:first-child{background:linear-gradient(transparent 60%,#ffe36e 60%)}
.animatic-link[data-revealed=true]{animation:animatic-pulse 1.6s ease-in-out infinite 0.6s}
.animatic-link:focus-visible{outline:2px solid #5b3cf5;outline-offset:2px}
@keyframes animatic-pulse{0%,100%{background-size:100% 100%}50%{filter:brightness(1.08)}}
@media (prefers-reduced-motion: reduce){.animatic-bubble{transition:opacity .15s linear}.animatic-link{animation:none!important}}
`;
