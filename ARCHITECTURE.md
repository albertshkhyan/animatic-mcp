# Architecture

## Principles

1. **Agents produce data, not code.** Every artifact an agent creates is a schema-validated JSON document (character, clip, state machine, dialogue). Natural-language requests are turned into preset parameters or explicit keyframes, then validated. Nothing generated is executed.
2. **One renderer.** MCP previews, QA renders, video export and the production web component all go through the same `CharacterRenderer`. What the agent looks at is what ships.
3. **Deterministic core.** `@animatic/core` has no DOM, no timers and no randomness (procedural effects take a seed). The state machine advances only through `update(dt)`. This is what makes the unit tests and the visual-regression frame reproducible.
4. **Never lose work.** Every save of a character, clip or state machine writes a numbered version, and invalid data is rejected before it is written.
5. **Measure, don't score.** QA reports measurements (px/frame, deg/frame, drift, seams), never invented quality scores.

## Layers

```
 MCP client (Claude Code / Cursor)
        │ stdio, JSON-RPC
 ┌──────▼───────────────────────────────────────────────────────────────┐
 │ apps/mcp-server                                                      │
 │  tools.ts        27 tools: zod input schema → op → validated envelope │
 │  orchestrate.ts  create_interactive_character + mascot template      │
 │  ops.ts          import / rig / clips / state machines / export      │
 │                  (pure functions over the workspace, also used by    │
 │                   examples/albert/build-albert.ts and the tests)     │
 │  render.ts       esbuild bundle → local HTTP (127.0.0.1) → Chromium  │
 │                  → contact sheets / poses / frames → FFmpeg          │
 └──────┬───────────────────────────────────────────────────────────────┘
        │ imports
 ┌──────▼──────────────┐   ┌──────────────────────────┐   ┌──────────────┐
 │ packages/core        │◄──│ packages/web-runtime      │◄──│ packages/react│
 │ schema (zod)         │   │ CharacterRenderer (SVG)   │   │ <AnimatedCharacter>
 │ skeleton / math      │   │ CharacterPlayer           │   │ lazy load, ref API
 │ animation / mixer    │   │  + look-at, hair spring,  │   └──────────────┘
 │ presets (generators) │   │    blink scheduler        │
 │ procedural (IK,      │   │ ScreenBreakEffect         │
 │   springs)           │   │ DialogueBubble            │
 │ state-machine        │   │ MascotController          │
 │ dialogue (visemes)   │   │  (rAF loop, input, a11y,  │
 │ crack geometry       │   │   reduced motion,         │
 │ qa (geometry)        │   │   offscreen pause)        │
 └──────────────────────┘   └──────────────────────────┘
```

## Data model

- **Character** (`animatic.character/1`): canvas size, `bones[]` (id, parent, **world pivot in the bind pose**, optional tip, rotation limits, scale range) and `slots[]` (id, bone, z, `attachments{name: {src, x, y, w, h}}`, default attachment, role). Bind rotations are always 0, so authoring and manual correction are simply "where is the joint".
- **Clip**: `bones{id: {rotation|x|y|scaleX|scaleY: Key[]}}`, `slots{id: {attachment: [{t, attachment}], opacity: Key[]}}`, `events[]`, `loop`, `additive`, and `meta` (generator + params, which is the provenance). The easing on a key applies to the segment that starts at that key. Looping clips interpolate across the loop boundary, so an exact sine needs only two keys.
- **State machine** (`animatic.state-machine/1`): states (clip / hold / additive overlay / pointAt / expression / dialogue / effect / visible / emit / interruptible), transitions (event, target, guard, `after` ms, link), global transitions, dialogue lines, context and stage layout.

## Transform math

`local = T(pivot − parentPivot + offset) · R(rotation) · S(scale)`, `world = parentWorld · local`, and a layer's matrix is `world · T(−pivot)`. Layers are drawn in bind-pose character space, so the bind pose is the identity. The SVG attribute is `matrix(a b c d e f)`, with y pointing down and positive rotation clockwise.

## Runtime tracks

| Track | Use | Mode |
|---|---|---|
| 0 idle | Idle loop (sway, breathing, glances) | override |
| 1 gesture | Wave / Point / Excited / PeekOut … | override, crossfade, `complete` → `ON_ANIMATION_END` |
| 2 expression | static facial poses | override |
| 3 overlay | PointWobble etc. | additive |
| 4 talk | mouth shapes from dialogue text | override |
| 5 blink | random 2–6 s blinks | additive (multiplies with expression eye squint) |

After the mixer, procedural layers add the cursor look-at (pupils ≤ 4.5 px, head ≤ 6°, smoothed) and the spring-driven hair lag.

## Interaction correctness

- Completion events (`ON_ANIMATION_END`, `ON_DIALOGUE_END`, `ON_EFFECT_END`, `ON_TIMEOUT`) carry the **entry token** of the state that started them. Events from a state that has already been left are ignored, so stale animations or timers can't cause duplicate transitions.
- Events sent while a transition is being processed are queued, never re-entered.
- Non-interruptible states ignore user input but still accept completion events. The validator rejects non-interruptible states that have no completion transition.
- A state whose clip is missing completes immediately, so the machine never stalls.

## Screen-break effect

`generateCrack(seed)`: jittered radial rays, branches and three partial rings; the hole polygon is the first ring and the shards are triangles from the center to that ring. The runtime draws the cracks with `stroke-dashoffset` growth, an impact flash and a shake. At 55% of the effect the shards turn into particles with gravity, drag and spin, and dust puffs appear. Cracks are masked out of the opening, and the character group is clipped to `hole ∪ everything above the hole center`, which is what makes it look like the character climbs out of the screen. All of this lives in the mascot's own SVG overlay; the host page's DOM is never touched.

## Rendering for previews

`render.ts` bundles `preview-entry.ts` (core + renderer) with esbuild once, serves the workspace over `127.0.0.1:<random>`, and drives Chromium through Playwright. Contact sheets render N independent renderers into one SVG, one clipped cell per frame. Video export screenshots each frame (transparent PNG) and encodes with FFmpeg.

## Decisions

| Decision | Why | Rejected alternatives |
|---|---|---|
| SVG DOM renderer, own runtime | A mascot has about 30 layers. SVG transforms cost about 0.2 ms per frame here (measured), there is no WebGL context and no dependency, PNG and SVG layers are both crisp, and it is accessible. | PixiJS (great, but a 400 kB+ dependency for one character; kept as a future backend), Spine/Rive runtimes (proprietary editors), GSAP (license forbids no-code animation builders) |
| Own tiny state machine instead of XState | Must be serializable JSON that agents edit, deterministic (`update(dt)`), with token-guarded completion events; about 150 lines | XState (good; overkill for the schema an agent writes) |
| MCP TS SDK **v2** (`@modelcontextprotocol/server`) | Current stable line, zod v4 schemas with output validation | v1 `@modelcontextprotocol/sdk` (maintenance only) |
| Headless Chromium for previews | Same renderer as production; Playwright is needed for e2e tests anyway | node-canvas / CanvasKit (a second renderer that could drift from production) |
| Hand-authored stand-in layers for Albert | No reference image was supplied, and "never silently invent anatomy" rules out an AI-generated guess | Generating a character with a diffusion model (not installed; and it wouldn't be *your* Albert) |
| Python workers deferred | Phase 1 needs no ML. Segmentation, inpainting and generation come in Phase 3 behind a worker protocol. | — |
