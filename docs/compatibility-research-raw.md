# Compatibility matrix: third-party tools for a local-first 2D character-animation MCP server

Target: TypeScript MCP server plus optional Python workers on an Apple Silicon Mac (M3 Pro, 24 GB).
Checked on 2026-12-07 against the GitHub REST API (`gh api repos/...`), the Hugging Face API and model cards, PyPI and npm metadata, and the official pages listed under Sources.
"Last activity" is the repo's `pushed_at` date, or the last release where one is named.
"Unverified" means I could not confirm the fact from a primary source. It is not a guess either way.

Legend: **ADOPT NOW** = use in v1; **LATER** = sound, but not needed yet or still has open questions; **REJECT** = license, maintenance or platform problem.

---

## 1. Rigging and animation authoring tools

| Tool | Exists / URL | Last activity | Code license | Asset / weight license | macOS / Apple Silicon | What it does, key API or CLI | Export formats | Recommendation |
|---|---|---|---|---|---|---|---|---|
| **Rigby2D** | Yes. https://github.com/jaisurya-dev-art/rigby2d (472 stars, created 2026-10-13, labelled "public beta") | Pushed 2026-12-05; release v0.6.2 on 2026-11-30 | **MIT OR Apache-2.0** (dual: LICENSE-MIT and LICENSE-APACHE; GitHub detects only Apache-2.0). CLA.md present. | Branding and the Rigbytron/NILA mascots are proprietary trademarks. The DragonBones demo characters on its site are CC BY-NC-SA 4.0. | A universal .dmg (Apple Silicon and Intel) per the README. Tauri desktop app plus an in-browser editor. | Skeletal editor: AutoRig from layered PSD, SVG or Aseprite files; meshes, IK, physics; lip-sync with on-device Whisper; film render. The `rigby` CLI does convert, validate, export, AutoRig and GPU render. It has a **built-in MCP server** (`Rigby2D-AI.mcpb`) and Python scripting. | Skeleton JSON (Spine-compatible 3.8, 4.2, 4.3; clean-room), binary `.skel`, atlases, sprite sheets (TexturePacker/Aseprite JSON), PNG sequence, WebM with alpha, MP4. Runtimes for JS, Pixi 8, Phaser, Rust, Godot, Unity, Defold, Cocos and Ren'Py. | **LATER**: evaluate as an interop target or reference, not a dependency. Very young (two months), in beta, with a single maintainer. It competes directly with your MCP. Its Spine-format compatibility could raise Esoteric/Spine IP questions if you depend on that format. |
| **OpenBone** | Yes. https://github.com/UXCentury/open-bone (46 stars, created 2026-11-08) | Pushed 2026-12-03; release v0.4.18 on 2026-12-03 | MIT ("everything in this repository is MIT") | Example art and voices were made with ElevenLabs and Canva under their own licenses (examples/assets/*/LICENSE.md). | Tauri .dmg for Apple Silicon and Intel; Swift/Metal runtime | Spine-style rigging plus Rive-style state machines and QuickJS-sandboxed scripts. TS runtime `@openbone/runtime`, `@openbone/player`, `@openbone/render-webgl` and `@openbone/render-canvas` (**Canvas2D renders headless in Node**), `@openbone/pixi`. CLI: `npx openbone render/export/validate/...`. MCP server: `npx -y @openbone/mcp`. | `.obone`, JSON, `.obonb` binary, atlas, PNG, JPEG, GIF, APNG, PSD, sprite sheet, AVI, MOV, MP4, WebM, self-contained web page | **LATER** (strong candidate to watch). MIT and TypeScript-native with a headless renderer, so it fits the stack well. It is about a month old with 46 stars: pin versions and wrap it behind an adapter. |
| **DragonBones** (runtime and format) | Yes. https://github.com/DragonBones/DragonBonesJS | Last commit 2025-05-24 ("add pixi 8 runtime"; the one before it was 2020). The last GitHub release is V3.0.1 from 2015. | MIT (runtimes) | The DragonBones Pro editor is closed source. Third-party listings call it abandoned (unverified officially). | Runtime is plain JS, so platform-neutral. The editor's macOS status is unverified. | Skeletal runtime for Pixi, Phaser and others, with the DragonBones JSON format | DragonBones JSON plus texture atlas | **REJECT** as primary. The editor appears abandoned and the runtime barely changes. Import support (as Rigby2D offers) is the most it is worth. |
| **Synfig Studio** | Yes. https://github.com/synfig/synfig | v1.5.5 released 2026-03-16; pushed 2026-11-29 | GPL-3.0 | n/a | A .dmg is shipped (`SynfigStudio-1.5.5-20260315.dmg`). **arm64 versus Intel/Rosetta is unverified.** | Vector 2D animation with bones. The `synfig` CLI renders `.sif`/`.sifz` files. | PNG sequence, GIF, video via ffmpeg, Lottie export plugin (not verified for 1.5.5) | **LATER / optional**. Only as an external CLI renderer, because GPL code must not be linked. Native Apple Silicon support is unconfirmed. |
| **OpenToonz** | Yes. https://github.com/opentoonz/opentoonz | v1.8.0 released 2026-06-19; pushed 2026-12-06 | **BSD-3-Clause** (a custom LICENSE file, so GitHub shows NOASSERTION; third-party code carries its own licenses) | n/a | `OpenToonz.pkg` (110 MB) is shipped. **Native arm64 is unverified**; one third-party listing says it runs through Rosetta. | A full traditional and cutout 2D production suite, GUI-centred | Its own scene formats, plus image sequences and video | **REJECT** for automation. It is a GUI app with no practical headless API for an MCP. |
| **Blender** (Grease Pencil and armatures) | Yes. https://github.com/blender/blender | 5.3 is the latest release series; `blender-5.3.0-macos-arm64.dmg` exists. Pushed 2026-12-05. | GPL (GPL-2.0-or-later per COPYING and the GPL-license.txt in doc/license) | Your output (renders, .blend files) is yours; the GPL covers the application, not your artwork (Blender manual and FAQ, via search snippets because blender.org returned 403 to the fetcher). | **Native arm64 with Metal (Cycles/EEVEE)** | `blender -b file.blend --python script.py` for headless renders and Grease Pencil or armature work via `bpy` | Anything Blender exports: PNG or EXR sequences, FFmpeg video, glTF, SVG (Grease Pencil) | **LATER** (optional heavy backend). **GPL:** running Blender as a separate process (fork/exec, command-line arguments, files) is treated as separate programs under the GNU GPL FAQ, so your MCP's license is unaffected. However, any Python scripts you **distribute** that import `bpy` should be GPL-licensed (FAQ statement, via search). Keep those scripts in a separate GPL-licensed folder or package. |

