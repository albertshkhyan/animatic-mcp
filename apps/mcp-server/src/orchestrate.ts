import { existsSync } from 'node:fs';
import path from 'node:path';
import { type StateMachineInput, presets } from '@animatic/core';
import {
  type ImportInput,
  type PresetName,
  PRESETS,
  exportReactComponent,
  exportWeb,
  generateClip,
  importCharacter,
  loadCharacter,
  saveStateMachine,
  validateAnimation,
} from './ops.ts';
import { renderContactSheet } from './render.ts';
import { characterDir, copyInto, rel, userPath } from './workspace.ts';

/** Default stage layout for a bust character emerging from a hole at its waist (character space). */
export function defaultStage(w: number, h: number) {
  const scale = 1;
  const offsetX = Math.round(w * 0.82);
  const offsetY = 40;
  const holeCenter: [number, number] = [offsetX + w / 2, offsetY + h * 0.83];
  return {
    width: Math.round(offsetX + w * 1.08),
    height: Math.round(offsetY + h + 40),
    character: { x: offsetX, y: offsetY, scale },
    hole: { center: holeCenter, holeRadius: w * 0.44, crackRadius: w * 0.8, seed: 7, rays: 12, aspect: 0.78 },
    clipAboveY: holeCenter[1],
    // Leave ~one arm length between the bubble and the shoulder so a pointing arm can extend.
    bubble: { x: 0, y: offsetY + h * 0.36, width: offsetX - 78 },
  };
}

/**
 * The interactive mascot flow (Hidden → screen break → emerge → greet → point → wait → react → idle)
 * as a declarative state machine. Dialogue lines are data; nothing here is code.
 */
export function mascotStateMachine(o: {
  id?: string;
  greeting: string;
  callToAction: { text: string; link: string; linkId?: string };
  reaction: string;
  reactionEvent?: string;
  stage: ReturnType<typeof defaultStage>;
  screenBreak?: boolean;
}): StateMachineInput {
  const linkId = o.callToAction.linkId ?? 'cta';
  const breakIn = o.screenBreak !== false;
  return {
    format: 'animatic.state-machine/1',
    id: o.id ?? 'mascot',
    initial: 'Hidden',
    stage: o.stage,
    context: {},
    dialogue: [
      { id: 'greet', text: o.greeting, expression: 'happy', duration: 1500 },
      { id: 'cta', text: o.callToAction.text, links: [{ id: linkId, text: o.callToAction.link }], expression: 'curious', waitForInteraction: true },
      { id: 'react', text: o.reaction, expression: 'excited', duration: 1700 },
    ],
    states: {
      Hidden: { visible: false, clip: null, additive: null, dialogue: 'clear', transitions: [{ event: 'ON_TIMEOUT', after: 700, target: breakIn ? 'BreakingScreen' : 'Emerging' }] },
      ...(breakIn
        ? { BreakingScreen: { visible: false, effect: 'screenBreak', interruptible: false, transitions: [{ event: 'ON_EFFECT_END', target: 'Emerging' }] } }
        : {}),
      Emerging: { visible: true, clip: 'PeekOut', expression: 'happy', interruptible: false, transitions: [{ event: 'ON_ANIMATION_END', target: 'Greeting' }] },
      Greeting: { clip: 'WaveHello', expression: 'happy', dialogue: 'greet', transitions: [{ event: 'ON_DIALOGUE_END', target: 'Pointing' }] },
      Pointing: {
        pointAt: 'dialogue-link',
        clip: 'PointDown',
        hold: true,
        mix: 0.35,
        expression: 'curious',
        dialogue: 'cta',
        transitions: [
          { event: 'ON_ANIMATION_END', target: 'WaitingForInteraction' },
          { event: 'ON_LINK', link: linkId, target: 'Reacting' },
          { event: 'ON_CLICK', target: 'Reacting' },
        ],
      },
      WaitingForInteraction: {
        additive: 'PointWobble',
        transitions: [
          { event: 'ON_LINK', link: linkId, target: 'Reacting' },
          { event: 'ON_CLICK', target: 'Reacting' },
        ],
      },
      Reacting: {
        clip: 'Excited',
        additive: null,
        expression: 'excited',
        dialogue: 'react',
        emit: [o.reactionEvent ?? 'mascot:cta'],
        interruptible: false,
        transitions: [{ event: 'ON_DIALOGUE_END', target: 'Idle' }],
      },
      Idle: { clip: null, additive: null, dialogue: 'clear', expression: 'happy', transitions: [{ event: 'ON_CLICK', target: 'Greeting' }] },
      Hiding: { clip: 'Hide', hold: true, additive: null, dialogue: 'clear', interruptible: false, transitions: [{ event: 'ON_ANIMATION_END', target: 'Dismissed' }] },
      Dismissed: { visible: false, transitions: [] },
    },
    global: [
      { event: 'ON_DISMISS', target: 'Hiding' },
      { event: 'REPLAY', target: 'Hidden' },
    ],
  };
}

