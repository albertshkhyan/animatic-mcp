import { copyFile } from 'node:fs/promises';
import { exportVideo, renderContactSheet, closeRenderer } from '../apps/mcp-server/src/render.ts';
const t0 = performance.now();
const gif = await exportVideo({ characterId: 'albert', clip: 'WaveHello', format: 'gif', fps: 20, width: 300, base: 'Idle', expression: 'Expr_happy' });
console.log('gif', gif.data, ((performance.now() - t0) / 1000).toFixed(1) + 's');
await copyFile(gif.data.file, 'docs/media/albert-wave.gif');
for (const clip of ['WaveHello', 'PointDown', 'Excited', 'PeekOut']) {
  const r = await renderContactSheet({ characterId: 'albert', clip, frames: 8, cellWidth: 180, expression: clip === 'Excited' ? 'Expr_excited' : 'Expr_happy', outFile: `docs/media/sheet-${clip}.png` });
  console.log(clip, r.data.times.join(','));
}
await closeRenderer();