## 2. Rendering, tweening and state libraries (TypeScript)

| Tool | URL | Version / date | License | Apple Silicon / Node | What it does, key API | Recommendation |
|---|---|---|---|---|---|---|
| **PixiJS** | https://github.com/pixijs/pixijs | v8.23.0 (2026-11-11) | MIT | Browser WebGL/WebGPU. Headless Node rendering needs a browser or a GL shim (puppeteer or similar); there is no native Node renderer. | 2D scene graph, sprites, meshes (`MeshRope`, `PerspectiveMesh`), filters | **ADOPT NOW** for preview and runtime playback (render through headless Chromium) |
| **GSAP** | https://github.com/greensock/GSAP | 3.15.1 (pushed 2026-11-04) | **Not OSI.** It uses the "Standard 'no charge' license" owned by Webflow. All plugins are now free, including for commercial use. | Runs anywhere JS runs | Timelines and tweens, MotionPath, MorphSVG | **REJECT for this project** (license trap). The license prohibits use "in tools that allow users to build visual animations without code" that compete with Webflow, unless you have written consent. Webflow can amend or terminate the license, and it is not open source, so it cannot be bundled in an OSS project cleanly. Use Motion or your own tweening instead. |
| **Lottie Web** | https://github.com/airbnb/lottie-web | 5.13.0 (last commit 2024-11, repo pushed 2025-09-01) | MIT | JS (SVG, Canvas, HTML renderers) | Plays Bodymovin/Lottie JSON | **LATER**. Development is slow; consider `@lottiefiles/dotlottie-web` 0.83.2 (MIT) for playback. Generating Lottie JSON as an export target is still worthwhile. |
| **XState** | https://github.com/statelyai/xstate | 5.33.5 (2026-12-06) | MIT | Platform-neutral | Statecharts and actors (`createMachine`, `createActor`) for character state logic | **ADOPT NOW** (animation state machines, MCP session flows) |
| **Motion** (motion.dev) | https://github.com/motiondivision/motion | 15.0.1 on npm (pushed 2026-12-06) | MIT (Motion+ is a separate paid offering) | JS, React, Vue | `animate()`, springs, timelines | **ADOPT NOW** as the open alternative to GSAP for DOM/SVG preview. Numeric tweening for your own engine is simple to write in-house. |
| **CanvasKit** (Skia WASM) | https://github.com/google/skia (npm `canvaskit-wasm`) | 0.42.0 (npm modified 2026-08-18) | BSD-3-Clause | WASM, so it runs **headless in Node** | Skia 2D API: paths, images, text, PNG encode | **LATER**. Good for deterministic headless frame rendering without a browser; OpenBone already ships a CanvasKit renderer. |

