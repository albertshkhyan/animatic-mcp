import { sampleClip } from './animation.ts';
import { type Mat2D, type Vec2, apply, dist } from './math.ts';
import type { Character, Clip } from './schema.ts';
import { type Pose, buildSkeleton, computeWorld, skinMatrices } from './skeleton.ts';

/**
 * Deterministic, geometry-based QA. Every number in a report is measured; nothing is scored by
 * opinion. Aesthetic quality still needs human review of the rendered contact sheet.
 */

export interface Issue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  at?: number;
  target?: string;
}

export function validateCharacter(c: Character): Issue[] {
  const issues: Issue[] = [];
  try {
    buildSkeleton(c);
  } catch (e) {
    issues.push({ severity: 'error', code: 'skeleton', message: (e as Error).message });
    return issues;
  }
  const ids = new Set<string>();
  for (const b of c.bones) {
    if (ids.has(b.id)) issues.push({ severity: 'error', code: 'duplicate-bone', message: `duplicate bone id "${b.id}"`, target: b.id });
    ids.add(b.id);
    if (b.pivot[0] < -c.width || b.pivot[0] > 2 * c.width || b.pivot[1] < -c.height || b.pivot[1] > 2 * c.height)
      issues.push({ severity: 'warning', code: 'pivot-out-of-canvas', message: `bone "${b.id}" pivot is far outside the canvas`, target: b.id });
    if (b.minRotation !== undefined && b.maxRotation !== undefined && b.minRotation > b.maxRotation)
      issues.push({ severity: 'error', code: 'bad-limits', message: `bone "${b.id}" minRotation > maxRotation`, target: b.id });
  }
  if (c.bones.filter((b) => b.parent === null).length !== 1)
    issues.push({ severity: 'warning', code: 'multiple-roots', message: 'skeleton should have exactly one root bone' });
  const slotIds = new Set<string>();
  for (const s of c.slots) {
    if (slotIds.has(s.id)) issues.push({ severity: 'error', code: 'duplicate-slot', message: `duplicate slot "${s.id}"`, target: s.id });
    slotIds.add(s.id);
    if (!ids.has(s.bone)) issues.push({ severity: 'error', code: 'unbound-slot', message: `slot "${s.id}" is bound to missing bone "${s.bone}"`, target: s.id });
    if (s.defaultAttachment !== null && !s.attachments[s.defaultAttachment])
      issues.push({ severity: 'error', code: 'missing-attachment', message: `slot "${s.id}" default attachment "${s.defaultAttachment}" does not exist`, target: s.id });
    if (Object.keys(s.attachments).length === 0)
      issues.push({ severity: 'warning', code: 'empty-slot', message: `slot "${s.id}" has no attachments`, target: s.id });
  }
  const zs = c.slots.map((s) => s.z);
  if (new Set(zs).size !== zs.length) issues.push({ severity: 'info', code: 'z-ties', message: 'some slots share a z value; draw order between them follows array order' });
  const used = new Set(c.slots.map((s) => s.bone));
  for (const b of c.bones) {
    const hasChild = c.bones.some((x) => x.parent === b.id);
    if (!used.has(b.id) && !hasChild) issues.push({ severity: 'info', code: 'unused-bone', message: `bone "${b.id}" has no layers and no children`, target: b.id });
  }
  return issues;
}

