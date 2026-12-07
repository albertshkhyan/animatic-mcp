---
name: facial-animation
description: Expressions, blinking, eye tracking and talking mouths (approximate text-driven, or Rhubarb audio lip-sync) in animatic-mcp.
---
# Facial animation

**Tools.** `generate_animation` with `Expression {expression}`, `Blink`, `Talk {text, charsPerSecond}`; `generate_lip_sync {rhubarbJson | audio}`.

**Expressions.** neutral, happy, curious, excited, surprised, thinking, confused, sad. Each is a static pose on its own track (brows y/rotation, eye squint, base mouth shape), so it combines with gestures, blinking and talking.

**Layers that run at once.** idle (0) · gesture (1) · expression (2) · additive overlay (3) · talk (4) · blink (5, additive, so it multiplies with the expression's squint). The runtime adds cursor look-at on top (pupils ≤ 4.5 px, head ≤ 6°, smoothed; off on touch devices and with reduced motion) and schedules blinks every 2–6 s with occasional double blinks.

**Talking.** `Talk` maps letters to mouth shapes at the same timing as the typewriter (a shared `textTiming`), so the mouth stays in sync with the text. It is labelled `meta.lipSync = "approximate-text"`; **never call it lip-sync to users**. For audio, run Rhubarb (`rhubarb -f json voice.wav`) and pass the JSON to `generate_lip_sync`. Rhubarb's macOS binary is x86_64 and needs Rosetta.

**Quality criteria.** Blink ≈ 0.15–0.2 s; the mouth changes at most ~12 shapes/s; expressions don't fight the talk track (talk returns to `smile`).

**Limitations.** Sprite-swap mouths only (no mesh deformation of the face). The Rhubarb converter hasn't been tested on real Rhubarb output yet.

**Common mistakes.** Making blink an override clip (it pops the expression's eye squint); missing mouth attachments (validation will reject the clip).