## 3. Audio: TTS and lip-sync

| Tool | URL | Date | Code license | Voice / model license | Apple Silicon | What it does | Recommendation |
|---|---|---|---|---|---|---|---|
| **Rhubarb Lip Sync** | https://github.com/DanielSWolf/rhubarb-lip-sync | v1.14.0 (2025-04-03), pushed 2026-06 | MIT (all dependencies permissive; output data is yours) | n/a | **The macOS binary is x86_64 only.** I checked `file` on the binary inside the official Rhubarb-Lip-Sync-1.14.0-macOS.zip: `Mach-O 64-bit executable x86_64`. It needs Rosetta 2 or a source build. | `rhubarb -f json audio.wav [-d transcript.txt]` produces mouth cues (A to H, X) | **ADOPT NOW** as a subprocess. Document the Rosetta requirement or build arm64 from source. |
| **Piper TTS** | **Moved.** `rhasspy/piper` is archived ("Development has moved") and the new home is https://github.com/OHF-Voice/piper1-gpl | v1.9.0 (2026-12-03); `piper-tts` 1.9.0 on PyPI | **GPL-3.0-or-later** (the old rhasspy/piper was MIT) | The `rhasspy/piper-voices` HF repo is tagged MIT, but Piper grants **no license over voices**. Each voice's MODEL_CARD names only its dataset license. For example, lessac uses the Blizzard 2013 license (restrictive), ljspeech is public domain, and hfc_female is CC BY-NC-SA. docs/COMMERCIAL_USE.md lists voices whose whole fine-tune chain is commercial-safe, and voices retrained in late 2026 must be re-downloaded. | `macosx_11_0_arm64` wheel; ONNX on CPU | `piper --model voice.onnx --output_file out.wav` or the Python API | **ADOPT NOW** via subprocess or HTTP, which keeps the GPL separate. Ship an allowlist of commercial-safe voices only. |
| **MediaPipe** Face Landmarker / Pose | https://github.com/google-ai-edge/mediapipe | v1.3.0 (2026-12-03); `@mediapipe/tasks-vision` 1.3.0 | Apache-2.0 | Models download with the tasks; model cards were not individually re-checked (unverified beyond the Apache-2.0 repo). | `macosx_11_0_arm64` wheel; WASM/WebGL in the browser | 478 face landmarks plus blendshapes; 33 pose landmarks | **LATER**. It is good for driving rigs from webcam or video of humans. **On stylized anime or cartoon art: unverified.** No official statement or issue was found. The detector (BlazeFace) is trained on human faces, so expect failures; test before relying on it for character art. |

## 4. Image processing and segmentation (Python workers)

