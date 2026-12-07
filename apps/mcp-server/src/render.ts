import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import type { Browser } from 'playwright';
import { loadAllClips, loadCharacter } from './ops.ts';
import { REPO_ROOT, characterDir, rel, stamp, workspaceRoot } from './workspace.ts';

const run = promisify(execFile);

let bundle: string | null = null;
let server: http.Server | null = null;
let baseUrl = '';
let browser: Browser | null = null;

async function runtimeBundle(): Promise<string> {
  if (bundle) return bundle;
  const out = await build({
    entryPoints: [path.join(REPO_ROOT, 'apps/mcp-server/src/preview-entry.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    logLevel: 'silent',
  });
  bundle = out.outputFiles[0]!.text;
  return bundle;
}

const MIME: Record<string, string> = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json' };

/** Local-only static server for the workspace (127.0.0.1, random port). */
async function ensureServer(): Promise<string> {
  if (server) return baseUrl;
  const root = workspaceRoot();
  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/__runtime.js') {
        res.writeHead(200, { 'content-type': 'text/javascript' });
        res.end(await runtimeBundle());
        return;
      }
      if (url.pathname === '/__page.html') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<!doctype html><html><head><style>html,body{margin:0;background:transparent}</style></head><body></body><script src="/__runtime.js"></script></html>');
        return;
      }
      const file = path.join(root, decodeURIComponent(url.pathname));
      if (!file.startsWith(root + path.sep) || !existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream' });
      res.end(await readFile(file));
    } catch (e) {
      res.writeHead(500).end(String(e));
    }
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  server.unref();
  return baseUrl;
}

async function getBrowser(): Promise<Browser> {
  if (browser) return browser;
  let chromium: typeof import('playwright').chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    throw new Error('Rendering needs Playwright: run `npm install` and `npx playwright install chromium`.');
  }
  try {
    browser = await chromium.launch();
  } catch (e) {
    throw new Error(`Could not launch Chromium (${(e as Error).message.split('\n')[0]}). Run \`npx playwright install chromium\`.`);
  }
  return browser;
}

export async function closeRenderer() {
  await browser?.close();
  browser = null;
  server?.close();
  server = null;
}

async function page() {
  const url = await ensureServer();
  const b = await getBrowser();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  await p.goto(`${url}/__page.html`);
  return p;
}

function charUrl(id: string) {
  return `/characters/${id}/character.json`;
}

export interface SheetOptions {
  characterId: string;
  clip: string;
  frames?: number;
  times?: number[];
  columns?: number;
  cellWidth?: number;
  base?: string;
  expression?: string;
  showSkeleton?: boolean;
  outFile?: string;
}

/** Render sampled frames of a clip into one PNG contact sheet. */
export async function renderContactSheet(o: SheetOptions) {
  const clips = await loadAllClips(o.characterId);
  const clip = o.clip === '__bind__' ? { duration: 0, loop: false } : clips[o.clip];
  if (!clip) throw new Error(`Unknown clip "${o.clip}"`);
  const n = o.frames ?? 8;
  const times = o.times ?? Array.from({ length: n }, (_, i) => (clip.duration * i) / Math.max(1, n - (clip.loop ? 0 : 1)));
  const p = await page();
  try {
    const size = await p.evaluate((cfg) => window.renderSheet(cfg), {
      characterUrl: charUrl(o.characterId),
      clips,
      clip: o.clip,
      times,
      columns: o.columns ?? Math.min(4, times.length),
      cellWidth: o.cellWidth ?? 220,
      base: o.base,
      expression: o.expression,
      showSkeleton: o.showSkeleton,
    });
    const out = o.outFile ?? path.join(characterDir(o.characterId), 'renders', `${o.clip}-sheet-${stamp()}.png`);
    await mkdir(path.dirname(out), { recursive: true });
    await p.setViewportSize({ width: Math.ceil(size.width), height: Math.ceil(size.height) });
    await p.locator('#stage').screenshot({ path: out });
    return { data: { file: rel(out), times: times.map((t) => +t.toFixed(3)), size }, artifacts: [rel(out)], warnings: [] as string[] };
  } finally {
    await p.close();
  }
}

