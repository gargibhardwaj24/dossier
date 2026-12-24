import { useEffect, useRef, useState } from 'react';
import VariableFontText from '../VariableFontText';

/** "Sleigh Run" in candy canes, a Santa hat and a string of lights (see title.js). */
export default function SleighTitle() {
  const rootRef = useRef(null);
  const [plain, setPlain] = useState(false); // no WebGL: the site's usual heading

  useEffect(() => {
    let gone = false;
    let title = null;
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      import('./title.js')
        .then(({ createTitle }) => {
          if (gone) return;
          title = createTitle(rootRef.current, { reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches });
        })
        .catch((err) => {
          console.warn('[sleigh] plain heading:', err);
          if (!gone) setPlain(true);
        });
    }, { rootMargin: '90% 0px' });
    near.observe(rootRef.current);
    return () => {
      gone = true;
      near.disconnect();
      title?.dispose();
    };
  }, []);

  if (plain) return <VariableFontText as="h2" className="fw-heading" text="Sleigh Run" />;
  return (
    <h2 className="sleigh-heading" ref={rootRef} aria-label="Sleigh Run">
      {['sleigh', 'run'].map((word) => (
        <span key={word} className={`sleigh-word is-${word}`} aria-hidden="true">
          <canvas />
          <i /><i /><i />
        </span>
      ))}
    </h2>
  );
}