| Tool | URL | Date | Code license | Model-weight license | Apple Silicon | Notes and API | Recommendation |
|---|---|---|---|---|---|---|---|
| **rembg** | https://github.com/danielgatis/rembg | v2.0.89 (2026-12-04) | MIT | **The default model is now `bria-rmbg` (RMBG-2.0), which requires a paid BRIA agreement for commercial use.** u2net, u2netp, silueta and u2net_human_seg are Apache-2.0 (U-2-Net repo). isnet-general-use comes from the DIS repo: code is Apache-2.0, with separate DIS5K dataset terms. **isnet-anime** comes from SkyTNT/anime-segmentation, Apache-2.0. birefnet-* are MIT (BiRefNet). `sam` uses SAM v1 vit_b (Apache-2.0). ben3 is MIT but includes the DINOv3 license. | Uses onnxruntime (CPU on Mac by default). The README covers only CUDA and ROCm GPUs; CoreML use in rembg is unverified. | `rembg i -m isnet-anime in.png out.png`; `remove(img, session=new_session("birefnet-general"))` | **ADOPT NOW**, but **always pass `-m`** (isnet-anime, birefnet-general or u2net). Never rely on the default. |
| **SAM 2** | https://github.com/facebookresearch/sam2 | pushed 2026-05-30 | Apache-2.0 | Checkpoints are Apache-2.0 (sam2 and sam2.1 on HF are tagged apache-2.0). Demo fonts are OFL. | **MPS is "preliminary"** (from the code warning: "trained with CUDA and might give numerically different outputs and sometimes degraded performance on MPS"). The optional CUDA extension can be skipped. | `SAM2ImagePredictor.from_pretrained("facebook/sam2.1-hiera-large")` | **ADOPT NOW** (part segmentation with click prompts). Use small or base checkpoints on 24 GB. |
| **LaMa** | https://github.com/advimman/lama | pushed 2025-02-05 (dormant) | Apache-2.0 | big-lama mirrors on HF (`smartywu/big-lama`, `Carve/LaMa-ONNX`) are tagged Apache-2.0. Official weight hosting was not re-verified. | Official scripts target CUDA, with a CPU option in Docker. MPS is unverified; ONNX export runs on CPU or CoreML. | Inpaint the regions hidden behind a separated part | **ADOPT NOW** via the ONNX build (`Carve/LaMa-ONNX`) on onnxruntime |
| **OpenCV** | https://github.com/opencv/opencv | `opencv-python` 5.1.0.95; pushed 2026-12-06 | Apache-2.0 | n/a | arm64 wheels | Contours, morphology, warps | **ADOPT NOW** |
| **scikit-image** | https://github.com/scikit-image/scikit-image | 0.26.0 | BSD-3-Clause | n/a | arm64 wheels | Skeletonize, segmentation, measure | **ADOPT NOW** |
| **Pillow** | https://github.com/python-pillow/Pillow | 13.0.0 | MIT-CMU (HPND) | n/a | arm64 wheels | Image I/O and compositing | **ADOPT NOW** |
| **xatlas** | https://github.com/jpcy/xatlas | Last push 2024-06-16 (stable, inactive). Python `xatlas` 0.0.11 has an arm64 wheel. | MIT | n/a | arm64 wheel | UV-atlas and chart packing | **LATER**. It targets 3D UV unwrapping; for 2D sprite atlases a rect packer such as maxrects is simpler. |

## 5. Generative image stack

