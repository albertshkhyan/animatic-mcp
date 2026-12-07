# AGENTS.md: working on and with animatic-mcp

## Using the MCP tools (for AI agents)

- Start with `inspect_character` to learn bone ids, slots, attachments and clips. Don't guess ids.
- Turn natural-language animation requests into **`generate_animation` parameters** first (preset + duration/waves/amplitude/side/intensity). Use `create_animation_clip` with explicit keyframes only when no preset fits.
- "r" in bone ids is the **character's** right side, which appears on the viewer's left.
- After creating or changing a clip, always run `validate_animation` **and** `render_contact_sheet`, then look at the PNG. Geometry checks can't judge appeal or likeness.
- Treat warnings as real: `discontinuity` / `unnatural-rotation-speed` means "slow this segment down" (increase duration or use `sineInOut`), `detached-joint` means "remove translation on a child bone", and `loop-seam` means "make first and last keys match".
- Never claim audio lip-sync when you used the `Talk` preset; it is `approximate-text`.
- If a request needs something that isn't implemented (layer separation from a flat image, mesh warping, image generation), say so and offer the manual path; don't fake it.
- Every save is versioned; use `compare_animation_versions` before telling the user that a change improved things.

## Contributing code

- `npm run typecheck && npm test && npm run test:e2e` must pass. Add tests with every feature.
- `packages/core` stays DOM-free, timer-free and deterministic (seeded randomness only).
- New MCP tools: register in `apps/mcp-server/src/tools.ts` with a zod input schema, put the logic in `ops.ts`, add the name to `TOOL_NAMES` (the integration test checks the list), and return the standard envelope.
- Only expose tools that genuinely work. Planned features go in ROADMAP.md, not into tool descriptions.
- Verify third-party APIs, licenses and Apple Silicon support before adding a dependency; record the result in COMPATIBILITY_MATRIX.md.
- Run GPL tools (Blender, ComfyUI, Piper, Synfig) as subprocesses only.
- Don't commit `workspace/` (generated). Do commit `examples/albert-showcase/public/assets/albert` (the exported demo) and `docs/media`.
- Regenerate the demo with `npm run build:albert`, and the docs media with `npx tsx scripts/render-docs-media.ts`.