export async function renderPose(o: { characterId: string; clip?: string; time?: number; expression?: string; showSkeleton?: boolean; width?: number; outFile?: string }) {
  return renderContactSheet({
    characterId: o.characterId,
    clip: o.clip ?? '__bind__',
    times: [o.time ?? 0],
    columns: 1,
    cellWidth: o.width ?? 400,
    expression: o.expression,
    showSkeleton: o.showSkeleton,
    outFile: o.outFile ?? path.join(characterDir(o.characterId), 'renders', `${o.clip ?? 'bind'}-pose-${stamp()}.png`),
  });
}

/** Render a PNG frame sequence (transparent background unless `background` is given). */
export async function renderFrames(o: { characterId: string; clip: string; fps?: number; width?: number; base?: string; expression?: string; background?: string; outDir?: string; duration?: number }) {
  const clips = await loadAllClips(o.characterId);
  const clip = clips[o.clip];
  if (!clip) throw new Error(`Unknown clip "${o.clip}"`);
  const fps = o.fps ?? 30;
  const dur = o.duration ?? (clip.duration || 1);
  const count = Math.max(1, Math.round(dur * fps));
  const outDir = o.outDir ?? path.join(characterDir(o.characterId), 'renders', `${o.clip}-frames-${stamp()}`);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const p = await page();
  const t0 = performance.now();
  try {
    const size = await p.evaluate((cfg) => window.setupFrames(cfg), {
      characterUrl: charUrl(o.characterId),
      clips,
      clip: o.clip,
      cellWidth: o.width ?? 400,
      base: o.base,
      expression: o.expression,
      background: o.background,
    });
    await p.setViewportSize({ width: size.width, height: size.height });
    const stage = p.locator('#stage');
    for (let i = 0; i < count; i++) {
      await p.evaluate((t) => window.renderFrame(t), i / fps);
      await stage.screenshot({ path: path.join(outDir, `frame_${String(i).padStart(4, '0')}.png`), omitBackground: !o.background });
    }
    return {
      data: { dir: rel(outDir), frames: count, fps, size, renderSeconds: +((performance.now() - t0) / 1000).toFixed(2) },
      artifacts: [rel(outDir)],
      warnings: [] as string[],
    };
  } finally {
    await p.close();
  }
}

export async function hasFfmpeg(): Promise<boolean> {
  try {
    await run('ffmpeg', ['-version']);
    return true;
  } catch {
    return false;
  }
}

/** Encode a clip to gif / mp4 / webm with FFmpeg (must be installed; never bundled). */
export async function exportVideo(o: { characterId: string; clip: string; format: 'gif' | 'mp4' | 'webm'; fps?: number; width?: number; base?: string; expression?: string; loops?: number; outFile?: string }) {
  if (!(await hasFfmpeg())) throw new Error('FFmpeg not found on PATH. Install it (e.g. `brew install ffmpeg`) to export video/GIF.');
  const fps = o.fps ?? (o.format === 'gif' ? 20 : 30);
  const clips = await loadAllClips(o.characterId);
  const clip = clips[o.clip];
  if (!clip) throw new Error(`Unknown clip "${o.clip}"`);
  const duration = (clip.duration || 1) * (clip.loop ? (o.loops ?? 1) : 1);
  const bg = o.format === 'mp4' ? '#ffffff' : undefined;
  const frames = await renderFrames({ characterId: o.characterId, clip: o.clip, fps, width: o.width ?? 360, base: o.base, expression: o.expression, background: bg, duration });
  const dir = path.join(REPO_ROOT, frames.data.dir);
  const out = o.outFile ?? path.join(characterDir(o.characterId), 'renders', `${o.clip}-${stamp()}.${o.format}`);
  const input = ['-y', '-framerate', String(fps), '-i', path.join(dir, 'frame_%04d.png')];
  const args =
    o.format === 'gif'
      ? [...input, '-vf', 'split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse=alpha_threshold=128', '-loop', '0', out]
      : o.format === 'mp4'
        ? [...input, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-movflags', '+faststart', out]
        : [...input, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '32', out];
  try {
    await run('ffmpeg', args, { maxBuffer: 1 << 24 });
  } catch (e) {
    throw new Error(`FFmpeg failed: ${(e as { stderr?: string }).stderr?.split('\n').slice(-4).join(' ') ?? e}`);
  }
  const { size } = await import('node:fs/promises').then((f) => f.stat(out));
  return { data: { file: rel(out), format: o.format, fps, frames: frames.data.frames, bytes: size }, artifacts: [rel(out), frames.data.dir], warnings: [] as string[] };
}
