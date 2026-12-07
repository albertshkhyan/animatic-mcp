import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALBERT_BONES, ALBERT_SLOTS, albertLayers } from '../../../examples/albert/albert-art.ts';
import { TOOL_NAMES } from '../src/tools.ts';
import { REPO_ROOT } from '../src/workspace.ts';

let client: Client;
let ws: string;
let layerDir: string;

type Env = { ok: boolean; data: any; artifacts: string[]; warnings: string[]; meta: { tool: string; durationMs: number } };

async function call(name: string, args: Record<string, unknown>): Promise<Env & { isError?: boolean }> {
  const r = await client.callTool({ name, arguments: args });
  return { ...(r.structuredContent as Env), isError: r.isError as boolean | undefined };
}

beforeAll(async () => {
  ws = await mkdtemp(path.join(os.tmpdir(), 'animatic-ws-'));
  layerDir = path.join(ws, 'input-layers');
  await mkdir(layerDir, { recursive: true });
  const art = albertLayers();
  for (const atts of Object.values(art)) for (const f of Object.values(atts)) await writeFile(path.join(layerDir, f.file), f.svg);
  client = new Client({ name: 'animatic-test', version: '0.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: path.join(REPO_ROOT, 'node_modules/.bin/tsx'),
      args: [path.join(REPO_ROOT, 'apps/mcp-server/src/index.ts')],
      env: { ...process.env, ANIMATIC_WORKSPACE: ws } as Record<string, string>,
      stderr: 'ignore',
    }),
  );
}, 60_000);

afterAll(async () => {
  await client?.close();
});

describe('MCP server (stdio, real client)', () => {
  it('lists every tool with input and output schemas', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([...TOOL_NAMES].sort());
    for (const t of tools) {
      expect(t.description?.length, t.name).toBeGreaterThan(20);
      expect(t.inputSchema.type).toBe('object');
      expect(t.outputSchema?.type, t.name).toBe('object');
    }
  });

  it('imports real layer files and validates the rig', async () => {
    const layers = ALBERT_SLOTS.flatMap((s) =>
      Object.entries(albertLayers()[s.id]!).map(([attachment, f]) => ({ slot: s.id, attachment, file: path.join(layerDir, f.file), bone: s.bone, z: s.z, isDefault: attachment === s.default })),
    );
    const r = await call('import_character_layers', { characterId: 'albert', name: 'Albert', bones: ALBERT_BONES, layers });
    expect(r.ok, JSON.stringify(r.data)).toBe(true);
    expect(r.data.slots).toBe(ALBERT_SLOTS.length);
    expect(existsSync(path.join(ws, 'characters/albert/layers/mouth_smile.svg'))).toBe(true);
    const v = await call('validate_rig', { characterId: 'albert' });
    expect(v.data.valid).toBe(true);
  });

  it('generates, versions and validates animation from parameters', async () => {
    const a = await call('generate_animation', { characterId: 'albert', preset: 'WaveHello', params: { waves: 3 } });
    expect(a.ok).toBe(true);
    expect(a.data.version).toBe(1);
    const b = await call('generate_animation', { characterId: 'albert', preset: 'WaveHello', params: { waves: 2, duration: 2.4 } });
    expect(b.data.version).toBe(2);
    const cmp = await call('compare_animation_versions', { characterId: 'albert', clip: 'WaveHello' });
    expect(cmp.ok).toBe(true);
    expect(cmp.data.durations).toEqual([2.1, 2.4]);
    const q = await call('validate_animation', { characterId: 'albert', clip: 'WaveHello' });
    expect(q.data.passed).toBe(true);
    expect(q.data.method).toMatch(/deterministic/);
    expect(existsSync(path.join(ws, 'characters/albert/qa/WaveHello.json'))).toBe(true);
  });

  it('rejects invalid clips with a structured error instead of saving them', async () => {
    const r = await call('create_animation_clip', { characterId: 'albert', clip: { name: 'Broken', duration: 1, bones: { not_a_bone: { rotation: [{ t: 0, v: 10 }] } } } });
    expect(r.isError).toBe(true);
    expect(r.ok).toBe(false);
    expect(r.data.error).toMatch(/unknown bone/);
    expect(existsSync(path.join(ws, 'characters/albert/clips/Broken.json'))).toBe(false);
  });

  it('labels text-driven talking as approximate', async () => {
    const r = await call('generate_animation', { characterId: 'albert', preset: 'Talk', params: { text: 'Hey! My name is Albert.' } });
    expect(r.ok).toBe(true);
    const clip = JSON.parse(await readFile(path.join(ws, 'characters/albert/clips/Talk.json'), 'utf8'));
    expect(clip.meta.lipSync).toBe('approximate-text');
  });

  it('runs the full orchestration and exports a web bundle', async () => {
    const r = await call('create_interactive_character', { characterName: 'Albert', characterId: 'albert', existing: true, render: false, export: { target: 'react', outDir: path.join(ws, 'out'), publicPath: '/assets/albert' } });
    expect(r.ok, JSON.stringify(r.data)).toBe(true);
    expect(r.data.status).toBe('complete');
    const exported = JSON.parse(await readFile(path.join(ws, 'out/assets/albert/character.json'), 'utf8'));
    expect(Object.keys(exported.clips)).toEqual(expect.arrayContaining(['Idle', 'WaveHello', 'PointDown', 'PeekOut', 'Excited', 'Blink', 'Expr_happy']));
    expect(existsSync(path.join(ws, 'out/Mascot.tsx'))).toBe(true);
    expect(existsSync(path.join(ws, 'out/assets/albert/layers/hand_r_point.svg'))).toBe(true);
  });

  it('returns partial results for a flattened reference image (no fake layer separation)', async () => {
    const png = path.join(ws, 'ref.png');
    // 1×1 transparent PNG
    await writeFile(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
    const r = await call('create_interactive_character', { characterName: 'Someone', referenceImage: png });
    expect(r.ok).toBe(true);
    expect(r.data.status).toBe('partial');
    expect(r.data.steps[0].status).toBe('failed');
    expect(r.data.steps[0].detail).toMatch(/not implemented/);
  });

  it('creates a deterministic screen crack', async () => {
    const args = { characterId: 'albert', seed: 3, center: [300, 300], holeRadius: 100, crackRadius: 260, width: 600, height: 600 };
    const a = await call('create_screen_crack', args);
    const svgA = await readFile(path.join(ws, 'characters/albert/effects/crack-3.svg'), 'utf8');
    await call('create_screen_crack', args);
    const svgB = await readFile(path.join(ws, 'characters/albert/effects/crack-3.svg'), 'utf8');
    expect(a.ok).toBe(true);
    expect(svgA).toBe(svgB);
  });

  it('renders a contact sheet PNG with headless Chromium', async () => {
    const r = await call('render_contact_sheet', { characterId: 'albert', clip: 'PointDown', frames: 4, cellWidth: 160 });
    expect(r.ok, JSON.stringify(r.data)).toBe(true);
    const png = await readFile(path.join(REPO_ROOT, r.data.file));
    expect(png.readUInt32BE(0)).toBe(0x89504e47);
    expect(png.readUInt32BE(16)).toBe(640); // 4 columns × 160 px
  }, 60_000);
});
