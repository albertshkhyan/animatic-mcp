import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatedCharacter, type AnimatedCharacterHandle, type MascotEvent } from '@animatic/react';

const PROJECTS = [
  { title: 'Animatic MCP', text: 'Local-first MCP server that rigs and animates 2D characters.', tag: 'TypeScript · MCP' },
  { title: 'Realtime Dashboard', text: 'Streaming metrics with sub-second updates.', tag: 'React · WebSockets' },
  { title: 'Mobile Wallet', text: 'Offline-first payments app.', tag: 'React Native' },
];

declare global {
  interface Window {
    __mascotEvents: MascotEvent[];
    __mascot?: AnimatedCharacterHandle | null;
  }
}

export function App() {
  const mascot = useRef<AnimatedCharacterHandle>(null);
  const [revealed, setRevealed] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const projectsRef = useRef<HTMLElement>(null);
  const params = new URLSearchParams(location.search);
  const reduced = params.get('reducedMotion');

  useEffect(() => {
    window.__mascotEvents ??= [];
    window.__mascot = mascot.current;
  }, []);

  const onEvent = useCallback((e: MascotEvent) => {
    window.__mascotEvents?.push(e);
    if (e.type === 'state') setLog((l) => [...l.slice(-7), `state → ${e.state}`]);
    if (e.type === 'app') setLog((l) => [...l.slice(-7), `app event: ${e.name}`]);
    if (e.type === 'app' && e.name === 'portfolio:reveal') {
      setRevealed(true);
      setTimeout(() => projectsRef.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 600);
    }
  }, []);

  return (
    <>
      <header className="hero">
        <nav>
          <strong>albert.dev</strong>
          <span>
            <a href="#about">About</a> · <a href="#projects">Projects</a>
          </span>
        </nav>
        <h1>Building playful, interactive interfaces.</h1>
        <p className="lede">Frontend & creative engineering. This page looks perfectly normal… for about a second.</p>
        <div className="controls">
          <button type="button" data-testid="replay" onClick={() => mascot.current?.send('REPLAY')}>
            ↺ Replay mascot
          </button>
          <button type="button" data-testid="dismiss" onClick={() => mascot.current?.send('ON_DISMISS')}>
            Hide mascot
          </button>
        </div>
      </header>

      <section id="about" className="about">
        <h2>About</h2>
        <p>
          The character in the corner is rendered by <code>@animatic/react</code> from layered vector art, a 17-bone skeleton,
          procedurally generated clips and a declarative state machine — all produced through the Animatic MCP tools.
        </p>
        <ol className="event-log" data-testid="event-log" aria-label="Mascot events">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ol>
      </section>

      <section id="projects" ref={projectsRef} className={revealed ? 'projects revealed' : 'projects'} data-testid="projects" data-revealed={revealed}>
        <h2>Projects</h2>
        <div className="grid">
          {PROJECTS.map((p) => (
            <article key={p.title}>
              <h3>{p.title}</h3>
              <p>{p.text}</p>
              <small>{p.tag}</small>
            </article>
          ))}
        </div>
      </section>

      <div className="mascot-dock">
        <AnimatedCharacter
          ref={mascot}
          character="/assets/albert/character.json"
          stateMachine="/assets/albert/state-machine.json"
          initialState="Hidden"
          reducedMotion={reduced === '1' ? true : reduced === '0' ? false : 'auto'}
          onEvent={onEvent}
        />
      </div>
    </>
  );
}
