---
name: animation-state-machines
description: Declarative interactive state machines and dialogue for animated mascots in animatic-mcp.
---
# Animation state machines and dialogue

**Tools.** `create_interaction_template` (standard mascot flow), `create_state_machine`, `add_state`, `add_transition`, `create_dialogue_sequence`.

**State fields.** `clip` (gesture; `null` fades it out; omit to keep the current one), `hold`, `mix`, `additive` (overlay clip or `null`), `pointAt: "dialogue-link"` (IK at the live link), `expression`, `dialogue` (line id or `"clear"`), `effect`, `visible`, `emit` (application events), `interruptible`.

**Events.** ON_INIT, ON_CLICK, ON_HOVER, ON_POINTER_MOVE, ON_SCROLL (rAF-throttled), ON_ANIMATION_END, ON_DIALOGUE_END, ON_EFFECT_END, ON_TIMEOUT (`after` ms), ON_DISMISS, ON_LINK (`link` id), plus custom events (e.g. `REPLAY`) sent by the host.

**Correctness guarantees.** Completion events carry the state's entry token, so stale ones are ignored (no duplicate transitions). Events are queued, never re-entered. Non-interruptible states accept only completion events. The validator rejects dangling targets, unknown clips or lines, and non-interruptible dead ends, and warns about unreachable states.

**Standard flow.** Hidden →(700 ms) BreakingScreen →(effect end) Emerging →(anim end) Greeting →(dialogue end) Pointing →(anim end) WaitingForInteraction →(link/click) Reacting [emit] →(dialogue end) Idle →(click) Greeting. Global: ON_DISMISS → Hiding → Dismissed; REPLAY → Hidden.

**Dialogue line.** `{ id, text, links: [{id, text}], expression, duration (hold ms), waitForInteraction, i18n }`.

**Common mistakes.** Timers where a completion event exists; waiting for ON_ANIMATION_END on a looping clip (it never completes); a link text that isn't a substring of the line.
