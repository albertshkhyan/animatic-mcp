#!/usr/bin/env -S npx tsx
/**
 * animatic-mcp — stdio MCP server.
 *   npx tsx apps/mcp-server/src/index.ts
 * Logs go to stderr; stdout is reserved for the MCP protocol.
 */
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { closeRenderer } from './render.ts';
import { createServer } from './tools.ts';
import { workspaceRoot } from './workspace.ts';

serveStdio(() => createServer());
console.error(`[animatic-mcp] ready (workspace: ${workspaceRoot()})`);
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    await closeRenderer();
    process.exit(0);
  });
}
