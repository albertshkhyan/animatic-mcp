---
name: character-preparation
description: Prepare and import layered character art (PNG/JPEG/WebP/SVG) into animatic-mcp so it can be rigged and animated.
---
# Character preparation

**Purpose.** Get independently movable layers into the workspace without altering the original artwork.

**Tools.** `import_character_layers`, `inspect_character`, `validate_rig`, `bind_layer_to_bone`.

**Workflow**
1. Export each body part as its own image **in the same canvas coordinates** (simplest: every layer the full canvas size with transparency, so `x = y = 0`). Cropped layers are fine too if you pass `x`/`y`.
2. Plan slots: `hair_back, neck, torso, upper_arm_l/r, forearm_l/r, hand_l/r, head, mouth, eye_white_l/r, pupil_l/r, eyelid_l/r, glasses, hair_front, brow_l/r`.
3. Swappable images share a slot with different `attachment` names (mouth: `rest smile open sad AI E O U MBP FV L`; hands: `open point fist`).
4. Overlap joints: draw upper-arm and forearm ends as round caps that extend past the joint, so rotation never opens a gap.
5. Call `import_character_layers` with the bones (see 2d-rigging), then `validate_rig`.

**Example** (one layer): `{ slot: "mouth", attachment: "smile", file: "art/mouth_smile.png", bone: "head", z: 11, isDefault: true }`

**Quality criteria.** No errors from `validate_rig`; the bind-pose render (`render_pose` with `showSkeleton`) looks identical to the original art.

**Limitations.** No automatic separation from a single flattened image yet. `create_interactive_character` with only `referenceImage` returns `status: "partial"`. PSD import is not implemented, so export layers from Krita, Photoshop or Inkscape first.

**Common mistakes.** Layers exported at different canvas sizes without `x`/`y`; forgetting the closed-eye or extra mouth shapes; putting pupils above eyelids (the lids should cover them).
