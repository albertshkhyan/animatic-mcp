import { useEffect, useImperativeHandle, useRef, useState, forwardRef, type CSSProperties } from 'react';
import { MascotController, loadMascotAssets, type MascotEvent } from '@animatic/web-runtime';

export interface AnimatedCharacterProps {
  /** URL of the exported character.json (layer paths resolve relative to it). */
  character: string;
  /** URL of the exported state-machine.json. */
  stateMachine: string;
  initialState?: string;
  onEvent?: (e: MascotEvent) => void;
  /** Defaults to "auto" (follows prefers-reduced-motion). */
  reducedMotion?: boolean | 'auto';
  cursorTracking?: boolean;
  quality?: 'high' | 'low';
  locale?: string;
  /** Only load assets once the element is within this margin of the viewport (lazy loading). */
  lazyMargin?: string;
  className?: string;
  style?: CSSProperties;
}

export interface AnimatedCharacterHandle {
  send: (event: string, extra?: { link?: string }) => boolean;
  readonly state: string | null;
  controller: MascotController | null;
}

/**
 * React binding for the Animatic web runtime. Rendering happens outside React (one SVG, direct
 * attribute updates per frame) so the component never re-renders while animating.
 */
export const AnimatedCharacter = forwardRef<AnimatedCharacterHandle, AnimatedCharacterProps>(function AnimatedCharacter(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<MascotController | null>(null);
  const onEvent = useRef(props.onEvent);
  onEvent.current = props.onEvent;
  const [near, setNear] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useImperativeHandle(ref, () => ({
    send: (event, extra) => controller.current?.send(event, extra) ?? false,
    get state() {
      return controller.current?.state ?? null;
    },
    get controller() {
      return controller.current;
    },
  }));

  // Lazy loading: wait until the host is near the viewport.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (typeof IntersectionObserver !== 'function') {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: props.lazyMargin ?? '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [props.lazyMargin]);

  useEffect(() => {
    if (!near || !host.current) return;
    let cancelled = false;
    let c: MascotController | null = null;
    loadMascotAssets(props.character, props.stateMachine)
      .then(({ character, stateMachine, assetBaseUrl }) => {
        if (cancelled || !host.current) return;
        c = new MascotController({
          container: host.current,
          character,
          stateMachine: stateMachine as never,
          assetBaseUrl,
          initialState: props.initialState,
          reducedMotion: props.reducedMotion ?? 'auto',
          cursorTracking: props.cursorTracking,
          quality: props.quality,
          locale: props.locale,
          onEvent: (e) => onEvent.current?.(e),
        });
        controller.current = c;
        return c.start();
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      c?.destroy();
      controller.current = null;
    };
    // Re-create only when the assets or behaviour-defining options change.
  }, [near, props.character, props.stateMachine, props.initialState, props.reducedMotion, props.cursorTracking, props.quality, props.locale]);

  return (
    <div ref={host} className={props.className} style={props.style} data-animatic-error={error ?? undefined}>
      {error ? <span role="alert">Character failed to load: {error}</span> : null}
    </div>
  );
});