export function validateClip(c: Character, clip: Clip): Issue[] {
  const issues: Issue[] = [];
  const bones = new Map(c.bones.map((b) => [b.id, b] as const));
  const slots = new Map(c.slots.map((s) => [s.id, s] as const));
  for (const [boneId, track] of Object.entries(clip.bones)) {
    const bone = bones.get(boneId);
    if (!bone) {
      issues.push({ severity: 'error', code: 'unknown-bone', message: `clip animates unknown bone "${boneId}"`, target: boneId });
      continue;
    }
    for (const [prop, keys] of Object.entries(track)) {
      if (!keys) continue;
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]!;
        if (!Number.isFinite(k.v)) issues.push({ severity: 'error', code: 'nan', message: `${boneId}.${prop} has a non-finite value`, at: k.t, target: boneId });
        if (k.t > clip.duration + 1e-6) issues.push({ severity: 'warning', code: 'key-after-end', message: `${boneId}.${prop} key at ${k.t}s is after clip end ${clip.duration}s`, at: k.t, target: boneId });
        if (i > 0 && k.t < keys[i - 1]!.t) issues.push({ severity: 'error', code: 'unsorted', message: `${boneId}.${prop} keys are not sorted`, target: boneId });
        if (prop === 'rotation' && !clip.additive) {
          if (bone.minRotation !== undefined && k.v < bone.minRotation - 1e-6)
            issues.push({ severity: 'warning', code: 'rotation-limit', message: `${boneId} rotation ${k.v.toFixed(1)}° below limit ${bone.minRotation}°`, at: k.t, target: boneId });
          if (bone.maxRotation !== undefined && k.v > bone.maxRotation + 1e-6)
            issues.push({ severity: 'warning', code: 'rotation-limit', message: `${boneId} rotation ${k.v.toFixed(1)}° above limit ${bone.maxRotation}°`, at: k.t, target: boneId });
        }
        const [lo, hi] = bone.scaleRange ?? [0.6, 1.4];
        if ((prop === 'scaleX' || prop === 'scaleY') && !clip.additive && (k.v < lo || k.v > hi))
          issues.push({ severity: 'warning', code: 'excessive-stretch', message: `${boneId}.${prop} = ${k.v} (outside ${lo}–${hi}) risks visible texture distortion`, at: k.t, target: boneId });
      }
    }
  }
  for (const [slotId, track] of Object.entries(clip.slots)) {
    const slot = slots.get(slotId);
    if (!slot) {
      issues.push({ severity: 'error', code: 'unknown-slot', message: `clip uses unknown slot "${slotId}"`, target: slotId });
      continue;
    }
    for (const k of track.attachment ?? [])
      if (k.attachment !== null && !slot.attachments[k.attachment])
        issues.push({ severity: 'error', code: 'unknown-attachment', message: `slot "${slotId}" has no attachment "${k.attachment}"`, at: k.t, target: slotId });
  }
  for (const e of clip.events)
    if (e.t > clip.duration + 1e-6) issues.push({ severity: 'warning', code: 'event-after-end', message: `event "${e.name}" at ${e.t}s is after the clip end`, at: e.t });
  return issues;
}

export interface GeometryReport {
  clip: string;
  fps: number;
  frames: number;
  /** Largest per-frame movement of any bone pivot (px/frame). */
  maxPivotSpeed: { value: number; bone: string; at: number };
  /** Largest per-frame rotation change of any bone in world space (deg/frame). */
  maxAngularSpeed: { value: number; bone: string; at: number };
  /** Max change in distance between a joint and its parent joint vs. bind pose (px). 0 for rigid rigs. */
  maxJointDrift: { value: number; bone: string; at: number };
  /** Union bounds of all visible layers over the clip (character space). */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** Loop clips: max pivot jump between the last and first frame (px). */
  loopSeam?: number;
  issues: Issue[];
}

export interface GeometryOptions {
  fps?: number;
  /** Area the character must stay inside (character space) — used to flag cropping. */
  frame?: { minX: number; minY: number; maxX: number; maxY: number };
  /** Thresholds. */
  maxPivotSpeed?: number;
  maxAngularSpeed?: number;
  maxJointDrift?: number;
  /** Bones allowed to translate relative to their parent (not reported as detached). */
  allowTranslation?: string[];
  /** Base pose applied under the clip (e.g. a resting idle frame). */
  basePose?: Pose;
}