| Tool / model | URL | Date | Code license | Weight license (commercial?) | Apple Silicon | Recommendation |
|---|---|---|---|---|---|---|
| **ComfyUI** | https://github.com/Comfy-Org/ComfyUI (moved from comfyanonymous) | v0.47.0 (2026-12-02) | **GPL-3.0** | n/a | The README lists Apple Silicon support; there is a macOS desktop app. Runs on PyTorch MPS. | **LATER**. Talk to it over its HTTP/WebSocket API as a separate process, so GPL code is never linked or bundled. |
| **Draw Things** | App: https://drawthings.ai ; code: https://github.com/drawthingsai/draw-things-community | pushed 2026-12-04 | Community repo is GPL-3.0 (CLA required); the app is free with an optional $8.99/month tier | Depends on the model | Native Mac, iOS and iPad (Metal) | `gRPCServerCLI-macOS /models` is a self-hostable gRPC server (per the README) | **LATER** (optional backend for users who already run it). No stable public HTTP API was verified. |
| **SDXL base 1.0** | https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0 | Weights from 2023 | n/a | **CreativeML Open RAIL++-M** (`openrail++`). Royalty-free and commercial use is allowed, subject to the Attachment A use restrictions, which you must pass on to your users. | Diffusers MPS or ComfyUI | **ADOPT NOW** (safest SD-family base, with a large ControlNet/IP-Adapter ecosystem) |
| **FLUX.1-schnell** | https://huggingface.co/black-forest-labs/FLUX.1-schnell | — | Apache-2.0 (github black-forest-labs/flux) | **Apache-2.0** (HF `license:apache-2.0`; the repo is auto-gated) | Weights are about 12B parameters; mflux supports it but calls it legacy; heavy on 24 GB | **LATER**. FLUX.2 klein 4B supersedes it. |
| **FLUX.1-dev** | https://huggingface.co/black-forest-labs/FLUX.1-dev | — | Apache-2.0 code | **FLUX.1 [dev] Non-Commercial License.** Weights are for non-commercial use; outputs may be used commercially "as described in the license". Gated. | mflux, Diffusers | **REJECT** as a default (non-commercial weights) |
| **FLUX.2 klein 4B** | **Exists.** https://huggingface.co/black-forest-labs/FLUX.2-klein-4B ; code https://github.com/black-forest-labs/flux2 (Apache-2.0) | Card updated 2026-02-24 | Apache-2.0 | **Apache-2.0, commercial OK** ("Fully open under Apache 2.0"). Not gated. Note that **klein 9B and FLUX.2-dev are `license:other` and gated**, so do not assume the 9B shares the 4B's license. | About 13 GB of VRAM on CUDA per the card. mflux supports FLUX.2 (4B and 9B) natively on MLX. | **ADOPT NOW** as the generator for text-to-image and multi-reference edits, through mflux |
| **ControlNet (SDXL)** | Original: https://github.com/lllyasviel/ControlNet (Apache-2.0, dormant since 2024-02). SDXL: https://huggingface.co/diffusers/controlnet-canny-sdxl-1.0 , https://huggingface.co/xinsir/controlnet-union-sdxl-1.0 | 2023-2024 | Apache-2.0 | diffusers canny SDXL is `openrail++`; xinsir union SDXL is **Apache-2.0** | Diffusers MPS | **ADOPT NOW** (xinsir union for pose, lineart and depth control) |
| **IP-Adapter** | https://github.com/tencent-ailab/IP-Adapter ; weights https://huggingface.co/h94/IP-Adapter | pushed 2024-06 (dormant) | Apache-2.0 | h94/IP-Adapter is **Apache-2.0**. **h94/IP-Adapter-FaceID is research-only / non-commercial** (it depends on InsightFace). | Diffusers MPS (`pipe.load_ip_adapter`) | **ADOPT NOW** for character consistency with the plain, non-FaceID adapters. **REJECT the FaceID variants.** |
| **HF Diffusers** | https://github.com/huggingface/diffusers | pushed 2026-12-04 | Apache-2.0 | Per model | **MPS supported.** Docs: macOS 12.6+ (13+ recommended), arm64 Python, `pipe.to("mps")`, `enable_attention_slicing()` advised below 64 GB RAM; batch inference can crash (iterate instead); NDArray must be under 2^32 elements | **ADOPT NOW** for SDXL, ControlNet and IP-Adapter |
| **Apple MLX / mflux** | https://github.com/ml-explore/mlx (MIT) ; mflux moved to https://github.com/mflux-community/mflux (MIT) | MLX pushed 2026-12-06; mflux v0.24.0 (2026-10-27) | MIT | Per model. mflux's own README marks some models as non-commercial (e.g. DreamLite). | Native Apple Silicon (MLX) | Supports FLUX.2 klein 4B/9B, Z-Image, Qwen-Image 2.1, FIBO 2, Anima (anime), SeedVR2 upscaling, LoRA, some ControlNets. CLI: `mflux-generate-...` | **ADOPT NOW** as the fastest local path on M3 Pro |
| **ONNX Runtime CoreML EP** | Docs: https://onnxruntime.ai/docs/execution-providers/CoreML-ExecutionProvider.html . **The GitHub URL github.com/microsoft/onnxruntime returned 404 on 2026-12-07** (repo moved or hidden; unverified why). Packages are active: PyPI `onnxruntime` 1.32.0, npm `onnxruntime-node` 1.31.1. | — | MIT | n/a | Official macOS pip wheels include the CoreML EP (macOS 10.15+; MLProgram needs macOS 12+). The docs say the official macOS arm64 Node.js packages are built with CoreML. Operator coverage is limited and dynamic shapes slow it down. | **ADOPT NOW** (run rembg, LaMa and BiRefNet ONNX with `providers=["CoreMLExecutionProvider","CPUExecutionProvider"]`) |

