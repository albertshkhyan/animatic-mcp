---
name: skeletal-animation
description: Create idle, gesture and body animations (wave, point, excited, peek-out) from validated parameters in animatic-mcp.
---
# Skeletal animation (idle + gestures)

**Purpose.** Turn requests like "wave twice, slowly" into validated clips.

**Tools.** `generate_animation`, `create_animation_clip`, `add_keyframe`, `validate_animation`, `render_contact_sheet`, `compare_animation_versions`.

**Presets.** `Idle` (sine sway, breathing, occasional glance; seamless loop), `Breathing` (additive), `WaveHello {waves, amplitude, duration, side, anticipation}`, `PointDown|PointLeft|PointRight`, `PointHold`, `PointAt {target}` (IK), `PointWobble` (additive "occasional adjustment"), `Excited {jumps}`, `PeekOut`, `Hide`, `LookLeft|LookRight`, `Thinking`, `Surprised`.

**Principles built in.** Anticipation (pull-back before the raise), follow-through (backOut overshoot), overlapping action (the hand lags the forearm by a quarter cycle), squash and stretch (torso scaleY when jumping), ease in/out (sine for continuous motion), arcs (rotation-driven limbs).

**Mapping language to parameters**

| Request | Parameters |
|---|---|
| "wave three times, slower" | `WaveHello {waves: 3, duration: 2.8}` |
| "wave with the other hand" | `side: "l"` |
| "calmer idle" | `Idle {intensity: 0.5, duration: 5}` |
| "point at the button at (40, 330)" | `PointAt {target: [40, 330]}` |

**Quality criteria.** No `discontinuity` (> 45 px/frame) or `unnatural-rotation-speed` (> 25°/frame) warnings unless the exaggeration is deliberate; loop seams < 0.5 px; the contact sheet reads clearly.

**Limitations.** Presets need the humanoid-bust rig. Explicit-keyframe clips are validated but not auto-corrected (`refine_animation` is not implemented yet).

**Common mistakes.** Big rotations in under 0.4 s (they read as a snap); cubic `easeOut` straight after an anticipation key (3× peak speed); translating child bones (detaches the joint).
