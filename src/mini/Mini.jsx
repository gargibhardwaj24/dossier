import { useCallback, useEffect, useRef, useState } from 'react';
import GameMode from './GameMode';
import { MINI } from './config';
import './mini.css';

const IDLE = { on: false, lives: MINI.lives, over: false, finished: false };

/**
 * A little pixel figure that lives on the page: it runs along the headlines and
 * cards and hops from one to the next as you scroll, or wherever the arrows say
 * once game mode is switched on. Rendered inside .site-main.
 */
export default function Mini({ active }) {
  const ref = useRef(null);
  const [engine, setEngine] = useState(null);
  const [game, setGame] = useState(IDLE);

  useEffect(() => {
    if (!active || !MINI.enabled) return;
    let cancelled = false;
    let made = null;
    import('./engine.js')
      .then(({ createMini }) => {
        if (cancelled) return;
        made = createMini({
          canvas: ref.current,
          reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          tell: (news) => setGame((g) => ({ ...g, ...news })),
        });
        setEngine(made);
      })
      .catch((err) => console.warn('[mini] disabled:', err));
    return () => {
      cancelled = true;
      made?.dispose();
      setEngine(null);
      setGame(IDLE);
    };
  }, [active]);

  const play = useCallback(
    (on) => {
      setGame(on ? { ...IDLE, on } : IDLE);
      engine.play(on);
    },
    [engine],
  );

  if (!MINI.enabled) return null;
  return (
    <>
      {engine && <GameMode engine={engine} game={game} onPlay={play} />}
      <canvas className="mini" ref={ref} aria-hidden="true" />
    </>
  );
}
