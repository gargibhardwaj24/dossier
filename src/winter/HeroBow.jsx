import { useEffect, useRef } from 'react';
import { WINTER } from './config';

/**
 * Wraps one headline letter in a 3D ribbon. The letter stays real text; the
 * bow is two canvases either side of it (see bow.js). Sizing is all in em, so
 * it follows the headline at every breakpoint, and living inside the headline
 * means it lifts and fades with it for free.
 */
export default function HeroBow({ children }) {
  const anchorRef = useRef(null);
  const backRef = useRef(null);
  const frontRef = useRef(null);

  useEffect(() => {
    if (!WINTER.enabled) return;
    let cancelled = false;
    let bow = null;
    import('./bow.js')
      .then(({ createBow }) => {
        if (cancelled) return;
        bow = createBow({
          back: backRef.current,
          front: frontRef.current,
          anchor: anchorRef.current,
          reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        });
      })
      .catch((err) => console.warn('[winter] no bow:', err));
    return () => {
      cancelled = true;
      bow?.dispose();
    };
  }, []);

  if (!WINTER.enabled) return children;
  return (
    <span className="bow-anchor" ref={anchorRef}>
      <canvas className="hero-bow hero-bow-back" ref={backRef} aria-hidden="true" />
      {children}
      <canvas className="hero-bow hero-bow-front" ref={frontRef} aria-hidden="true" />
    </span>
  );
}