export interface CreateInteractiveInput {
  characterName: string;
  characterId?: string;
  /** Single flattened image. Automatic layer separation is NOT implemented yet (Phase 3). */
  referenceImage?: string;
  /** Manually prepared layers + skeleton (Phase 1 path). Required for a full result. */
  layers?: Omit<ImportInput, 'characterId' | 'name'>;
  /** Use a character that is already in the workspace. */
  existing?: boolean;
  animations?: string[];
  effects?: string[];
  dialogue?: string[];
  interactions?: { cursorTracking?: boolean; clickReaction?: boolean; touchSupport?: boolean };
  export?: { target: 'react' | 'web' | 'none'; outDir?: string; publicPath?: string };
  render?: boolean;
}

const ALWAYS = ['Idle', 'Breathing', 'Blink', 'PointWobble'];
const MASCOT_FLOW = ['PeekOut', 'WaveHello', 'PointDown', 'Excited', 'Hide'];

/**
 * High-level orchestration. Runs every step it can, records what it could not do, and returns
 * partial results instead of pretending.
 */
export async function createInteractiveCharacter(input: CreateInteractiveInput) {
  const id = input.characterId ?? input.characterName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const steps: { step: string; status: 'done' | 'skipped' | 'failed'; detail?: string }[] = [];
  const artifacts: string[] = [];
  const warnings: string[] = [];

  // 1. Character
  if (input.layers) {
    const r = await importCharacter({ characterId: id, name: input.characterName, ...input.layers });
    artifacts.push(...r.artifacts);
    warnings.push(...r.warnings);
    steps.push({ step: 'import_layers', status: 'done', detail: `${r.data.slots} slots, ${r.data.bones} bones` });
  } else if (input.existing || existsSync(path.join(characterDir(id), 'character.json'))) {
    await loadCharacter(id);
    steps.push({ step: 'import_layers', status: 'skipped', detail: 'using existing workspace character' });
  } else if (input.referenceImage) {
    const src = userPath(input.referenceImage);
    if (!existsSync(src)) throw new Error(`referenceImage not found: ${input.referenceImage}`);
    artifacts.push(rel(await copyInto(src, path.join(characterDir(id), 'reference'))));
    steps.push({
      step: 'layer_separation',
      status: 'failed',
      detail:
        'Automatic layer separation / rigging from a single flattened image is not implemented yet (roadmap Phase 3). ' +
        'Provide manually separated layers via `layers` (or import_character_layers) — see skills/character-preparation.',
    });
    return { data: { characterId: id, status: 'partial' as const, steps }, artifacts, warnings };
  } else {
    throw new Error('Provide `layers` (manual layers + skeleton), `existing: true`, or a `referenceImage`.');
  }

  const c = await loadCharacter(id);
  const missingBones = presets.HUMANOID_BUST.requiredBones.filter((b) => !c.bones.some((x) => x.id === b));
  if (missingBones.length) {
    steps.push({ step: 'animations', status: 'failed', detail: `rig does not follow humanoid-bust convention; missing ${missingBones.join(', ')}` });
    return { data: { characterId: id, status: 'partial' as const, steps }, artifacts, warnings };
  }

  // 2. Animations (requested + what the interactive flow needs)
  const wanted = new Set<string>([...ALWAYS, ...MASCOT_FLOW, ...(input.animations ?? [])]);
  const generated: string[] = [];
  for (const name of wanted) {
    if (!(PRESETS as readonly string[]).includes(name)) {
      warnings.push(`animation "${name}" has no generator yet — skipped`);
      continue;
    }
    if (name === 'PointAt' || name === 'Talk' || name === 'Expression') continue;
    const r = await generateClip(id, name as PresetName);
    generated.push(name);
    artifacts.push(r.artifacts[0]!);
    warnings.push(...r.warnings);
  }
  for (const e of presets.EXPRESSIONS) {
    const r = await generateClip(id, 'Expression', { expression: e });
    artifacts.push(r.artifacts[0]!);
  }
  steps.push({ step: 'animations', status: 'done', detail: `${generated.length} clips + ${presets.EXPRESSIONS.length} expressions` });

  // 3. State machine + dialogue
  const lines = input.dialogue ?? [`Hey! My name is ${input.characterName}.`, 'Curious? Click here!', 'Awesome! Let me show you my projects.'];
  const cta = lines[1] ?? 'Curious? Click here!';
  const linkText = /click here!?/i.exec(cta)?.[0] ?? cta;
  const wantsBreak = (input.effects ?? ['ScreenBreak']).some((e) => /crack|break/i.test(e));
  const sm = mascotStateMachine({
    greeting: lines[0]!,
    callToAction: { text: cta, link: linkText, linkId: 'portfolio' },
    reaction: lines[2] ?? 'Awesome!',
    reactionEvent: 'portfolio:reveal',
    stage: defaultStage(c.width, c.height),
    screenBreak: wantsBreak,
  });
  const smr = await saveStateMachine(id, sm);
  artifacts.push(smr.artifacts[0]!);
  warnings.push(...smr.warnings);
  steps.push({ step: 'state_machine', status: 'done', detail: smr.data.states.join(' → ') });
  for (const e of input.effects ?? []) if (!/crack|break|debris|dust/i.test(e)) warnings.push(`effect "${e}" is not implemented yet — skipped`);
  if (input.interactions?.cursorTracking === false) warnings.push('cursorTracking=false: pass cursorTracking={false} to <AnimatedCharacter> (runtime option, not baked into assets)');

  // 4. QA
  const qa: Record<string, { passed: boolean; warnings: number }> = {};
  for (const name of generated) {
    const r = await validateAnimation(id, name);
    qa[name] = { passed: r.data.passed, warnings: r.data.warningsCount };
  }
  steps.push({ step: 'validation', status: 'done', detail: `${Object.values(qa).filter((q) => q.passed).length}/${generated.length} clips pass structural+geometry checks` });

  // 5. Preview render (optional — needs Playwright Chromium)
  if (input.render !== false) {
    try {
      for (const clip of ['WaveHello', 'PointDown', 'Idle']) {
        const r = await renderContactSheet({ characterId: id, clip, frames: 8, expression: 'Expr_happy' });
        artifacts.push(...r.artifacts);
      }
      steps.push({ step: 'preview', status: 'done' });
    } catch (e) {
      steps.push({ step: 'preview', status: 'failed', detail: (e as Error).message });
    }
  }

  // 6. Export
  const target = input.export?.target ?? 'web';
  if (target !== 'none') {
    const outDir = input.export?.outDir ?? path.join('workspace', 'exports', id);
    const r =
      target === 'react'
        ? await exportReactComponent(id, sm.id, outDir, input.export?.publicPath ?? `/assets/${id}`)
        : await exportWeb(id, sm.id, outDir);
    artifacts.push(...r.artifacts.filter((a) => a.endsWith('.json') || a.endsWith('.tsx')));
    steps.push({ step: `export_${target}`, status: 'done', detail: `${r.data.files} files → ${r.data.outDir}` });
  }

  const status = steps.some((s) => s.status === 'failed') ? 'partial' : 'complete';
  return {
    data: {
      characterId: id,
      status,
      steps,
      qa,
      integration: {
        react: `<AnimatedCharacter character="/assets/${id}/character.json" stateMachine="/assets/${id}/state-machine.json" onEvent={(e) => e.type === 'app' && console.log(e.name)} />`,
        events: ['state', 'app (portfolio:reveal)', 'link', 'dialogue', 'ready'],
      },
    },
    artifacts,
    warnings,
  };
}