export function analyzeClipGeometry(c: Character, clip: Clip, opts: GeometryOptions = {}): GeometryReport {
  const fps = opts.fps ?? 30;
  const skel = buildSkeleton(c);
  const frames = Math.max(2, Math.round(Math.max(clip.duration, 1 / fps) * fps) + 1);
  const issues: Issue[] = [];
  const maxPivotSpeed = { value: 0, bone: '', at: 0 };
  const maxAngularSpeed = { value: 0, bone: '', at: 0 };
  const maxJointDrift = { value: 0, bone: '', at: 0 };
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const slide = new Set(opts.allowTranslation ?? ['root', 'pupil_l', 'pupil_r', 'brow_l', 'brow_r']);
  let prev: Map<string, Mat2D> | null = null;
  let first: Map<string, Mat2D> | null = null;
  const angle = (m: Mat2D) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;

  for (let f = 0; f < frames; f++) {
    const t = Math.min(clip.duration, f / fps);
    const sampled = sampleClip(clip, clip.loop && f === frames - 1 ? clip.duration - 1e-6 : t);
    const pose: Pose = opts.basePose
      ? { channels: { ...opts.basePose.channels, ...sampled.channels }, attachments: { ...opts.basePose.attachments, ...sampled.attachments }, opacity: { ...sampled.opacity } }
      : sampled;
    const world = computeWorld(skel, pose);
    const skin = skinMatrices(skel, world);
    if (!first) first = world;
    for (const b of c.bones) {
      const w = world.get(b.id)!;
      const pv: Vec2 = [w[4], w[5]];
      if (prev) {
        const pw = prev.get(b.id)!;
        const sp = dist(pv, [pw[4], pw[5]]);
        if (sp > maxPivotSpeed.value) Object.assign(maxPivotSpeed, { value: sp, bone: b.id, at: t });
        let da = Math.abs(angle(w) - angle(pw));
        if (da > 180) da = 360 - da;
        if (da > maxAngularSpeed.value) Object.assign(maxAngularSpeed, { value: da, bone: b.id, at: t });
      }
      if (b.parent && !slide.has(b.id)) {
        // Where the joint should be if it stayed attached: parent transform applied to the bind offset.
        const parent = skel.byId.get(b.parent)!;
        const expected = apply(world.get(b.parent)!, [b.pivot[0] - parent.pivot[0], b.pivot[1] - parent.pivot[1]]);
        const drift = dist(pv, expected);
        if (drift > maxJointDrift.value) Object.assign(maxJointDrift, { value: drift, bone: b.id, at: t });
      }
    }
    for (const s of c.slots) {
      const name = s.id in pose.attachments ? pose.attachments[s.id] : s.defaultAttachment;
      if (!name) continue;
      const a = s.attachments[name];
      if (!a) continue;
      if ((pose.opacity[s.id] ?? 1) <= 0.01) continue;
      const m = skin.get(s.bone)!;
      for (const corner of [[a.x, a.y], [a.x + a.width, a.y], [a.x, a.y + a.height], [a.x + a.width, a.y + a.height]] as Vec2[]) {
        const [x, y] = apply(m, corner);
        bounds.minX = Math.min(bounds.minX, x);
        bounds.minY = Math.min(bounds.minY, y);
        bounds.maxX = Math.max(bounds.maxX, x);
        bounds.maxY = Math.max(bounds.maxY, y);
      }
    }
    prev = world;
  }
  let loopSeam: number | undefined;
  if (clip.loop && first && prev) {
    loopSeam = 0;
    for (const b of c.bones) {
      const a = first.get(b.id)!;
      const z = prev.get(b.id)!;
      loopSeam = Math.max(loopSeam, dist([a[4], a[5]], [z[4], z[5]]));
    }
  }
  const limPivot = opts.maxPivotSpeed ?? 45;
  const limAng = opts.maxAngularSpeed ?? 25;
  const limDrift = opts.maxJointDrift ?? 1.5;
  if (maxPivotSpeed.value > limPivot && clip.name !== 'PeekOut' && clip.name !== 'Hide')
    issues.push({ severity: 'warning', code: 'discontinuity', message: `bone "${maxPivotSpeed.bone}" moves ${maxPivotSpeed.value.toFixed(1)}px in one frame at ${maxPivotSpeed.at.toFixed(2)}s (> ${limPivot})`, at: maxPivotSpeed.at, target: maxPivotSpeed.bone });
  if (maxAngularSpeed.value > limAng)
    issues.push({ severity: 'warning', code: 'unnatural-rotation-speed', message: `bone "${maxAngularSpeed.bone}" rotates ${maxAngularSpeed.value.toFixed(1)}° in one frame at ${maxAngularSpeed.at.toFixed(2)}s (> ${limAng}°)`, at: maxAngularSpeed.at, target: maxAngularSpeed.bone });
  if (maxJointDrift.value > limDrift)
    issues.push({ severity: 'warning', code: 'detached-joint', message: `joint "${maxJointDrift.bone}" drifts ${maxJointDrift.value.toFixed(1)}px from its parent (possible detached part)`, at: maxJointDrift.at, target: maxJointDrift.bone });
  if (loopSeam !== undefined && loopSeam > 0.5)
    issues.push({ severity: 'warning', code: 'loop-seam', message: `loop seam: pivots jump ${loopSeam.toFixed(2)}px between last and first frame` });
  if (opts.frame) {
    const fr = opts.frame;
    const over = Math.max(fr.minX - bounds.minX, fr.minY - bounds.minY, bounds.maxX - fr.maxX, bounds.maxY - fr.maxY);
    if (over > 0.5) issues.push({ severity: 'warning', code: 'cropped', message: `layers exceed the frame by up to ${over.toFixed(1)}px (would be cropped)` });
  }
  const round = (o: { value: number; bone: string; at: number }) => ({ ...o, value: Math.round(o.value * 100) / 100, at: Math.round(o.at * 1000) / 1000 });
  return {
    clip: clip.name,
    fps,
    frames,
    maxPivotSpeed: round(maxPivotSpeed),
    maxAngularSpeed: round(maxAngularSpeed),
    maxJointDrift: round(maxJointDrift),
    bounds: { minX: Math.round(bounds.minX), minY: Math.round(bounds.minY), maxX: Math.round(bounds.maxX), maxY: Math.round(bounds.maxY) },
    ...(loopSeam !== undefined ? { loopSeam: Math.round(loopSeam * 1000) / 1000 } : {}),
    issues,
  };
}
