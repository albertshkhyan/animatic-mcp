# Compatibility matrix

Verified on 2026-12-07 against GitHub, Hugging Face, npm and PyPI. The full notes with sources are in [docs/compatibility-research-raw.md](docs/compatibility-research-raw.md). "Unverified" means it could not be confirmed from a primary source.

Machine: Apple M3 Pro, 24 GB, macOS (Darwin 25.6), Node 22.23, Python 3.14 / 3.12. ffmpeg is installed; Blender and Rhubarb are not.

## In use now

| Dependency | Version | License | Role | Apple Silicon |
|---|---|---|---|---|
| @modelcontextprotocol/server / client | 2.4.0 | Apache-2.0 | MCP server and test client (v2 is the stable line; v1 receives fixes only) | ✅ |
| zod | 4.x | MIT | all schemas | ✅ |
| react / react-dom | 19.3 | MIT | showcase + `@animatic/react` (peer dependency) | ✅ |
| vite + @vitejs/plugin-react | 8.4 / 6.3 | MIT | showcase dev/build | ✅ |
| esbuild | 0.28 | MIT | bundles the preview renderer | ✅ native arm64 |
| playwright / @playwright/test | 1.65 | Apache-2.0 | headless preview rendering + e2e | ✅ Chromium arm64 |
| vitest | 5.1 | MIT | unit/integration tests | ✅ |
| tsx, typescript | 4.23 / 7.0 | MIT / Apache-2.0 | run TS directly, typecheck | ✅ |
| FFmpeg (system) | user-installed | LGPL/GPL build | GIF/MP4/WebM encode, run as a subprocess and never bundled | ✅ |

No runtime dependency other than zod ships inside `@animatic/core` and `@animatic/web-runtime`.

## Evaluated: decision

| Tool | License | Apple Silicon | Decision |
|---|---|---|---|
| Rigby2D | MIT OR Apache-2.0 | universal .dmg | **Later** (interop). Real and active, but 2 months old, in beta, ships its own MCP; its Spine-compatible format may carry IP questions |
| OpenBone | MIT | Tauri .dmg, headless Canvas2D in Node | **Later**, the strongest candidate; 1 month old, 46 stars; would sit behind an adapter |
| DragonBones | MIT runtime | JS | **Reject** (editor looks abandoned) |
| Synfig | GPL-3 | .dmg; arm64 unverified | Later, CLI subprocess only |
| OpenToonz | BSD-3 | .pkg; arm64 unverified | Reject (GUI only, no headless API) |
| Blender 5.3 | GPL | native arm64 + Metal | Later, subprocess; distributed `bpy` scripts must be GPL |
| PixiJS 8.23 | MIT | WebGL/WebGPU | Later: optional backend for many characters or meshes; not needed for one mascot |
| GSAP 3.15 | **Webflow no-charge license, not OSS** | — | **Reject**: license bans use in no-code animation builders that compete with Webflow |
| Lottie-web 5.13 | MIT | — | Later (export target) |
| XState 5.33 | MIT | — | Not needed (own deterministic JSON state machine, see ARCHITECTURE) |
| Motion 15 | MIT | — | Not needed |
| CanvasKit 0.42 | BSD-3 | WASM in Node | Later (browserless rendering) |
| Delaunator / d3-delaunay | ISC | — | Phase 3 (mesh deformation) |
| Matter.js / tsParticles | MIT | — | Not needed (own seeded particles) |
| Rhubarb 1.14 | MIT | **x86_64 binary only** (Rosetta) | Phase 3; converter already implemented |
| Piper 1.9 | **GPL-3** (moved to OHF-Voice/piper1-gpl) | arm64 wheel | Phase 3, subprocess; per-voice dataset licenses → allowlist |
| MediaPipe 1.3 | Apache-2.0 | arm64 | Later; trained on humans, unverified on cartoon art |
| rembg 2.0.89 | MIT | onnxruntime CPU/CoreML | Phase 3, **always pin `-m isnet-anime`/`birefnet-general`** (default BRIA RMBG-2.0 is commercial-paid) |
| SAM 2 / 2.1 | Apache-2.0 (code + weights) | MPS "preliminary" | Phase 3 |
| LaMa (ONNX) | Apache-2.0 | onnxruntime | Phase 3 |
| OpenCV / scikit-image / Pillow | Apache / BSD / HPND | arm64 wheels | Phase 3 workers |
| ComfyUI 0.47 | GPL-3 | MPS | Later, HTTP API only |
| SDXL base 1.0 | OpenRAIL++-M | Diffusers MPS | Asset engine (pass use restrictions on to users) |
| FLUX.2 klein 4B | **Apache-2.0** | mflux (MLX) | Asset engine primary generator |
| FLUX.2 klein 9B, FLUX.2-dev, FLUX.1-dev | gated / non-commercial | — | **Reject** as defaults |
| ControlNet-union SDXL (xinsir) | Apache-2.0 | Diffusers MPS | Asset engine |
| IP-Adapter (h94) | Apache-2.0 | Diffusers MPS | Asset engine; **reject FaceID variants** (research-only) |
| mflux 0.24 / MLX | MIT | native | Asset engine |
| ONNX Runtime 1.32 (CoreML EP) | MIT | native | Phase 3 workers |
| Kenney assets | CC0 | — | OK |
| Game-icons.net | CC BY 3.0 | — | OK with an attribution manifest |
| Openverse API | per-item licenses; anonymous 100/min, 1000/day | — | OK for search with a license filter |
| OpenGameArt | mixed per asset | — | Only with a CC0/CC-BY allowlist |
