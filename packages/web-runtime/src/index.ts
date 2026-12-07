export { CharacterRenderer, el, SVG_NS } from './renderer.ts';
export { CharacterPlayer, TRACK } from './player.ts';
export { ScreenBreakEffect } from './effects.ts';
export { DialogueBubble, BUBBLE_CSS } from './dialogue-ui.ts';
export { MascotController, type MascotEvent, type MascotOptions, type StageConfig } from './mascot.ts';

import type { Character, StateMachineDef } from '@animatic/core';
import { CharacterSchema, StateMachineSchema } from '@animatic/core';

/** Fetch + validate exported assets. Throws with zod's message if a file is malformed. */
export async function loadMascotAssets(characterUrl: string, stateMachineUrl: string): Promise<{ character: Character; stateMachine: StateMachineDef; assetBaseUrl: string }> {
  const [c, s] = await Promise.all([fetch(characterUrl).then((r) => r.json()), fetch(stateMachineUrl).then((r) => r.json())]);
  const character = CharacterSchema.parse(c);
  const stateMachine = { ...StateMachineSchema.parse(s), stage: s.stage };
  const assetBaseUrl = new URL('.', new URL(characterUrl, location.href)).href;
  return { character, stateMachine, assetBaseUrl };
}
