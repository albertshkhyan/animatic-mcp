/**
 * Reproducible build of the Albert showcase through the same operations the MCP tools call.
 *   npm run build:albert
 * 1. Writes the hand-authored vector layers to examples/albert/source/layers/
 * 2. Runs create_interactive_character (import → clips → state machine → QA → previews → export)
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInteractiveCharacter } from '../../apps/mcp-server/src/orchestrate.ts';
import { closeRenderer, renderPose } from '../../apps/mcp-server/src/render.ts';
import { REPO_ROOT } from '../../apps/mcp-server/src/workspace.ts';
import { ALBERT_BONES, ALBERT_SLOTS, H, W, albertLayers } from './albert-art.ts';

const layerDir = path.join(REPO_ROOT, 'examples/albert/source/layers');
await mkdir(layerDir, { recursive: true });
const art = albertLayers();
const layers = [];
for (const slot of ALBERT_SLOTS) {
  const atts = art[slot.id];
  if (!atts) throw new Error(`no art for slot ${slot.id}`);
  for (const [attachment, f] of Object.entries(atts)) {
    await writeFile(path.join(layerDir, f.file), f.svg);
    layers.push({ slot: slot.id, attachment, file: path.join('examples/albert/source/layers', f.file), bone: slot.bone, z: slot.z, role: slot.role, isDefault: attachment === slot.default });
  }
}
console.log(`wrote ${layers.length} layer files`);

const result = await createInteractiveCharacter({
  characterName: 'Albert',
  characterId: 'albert',
  layers: {
    width: W,
    height: H,
    bones: ALBERT_BONES.map((b) => ({ ...b, pivot: [...b.pivot] as [number, number], ...('tip' in b ? { tip: [...b.tip] as [number, number] } : {}) })) as never,
    layers,
    provenance: { layerSource: 'manual-vector', note: 'Hand-authored SVG stand-in drawn from the written mascot description; replace with separated layers of the real reference art.' },
  },
  animations: ['PeekOut', 'WaveHello', 'PointDown', 'Idle', 'Blink', 'Excited', 'LookLeft', 'LookRight', 'Thinking', 'Surprised', 'PointHold'],
  effects: ['ScreenCrack', 'ScreenBreak', 'Debris', 'Dust'],
  dialogue: ['Hey! My name is Albert.', 'Curious? Click here!', 'Awesome! Let me show you my projects.'],
  export: { target: 'web', outDir: 'examples/albert-showcase/public/assets/albert' },
  render: process.argv.includes('--no-render') ? false : true,
});
if (!process.argv.includes('--no-render')) {
  const r = await renderPose({ characterId: 'albert', clip: 'Idle', time: 0, showSkeleton: true, expression: 'Expr_happy', outFile: path.join(REPO_ROOT, 'docs/media/albert-rig.png') });
  result.artifacts.push(...r.artifacts);
}
await closeRenderer();
console.log(JSON.stringify({ status: result.data.status, steps: result.data.steps, qa: result.data.qa, warnings: result.warnings }, null, 2));
