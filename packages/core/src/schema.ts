import { z } from 'zod';

/**
 * Data model. Everything an agent creates is plain, validated JSON — no generated code.
 *
 * Coordinates: character space, pixels, y down. Bones are authored by their WORLD pivot in
 * the bind pose (bind rotation is always 0), which keeps manual authoring and overrides simple.
 */

export const EASINGS = [
  'linear',
  'step',
  'easeIn',
  'easeOut',
  'easeInOut',
  'sineInOut',
  'backOut',
  'backIn',
  'elasticOut',
] as const;
export const EaseSchema = z.enum(EASINGS);
export type EaseName = z.infer<typeof EaseSchema>;

export const BoneSchema = z.object({
  id: z.string().min(1),
  parent: z.string().nullable(),
  /** World-space pivot in the bind pose. */
  pivot: z.tuple([z.number(), z.number()]),
  /** Optional world-space tip (used for IK, QA and skeleton display). */
  tip: z.tuple([z.number(), z.number()]).optional(),
  /** Rotation limits in degrees relative to the bind pose. */
  minRotation: z.number().optional(),
  maxRotation: z.number().optional(),
  /** Allowed scale range for QA (default 0.6–1.4). Eyes that squash to blink need e.g. [0, 1.3]. */
  scaleRange: z.tuple([z.number(), z.number()]).optional(),
});
export type Bone = z.infer<typeof BoneSchema>;

