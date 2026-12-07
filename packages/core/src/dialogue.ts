import type { Clip } from './schema.ts';

/** Mouth shapes (Preston-Blair style, same names Rhubarb uses conceptually). */
export const VISEMES = ['rest', 'AI', 'E', 'O', 'U', 'MBP', 'FV', 'L'] as const;
export type Viseme = (typeof VISEMES)[number];

export interface CharTiming {
  index: number;
  char: string;
  /** Seconds from start when the character appears. */
  t: number;
}

/**
 * Shared typing timeline. The typewriter and the approximate talk animation both use this,
 * which is what keeps the mouth in sync with the visible text.
 */
export function textTiming(text: string, charsPerSecond = 28): { chars: CharTiming[]; duration: number } {
  const chars: CharTiming[] = [];
  let t = 0;
  const step = 1 / charsPerSecond;
  [...text].forEach((char, index) => {
    chars.push({ index, char, t });
    if (/[.!?]/.test(char)) t += step * 9;
    else if (/[,;:]/.test(char)) t += step * 5;
    else t += step;
  });
  return { chars, duration: t };
}

/** Heuristic letter → viseme mapping. This is NOT phoneme recognition. */
export function charViseme(text: string, i: number): Viseme {
  const c = text[i]?.toLowerCase() ?? ' ';
  const next = text[i + 1]?.toLowerCase() ?? '';
  if (!/[a-z]/.test(c)) return 'rest';
  if (c === 't' && next === 'h') return 'L';
  if ('mbp'.includes(c)) return 'MBP';
  if ('fv'.includes(c)) return 'FV';
  if ('ltdn'.includes(c)) return 'L';
  if ('ai'.includes(c)) return 'AI';
  if ('ey'.includes(c)) return 'E';
  if (c === 'o') return 'O';
  if ('uwq'.includes(c)) return 'U';
  if ('rsczjgkx h'.includes(c)) return 'E';
  return 'AI';
}

/**
 * Text-driven APPROXIMATE talking clip. Mouth shapes follow letters at the typing speed.
 * meta.lipSync = "approximate-text" so tools/UI never present this as audio lip-sync.
 */
export function generateTalkClip(
  text: string,
  opts: { charsPerSecond?: number; mouthSlot?: string; restAttachment?: string; name?: string } = {},
): Clip {
  const cps = opts.charsPerSecond ?? 28;
  const slot = opts.mouthSlot ?? 'mouth';
  const { chars, duration } = textTiming(text, cps);
  const keys: { t: number; attachment: string | null }[] = [];
  // Mouth can't change faster than ~12 shapes/s and look natural; merge rapid changes.
  const minHold = 1 / 12;
  let lastT = -1;
  let last: string | null = null;
  for (const ch of chars) {
    const v = charViseme(text, ch.index);
    const shape = v === 'rest' ? (opts.restAttachment ?? 'rest') : v;
    if (shape === last) continue;
    if (ch.t - lastT < minHold && v !== 'rest') continue;
    keys.push({ t: round(ch.t), attachment: shape });
    last = shape;
    lastT = ch.t;
  }
  keys.push({ t: round(duration), attachment: opts.restAttachment ?? 'rest' });
  return {
    name: opts.name ?? 'Talk',
    duration: round(duration),
    loop: false,
    additive: false,
    bones: {},
    slots: { [slot]: { attachment: keys } },
    events: [],
    meta: { generator: 'text-talk', lipSync: 'approximate-text', text, charsPerSecond: cps },
  };
}

/**
 * Convert Rhubarb Lip Sync JSON (`rhubarb -f json`) into a clip. Rhubarb shapes A–H, X map onto
 * our viseme names. This is real audio-driven lip-sync when the user has Rhubarb installed.
 */
export function rhubarbToClip(
  rhubarb: { mouthCues: { start: number; end: number; value: string }[] },
  opts: { mouthSlot?: string; name?: string } = {},
): Clip {
  const map: Record<string, Viseme> = { A: 'MBP', B: 'E', C: 'E', D: 'AI', E: 'O', F: 'U', G: 'FV', H: 'L', X: 'rest' };
  const cues = rhubarb.mouthCues;
  const keys = cues.map((c) => ({ t: round(c.start), attachment: map[c.value] ?? 'rest' }));
  const duration = cues.length ? cues[cues.length - 1]!.end : 0;
  return {
    name: opts.name ?? 'LipSync',
    duration: round(duration),
    loop: false,
    additive: false,
    bones: {},
    slots: { [opts.mouthSlot ?? 'mouth']: { attachment: keys } },
    events: [],
    meta: { generator: 'rhubarb', lipSync: 'audio' },
  };
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
