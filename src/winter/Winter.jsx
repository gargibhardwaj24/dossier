import { useEffect, useRef } from 'react';
import { WINTER } from './config';
import './winter.css';

/**
 * Snow layer. Rendered inside .site-main so it shares that stacking context:
 * above the content and nav, below the menu, modals and scroll cue.
 */
export default function Winter({ active }) {
  const hostRef = useRef(null);
  const hintRef = useRef(null);

  useEffect(() => {
    if (!active || !WINTER.enabled) return;
    let cancelled = false;
    let engine = null;
    import('./engine.js')
      .then(({ createWinter }) => {
        if (cancelled) return;
        engine = createWinter({
          host: hostRef.current,
          hintEl: hintRef.current,
          reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        });
      })
      // No WebGL? The site simply stays snowless.
      .catch((err) => console.warn('[winter] disabled:', err));
    return () => {
      cancelled = true;
      engine?.dispose();
    };
  }, [active]);

  if (!WINTER.enabled) return null;
  return (
    <div className="winter" ref={hostRef} aria-hidden="true">
      <span className="winter-hint" ref={hintRef}>
        drag the snow to roll a snowball
      </span>
    </div>
  );
}