export const AttachmentSchema = z.object({
  /** Path relative to the character directory (PNG, WebP, JPEG or SVG). */
  src: z.string().min(1),
  /** Placement rectangle in character space (bind pose). */
  x: z.number().default(0),
  y: z.number().default(0),
  width: z.number().positive(),
  height: z.number().positive(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

export const SlotSchema = z.object({
  id: z.string().min(1),
  bone: z.string().min(1),
  /** Draw order: higher draws on top. */
  z: z.number(),
  attachments: z.record(z.string(), AttachmentSchema),
  /** Attachment shown by default; null = hidden. */
  defaultAttachment: z.string().nullable(),
  /** Semantic label, e.g. "mouth", "hand_right" (used by tools and QA). */
  role: z.string().optional(),
});
export type Slot = z.infer<typeof SlotSchema>;

export const CharacterSchema = z.object({
  format: z.literal('animatic.character/1'),
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/i),
  name: z.string(),
  width: z.number().positive(),
  height: z.number().positive(),
  bones: z.array(BoneSchema).min(1),
  slots: z.array(SlotSchema),
  /** Free-form provenance: where layers came from, what was manual vs. automatic. */
  provenance: z.record(z.string(), z.unknown()).optional(),
  clips: z.record(z.string(), z.lazy(() => ClipSchema)).optional(),
});
export type Character = z.infer<typeof CharacterSchema>;

export const KeySchema = z.object({
  t: z.number().min(0),
  v: z.number(),
  /** Easing used for the segment that STARTS at this key. */
  ease: EaseSchema.optional(),
});
export type Key = z.infer<typeof KeySchema>;

export const BONE_CHANNELS = ['rotation', 'x', 'y', 'scaleX', 'scaleY'] as const;
export type BoneChannel = (typeof BONE_CHANNELS)[number];

export const BoneTrackSchema = z
  .object({
    rotation: z.array(KeySchema).optional(),
    x: z.array(KeySchema).optional(),
    y: z.array(KeySchema).optional(),
    scaleX: z.array(KeySchema).optional(),
    scaleY: z.array(KeySchema).optional(),
  })
  .strict();
export type BoneTrack = z.infer<typeof BoneTrackSchema>;

export const SlotKeySchema = z.object({ t: z.number().min(0), attachment: z.string().nullable() });
export const SlotTrackSchema = z.object({
  attachment: z.array(SlotKeySchema).optional(),
  opacity: z.array(KeySchema).optional(),
});
export type SlotTrack = z.infer<typeof SlotTrackSchema>;

export const ClipSchema = z.object({
  name: z.string().min(1),
  /** Seconds. 0 is allowed for static poses (expressions). */
  duration: z.number().min(0),
  loop: z.boolean().default(false),
  /** Additive clips add rotation/translation offsets and multiply scale on top of lower tracks. */
  additive: z.boolean().default(false),
  bones: z.record(z.string(), BoneTrackSchema).default({}),
  slots: z.record(z.string(), SlotTrackSchema).default({}),
  events: z.array(z.object({ t: z.number().min(0), name: z.string() })).default([]),
  /** How the clip was made: preset generator + parameters, manual, refined from vN... */
  meta: z.record(z.string(), z.unknown()).optional(),
});
export type Clip = z.infer<typeof ClipSchema>;
export type ClipInput = z.input<typeof ClipSchema>;

// ---------------------------------------------------------------- state machine

export const SM_EVENTS = [
  'ON_INIT',
  'ON_CLICK',
  'ON_HOVER',
  'ON_POINTER_MOVE',
  'ON_SCROLL',
  'ON_ANIMATION_END',
  'ON_DIALOGUE_END',
  'ON_EFFECT_END',
  'ON_TIMEOUT',
  'ON_DISMISS',
  'ON_LINK',
] as const;

export const TransitionSchema = z.object({
  /** One of SM_EVENTS or a custom application event name (e.g. "APP:open"). */
  event: z.string().min(1),
  target: z.string().min(1),
  /** Context flag name; prefix with "!" to negate. */
  guard: z.string().optional(),
  /** Required for ON_TIMEOUT: milliseconds spent in the state. */
  after: z.number().positive().optional(),
  /** For ON_LINK: which link id triggers it. */
  link: z.string().optional(),
});
export type Transition = z.infer<typeof TransitionSchema>;

export const StateSchema = z.object({
  /** Clip played on the gesture track when entering. null = fade the gesture track out. */
  clip: z.string().nullable().optional(),
  /** Keep the last frame of a one-shot clip instead of fading back to idle. */
  hold: z.boolean().optional(),
  /** Additive overlay clip (e.g. subtle gesture wobble); null stops the overlay. */
  additive: z.string().nullable().optional(),
  /** Aim the gesture with two-bone IK at a runtime target instead of a fixed clip. */
  pointAt: z.enum(['dialogue-link']).optional(),
  mix: z.number().min(0).optional(),
  expression: z.string().optional(),
  /** Dialogue line id to show on enter; "clear" hides the bubble. */
  dialogue: z.string().optional(),
  /** Visual effect to run on enter (e.g. "screenBreak"). Emits ON_EFFECT_END. */
  effect: z.string().optional(),
  /** Character visibility while in this state. */
  visible: z.boolean().optional(),
  /** Application events dispatched on enter. */
  emit: z.array(z.string()).optional(),
  /** If false, only completion events (animation/dialogue/effect/timeout) can leave the state. */
  interruptible: z.boolean().optional(),
  transitions: z.array(TransitionSchema).default([]),
});
export type StateDef = z.infer<typeof StateSchema>;

export const DialogueLineSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  /** Inline links: substrings of `text` rendered as clickable buttons. */
  links: z.array(z.object({ id: z.string(), text: z.string() })).optional(),
  expression: z.string().optional(),
  /** Hold time (ms) after typing finishes before ON_DIALOGUE_END. */
  duration: z.number().min(0).optional(),
  waitForInteraction: z.boolean().optional(),
  /** Localized variants keyed by BCP-47 tag. */
  i18n: z.record(z.string(), z.string()).optional(),
});
export type DialogueLine = z.infer<typeof DialogueLineSchema>;

export const StateMachineSchema = z.object({
  format: z.literal('animatic.state-machine/1'),
  id: z.string(),
  initial: z.string(),
  states: z.record(z.string(), StateSchema),
  /** Transitions checked from every state (after the state's own). */
  global: z.array(TransitionSchema).default([]),
  dialogue: z.array(DialogueLineSchema).default([]),
  context: z.record(z.string(), z.union([z.boolean(), z.number(), z.string()])).default({}),
  /** Stage layout for the web runtime (size, character placement, hole, bubble box). */
  stage: z.record(z.string(), z.unknown()).optional(),
});
export type StateMachineDef = z.infer<typeof StateMachineSchema>;
export type StateMachineInput = z.input<typeof StateMachineSchema>;
