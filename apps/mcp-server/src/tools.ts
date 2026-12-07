import { execFile } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { BoneSchema, ClipSchema, DialogueLineSchema, EASINGS, StateSchema, StateMachineSchema, TransitionSchema, presets, rhubarbToClip } from '@animatic/core';
import * as ops from './ops.ts';
import { createInteractiveCharacter } from './orchestrate.ts';
import { exportVideo, renderContactSheet, renderFrames, renderPose } from './render.ts';
import { userPath } from './workspace.ts';

/** Every tool returns this envelope (validated output schema). */
const Envelope = z.object({
  ok: z.boolean(),
  data: z.unknown(),
  artifacts: z.array(z.string()).describe('Paths (relative to the repo) of files written'),
  warnings: z.array(z.string()),
  meta: z.object({ tool: z.string(), durationMs: z.number(), at: z.string() }),
});
type EnvelopeT = z.infer<typeof Envelope>;

type Result = { data: unknown; artifacts: string[]; warnings: string[] };

const Vec = z.tuple([z.number(), z.number()]);
const characterId = z.string().describe('Character id in the workspace, e.g. "albert"');

export function createServer(): McpServer {
  const server = new McpServer(
    { name: 'animatic-mcp', version: '0.1.0' },
    {
      capabilities: { tools: {} },
      instructions:
        'Local-first 2D character animation. Typical flow: import_character_layers → (generate_skeleton | set_character_landmarks) → generate_animation → ' +
        'validate_animation + render_contact_sheet (look at the PNG) → create_state_machine / create_dialogue_sequence → export_web_runtime / export_react_component. ' +
        'Or call create_interactive_character to run the whole pipeline. All outputs are files under the workspace; nothing calls paid APIs.',
    },
  );

  function tool<S extends z.ZodObject>(name: string, description: string, input: S, fn: (args: z.infer<S>) => Promise<Result>) {
    server.registerTool(name, { description, inputSchema: input, outputSchema: Envelope }, (async (args: z.infer<S>) => {
      const t0 = performance.now();
      const meta = () => ({ tool: name, durationMs: Math.round(performance.now() - t0), at: new Date().toISOString() });
      try {
        const r = await fn(args);
        const out: EnvelopeT = { ok: true, data: r.data, artifacts: r.artifacts, warnings: r.warnings, meta: meta() };
        return { content: [{ type: 'text' as const, text: JSON.stringify(out, null, 2) }], structuredContent: out };
      } catch (e) {
        const out: EnvelopeT = { ok: false, data: { error: (e as Error).message }, artifacts: [], warnings: [], meta: meta() };
        return { content: [{ type: 'text' as const, text: `Error: ${(e as Error).message}` }], structuredContent: out, isError: true };
      }
    }) as never);
  }

  // ---------------------------------------------------------------- character & rig

  tool(
    'import_character_layers',
    'Import manually prepared (or externally separated) character layers plus a skeleton into the workspace. Copies files (PNG/JPEG/WebP/SVG), reads their sizes, builds character.json and validates it. Original artwork is never modified.',
    z.object({
      characterId,
      name: z.string().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      bones: z.array(BoneSchema).min(1).describe('Skeleton; pivots are world-space bind-pose positions'),
      layers: z
        .array(
          z.object({
            slot: z.string(),
            attachment: z.string().optional().describe('Swap image name within the slot, e.g. mouth "smile"'),
            file: z.string().describe('Path to the layer image (relative to repo root or absolute)'),
            bone: z.string(),
            z: z.number(),
            x: z.number().optional(),
            y: z.number().optional(),
            role: z.string().optional(),
            isDefault: z.boolean().optional(),
          }),
        )
        .min(1),
      provenance: z.record(z.string(), z.unknown()).optional(),
    }),
    (a) => ops.importCharacter(a),
  );

  tool('inspect_character', 'Summarize a character: skeleton tree with pivots, slots (z-order, attachments), clips, provenance and validation issues.', z.object({ characterId }), (a) =>
    ops.inspectCharacter(a.characterId),
  );

  tool('validate_rig', 'Validate the skeleton and layer bindings (cycles, missing parents, unbound slots, missing attachments, bad limits).', z.object({ characterId }), async (a) => {
    const r = await ops.inspectCharacter(a.characterId);
    const issues = r.data.issues;
    return { data: { valid: !issues.some((i) => i.severity === 'error'), issues }, artifacts: r.artifacts, warnings: issues.filter((i) => i.severity === 'warning').map((i) => i.message) };
  });

  tool(
    'generate_skeleton',
    'Build a humanoid-bust skeleton from landmark points in character space (manual or detected). "left/right" are the character\'s own sides. Replaces the current skeleton; refuses if slots would be orphaned.',
    z.object({
      characterId,
      landmarks: z.object({
        waist: Vec, neck_base: Vec, chin: Vec, head_top: Vec.optional(), bottom: Vec.optional(),
        eye_left: Vec.optional(), eye_right: Vec.optional(), brow_left: Vec.optional(), brow_right: Vec.optional(),
        shoulder_left: Vec, elbow_left: Vec, wrist_left: Vec, hand_tip_left: Vec.optional(),
        shoulder_right: Vec, elbow_right: Vec, wrist_right: Vec, hand_tip_right: Vec.optional(),
      }),
    }),
    (a) => ops.generateSkeleton(a.characterId, a.landmarks),
  );

  tool(
    'set_character_landmarks',
    'Manual landmark correction: move bone pivots/tips (e.g. fix an elbow position) without changing the hierarchy.',
    z.object({ characterId, bones: z.record(z.string(), z.object({ pivot: Vec.optional(), tip: Vec.optional() })) }),
    (a) => ops.setLandmarks(a.characterId, a.bones),
  );

  tool('create_bone', 'Create or update a bone (id, parent, world pivot, optional tip/limits).', z.object({ characterId, bone: BoneSchema }), (a) => ops.setBone(a.characterId, a.bone));

  tool(
    'set_bone_constraints',
    'Set rotation limits (degrees, relative to bind pose) and allowed scale range for a bone. Used by validation.',
    z.object({ characterId, bone: z.string(), minRotation: z.number().optional(), maxRotation: z.number().optional(), scaleRange: Vec.optional() }),
    (a) => ops.setBoneConstraints(a.characterId, a.bone, { minRotation: a.minRotation, maxRotation: a.maxRotation, scaleRange: a.scaleRange }),
  );

  tool('bind_layer_to_bone', 'Bind a slot (layer) to a different bone and optionally change its draw order.', z.object({ characterId, slot: z.string(), bone: z.string(), z: z.number().optional() }), (a) =>
    ops.bindLayer(a.characterId, a.slot, a.bone, a.z),
  );

  // ---------------------------------------------------------------- animation

  tool(
    'generate_animation',
    'Generate a clip from a parameterized preset (the way to turn a natural-language request into a validated animation). Presets: ' +
      ops.PRESETS.join(', ') +
      '. Expression uses params.expression (' + presets.EXPRESSIONS.join(', ') + '). Talk uses params.text (approximate, text-driven mouth shapes — NOT audio lip-sync). PointAt uses params.target [x,y] (two-bone IK). side "r" = character\'s right arm (viewer\'s left). Saved as a new version; validation + geometry QA included.',
    z.object({
      characterId,
      preset: z.enum(ops.PRESETS),
      params: z
        .object({
          name: z.string().optional(),
          duration: z.number().positive().max(30).optional(),
          side: z.enum(['r', 'l']).optional(),
          waves: z.number().int().min(1).max(6).optional(),
          amplitude: z.number().min(0).max(60).optional(),
          anticipation: z.boolean().optional(),
          intensity: z.number().min(0).max(3).optional(),
          jumps: z.number().int().min(1).max(5).optional(),
          target: Vec.optional(),
          text: z.string().max(500).optional(),
          charsPerSecond: z.number().min(5).max(60).optional(),
          expression: z.enum(presets.EXPRESSIONS).optional(),
        })
        .optional(),
    }),
    (a) => ops.generateClip(a.characterId, a.preset, a.params ?? {}),
  );

  tool(
    'create_animation_clip',
    'Create a clip from explicit keyframes (bones: {boneId: {rotation|x|y|scaleX|scaleY: [{t, v, ease}]}}, slots: {slotId: {attachment: [{t, attachment}]}}). Validated against the rig before saving; never executes code. Easings: ' + EASINGS.join(', '),
    z.object({ characterId, clip: ClipSchema }),
    (a) => ops.saveClip(a.characterId, a.clip),
  );

  tool(
    'add_keyframe',
    'Insert or replace a keyframe in an existing clip (bone channel value or slot attachment). Saves a new version.',
    z.object({
      characterId,
      clip: z.string(),
      t: z.number().min(0),
      bone: z.string().optional(),
      channel: z.enum(['rotation', 'x', 'y', 'scaleX', 'scaleY']).optional(),
      v: z.number().optional(),
      ease: z.enum(EASINGS).optional(),
      slot: z.string().optional(),
      attachment: z.string().nullable().optional(),
    }),
    (a) => ops.addKeyframe(a.characterId, a.clip, a),
  );

  tool(
    'generate_lip_sync',
    'Audio-driven lip-sync from Rhubarb Lip Sync output. Pass rhubarbJson (output of `rhubarb -f json`), or audio (WAV/OGG) if the `rhubarb` binary is on PATH (official macOS build is x86_64 → needs Rosetta). Without either, use generate_animation preset "Talk" (approximate).',
    z.object({ characterId, name: z.string().default('LipSync'), rhubarbJson: z.string().optional(), audio: z.string().optional(), dialogText: z.string().optional() }),
    async (a) => {
      if (a.rhubarbJson) return ops.lipSyncFromRhubarb(a.characterId, a.rhubarbJson, a.name);
      if (!a.audio) throw new Error('Provide rhubarbJson or audio');
      const run = promisify(execFile);
      const out = path.join(await mkdtemp(path.join(os.tmpdir(), 'animatic-')), 'cues.json');
      const args = ['-f', 'json', '-o', out, userPath(a.audio)];
      if (a.dialogText) args.push('--dialogFile', a.dialogText);
      try {
        await run('rhubarb', args, { maxBuffer: 1 << 24 });
      } catch (e) {
        throw new Error(`Could not run rhubarb (${(e as Error).message.split('\n')[0]}). Install Rhubarb Lip Sync or pass rhubarbJson.`);
      }
      return ops.saveClip(a.characterId, rhubarbToClip(JSON.parse(await readFile(out, 'utf8')), { name: a.name }));
    },
  );

  // ---------------------------------------------------------------- interaction

  tool(
    'create_state_machine',
    'Create or replace an interactive state machine (states with clip/expression/dialogue/effect/emit, transitions on ON_CLICK, ON_ANIMATION_END, ON_DIALOGUE_END, ON_EFFECT_END, ON_TIMEOUT(after ms), ON_LINK, custom events; guards; non-interruptible states). Validated (dangling targets, unreachable states, unknown clips).',
    z.object({ characterId, stateMachine: StateMachineSchema }),
    (a) => ops.saveStateMachine(a.characterId, a.stateMachine),
  );

  tool('add_state', 'Add or replace one state in an existing state machine.', z.object({ characterId, stateMachineId: z.string(), name: z.string(), state: StateSchema }), (a) =>
    ops.editStateMachine(a.characterId, a.stateMachineId, (d) => {
      d.states[a.name] = a.state;
    }),
  );

  tool('add_transition', 'Add a transition to a state (or to the global list with from="*").', z.object({ characterId, stateMachineId: z.string(), from: z.string(), transition: TransitionSchema }), (a) =>
    ops.editStateMachine(a.characterId, a.stateMachineId, (d) => {
      if (a.from === '*') d.global.push(a.transition);
      else {
        const s = d.states[a.from];
        if (!s) throw new Error(`Unknown state "${a.from}"`);
        s.transitions.push(a.transition);
      }
    }),
  );

  tool(
    'create_dialogue_sequence',
    'Set the dialogue lines of a state machine (text, inline links, expression, hold duration, waitForInteraction, i18n). States reference lines by id.',
    z.object({ characterId, stateMachineId: z.string(), lines: z.array(DialogueLineSchema).min(1) }),
    (a) =>
      ops.editStateMachine(a.characterId, a.stateMachineId, (d) => {
        d.dialogue = a.lines;
      }),
  );

  tool(
    'create_interaction_template',
    'Create the standard interactive-mascot state machine (Hidden → screen break → emerge → greet → point at link → wait → react → idle, plus dismiss/replay) with your dialogue text.',
    z.object({
      characterId,
      stateMachineId: z.string().default('mascot'),
      greeting: z.string(),
      callToAction: z.string(),
      linkText: z.string().describe('Substring of callToAction rendered as a clickable link'),
      reaction: z.string(),
      reactionEvent: z.string().default('mascot:cta'),
      screenBreak: z.boolean().default(true),
    }),
    async (a) => {
      const { mascotStateMachine, defaultStage } = await import('./orchestrate.ts');
      const c = await ops.loadCharacter(a.characterId);
      if (!a.callToAction.includes(a.linkText)) throw new Error('linkText must be a substring of callToAction');
      return ops.saveStateMachine(
        a.characterId,
        mascotStateMachine({ id: a.stateMachineId, greeting: a.greeting, callToAction: { text: a.callToAction, link: a.linkText, linkId: 'portfolio' }, reaction: a.reaction, reactionEvent: a.reactionEvent, stage: defaultStage(c.width, c.height), screenBreak: a.screenBreak }),
      );
    },
  );

  // ---------------------------------------------------------------- effects

  tool(
    'create_screen_crack',
    'Generate a deterministic procedural glass-crack pattern (radial rays, branches, rings, hole polygon, shards) as SVG + JSON geometry. Same seed → identical output. The runtime animates the same geometry as an overlay (never modifies the page).',
    z.object({
      characterId,
      seed: z.number().int(),
      center: Vec,
      holeRadius: z.number().positive(),
      crackRadius: z.number().positive(),
      rays: z.number().int().min(4).max(32).optional(),
      aspect: z.number().min(0.2).max(2).optional(),
      width: z.number().positive(),
      height: z.number().positive(),
      name: z.string().optional(),
    }),
    (a) => ops.createScreenCrack(a.characterId, a),
  );

  // ---------------------------------------------------------------- preview & QA

  tool(
    'render_contact_sheet',
    'Render sampled frames of a clip into one PNG grid with the production renderer (headless Chromium). Look at the image to judge the animation — geometry checks cannot judge appeal.',
    z.object({
      characterId,
      clip: z.string(),
      frames: z.number().int().min(1).max(48).optional(),
      times: z.array(z.number().min(0)).optional(),
      columns: z.number().int().min(1).max(12).optional(),
      cellWidth: z.number().min(60).max(800).optional(),
      base: z.string().optional().describe('Clip layered underneath (e.g. "Idle")'),
      expression: z.string().optional().describe('Expression clip, e.g. "Expr_happy"'),
      showSkeleton: z.boolean().optional(),
    }),
    (a) => renderContactSheet(a),
  );

  tool('render_pose', 'Render a single frame of a clip at time t to PNG (optionally with the skeleton overlay).', z.object({ characterId, clip: z.string(), time: z.number().min(0).default(0), expression: z.string().optional(), showSkeleton: z.boolean().optional(), width: z.number().min(60).max(1600).optional() }), (a) =>
    renderPose(a),
  );

  tool('render_animation_preview', 'Render a clip to a transparent PNG frame sequence.', z.object({ characterId, clip: z.string(), fps: z.number().int().min(1).max(60).optional(), width: z.number().min(60).max(1600).optional(), base: z.string().optional(), expression: z.string().optional() }), (a) =>
    renderFrames(a),
  );

  tool(
    'validate_animation',
    'Deterministic QA of a clip: unknown bones/attachments, rotation limits, excessive stretch, per-frame pivot and angular speed (pops), detached joints, loop seams, cropping against an optional frame. Writes a JSON report. Reports measurements only — no fabricated quality scores.',
    z.object({ characterId, clip: z.string(), frame: z.object({ minX: z.number(), minY: z.number(), maxX: z.number(), maxY: z.number() }).optional() }),
    (a) => ops.validateAnimation(a.characterId, a.clip, a.frame),
  );

  tool('compare_animation_versions', 'Compare geometry metrics of two saved versions of a clip (defaults: previous vs latest).', z.object({ characterId, clip: z.string(), a: z.number().int().min(1).optional(), b: z.number().int().min(1).optional() }), (a) =>
    ops.compareVersions(a.characterId, a.clip, a.a, a.b),
  );

  // ---------------------------------------------------------------- export

  tool(
    'export_web_runtime',
    'Export character.json (clips inlined), state-machine.json and layer files to a folder for the @animatic/web-runtime or @animatic/react. Re-validates everything first.',
    z.object({ characterId, stateMachineId: z.string().default('mascot'), outDir: z.string() }),
    (a) => ops.exportWeb(a.characterId, a.stateMachineId, a.outDir),
  );

  tool(
    'export_react_component',
    'Export web assets plus a ready-to-use React component file that renders <AnimatedCharacter>.',
    z.object({ characterId, stateMachineId: z.string().default('mascot'), outDir: z.string(), publicPath: z.string().describe('URL path where assets/<id> will be served, e.g. /assets/albert'), componentName: z.string().default('Mascot') }),
    (a) => ops.exportReactComponent(a.characterId, a.stateMachineId, a.outDir, a.publicPath, a.componentName),
  );

  tool(
    'export_video',
    'Encode a clip to GIF, MP4 (white background) or WebM (VP9 with alpha) via FFmpeg (must be installed locally).',
    z.object({ characterId, clip: z.string(), format: z.enum(['gif', 'mp4', 'webm']), fps: z.number().int().min(1).max(60).optional(), width: z.number().min(60).max(1600).optional(), base: z.string().optional(), expression: z.string().optional(), loops: z.number().int().min(1).max(10).optional() }),
    (a) => exportVideo(a),
  );

  // ---------------------------------------------------------------- orchestration

  tool(
    'create_interactive_character',
    'Run the whole pipeline: import layers (or reuse an existing character) → generate clips → interactive state machine with dialogue → QA → preview renders → export (web or react). Returns per-step status and partial results when something cannot be done (e.g. a single flattened referenceImage: automatic layer separation is not implemented yet).',
    z.object({
      characterName: z.string(),
      characterId: z.string().optional(),
      referenceImage: z.string().optional(),
      existing: z.boolean().optional(),
      layers: z
        .object({
          width: z.number().optional(),
          height: z.number().optional(),
          bones: z.array(BoneSchema),
          layers: z.array(z.object({ slot: z.string(), attachment: z.string().optional(), file: z.string(), bone: z.string(), z: z.number(), x: z.number().optional(), y: z.number().optional(), role: z.string().optional(), isDefault: z.boolean().optional() })),
        })
        .optional(),
      animations: z.array(z.string()).optional(),
      effects: z.array(z.string()).optional(),
      dialogue: z.array(z.string()).max(3).optional().describe('[greeting, call-to-action containing "Click here!", reaction]'),
      interactions: z.object({ cursorTracking: z.boolean().optional(), clickReaction: z.boolean().optional(), touchSupport: z.boolean().optional() }).optional(),
      export: z.object({ target: z.enum(['react', 'web', 'none']), outDir: z.string().optional(), publicPath: z.string().optional() }).optional(),
      render: z.boolean().optional(),
    }),
    (a) => createInteractiveCharacter(a),
  );

  return server;
}

export const TOOL_NAMES = [
  'import_character_layers', 'inspect_character', 'validate_rig', 'generate_skeleton', 'set_character_landmarks', 'create_bone', 'set_bone_constraints', 'bind_layer_to_bone',
  'generate_animation', 'create_animation_clip', 'add_keyframe', 'generate_lip_sync',
  'create_state_machine', 'add_state', 'add_transition', 'create_dialogue_sequence', 'create_interaction_template',
  'create_screen_crack',
  'render_contact_sheet', 'render_pose', 'render_animation_preview', 'validate_animation', 'compare_animation_versions',
  'export_web_runtime', 'export_react_component', 'export_video',
  'create_interactive_character',
];
