/** Smoke test: launch the server exactly as .mcp.json does and call a few tools. */
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
const client = new Client({ name: 'smoke', version: '0' });
await client.connect(new StdioClientTransport({ command: 'npx', args: ['tsx', 'apps/mcp-server/src/index.ts'], stderr: 'ignore' }));
const { tools } = await client.listTools();
console.log('tools:', tools.length);
const r = await client.callTool({ name: 'inspect_character', arguments: { characterId: 'albert' } });
const d = (r.structuredContent as any).data;
console.log('albert:', d.size, 'bones', d.skeleton.length, 'slots', d.slots.length, 'clips', d.clips.length);
const v = await client.callTool({ name: 'validate_animation', arguments: { characterId: 'albert', clip: 'PointDown' } });
console.log('PointDown passed:', (v.structuredContent as any).data.passed, 'ms', (v.structuredContent as any).meta.durationMs);
await client.close();
