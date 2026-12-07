---
name: screen-break-effects
description: Procedural screen crack / break / debris / dust overlay with a masked character emergence in animatic-mcp.
---
# Screen-break effects

**Tools.** `create_screen_crack` (static SVG and geometry for previews and assets). The runtime effect is enabled by a state with `effect: "screenBreak"` and a `stage.hole` configuration.

**Algorithm.** Seeded PRNG (mulberry32) → jittered radial rays with random segment drift and branches → three concentric partial rings → hole = first ring; shards = triangles from the center to the hole ring. The runtime animates: impact flash + short cracks (0–30%), crack growth + rings + shake (30–55%), break at 55% (shards become particles with gravity, drag and spin; debris chips; expanding dust), hole fade-in; `ON_EFFECT_END` at 100%. Crack lines are masked out of the opening. The character is clipped to `hole ∪ area above clipAboveY`, so it appears to climb out.

**Rules.** Overlay only: the host page is never modified. Same seed → identical geometry. Reduced motion → final state shown instantly, no particles or shake. `quality: "low"` → no particles or shake.

**Parameters.** `holeRadius` ≈ 0.44 × character width; `crackRadius` ≈ 0.8 ×; `aspect` 0.78; `rays` 10–14.

**Limitations.** One effect type for now (no shockwave, portal, smoke or torn-paper yet).
