---
name: 2d-rigging
description: Build and correct a 2D skeleton (humanoid-bust convention) for cut-out animation in animatic-mcp.
---
# 2D rigging

**Purpose.** A bone hierarchy with correct pivots, so rotations look anatomical.

**Tools.** `generate_skeleton` (from landmarks), `set_character_landmarks` (manual correction), `create_bone`, `set_bone_constraints`, `bind_layer_to_bone`, `render_pose` with `showSkeleton: true`.

**Convention (`humanoid-bust`)** — required for preset animations:
```
root → torso → neck → head → (hair, eye_l/r → pupil_l/r, brow_l/r)
             → upper_arm_r → forearm_r → hand_r     (character's right = viewer's left)
             → upper_arm_l → forearm_l → hand_l
```
Bones are defined by their **world pivot in the bind pose** (joint centers: shoulder, elbow, wrist). `tip` (optional) is for hands and the head.

**Algorithms.** Bind rotation is 0; `local = T(pivot−parentPivot+offset)·R·S`; layer matrix = `world·T(−pivot)`. Two-bone analytic IK for arms (`pointAt`).

**Workflow.** landmarks → `generate_skeleton` → `render_pose {showSkeleton:true}` → fix pivots with `set_character_landmarks` → `set_bone_constraints` (head ±18°, eyes scaleRange [0, 1.3]) → regenerate clips.

**Quality criteria.** Pivots sit at joint centers; rotating a limb 90° shows no gap or detached part; `validate_animation` reports `maxJointDrift` 0 for clips without translation.

**Limitations.** Rigid cut-out only (no weighted meshes yet). The landmark detector isn't implemented; landmarks are manual.

**Common mistakes.** Mixing up character-left and viewer-left; putting the head pivot at the head center instead of the neck base; forgetting to regenerate clips after moving pivots.