## 6. Geometry, physics and particles (TypeScript)

| Tool | URL | Version | License | Recommendation |
|---|---|---|---|---|
| **Delaunator** | https://github.com/mapbox/delaunator | 5.1.0 (pushed 2026-10-31) | ISC | **ADOPT NOW** (mesh triangulation of part silhouettes) |
| **d3-delaunay** | https://github.com/d3/d3-delaunay | 6.0.6 (pushed 2026-11-04) | ISC | **ADOPT NOW** if you also need Voronoi; it wraps Delaunator |
| **Matter.js** | https://github.com/liabru/matter-js | 0.20.0 (pushed 2026-09-30) | MIT | **LATER** (rigid-body props). Use simple springs for secondary motion of hair and cloth. |
| **tsParticles** | https://github.com/tsparticles/tsparticles | 4.6.0 (pushed 2026-12-06) | MIT | **LATER**. It is DOM/canvas-oriented; for deterministic exported frames, write a small seeded emitter. |

## 7. MCP SDK and tooling

| Item | Facts (verified) |
|---|---|
| **TS SDK** https://github.com/modelcontextprotocol/typescript-sdk | **v2 is now the stable line (released 2026-07-27).** Packages `@modelcontextprotocol/server` 2.4.0 and `@modelcontextprotocol/client`, released 2026-10-23, implement the 2026-07-28 spec. **v1 (`@modelcontextprotocol/sdk`) is at 1.32.2** on the `v1.x` branch, receiving bug and security fixes "for at least six months after the v2 release". License: transitioning MIT to **Apache-2.0** (the npm server package says Apache-2.0). |
| v2 tool API | `import { McpServer } from '@modelcontextprotocol/server'; import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'; import * as z from 'zod/v4';` then `server.registerTool(name, { description, inputSchema: z.object({...}), outputSchema: z.object({...}) }, async (args) => ({ content: [{type:'text', text: JSON.stringify(out)}], structuredContent: out }))`. Schemas use **Standard Schema** (Zod v4, Valibot, ArkType). `structuredContent` is type-checked at compile time and validated at runtime against `outputSchema`; the derived JSON Schema is advertised in `tools/list`. With a typed `outputSchema`, `content` may be omitted and the SDK then sends the JSON text automatically. Invalid arguments come back as an `isError: true` result. `maxToolInputElements` is optional. |
| v1 tool API (for comparison) | `registerTool(name, { inputSchema: { a: z.number() }, outputSchema: { bmi: z.number() } }, handler)` takes **raw Zod shapes** rather than `z.object`; peer dependency `zod ^3.25 \|\| ^4.0`. Returns `{ content, structuredContent }`. |
| **MCP Inspector** https://github.com/modelcontextprotocol/inspector | v2.18.0 (2026-12-05) on npm (`npx @modelcontextprotocol/inspector`). License: MIT, moving to Apache-2.0 (same notice). |
| Recommendation | **ADOPT NOW: build on v2 (`@modelcontextprotocol/server`) with Zod v4.** Note that much online example code still shows v1 `@modelcontextprotocol/sdk` with raw shapes. |

## 8. Asset sources

