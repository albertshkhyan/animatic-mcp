# animatic-mcp

**Local-first MCP server for interactive 2D character animation.** An AI agent (Claude Code, Cursor, any MCP client) imports layered character art, rigs it, generates animation clips from validated parameters, wires an interactive state machine with dialogue and effects, checks the result with deterministic geometry QA plus rendered contact sheets, and exports a React component.

No paid APIs, no cloud GPU, no proprietary animation software. Runs on Apple Silicon. MIT licensed.

| Hidden → screen cracks | Albert emerges | Greets (typewriter + talking mouth) | Points at the real DOM link (two-bone IK) | Click → excited reaction + app event |
|---|---|---|---|---|
| ![](docs/media/seq-1-crack.png) | ![](docs/media/seq-2-emerge.png) | ![](docs/media/seq-3-greet.png) | ![](docs/media/seq-4-point.png) | ![](docs/media/seq-5-react.png) |

![wave](docs/media/albert-wave.gif) ![rig](docs/media/albert-rig.png)

> **Status: Phase 1 (core vertical slice) done, plus most of Phase 2 (state machine, dialogue, screen-break effect, cursor tracking, click reactions).** Automatic layer separation from a single flattened image, mesh deformation and the AI asset-generation engine are **not implemented yet**. See [ROADMAP.md](ROADMAP.md). Nothing in this README describes planned work as if it were done.

## What works today (with evidence)

| Capability | Where | Evidence |
|---|---|---|
| Import manually prepared PNG/JPEG/WebP/SVG layers + skeleton | `import_character_layers` | MCP integration test imports 35 real layer files |
| 2D skeleton: hierarchy, world/local transforms, pivots, rotation limits, scale ranges | `packages/core/src/skeleton.ts` | unit tests (ordering, cycles, child follows parent) |
| Skeleton from landmarks + manual landmark correction | `generate_skeleton`, `set_character_landmarks` | — |
| Cut-out rendering (one matrix per layer, attachment swaps) | `packages/web-runtime/src/renderer.ts` | renders in docs/media |
| Keyframe clips, 9 easings, loop-wrapped sampling, events | `packages/core/src/animation.ts` | unit tests (seamless idle loop) |
| Layered mixer: crossfades, additive layers, one-shot completion events | `packages/core/src/mixer.ts` | unit tests (no pop on crossfade, single `complete`) |
| Parameterized clip generators: Idle, Breathing, Blink, WaveHello, PointDown/Left/Right/Hold/At (IK), Excited, PeekOut, Hide, LookLeft/Right, Thinking, Surprised, 8 expressions | `packages/core/src/presets.ts` | contact sheets in docs/media |
| Two-bone analytic IK (pointing at a live DOM element) | `solveTwoBoneIK`, `pointAt` | unit test: reaches target exactly |
| Spring secondary motion (hair), cursor look-at with limits, random blinking | `packages/web-runtime/src/player.ts` | e2e: pupils follow pointer |
| Declarative state machine: guards, timeouts, completion events, non-interruptible states, stale-event protection | `packages/core/src/state-machine.ts` | unit + e2e (exact state order asserted) |
| Dialogue bubbles: typewriter, inline links, close button, i18n field | `packages/web-runtime/src/dialogue-ui.ts` | e2e |
| Approximate text-driven talking (labelled `approximate-text`) | `generateTalkClip` | MCP test asserts the label |
| Rhubarb Lip Sync JSON → mouth clip (real audio lip-sync when Rhubarb is installed) | `generate_lip_sync` | converter only, **not tested against real Rhubarb output yet** |
| Procedural screen crack → break → debris/dust → masked emergence (overlay only) | `crack.ts`, `effects.ts` | deterministic-seed test, e2e |
| Deterministic geometry QA: pops, angular speed, detached joints, loop seams, limits, stretch, cropping | `packages/core/src/qa.ts`, `validate_animation` | QA caught and drove fixes to 5 real timing problems during development |
| Contact sheets / poses / frame sequences with the production renderer (headless Chromium) | `render_*` tools | MCP test checks PNG dimensions |
| GIF / MP4 / WebM export via local FFmpeg | `export_video` | `docs/media/albert-wave.gif` (42 frames, 2.8 s to render) |
| Version history for every clip, character and state machine; version comparison | `saveVersioned`, `compare_animation_versions` | MCP test |
| React component with lazy loading, reduced motion, touch, offscreen pause, cleanup | `packages/react` | 9 Playwright e2e tests incl. mobile |

Measured on an M3 Pro (Chromium, 1280×800): **60.1 fps**, runtime work **0.2 ms median / 0.3 ms p95 per frame**, 192 DOM nodes for the mascot. Showcase JS 110 kB gzipped (React + zod + runtime). Albert's assets: 35 SVG layers, 208 kB raw. These are measurements on one machine, not guarantees.

## Quick start

```bash
npm install
npx playwright install chromium     # used for preview rendering and e2e tests
npm run build:albert                # import layers → clips → state machine → QA → renders → export
npm run showcase                    # http://localhost:5199
```

