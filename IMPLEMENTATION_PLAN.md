# Implementation plan

## Milestone 1: vertical slice (done)

```
Character layers ─► 2D skeleton ─► Animation clips ─► State machine ─► React runtime ─► Interactive mascot
```

1. Research and verify the candidate tools (see COMPATIBILITY_MATRIX.md). Result: no third-party animation runtime is needed for the slice.
2. `@animatic/core`: schemas, skeleton, clips, mixer, generators, IK, state machine, dialogue, crack geometry, QA, with unit tests.
3. `@animatic/web-runtime`: SVG renderer, player with procedural layers, screen-break effect, dialogue bubble, MascotController.
4. MCP server: operations layer, 27 tools, headless renderer, orchestration, and an integration test over real stdio.
5. Albert: hand-authored vector layers drawn from the description, built by `npm run build:albert` through the same operations the tools call.
6. React showcase plus Playwright e2e (desktop and mobile), performance measurement, a visual-regression baseline.

### How QA changed the output during development

QA findings from `validate_animation` that led to fixes:

| Finding | Fix |
|---|---|
| WaveHello hand moved 117 px/frame (raise took 0.29 s) | longer raise; switched the post-anticipation easing from cubic easeOut (3× peak speed) to sine |
| WaveHello lowering 82 px/frame | lowering phase lengthened |
| Excited 87 px/frame | arms begin rising during the anticipation squat |
| PeekOut neck drifted 3 px from the torso (detached part) | removed the neck translation |
| Surprised 25.1°/frame | longer duration |

Remaining accepted warning: Excited's arm pump moves 59 px/frame. It is intentional exaggeration and is documented.

Visual review of rendered frames (by looking at the screenshots) found:

- cracks drawn across the open hole → fixed with a mask
- the pointing hand hidden under the HTML bubble → fixed by aiming the IK along the shoulder→link ray and stopping before the bubble edge
- the elbow folding when the bubble was too close → fixed by giving the default stage an arm-length gap
- contact-sheet cells bleeding into each other → fixed with per-cell clipping

## Milestone 2 (recommended next): real artwork + controlled refinement

1. **Import the real Albert reference.** If it can be supplied as layered PSD or SVG, import the layers directly. Otherwise run a Python worker: rembg (`isnet-anime`) → SAM 2.1 part masks from clicked or landmarked prompts → layer PNGs plus a provenance report listing which pixels were reconstructed. Manual masks remain the fallback.
2. **`refine_animation`**: for each QA issue code there is a whitelisted correction (`discontinuity` → stretch the segment duration; `rotation-limit` → clamp and re-ease; `loop-seam` → re-close the loop; `detached-joint` → zero child translation). Each run renders, compares metrics with `compare_animation_versions`, and keeps the best version (max 3 iterations, never overwriting the best).
3. Image-based QA: alpha-gap detection at joints (render the joint region, count transparent pixels inside the union silhouette).
4. A Python worker protocol: JSON over stdio, one process per worker, model weights in `~/.cache/animatic/models` with license metadata.

## Milestone 3: mesh deformation and facial detail

Delaunator triangulation, LBS weights for the torso, shoulders and hair, a mesh renderer (SVG `<image>` can't warp, so use canvas or WebGL for meshed layers only), real lip-sync through Rhubarb, and more expressions.

## Milestone 4: Asset Generation Engine

As specified in ROADMAP.md, starting with the asset router and procedural assets, then mflux FLUX.2 klein 4B with an identity check, then inpainting of missing parts.
