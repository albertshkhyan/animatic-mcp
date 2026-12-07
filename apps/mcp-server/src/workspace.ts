import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export function workspaceRoot(): string {
  return path.resolve(process.env.ANIMATIC_WORKSPACE ?? path.join(REPO_ROOT, 'workspace'));
}

const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
export function assertId(id: string, what = 'id'): string {
  if (!ID.test(id)) throw new Error(`Invalid ${what} "${id}": use letters, digits, "_" or "-" (max 64)`);
  return id;
}

export function characterDir(id: string): string {
  return path.join(workspaceRoot(), 'characters', assertId(id, 'characterId'));
}

/** Resolve a user-supplied path. Relative paths resolve against the repo root. */
export function userPath(p: string): string {
  return path.resolve(REPO_ROOT, p);
}

export async function readJson<T = unknown>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, 'utf8')) as T;
}

export async function writeJson(file: string, data: unknown): Promise<string> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, 2) + '\n');
  return file;
}

/**
 * Save a JSON document and keep every previous version:
 *   <dir>/<name>.json            ← current
 *   <dir>/versions/<name>/v0001.json, v0002.json, ...
 * Nothing is ever overwritten without a copy.
 */
export async function saveVersioned(dir: string, name: string, data: unknown): Promise<{ current: string; version: number; versionFile: string }> {
  const vdir = path.join(dir, 'versions', name);
  await mkdir(vdir, { recursive: true });
  const existing = (await readdir(vdir)).filter((f) => /^v\d+\.json$/.test(f)).length;
  const version = existing + 1;
  const versionFile = path.join(vdir, `v${String(version).padStart(4, '0')}.json`);
  await writeJson(versionFile, data);
  const current = await writeJson(path.join(dir, `${name}.json`), data);
  return { current, version, versionFile };
}

export async function listVersions(dir: string, name: string): Promise<string[]> {
  const vdir = path.join(dir, 'versions', name);
  if (!existsSync(vdir)) return [];
  return (await readdir(vdir)).filter((f) => /^v\d+\.json$/.test(f)).sort().map((f) => path.join(vdir, f));
}

export async function copyInto(src: string, destDir: string, name?: string): Promise<string> {
  await mkdir(destDir, { recursive: true });
  const dest = path.join(destDir, name ?? path.basename(src));
  await copyFile(src, dest);
  return dest;
}

export function rel(p: string): string {
  return path.relative(REPO_ROOT, p) || '.';
}

export function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}