| Source | License facts (verified) | Recommendation |
|---|---|---|
| **Kenney** https://kenney.nl | CC0 public domain. Commercial use OK; attribution not required. The support page does not explicitly address redistribution and points to the license file included with each pack. | **ADOPT NOW** (safe default asset pack source; keep per-pack license files) |
| **OpenGameArt** https://opengameart.org | Mixed licenses per asset: CC0, CC-BY 3.0/4.0, CC-BY-SA, OGA-BY 3.0 (CC-BY 3.0 minus the DRM clause), GPL 2/3, LGPL. OGA FAQ credit format: "[asset name] by [author] licensed [license]: [url]". **The site returned 403 to the fetcher**, so details come from search snippets. No official API was verified. | **LATER**. Only with per-asset license metadata and a CC0/CC-BY allowlist. Exclude GPL and SA by default. |
| **Openverse API** https://api.openverse.org/v1/ | **No key needed for anonymous use.** Response headers on 2026-12-07 showed `anon_burst: 100/min` and `anon_sustained: 1000/day`. Register with OAuth2 client credentials (POST `/v1/auth_tokens/register/`, verify email, then `/v1/auth_tokens/token/`) for "standard" or "enhanced" higher limits. Results carry per-item licenses. | **ADOPT NOW** for search, filtering `license=cc0,by` and storing the attribution with each asset |
| **Game-icons.net** https://game-icons.net | **CC BY 3.0**. You must credit authors: "Icons made by {author}. Available on https://game-icons.net". | **ADOPT NOW** with an automatic attribution manifest |

---

## Top risks and license traps

1. **GSAP is not open source.** It is free for commercial use, but the Webflow license bans use in no-code visual animation builders that compete with Webflow, and Webflow can amend or terminate it. An MCP that builds animations for users is close to that line.
2. **rembg's default model is now BRIA RMBG-2.0**, which needs a paid agreement for commercial use. Always pin `-m isnet-anime`, `birefnet-general` or `u2net`.
3. **Piper moved to GPL-3.0 (OHF-Voice/piper1-gpl), and voices carry their own dataset licenses.** Several voices are non-commercial or undocumented, and the lessac lineage is restrictive. Run it as a subprocess and keep an allowlist of commercial-safe voices.
4. **FLUX licenses differ within one family.** klein 4B and schnell are Apache-2.0. klein 9B, FLUX.2-dev and FLUX.1-dev are gated "other" or non-commercial licenses. IP-Adapter-FaceID is research-only.
5. **Platform gaps on Apple Silicon.** The Rhubarb macOS binary is x86_64 only (Rosetta needed). SAM 2 MPS support is "preliminary". Native arm64 for Synfig and OpenToonz is unverified. The github.com/microsoft/onnxruntime URL returned 404 at check time.
6. GPL tools (Blender, ComfyUI, Synfig, Piper, Draw Things community) are fine as **separate processes**. Do not import or bundle them into the MIT/Apache TypeScript core, and license any distributed `bpy` scripts as GPL.
7. Rigby2D and OpenBone are both one or two months old and already ship their own MCP servers, so they are both potential dependencies and competitors.

---

## Sources (opened or queried)

GitHub (REST API repo metadata, README, LICENSE, releases):
- https://github.com/jaisurya-dev-art/rigby2d
- https://github.com/UXCentury/open-bone
- https://github.com/DragonBones/DragonBonesJS , https://github.com/DragonBones/DragonBonesCPP
- https://github.com/synfig/synfig (releases/tag/v1.5.5)
- https://github.com/opentoonz/opentoonz (LICENSE, releases/tag/v1.8.0)
- https://github.com/blender/blender (COPYING)
- https://github.com/pixijs/pixijs , https://github.com/greensock/GSAP , https://github.com/airbnb/lottie-web , https://github.com/statelyai/xstate , https://github.com/motiondivision/motion , https://github.com/google/skia
- https://github.com/DanielSWolf/rhubarb-lip-sync (LICENSE.md, releases/download/v1.14.0/Rhubarb-Lip-Sync-1.14.0-macOS.zip, binary inspected with `file`)
- https://github.com/rhasspy/piper (archived) , https://github.com/OHF-Voice/piper1-gpl (README, docs/LICENSING.md, docs/COMMERCIAL_USE.md)
- https://github.com/google-ai-edge/mediapipe
- https://github.com/danielgatis/rembg (README model list)
- https://github.com/facebookresearch/sam2 (README, demo/README.md, demo/backend/server/inference/predictor.py)
- https://github.com/advimman/lama , https://github.com/opencv/opencv , https://github.com/scikit-image/scikit-image , https://github.com/python-pillow/Pillow , https://github.com/jpcy/xatlas
- https://github.com/Comfy-Org/ComfyUI , https://github.com/drawthingsai/draw-things-community
- https://github.com/lllyasviel/ControlNet , https://github.com/tencent-ailab/IP-Adapter , https://github.com/huggingface/diffusers
- https://github.com/ml-explore/mlx , https://github.com/mflux-community/mflux
- https://github.com/microsoft/onnxruntime (returned 404)
- https://github.com/mapbox/delaunator , https://github.com/d3/d3-delaunay , https://github.com/liabru/matter-js , https://github.com/tsparticles/tsparticles
- https://github.com/modelcontextprotocol/typescript-sdk (README, docs/servers/tools.md, v1.x docs/server.md, v1.x package.json) , https://github.com/modelcontextprotocol/inspector
- https://github.com/xuebinqin/U-2-Net , https://github.com/xuebinqin/DIS , https://github.com/ZhengPeng7/BiRefNet , https://github.com/SkyTNT/anime-segmentation
- https://github.com/black-forest-labs/flux , https://github.com/black-forest-labs/flux2

