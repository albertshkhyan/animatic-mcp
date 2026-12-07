---
name: react-animation-integration
description: Ship an exported animatic character in a React app with <AnimatedCharacter>.
---
# React integration

**Tools.** `export_react_component` (assets + `Mascot.tsx`) or `export_web_runtime` (assets only).

```tsx
<AnimatedCharacter character="/assets/albert/character.json" stateMachine="/assets/albert/state-machine.json"
  initialState="Hidden" onEvent={(e) => e.type === 'app' && handle(e.name)} />
```

**Behaviour.**
- Lazy: assets load when the element is within `lazyMargin` (200px) of the viewport.
- Rendering happens outside React (direct SVG attribute updates), so there are no re-renders per frame.
- Paused when offscreen (IntersectionObserver) or when the tab is hidden.
- Reduced motion (`'auto'`): instant text, no debris or shake, fades instead of big moves, no cursor tracking.
- Touch: pointer events; cursor tracking only on `(hover: hover) and (pointer: fine)`.
- Accessible: the character is a focusable button (Enter/Space = click); links are real `<button>`s; the bubble is `aria-live`.
- Cleanup on unmount: rAF cancelled, listeners and observers removed.
- `ref`: `send('REPLAY' | 'ON_DISMISS' | …)`, `state`, `controller.stats()`.

**Events.** `{type:'state'}`, `{type:'app', name}`, `{type:'link', id}`, `{type:'dialogue', id, phase}`, `{type:'ready'}`.

**Layout.** Put it in a fixed dock (e.g. bottom-right, `width: min(96vw, 560px)`, `pointer-events: none`). The runtime re-enables pointer events on the character and the bubble only.

**Measured.** 60 fps; 0.2 ms median / 0.3 ms p95 runtime work per frame (M3 Pro, Chromium).

**Limitations.** No React Native adapter yet. zod validation runs in the browser (adds weight).
