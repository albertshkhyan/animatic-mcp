import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  type Bone,
  type Character,
  type Clip,
  type ClipInput,
  type StateMachineDef,
  type StateMachineInput,
  CharacterSchema,
  ClipSchema,
  StateMachineSchema,
  analyzeClipGeometry,
  buildSkeleton,
  crackToSVG,
  generateCrack,
  generateTalkClip,
  normalizeClip,
  presets,
  rhubarbToClip,
  validateCharacter,
  validateClip,
  validateStateMachine,
} from '@animatic/core';
import { imageSize } from './image-size.ts';
import { characterDir, copyInto, listVersions, readJson, rel, saveVersioned, userPath, writeJson } from './workspace.ts';

export interface OpResult<T = unknown> {
  data: T;
  artifacts: string[];
  warnings: string[];
}

// ------------------------------------------------------------------ character

export interface LayerInput {
  /** Slot id, e.g. "mouth". */
  slot: string;
  /** Attachment name inside the slot (default "default"). */
  attachment?: string;
  /** Path to the image (PNG/JPEG/WebP/SVG). */
  file: string;
  bone: string;
  z: number;
  /** Placement in character space; defaults to (0,0) — i.e. layers exported at full canvas size. */
  x?: number;
  y?: number;
  role?: string;
  isDefault?: boolean;
}

export interface ImportInput {
  characterId: string;
  name?: string;
  width?: number;
  height?: number;
  bones: Bone[];
  layers: LayerInput[];
  provenance?: Record<string, unknown>;
}

/**
 * Import manually prepared (or externally separated) layers + a skeleton into the workspace.
 * Layer files are copied, never modified. Canvas size defaults to the largest layer extent.
 */
export async function importCharacter(input: ImportInput): Promise<OpResult<{ characterId: string; slots: number; bones: number; issues: unknown[] }>> {
  const dir = characterDir(input.characterId);
  const layersDir = path.join(dir, 'layers');
  await mkdir(layersDir, { recursive: true });
  const warnings: string[] = [];
  const artifacts: string[] = [];
  const slots = new Map<string, Character['slots'][number]>();
  let maxW = 0;
  let maxH = 0;
  for (const l of input.layers) {
    const src = userPath(l.file);
    if (!existsSync(src)) throw new Error(`Layer file not found: ${l.file}`);
    const buf = await readFile(src);
    const size = imageSize(buf, l.file);
    const attachment = l.attachment ?? 'default';
    const destName = `${l.slot}${attachment === 'default' ? '' : '_' + attachment}${path.extname(src).toLowerCase()}`;
    artifacts.push(rel(await copyInto(src, layersDir, destName)));
    const x = l.x ?? 0;
    const y = l.y ?? 0;
    maxW = Math.max(maxW, x + size.width);
    maxH = Math.max(maxH, y + size.height);
    const slot = slots.get(l.slot) ?? { id: l.slot, bone: l.bone, z: l.z, attachments: {}, defaultAttachment: null, role: l.role };
    if (slot.bone !== l.bone) warnings.push(`slot "${l.slot}": attachment "${attachment}" names bone "${l.bone}" but slot is bound to "${slot.bone}" (kept the first)`);
    slot.attachments[attachment] = { src: `layers/${destName}`, x, y, width: size.width, height: size.height };
    if (l.isDefault || slot.defaultAttachment === null) slot.defaultAttachment = attachment;
    slots.set(l.slot, slot);
  }
  const character = CharacterSchema.parse({
    format: 'animatic.character/1',
    id: input.characterId,
    name: input.name ?? input.characterId,
    width: input.width ?? maxW,
    height: input.height ?? maxH,
    bones: input.bones,
    slots: [...slots.values()],
    provenance: { importedAt: new Date().toISOString(), layerSource: 'manual', ...input.provenance },
  });
  const issues = validateCharacter(character);
  if (issues.some((i) => i.severity === 'error')) {
    throw new Error(`Character is invalid:\n${issues.filter((i) => i.severity === 'error').map((i) => `- ${i.message}`).join('\n')}`);
  }
  warnings.push(...issues.filter((i) => i.severity === 'warning').map((i) => i.message));
  const saved = await saveVersioned(dir, 'character', character);
  artifacts.push(rel(saved.current));
  return { data: { characterId: character.id, slots: character.slots.length, bones: character.bones.length, issues }, artifacts, warnings };
}

