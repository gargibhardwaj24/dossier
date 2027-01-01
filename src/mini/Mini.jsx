import { useEffect, useRef } from 'react';
import { MINI } from './config';
import './mini.css';

/**
 * A little pixel figure that lives on the page: it runs along the headlines and
 * cards and hops from one to the next as you scroll. Rendered inside .site-main.
 */
export default function Mini({ active }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!active || !MINI.enabled) return;
    let cancelled = false;
    let engine = null;
    import('./engine.js')
      .then(({ createMini }) => {
        if (cancelled) return;
        engine = createMini({
          canvas: ref.current,
          reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        });
      })
      .catch((err) => console.warn('[mini] disabled:', err));
    return () => {
      cancelled = true;
      engine?.dispose();
    };
  }, [active]);

  if (!MINI.enabled) return null;
  return <canvas className="mini" ref={ref} aria-hidden="true" />;
}