Hugging Face (API and model cards):
- https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0 (README, LICENSE.md)
- https://huggingface.co/black-forest-labs/FLUX.1-schnell , https://huggingface.co/black-forest-labs/FLUX.1-dev , https://huggingface.co/black-forest-labs/FLUX.2-klein-4B , https://huggingface.co/black-forest-labs/FLUX.2-klein-9B , https://huggingface.co/black-forest-labs/FLUX.2-dev
- https://huggingface.co/h94/IP-Adapter , https://huggingface.co/h94/IP-Adapter-FaceID
- https://huggingface.co/diffusers/controlnet-canny-sdxl-1.0 , https://huggingface.co/xinsir/controlnet-union-sdxl-1.0
- https://huggingface.co/ZhengPeng7/BiRefNet , https://huggingface.co/briaai/RMBG-1.4 , https://huggingface.co/briaai/RMBG-2.0
- https://huggingface.co/facebook/sam2.1-hiera-large , https://huggingface.co/facebook/sam2-hiera-large
- https://huggingface.co/rhasspy/piper-voices (and MODEL_CARD files for en_US lessac/medium and ljspeech/medium)
- https://huggingface.co/skytnt/anime-seg , https://huggingface.co/smartywu/big-lama , https://huggingface.co/Carve/LaMa-ONNX
- https://huggingface.co/docs/diffusers/optimization/mps

Package registries: PyPI JSON for mediapipe, piper-tts, xatlas, opencv-python, scikit-image, pillow, onnxruntime, torch. npm metadata for @modelcontextprotocol/sdk, @modelcontextprotocol/server, @modelcontextprotocol/inspector, pixi.js, gsap, lottie-web, @lottiefiles/dotlottie-web, xstate, motion, canvaskit-wasm, delaunator, d3-delaunay, matter-js, tsparticles, zod, onnxruntime-node, onnxruntime-web, @mediapipe/tasks-vision.

Other pages:
- https://gsap.com/standard-license
- https://ts.sdk.modelcontextprotocol.io/v2/
- https://onnxruntime.ai/docs/execution-providers/CoreML-ExecutionProvider.html
- https://api.openverse.org/v1/schema/ and live response headers from https://api.openverse.org/v1/images/?q=cat
- https://kenney.nl/support
- https://game-icons.net/about.html
- https://drawthings.ai/
- https://download.blender.org/release/Blender5.3/
- https://www.gnu.org/licenses/gpl-faq.html
- Search-only (pages returned 403 to the fetcher): https://www.blender.org/support/faq/ , https://docs.blender.org/manual/en/latest/getting_started/about/license.html , https://opengameart.org/content/faq , https://opengameart.org/content/oga-by-30-faq
- Search results used for unverified items: MediaPipe Face Landmarker docs (https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker), Synfig release notes (https://synfig.readthedocs.io/en/latest/releases/development/1.5.4.html), DragonBones status (https://alternativeto.net/software/dragonbones/about, https://unpkg.com/dragonbones-pixijs@1.0.5/README.md)