export async function loadCharacter(id: string): Promise<Character> {
  const file = path.join(characterDir(id), 'character.json');
  if (!existsSync(file)) throw new Error(`Character "${id}" does not exist in the workspace (import it first)`);
  return CharacterSchema.parse(await readJson(file));
}

async function saveCharacter(c: Character): Promise<string[]> {
  const issues = validateCharacter(c);
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length) throw new Error(`Refusing to save invalid character:\n${errors.map((e) => `- ${e.message}`).join('\n')}`);
  const saved = await saveVersioned(characterDir(c.id), 'character', c);
  return [rel(saved.current), rel(saved.versionFile)];
}

export async function inspectCharacter(id: string) {
  const c = await loadCharacter(id);
  const skel = buildSkeleton(c);
  const clips = await listClips(id);
  const tree = (parent: string | null, depth: number): string[] =>
    skel.order.filter((b) => b.parent === parent).flatMap((b) => [`${'  '.repeat(depth)}${b.id} @ (${b.pivot.join(', ')})`, ...tree(b.id, depth + 1)]);
  return {
    data: {
      id: c.id,
      name: c.name,
      size: [c.width, c.height],
      skeleton: tree(null, 0),
      slots: [...c.slots].sort((a, b) => a.z - b.z).map((s) => ({ id: s.id, bone: s.bone, z: s.z, role: s.role, attachments: Object.keys(s.attachments), default: s.defaultAttachment })),
      clips,
      provenance: c.provenance,
      issues: validateCharacter(c),
    },
    artifacts: [rel(path.join(characterDir(id), 'character.json'))],
    warnings: [] as string[],
  };
}

export async function setBone(id: string, bone: Bone): Promise<OpResult<{ bone: string; created: boolean }>> {
  const c = await loadCharacter(id);
  const i = c.bones.findIndex((b) => b.id === bone.id);
  const created = i < 0;
  if (created) c.bones.push(bone);
  else c.bones[i] = { ...c.bones[i]!, ...bone };
  return { data: { bone: bone.id, created }, artifacts: await saveCharacter(c), warnings: [] };
}

export async function setBoneConstraints(id: string, boneId: string, limits: { minRotation?: number; maxRotation?: number; scaleRange?: [number, number] }) {
  const c = await loadCharacter(id);
  const b = c.bones.find((x) => x.id === boneId);
  if (!b) throw new Error(`Unknown bone "${boneId}"`);
  Object.assign(b, limits);
  return { data: { bone: b }, artifacts: await saveCharacter(c), warnings: [] as string[] };
}

export async function bindLayer(id: string, slotId: string, boneId: string, z?: number) {
  const c = await loadCharacter(id);
  const s = c.slots.find((x) => x.id === slotId);
  if (!s) throw new Error(`Unknown slot "${slotId}"`);
  if (!c.bones.some((b) => b.id === boneId)) throw new Error(`Unknown bone "${boneId}"`);
  s.bone = boneId;
  if (z !== undefined) s.z = z;
  return { data: { slot: slotId, bone: boneId, z: s.z }, artifacts: await saveCharacter(c), warnings: [] as string[] };
}

// ------------------------------------------------------------------ animation

function clipsDir(id: string) {
  return path.join(characterDir(id), 'clips');
}

