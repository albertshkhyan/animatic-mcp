import type { StateDef, StateMachineDef, Transition } from './schema.ts';

/** Events that represent something finishing; they may leave non-interruptible states. */
const COMPLETION_EVENTS = new Set(['ON_ANIMATION_END', 'ON_DIALOGUE_END', 'ON_EFFECT_END', 'ON_TIMEOUT']);

export interface SMEvent {
  type: string;
  /** For ON_LINK. */
  link?: string;
  /**
   * Entry token of the state that produced a completion event. Completion events from a state
   * that has already been left are ignored, which prevents stale timers/animations from
   * triggering duplicate transitions.
   */
  token?: number;
}

export interface TransitionRecord {
  from: string;
  to: string;
  event: string;
  at: number;
}

export type EnterListener = (state: string, def: StateDef, token: number) => void;

/**
 * Deterministic, serializable state machine. It owns no timers: the host calls `update(dt)`.
 */
export class StateMachine {
  state: string;
  token = 0;
  timeInState = 0;
  clock = 0;
  context: Record<string, boolean | number | string>;
  history: TransitionRecord[] = [];
  private listeners: EnterListener[] = [];
  private processing = false;
  private queue: SMEvent[] = [];

  constructor(public def: StateMachineDef) {
    if (!def.states[def.initial]) throw new Error(`Initial state "${def.initial}" does not exist`);
    this.state = def.initial;
    this.context = { ...def.context };
  }

  onEnter(fn: EnterListener): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  /** Enter the initial state (fires listeners) — call once after wiring listeners. */
  start(): void {
    this.enter(this.def.initial);
    this.send({ type: 'ON_INIT' });
  }

  get current(): StateDef {
    return this.def.states[this.state]!;
  }

  send(event: SMEvent): boolean {
    if (this.processing) {
      this.queue.push(event);
      return false;
    }
    this.processing = true;
    let moved = false;
    try {
      moved = this.handle(event);
      while (this.queue.length) this.handle(this.queue.shift()!);
    } finally {
      this.processing = false;
    }
    return moved;
  }

  update(dt: number): void {
    this.clock += dt * 1000;
    this.timeInState += dt * 1000;
    const due = this.candidates().find(
      (t) => t.event === 'ON_TIMEOUT' && t.after !== undefined && this.timeInState >= t.after && this.guardOk(t),
    );
    if (due) this.send({ type: 'ON_TIMEOUT', token: this.token });
  }

  setContext(key: string, value: boolean | number | string): void {
    this.context[key] = value;
  }

  private candidates(): Transition[] {
    return [...this.current.transitions, ...this.def.global];
  }

  private guardOk(t: Transition): boolean {
    if (!t.guard) return true;
    const neg = t.guard.startsWith('!');
    const v = Boolean(this.context[neg ? t.guard.slice(1) : t.guard]);
    return neg ? !v : v;
  }

  private handle(event: SMEvent): boolean {
    const isCompletion = COMPLETION_EVENTS.has(event.type);
    if (isCompletion && event.token !== undefined && event.token !== this.token) return false;
    if (!isCompletion && this.current.interruptible === false) return false;
    const match = this.candidates().find(
      (t) =>
        t.event === event.type &&
        this.guardOk(t) &&
        (t.event !== 'ON_TIMEOUT' || (t.after !== undefined && this.timeInState >= t.after)) &&
        (t.event !== 'ON_LINK' || !t.link || t.link === event.link),
    );
    if (!match) return false;
    if (!this.def.states[match.target]) throw new Error(`Transition targets missing state "${match.target}"`);
    this.history.push({ from: this.state, to: match.target, event: event.type, at: this.clock });
    this.enter(match.target);
    return true;
  }

  private enter(name: string): void {
    this.state = name;
    this.token++;
    this.timeInState = 0;
    const def = this.def.states[name]!;
    for (const l of this.listeners) l(name, def, this.token);
  }
}

/** Structural validation beyond the zod schema: dangling targets, unreachable states, dead ends. */
export function validateStateMachine(
  def: StateMachineDef,
  knownClips: string[] = [],
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const names = Object.keys(def.states);
  if (!def.states[def.initial]) errors.push(`initial state "${def.initial}" is not defined`);
  const lineIds = new Set(def.dialogue.map((d) => d.id));
  const all = [...def.global];
  for (const [name, s] of Object.entries(def.states)) {
    for (const t of s.transitions) {
      all.push(t);
      if (!def.states[t.target]) errors.push(`${name}: transition on ${t.event} targets missing state "${t.target}"`);
      if (t.event === 'ON_TIMEOUT' && t.after === undefined) errors.push(`${name}: ON_TIMEOUT needs "after" (ms)`);
      if (t.event === 'ON_ANIMATION_END' && !s.clip) warnings.push(`${name}: waits for ON_ANIMATION_END but plays no clip`);
      if (t.event === 'ON_DIALOGUE_END' && !s.dialogue) warnings.push(`${name}: waits for ON_DIALOGUE_END but shows no dialogue`);
      if (t.event === 'ON_EFFECT_END' && !s.effect) warnings.push(`${name}: waits for ON_EFFECT_END but runs no effect`);
    }
    if (s.clip && knownClips.length && !knownClips.includes(s.clip)) errors.push(`${name}: unknown clip "${s.clip}"`);
    if (s.dialogue && s.dialogue !== 'clear' && !lineIds.has(s.dialogue)) errors.push(`${name}: unknown dialogue line "${s.dialogue}"`);
    if (s.transitions.length === 0 && def.global.length === 0) warnings.push(`${name}: dead end (no outgoing transitions)`);
    if (s.interruptible === false && !s.transitions.some((t) => COMPLETION_EVENTS.has(t.event)))
      errors.push(`${name}: non-interruptible state has no completion transition and can never be left`);
  }
  // Reachability
  const reach = new Set<string>([def.initial]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of [...reach]) {
      for (const t of [...(def.states[n]?.transitions ?? []), ...def.global]) {
        if (!reach.has(t.target)) {
          reach.add(t.target);
          grew = true;
        }
      }
    }
  }
  for (const n of names) if (!reach.has(n)) warnings.push(`state "${n}" is unreachable from "${def.initial}"`);
  return { errors, warnings };
}
