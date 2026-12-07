# Roadmap

Status legend: ✅ done and tested · 🟡 partial · ⬜ not started. "Done" means there is working code with tests, not documentation.

## Phase 1 — Core vertical slice ✅

| Item | Status | Notes |
|---|---|---|
| MCP server (stdio, 27 tools, validated envelopes) | ✅ | integration-tested with the official MCP client |
| Character asset import (PNG/JPEG/WebP/SVG layers) | ✅ | manual layers; header-based size detection |
| Basic skeleton + validation | ✅ | 17-bone humanoid-bust for Albert |
| Cut-out animation, timeline, easings, events | ✅ | |
| Idle / Wave / Point clips | ✅ | parameterized generators + QA |
| React runtime | ✅ | `@animatic/react` |
| Interactive mascot showcase | ✅ | `examples/albert-showcase`, 9 e2e tests |

## Phase 2 — Interaction and effects 🟡 (mostly done)

| Item | Status |
|---|---|
| State machine (guards, timeouts, completion events, non-interruptible, global transitions) | ✅ |
| Dialogue engine (typewriter, links, close, i18n field, expression per line) | ✅ (no branching or queues of arbitrary length yet) |
| Screen fracture + break + debris + dust + mask reveal | ✅ |
| Click reactions, application events | ✅ |
| Cursor tracking (limited, smoothed, disabled on touch and reduced motion) | ✅ |
| Shockwave, portal, smoke, torn-paper, dissolve effects | ⬜ |
| Dialogue branching / chatbot hook | ⬜ |

## Phase 3 — Animation intelligence ⬜ (next)

| Item | Plan (tools verified in [COMPATIBILITY_MATRIX.md](COMPATIBILITY_MATRIX.md)) |
|---|---|
| Background removal | rembg with an **explicit** `-m isnet-anime` / `birefnet-general` (the default model is not free for commercial use) |
| Part segmentation | SAM 2.1 (small/base) with click prompts from landmarks; MPS is "preliminary", so fall back to CPU and keep a manual mask path |
| Occlusion fill behind parts | LaMa ONNX on onnxruntime (CoreML EP); always flagged as reconstructed and reviewable, never silent |
| Landmarks on stylized art | Manual first (already supported). MediaPipe is trained on human faces; benchmark it on cartoon art before trusting it |
| Weighted mesh deformation | Delaunator triangulation of layer silhouettes, LBS with distance weights, optional ARAP |
| Real lip-sync | Rhubarb (x86_64 macOS binary under Rosetta, or arm64 source build) → existing converter; Piper TTS (GPL-3 → subprocess only; commercial-safe voice allowlist) |

## Phase 4 — Quality engine 🟡

| Item | Status |
|---|---|
| Multi-frame rendering, contact sheets | ✅ |
| Geometry validation (pops, angular speed, detached joints, loop seams, limits, stretch, cropping) | ✅ |
| Performance measurement in a real browser | ✅ (e2e) |
| Version comparison | ✅ |
| Visual regression (deterministic clock + seeded random) | ✅ (one baseline) |
| Controlled self-correction loop (`refine_animation`: propose → re-render → compare → accept/rollback, max 3) | ⬜ The pieces exist (versions, metrics, generators). The loop itself is next. |
| Image-based checks (alpha seams, SSIM between aligned frames) | ⬜ |

## Phase 5 — Studio and ecosystem ⬜

Preview studio (layer inspector, bone controls, timeline), Blender adapter (subprocess; any distributed `bpy` scripts must be GPL), React Native adapter (react-native-svg), sprite-sheet / Lottie export, OpenBone / Rigby2D interop (both MIT, both very young: wrap them behind adapters).

## Asset Generation Engine ⬜ (requested; not started)

The second brief asks for a local "autonomous 2D artist". Nothing of it is implemented yet. The verified plan is:

```
Reference → Character identity (palette, proportions, embeddings) → Asset router → Generate → Inspect → Compare → Refine → Validate → Save (versioned, seeded)
```

| Asset type | Route | Model / tool (license) |
|---|---|---|
| Procedural (cracks, debris, particles, smoke) | deterministic code | ✅ cracks exist (`generateCrack`) |
| New character / pose / sheet (text-to-image, multi-reference) | MLX via **mflux** | **FLUX.2 klein 4B** (Apache-2.0). *Not* klein 9B or FLUX.2-dev (gated / other license) |
| Pose- or lineart-controlled variants | Diffusers (MPS) | SDXL base (OpenRAIL++-M: pass use restrictions on) + xinsir ControlNet-union (Apache-2.0) |
| Identity consistency | IP-Adapter (h94, Apache-2.0) | **Not** IP-Adapter-FaceID (research-only) |
| Missing part / expression / hand | inpaint with mask | SDXL inpaint or FLUX.2 klein edit; LaMa for plain fills |
| Matting / cut-out | rembg `isnet-anime` / BiRefNet | Apache / MIT |
| ComfyUI workflows (optional) | HTTP API to a user-run ComfyUI | GPL-3: separate process only |

Acceptance criteria before any generated asset enters a character: same seed reproduces, palette ΔE within a threshold of the identity palette, alpha edge checks pass, a human reviews the contact sheet, and provenance records the model, its license and the seed. On 24 GB of unified memory, expect FLUX.2 klein 4B at 1024² to take tens of seconds per image. This needs a benchmark before any number is promised.