export async function listClips(id: string): Promise<string[]> {
  const dir = clipsDir(id);
  if (!existsSync(dir)) return [];
  return (await readdir(dir)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

export async function loadClip(id: string, name: string): Promise<Clip> {
  const file = path.join(clipsDir(id), `${name}.json`);
  if (!existsSync(file)) throw new Error(`Clip "${name}" not found for character "${id}"`);
  return ClipSchema.parse(await readJson(file));
}

export async function loadAllClips(id: string): Promise<Record<string, Clip>> {
  const out: Record<string, Clip> = {};
  for (const n of await listClips(id)) out[n] = await loadClip(id, n);
  return out;
}

/** Validate + save a clip (new version). Errors block saving; warnings are returned. */
export async function saveClip(id: string, input: ClipInput): Promise<OpResult<{ clip: string; version: number; issues: unknown[]; geometry: unknown }>> {
  const c = await loadCharacter(id);
  if (!/^[A-Za-z0-9_-]+$/.test(input.name)) throw new Error(`Invalid clip name "${input.name}"`);
  const clip = normalizeClip(ClipSchema.parse(input));
  const issues = validateClip(c, clip);
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length) throw new Error(`Clip "${clip.name}" is invalid:\n${errors.map((e) => `- ${e.message}`).join('\n')}`);
  const geometry = clip.duration > 0 ? analyzeClipGeometry(c, clip) : null;
  const saved = await saveVersioned(clipsDir(id), clip.name, clip);
  const warnings = [...issues, ...(geometry?.issues ?? [])].filter((i) => i.severity !== 'info').map((i) => `${clip.name}: ${i.message}`);
  return { data: { clip: clip.name, version: saved.version, issues, geometry }, artifacts: [rel(saved.current), rel(saved.versionFile)], warnings };
}

export const PRESETS = [
  'Idle', 'Breathing', 'Blink', 'WaveHello', 'PointDown', 'PointLeft', 'PointRight', 'PointHold', 'PointAt', 'PointWobble',
  'Excited', 'PeekOut', 'Hide', 'LookLeft', 'LookRight', 'Thinking', 'Surprised', 'Talk', 'Expression',
] as const;
export type PresetName = (typeof PRESETS)[number];

export interface PresetParams {
  duration?: number;
  side?: 'r' | 'l';
  waves?: number;
  amplitude?: number;
  anticipation?: boolean;
  intensity?: number;
  jumps?: number;
  target?: [number, number];
  text?: string;
  charsPerSecond?: number;
  expression?: string;
  name?: string;
}

/** Turn a preset + validated parameters into a clip. This is how natural-language requests land. */
export function buildPreset(c: Character, preset: PresetName, p: PresetParams = {}): Clip {
  const named = (clip: Clip) => (p.name ? { ...clip, name: p.name } : clip);
  switch (preset) {
    case 'Idle': return named(presets.idle(c, p));
    case 'Breathing': return named(presets.breathing(c, p));
    case 'Blink': return named(presets.blink(c, p));
    case 'WaveHello': return named(presets.wave(c, p));
    case 'PointDown': return presets.point(c, { direction: 'down', side: p.side, duration: p.duration, name: p.name ?? 'PointDown' });
    case 'PointLeft': return presets.point(c, { direction: 'left', side: p.side, duration: p.duration, name: p.name ?? 'PointLeft' });
    case 'PointRight': return presets.point(c, { direction: 'right', side: p.side, duration: p.duration, name: p.name ?? 'PointRight' });
    case 'PointHold': return presets.point(c, { direction: 'down', mode: 'hold', side: p.side, duration: p.duration, name: p.name ?? 'PointHold' });
    case 'PointAt':
      if (!p.target) throw new Error('PointAt needs params.target [x, y] in character space');
      return presets.pointAt(c, p.target, { side: p.side, duration: p.duration, name: p.name });
    case 'PointWobble': return named(presets.gestureWobble(c, p));
    case 'Excited': return named(presets.excited(c, p));
    case 'PeekOut': return named(presets.peekOut(c, p));
    case 'Hide': return named(presets.hide(c, p));
    case 'LookLeft': return named(presets.look(c, { direction: 'left', duration: p.duration }));
    case 'LookRight': return named(presets.look(c, { direction: 'right', duration: p.duration }));
    case 'Thinking': return named(presets.thinking(c, p));
    case 'Surprised': return named(presets.surprised(c, p));
    case 'Talk':
      if (!p.text) throw new Error('Talk needs params.text');
      return generateTalkClip(p.text, { charsPerSecond: p.charsPerSecond, name: p.name ?? 'Talk' });
    case 'Expression': {
      const e = (p.expression ?? 'neutral') as presets.Expression;
      if (!presets.EXPRESSIONS.includes(e)) throw new Error(`Unknown expression "${e}". Known: ${presets.EXPRESSIONS.join(', ')}`);
      return named(presets.expression(c, e));
    }
  }
}

export async function generateClip(id: string, preset: PresetName, params: PresetParams = {}) {
  const c = await loadCharacter(id);
  const missing = presets.HUMANOID_BUST.requiredBones.filter((b) => !c.bones.some((x) => x.id === b));
  if (missing.length && !['Talk', 'Expression', 'Blink'].includes(preset))
    throw new Error(`Preset "${preset}" needs the humanoid-bust bone convention; missing bones: ${missing.join(', ')}`);
  return saveClip(id, buildPreset(c, preset, params));
}

export async function addKeyframe(id: string, clipName: string, k: { bone?: string; channel?: 'rotation' | 'x' | 'y' | 'scaleX' | 'scaleY'; slot?: string; t: number; v?: number; attachment?: string | null; ease?: string }) {
  const clip = await loadClip(id, clipName);
  if (k.bone) {
    if (!k.channel || k.v === undefined) throw new Error('bone keyframes need channel and v');
    const tr = (clip.bones[k.bone] ??= {});
    const keys = (tr[k.channel] ??= []).filter((x) => Math.abs(x.t - k.t) > 1e-6);
    keys.push({ t: k.t, v: k.v, ...(k.ease ? { ease: k.ease as never } : {}) });
    tr[k.channel] = keys;
  } else if (k.slot) {
    const tr = (clip.slots[k.slot] ??= {});
    const keys = (tr.attachment ??= []).filter((x) => Math.abs(x.t - k.t) > 1e-6);
    keys.push({ t: k.t, attachment: k.attachment ?? null });
    tr.attachment = keys;
  } else throw new Error('Provide bone+channel+v or slot+attachment');
  if (k.t > clip.duration) clip.duration = k.t;
  return saveClip(id, clip);
}

export async function lipSyncFromRhubarb(id: string, rhubarbJsonPath: string, name = 'LipSync') {
  const data = await readJson<{ mouthCues: { start: number; end: number; value: string }[] }>(userPath(rhubarbJsonPath));
  return saveClip(id, rhubarbToClip(data, { name }));
}

export async function validateAnimation(id: string, clipName: string, frame?: { minX: number; minY: number; maxX: number; maxY: number }) {
  const c = await loadCharacter(id);
  const clip = await loadClip(id, clipName);
  const issues = validateClip(c, clip);
  const geometry = clip.duration > 0 ? analyzeClipGeometry(c, clip, { frame }) : null;
  const report = {
    clip: clipName,
    checkedAt: new Date().toISOString(),
    method: 'deterministic geometry checks (no learned/aesthetic scoring)',
    structural: issues,
    geometry,
    passed: ![...issues, ...(geometry?.issues ?? [])].some((i) => i.severity === 'error'),
    warningsCount: [...issues, ...(geometry?.issues ?? [])].filter((i) => i.severity === 'warning').length,
    humanReview: 'Geometry checks cannot judge appeal, timing feel or likeness; review the contact sheet.',
  };
  const file = await writeJson(path.join(characterDir(id), 'qa', `${clipName}.json`), report);
  return { data: report, artifacts: [rel(file)], warnings: [...issues, ...(geometry?.issues ?? [])].filter((i) => i.severity === 'warning').map((i) => i.message) };
}

export async function compareVersions(id: string, clipName: string, a?: number, b?: number) {
  const c = await loadCharacter(id);
  const files = await listVersions(clipsDir(id), clipName);
  if (files.length < 1) throw new Error(`No versions for clip "${clipName}"`);
  const pick = (n: number | undefined, fallback: number) => files[(n ?? fallback) - 1] ?? files[files.length - 1]!;
  const fa = pick(a, Math.max(1, files.length - 1));
  const fb = pick(b, files.length);
  const ca = ClipSchema.parse(await readJson(fa));
  const cb = ClipSchema.parse(await readJson(fb));
  const ga = analyzeClipGeometry(c, ca);
  const gb = analyzeClipGeometry(c, cb);
  const delta = (k: 'maxPivotSpeed' | 'maxAngularSpeed' | 'maxJointDrift') => +(gb[k].value - ga[k].value).toFixed(3);
  return {
    data: {
      a: rel(fa),
      b: rel(fb),
      durations: [ca.duration, cb.duration],
      issues: [ga.issues.length, gb.issues.length],
      delta: { maxPivotSpeed: delta('maxPivotSpeed'), maxAngularSpeed: delta('maxAngularSpeed'), maxJointDrift: delta('maxJointDrift') },
      a_metrics: ga,
      b_metrics: gb,
    },
    artifacts: [rel(fa), rel(fb)],
    warnings: [] as string[],
  };
}

// ------------------------------------------------------------------ state machine & dialogue

function smDir(id: string) {
  return path.join(characterDir(id), 'state-machines');
}

export async function saveStateMachine(id: string, input: StateMachineInput) {
  const def = StateMachineSchema.parse(input);
  const clips = await listClips(id);
  const { errors, warnings } = validateStateMachine(def, clips);
  if (errors.length) throw new Error(`State machine "${def.id}" is invalid:\n${errors.map((e) => `- ${e}`).join('\n')}`);
  const saved = await saveVersioned(smDir(id), def.id, def);
  return { data: { stateMachine: def.id, states: Object.keys(def.states), version: saved.version }, artifacts: [rel(saved.current), rel(saved.versionFile)], warnings };
}

export async function loadStateMachine(id: string, smId: string): Promise<StateMachineDef> {
  const file = path.join(smDir(id), `${smId}.json`);
  if (!existsSync(file)) throw new Error(`State machine "${smId}" not found for "${id}"`);
  return StateMachineSchema.parse(await readJson(file));
}

export async function editStateMachine(id: string, smId: string, edit: (def: StateMachineDef) => void) {
  const def = await loadStateMachine(id, smId);
  edit(def);
  return saveStateMachine(id, def);
}

// ------------------------------------------------------------------ effects

export async function createScreenCrack(id: string, o: { seed: number; center: [number, number]; holeRadius: number; crackRadius: number; rays?: number; aspect?: number; width: number; height: number; name?: string }) {
  const g = generateCrack(o);
  const dir = path.join(characterDir(id), 'effects');
  await mkdir(dir, { recursive: true });
  const name = o.name ?? `crack-${o.seed}`;
  const svgFile = path.join(dir, `${name}.svg`);
  await writeFile(svgFile, crackToSVG(g, o.width, o.height, { showHole: true }));
  const jsonFile = await writeJson(path.join(dir, `${name}.json`), { params: o, geometry: g });
  return {
    data: { name, rays: g.rays.length, branches: g.branches.length, rings: g.rings.length, shards: g.shards.length, holeVertices: g.hole.length },
    artifacts: [rel(svgFile), rel(jsonFile)],
    warnings: [] as string[],
  };
}

// ------------------------------------------------------------------ export

/**
 * Export a self-contained web bundle: character.json (clips inlined), state-machine.json, layers/.
 * Everything is re-validated before anything is written.
 */
export async function exportWeb(id: string, smId: string, outDir: string) {
  const c = await loadCharacter(id);
  const clips = await loadAllClips(id);
  const sm = await loadStateMachine(id, smId);
  const issues = validateCharacter(c).filter((i) => i.severity === 'error');
  for (const clip of Object.values(clips)) issues.push(...validateClip(c, clip).filter((i) => i.severity === 'error'));
  const smCheck = validateStateMachine(sm, Object.keys(clips));
  if (issues.length || smCheck.errors.length) throw new Error(`Export blocked by validation errors:\n${[...issues.map((i) => i.message), ...smCheck.errors].join('\n')}`);
  const out = userPath(outDir);
  await rm(path.join(out, 'layers'), { recursive: true, force: true });
  await mkdir(path.join(out, 'layers'), { recursive: true });
  const artifacts: string[] = [];
  const srcDir = characterDir(id);
  const files = new Set<string>();
  for (const s of c.slots) for (const a of Object.values(s.attachments)) files.add(a.src);
  for (const f of files) artifacts.push(rel(await copyInto(path.join(srcDir, f), path.join(out, path.dirname(f)))));
  const exported: Character = { ...c, clips };
  artifacts.push(rel(await writeJson(path.join(out, 'character.json'), exported)));
  artifacts.push(rel(await writeJson(path.join(out, 'state-machine.json'), sm)));
  const bytes = (await Promise.all(artifacts.map(async (a) => (await readFile(userPath(a))).length))).reduce((x, y) => x + y, 0);
  return {
    data: { outDir: rel(out), files: artifacts.length, totalBytes: bytes, clips: Object.keys(clips).length, states: Object.keys(sm.states).length },
    artifacts,
    warnings: smCheck.warnings,
  };
}

export async function exportReactComponent(id: string, smId: string, outDir: string, publicPath: string, componentName = 'Mascot') {
  const web = await exportWeb(id, smId, path.join(outDir, 'assets', id));
  const tsx = `import { AnimatedCharacter, type MascotEvent } from '@animatic/react';

/** Generated by animatic-mcp for character "${id}". Copy assets/${id} into your public folder. */
export function ${componentName}(props: { onEvent?: (e: MascotEvent) => void; className?: string }) {
  return (
    <AnimatedCharacter
      character="${publicPath}/character.json"
      stateMachine="${publicPath}/state-machine.json"
      onEvent={props.onEvent}
      className={props.className}
    />
  );
}
`;
  const file = path.join(userPath(outDir), `${componentName}.tsx`);
  await writeFile(file, tsx);
  return { data: { ...web.data, component: rel(file) }, artifacts: [...web.artifacts, rel(file)], warnings: web.warnings };
}

// ------------------------------------------------------------------ skeleton from landmarks

export type Landmarks = Partial<Record<
  'waist' | 'neck_base' | 'chin' | 'head_top' | 'eye_left' | 'eye_right' | 'brow_left' | 'brow_right' |
  'shoulder_left' | 'elbow_left' | 'wrist_left' | 'hand_tip_left' | 'shoulder_right' | 'elbow_right' | 'wrist_right' | 'hand_tip_right' | 'bottom',
  [number, number]
>>;

/**
 * Build a humanoid-bust skeleton from landmark points (character space). Landmarks can come from
 * a human (manual correction) or a detector; missing optional landmarks just omit those bones.
 * "left"/"right" are the CHARACTER's sides (character's right arm = viewer's left).
 */
export function skeletonFromLandmarks(l: Landmarks): { bones: Bone[]; warnings: string[] } {
  const need = ['waist', 'neck_base', 'chin', 'shoulder_left', 'elbow_left', 'wrist_left', 'shoulder_right', 'elbow_right', 'wrist_right'] as const;
  const missing = need.filter((k) => !l[k]);
  if (missing.length) throw new Error(`Missing required landmarks: ${missing.join(', ')}`);
  const warnings: string[] = [];
  const L = l as Required<Pick<Landmarks, (typeof need)[number]>> & Landmarks;
  const bottom = l.bottom ?? [L.waist[0], L.waist[1] + 20];
  const bones: Bone[] = [
    { id: 'root', parent: null, pivot: bottom },
    { id: 'torso', parent: 'root', pivot: L.waist },
    { id: 'neck', parent: 'torso', pivot: L.neck_base },
    { id: 'head', parent: 'neck', pivot: L.chin, ...(l.head_top ? { tip: l.head_top } : {}), minRotation: -18, maxRotation: 18 },
  ];
  if (l.head_top) bones.push({ id: 'hair', parent: 'head', pivot: [l.head_top[0], l.head_top[1] + 16] });
  for (const [side, s] of [['left', 'l'], ['right', 'r']] as const) {
    const eye = l[`eye_${side}`];
    if (eye) bones.push({ id: `eye_${s}`, parent: 'head', pivot: eye, scaleRange: [0, 1.3] }, { id: `pupil_${s}`, parent: `eye_${s}`, pivot: eye });
    else warnings.push(`no eye_${side}: blink/eye tracking disabled for that eye`);
    const brow = l[`brow_${side}`];
    if (brow) bones.push({ id: `brow_${s}`, parent: 'head', pivot: brow });
    bones.push(
      { id: `upper_arm_${s}`, parent: 'torso', pivot: L[`shoulder_${side}`] },
      { id: `forearm_${s}`, parent: `upper_arm_${s}`, pivot: L[`elbow_${side}`] },
      { id: `hand_${s}`, parent: `forearm_${s}`, pivot: L[`wrist_${side}`], ...(l[`hand_tip_${side}`] ? { tip: l[`hand_tip_${side}`] } : {}) },
    );
  }
  const sl = L.shoulder_left;
  const sr = L.shoulder_right;
  if (sl[0] < sr[0]) warnings.push('shoulder_left is left of shoulder_right on screen — "left" means the CHARACTER\'s left (viewer\'s right). Check the landmarks.');
  return { bones, warnings };
}

export async function generateSkeleton(id: string, landmarks: Landmarks) {
  const c = await loadCharacter(id);
  const { bones, warnings } = skeletonFromLandmarks(landmarks);
  const ids = new Set(bones.map((b) => b.id));
  const unbound = c.slots.filter((s) => !ids.has(s.bone));
  if (unbound.length) throw new Error(`New skeleton would orphan slots: ${unbound.map((s) => `${s.id}→${s.bone}`).join(', ')}. Rebind them first or include those bones.`);
  c.bones = bones;
  return { data: { bones: bones.map((b) => b.id) }, artifacts: await saveCharacter(c), warnings };
}

/** Manual landmark correction: move bone pivots (and tips) without changing the hierarchy. */
export async function setLandmarks(id: string, pivots: Record<string, { pivot?: [number, number]; tip?: [number, number] }>) {
  const c = await loadCharacter(id);
  const changed: string[] = [];
  for (const [boneId, v] of Object.entries(pivots)) {
    const b = c.bones.find((x) => x.id === boneId);
    if (!b) throw new Error(`Unknown bone "${boneId}"`);
    if (v.pivot) b.pivot = v.pivot;
    if (v.tip) b.tip = v.tip;
    changed.push(boneId);
  }
  return {
    data: { changed },
    artifacts: await saveCharacter(c),
    warnings: ['Existing clips were generated for the old pivots; regenerate preset clips (generate_animation) so arm angles stay correct.'],
  };
}