Tests: `npm run typecheck && npm test && npm run test:e2e` (36 unit/integration + 9 browser tests).

## Use it from Claude Code / Cursor

`.mcp.json` (already in the repo, Claude Code picks it up in this folder):

```json
{ "mcpServers": { "animatic": { "command": "npx", "args": ["tsx", "apps/mcp-server/src/index.ts"] } } }
```

For Cursor, add the same entry to `.cursor/mcp.json` with an absolute path. Optional: `ANIMATIC_WORKSPACE=/path` to move the workspace (default `./workspace`). Debug with `npx @modelcontextprotocol/inspector npx tsx apps/mcp-server/src/index.ts`.

Then ask, e.g.: *“Use animatic to make Albert wave three times, slower, check the contact sheet, and export it for React.”* The agent maps that to `generate_animation {preset: "WaveHello", params: {waves: 3, duration: 2.6}}` → `validate_animation` → `render_contact_sheet` → `export_react_component`.

### Tools (27)

| Group | Tools |
|---|---|
| Character & rig | `import_character_layers`, `inspect_character`, `validate_rig`, `generate_skeleton`, `set_character_landmarks`, `create_bone`, `set_bone_constraints`, `bind_layer_to_bone` |
| Animation | `generate_animation`, `create_animation_clip`, `add_keyframe`, `generate_lip_sync` |
| Interaction | `create_state_machine`, `add_state`, `add_transition`, `create_dialogue_sequence`, `create_interaction_template` |
| Effects | `create_screen_crack` |
| Preview & QA | `render_contact_sheet`, `render_pose`, `render_animation_preview`, `validate_animation`, `compare_animation_versions` |
| Export | `export_web_runtime`, `export_react_component`, `export_video` |
| Orchestration | `create_interactive_character` |

Every tool has a zod input schema and returns the same validated envelope: `{ ok, data, artifacts[], warnings[], meta: { tool, durationMs, at } }`. Errors come back as `isError: true` with a message, and invalid data is never saved.

Tools from the original brief that are **not exposed** because they don't work yet: `remove_background`, `segment_character`, `separate_character_layers`, the mesh deformation tools, `refine_animation` (automatic correction loop), `export_sprite_sheet`, and all asset-generation tools (`generate_image`, `inpaint_image`, …). See [ROADMAP.md](ROADMAP.md).

## React

```tsx
import { AnimatedCharacter } from '@animatic/react';

<AnimatedCharacter
  character="/assets/albert/character.json"
  stateMachine="/assets/albert/state-machine.json"
  initialState="Hidden"
  onEvent={(e) => e.type === 'app' && e.name === 'portfolio:reveal' && openPortfolio()}
/>;
```

Props: `reducedMotion` (`'auto'` by default), `cursorTracking`, `quality: 'low'` (no particles or springs), `locale`, `lazyMargin`. The `ref` handle exposes `send(event)` (e.g. `'REPLAY'`, `'ON_DISMISS'`), `state` and `controller.stats()`.

## Known limitations

- **Albert's art is a hand-drawn vector stand-in.** It was drawn from the written description because no reference image was supplied. Replace it with separated layers of the real artwork (`import_character_layers`); the rig, clips and state machine regenerate from parameters.
- No automatic layer separation, inpainting or background removal yet. `create_interactive_character` with only a flattened `referenceImage` returns `status: "partial"` and says so.
- Rigid cut-out deformation only: no weighted meshes, so elbows and shoulders use overlapping round joints.
- Preset generators assume the `humanoid-bust` bone convention (see [skills/2d-rigging](skills/2d-rigging/SKILL.md)).
- Talking without audio is approximate (letter → mouth-shape heuristics). Real lip-sync needs Rhubarb, whose official macOS binary is x86_64 and runs under Rosetta.
- QA is geometric. It cannot judge appeal, likeness or comedic timing, so look at the contact sheets. Excited keeps one accepted speed warning: its exaggerated arm pump is deliberate.
- The runtime validates JSON with zod in the browser, which adds weight that could be stripped for production builds.
- React Native is not supported yet (separate adapter milestone).

## Repository layout

```
apps/mcp-server/        MCP server: tools.ts (schemas), ops.ts (operations), render.ts (headless renderer), orchestrate.ts
packages/core/          math, schemas, skeleton, clips, mixer, IK/springs, state machine, dialogue, crack geometry, QA — no DOM
packages/web-runtime/   SVG renderer, player (procedural layers), screen-break effect, dialogue bubble, MascotController
packages/react/         <AnimatedCharacter>
examples/albert/        hand-authored layers + reproducible build script
examples/albert-showcase/  Vite + React demo page
skills/                 agent skills for the working features
tests/e2e/              Playwright tests (desktop + mobile)
workspace/              generated artifacts (git-ignored): characters/<id>/{layers,clips,versions,qa,renders,...}
```

See [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), [COMPATIBILITY_MATRIX.md](COMPATIBILITY_MATRIX.md) and [AGENTS.md](AGENTS.md).
