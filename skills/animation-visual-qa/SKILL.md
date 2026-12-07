---
name: animation-visual-qa
description: Validate animations in animatic-mcp with deterministic geometry checks and rendered contact sheets, and fix the issues they report.
---
# Animation visual QA

**Tools.** `validate_animation`, `render_contact_sheet`, `render_pose`, `render_animation_preview`, `compare_animation_versions`, `export_video`.

**Checks (deterministic, measured at 30 fps).**

| Code | Meaning | Default threshold | Typical fix |
|---|---|---|---|
| `discontinuity` | a pivot moves too far in one frame | 45 px/frame | longer segment, sine easing |
| `unnatural-rotation-speed` | world rotation per frame | 25°/frame | same |
| `detached-joint` | a child joint leaves its parent's attach point | 1.5 px | remove child translation |
| `loop-seam` | loop's last frame ≠ first frame | 0.5 px | match first/last keys |
| `rotation-limit` | key outside bone limits | bone min/max | clamp |
| `excessive-stretch` | scale outside the bone's range | 0.6–1.4 | reduce |
| `cropped` | layers leave the given frame | 0.5 px | adjust the stage or the motion |
| structural | unknown bone/slot/attachment, NaN, unsorted keys | — | errors block saving |

**Workflow.** generate → `validate_animation` → `render_contact_sheet` (look at it) → adjust parameters → regenerate (a new version is saved) → `compare_animation_versions` → keep the better one.

**Honesty rules.** Never report a quality "score". Geometry checks can't judge appeal, likeness or timing feel; say that a human should look at the sheet. A deliberate exaggeration may keep a warning, but say so.

**Limitations.** No pixel-level checks yet (alpha seams, SSIM); no automatic refine loop yet.
