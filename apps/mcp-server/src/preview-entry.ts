/**
 * Browser-side entry for headless preview rendering (bundled by esbuild, loaded by Playwright).
 * Uses the SAME renderer as the production web runtime, so previews match what ships.
 */
import { type Character, type Clip, CharacterSchema, Mixer } from '@animatic/core';
import { CharacterRenderer, el } from '@animatic/web-runtime';

interface SheetCfg {
  characterUrl: string;
  clips: Record<string, Clip>;
  clip: string;
  times: number[];
  columns: number;
  cellWidth: number;
  base?: string;
  expression?: string;
  showSkeleton?: boolean;
  labels?: boolean;
  background?: string;
}

async function loadCharacter(url: string): Promise<Character> {
  return CharacterSchema.parse(await (await fetch(url)).json());
}

function poseAt(clips: Record<string, Clip>, clip: string, t: number, base?: string, expression?: string) {
  const m = new Mixer(clips);
  if (base && clips[base]) {
    m.play(0, base, { mix: 0 });
    m.seek(0, t);
  }
  if (expression && clips[expression]) m.play(2, expression, { mix: 0 });
  if (clips[clip]) {
    m.play(1, clip, { mix: 0, hold: true });
    m.seek(1, t);
  }
  return m.pose();
}

declare global {
  interface Window {
    renderSheet: (cfg: SheetCfg) => Promise<{ width: number; height: number }>;
    setupFrames: (cfg: Omit<SheetCfg, 'times' | 'columns' | 'labels'>) => Promise<{ width: number; height: number }>;
    renderFrame: (t: number) => void;
  }
}

window.renderSheet = async (cfg) => {
  const c = await loadCharacter(cfg.characterUrl);
  const s = cfg.cellWidth / c.width;
  const ch = c.height * s + (cfg.labels === false ? 0 : 22);
  const rows = Math.ceil(cfg.times.length / cfg.columns);
  const W = cfg.columns * cfg.cellWidth;
  const H = rows * ch;
  const svg = el('svg', { id: 'stage', width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  svg.appendChild(el('rect', { width: W, height: H, fill: cfg.background ?? '#f4f5f8' }));
  const renderers: CharacterRenderer[] = [];
  cfg.times.forEach((t, i) => {
    const col = i % cfg.columns;
    const row = Math.floor(i / cfg.columns);
    const g = el('g', { transform: `translate(${col * cfg.cellWidth} ${row * ch})` });
    g.appendChild(el('rect', { x: 0.5, y: 0.5, width: cfg.cellWidth - 1, height: ch - 1, fill: 'none', stroke: '#d5d8e0' }));
    // Clip each cell so poses that leave the frame (e.g. PeekOut) don't bleed into neighbours.
    const clip = el('clipPath', { id: `cell-${i}` });
    clip.appendChild(el('rect', { width: cfg.cellWidth, height: ch }));
    g.appendChild(clip);
    const clipped = el('g', { 'clip-path': `url(#cell-${i})` });
    g.appendChild(clipped);
    const inner = el('g', { transform: `scale(${s})` });
    const r = new CharacterRenderer(c, new URL('.', new URL(cfg.characterUrl, location.href)).href);
    r.showSkeleton(Boolean(cfg.showSkeleton));
    r.apply(poseAt(cfg.clips, cfg.clip, t, cfg.base, cfg.expression));
    inner.appendChild(r.root);
    clipped.appendChild(inner);
    if (cfg.labels !== false) {
      const label = el('text', { x: 8, y: ch - 7, 'font-family': 'ui-monospace,monospace', 'font-size': 13, fill: '#3b4252' });
      label.textContent = `${cfg.clip} t=${t.toFixed(2)}s`;
      g.appendChild(label);
    }
    svg.appendChild(g);
    renderers.push(r);
  });
  document.body.replaceChildren(svg);
  await Promise.all(renderers.map((r) => r.ready()));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { width: W, height: H };
};

let frameState: { r: CharacterRenderer; cfg: Parameters<Window['setupFrames']>[0] } | null = null;

window.setupFrames = async (cfg) => {
  const c = await loadCharacter(cfg.characterUrl);
  const s = cfg.cellWidth / c.width;
  const W = Math.round(cfg.cellWidth);
  const H = Math.round(c.height * s);
  const svg = el('svg', { id: 'stage', width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  if (cfg.background) svg.appendChild(el('rect', { width: W, height: H, fill: cfg.background }));
  const inner = el('g', { transform: `scale(${s})` });
  const r = new CharacterRenderer(c, new URL('.', new URL(cfg.characterUrl, location.href)).href);
  r.showSkeleton(Boolean(cfg.showSkeleton));
  inner.appendChild(r.root);
  svg.appendChild(inner);
  document.body.replaceChildren(svg);
  await r.ready();
  frameState = { r, cfg };
  return { width: W, height: H };
};

window.renderFrame = (t) => {
  if (!frameState) throw new Error('setupFrames first');
  const { r, cfg } = frameState;
  r.apply(poseAt(cfg.clips, cfg.clip, t, cfg.base, cfg.expression));
};
