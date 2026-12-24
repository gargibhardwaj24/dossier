import { useCallback, useEffect, useRef, useState } from 'react';
import { WINTER } from '../winter/config';
import SleighTitle from './SleighTitle';
import './sleigh.css';

const store = {
  get: (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // private mode
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // nothing to do: the score just isn't remembered
    }
  },
};
const number = (n) => n.toLocaleString('en-US');

const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const Heart = ({ full }) => (
  <svg className={`sleigh-heart${full ? '' : ' is-lost'}`} viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
    <path d="M12 20.5C5 15.6 2.5 12 2.5 8.4 2.5 5.5 4.7 3.5 7.3 3.5c1.9 0 3.6 1 4.7 2.8 1.1-1.8 2.8-2.8 4.7-2.8 2.6 0 4.8 2 4.8 4.9 0 3.6-2.5 7.2-9.5 12.1Z" />
  </svg>
);
const Keys = ({ letters, label }) => (
  <span className={`sleigh-keys ${letters ? 'is-letters' : 'is-arrows'}`} role="img" aria-label={label}>
    {['up', 'left', 'down', 'right'].map((way, i) => (
      <kbd key={way} className={`is-${way}`}>
        {letters ? <span>{letters[i]}</span> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5 18.5 16h-13z" /></svg>}
      </kbd>
    ))}
  </span>
);
const MainButton = ({ children, ...props }) => (
  <button type="button" className="sleigh-main" {...props}>
    <span className="sleigh-main-icon">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 6.8v10.4l8.4-5.2z" /></svg>
    </span>
    <span>{children}</span>
  </button>
);

/** A little arcade break after the projects: Santa, his reindeer and a busy sky. */
export default function SleighRun() {
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  const scoreRef = useRef(null);
  const giftsRef = useRef(null);
  const mainButton = useRef(null);
  const game = useRef(null);
  const [phase, setPhase] = useState('loading');
  const [lives, setLives] = useState(3);
  const [star, setStar] = useState(false);
  const [result, setResult] = useState(null);
  const [best, setBest] = useState(() => Number(store.get('sleigh-best')) || 0);
  const [sound, setSound] = useState(() => store.get('sleigh-sound') === 'on');
  const [full, setFull] = useState(false);

  // fetched as the section comes near, not with the rest of the page
  useEffect(() => {
    if (!WINTER.enabled) return;
    let gone = false;
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      import('./game.js')
        .then(({ mountSleigh }) => {
          if (gone) return;
          game.current = mountSleigh({
            canvas: canvasRef.current,
            box: boxRef.current,
            reduced,
            onPhase: (to, end) => {
              setPhase(to);
              if (to !== 'over') return;
              const old = Number(store.get('sleigh-best')) || 0;
              if (end.score > old) store.set('sleigh-best', String(end.score));
              setBest(Math.max(old, end.score));
              setResult({ ...end, record: end.score > old && old > 0 });
            },
            // the score changes many times a second, so it skips React
            onHud: (h) => {
              if (scoreRef.current) scoreRef.current.textContent = number(h.score);
              if (giftsRef.current) giftsRef.current.textContent = h.gifts;
              setLives(h.lives);
              setStar(h.star);
            },
          });
          setPhase('demo');
        })
        .catch((err) => {
          console.warn('[sleigh] could not start:', err);
          if (!gone) setPhase('failed');
        });
    }, { rootMargin: '90% 0px' });
    near.observe(boxRef.current);
    return () => {
      gone = true;
      near.disconnect();
      game.current?.dispose();
      game.current = null;
    };
  }, []);

  useEffect(() => {
    game.current?.setSound(sound);
  }, [sound, phase]);

  // the snow layer runs at half speed during play and leaves the game the rest
  useEffect(() => {
    document.documentElement.classList.toggle('is-sleigh-playing', phase === 'playing');
    return () => document.documentElement.classList.remove('is-sleigh-playing');
  }, [phase]);

  // Enter always does the obvious thing; while playing no button holds focus
  useEffect(() => {
    if (phase === 'playing') boxRef.current?.focus({ preventScroll: true });
    if (phase === 'paused' || phase === 'over') mainButton.current?.focus({ preventScroll: true });
  }, [phase]);

  const play = () => {
    // bring the whole box on screen before the first obstacle arrives
    const r = boxRef.current.getBoundingClientRect();
    if (!full && (r.top < 0 || r.bottom > window.innerHeight)) {
      const offset = -Math.max(0, (window.innerHeight - r.height) / 2);
      if (window.__lenis) window.__lenis.scrollTo(boxRef.current, { offset, duration: 0.6 });
      else window.scrollBy({ top: r.top + offset, behavior: 'smooth' });
    }
    game.current?.start();
  };

  // ---------- full screen ----------
  const toggleFull = useCallback(() => {
    const box = boxRef.current;
    if (document.fullscreenElement === box) document.exitFullscreen();
    else if (box.requestFullscreen) box.requestFullscreen().catch(() => setFull((f) => !f));
    else setFull((f) => !f); // iPhone: fill the window instead
  }, []);
  useEffect(() => {
    const onChange = () => {
      setFull(document.fullscreenElement === boxRef.current);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('is-sleigh-full', full);
    if (full) window.__lenis?.stop();
    else {
      window.__lenis?.start();
      game.current?.pause(); // everything just changed size
    }
    return () => document.documentElement.classList.remove('is-sleigh-full');
  }, [full]);
  useEffect(() => {
    if (phase !== 'playing' && phase !== 'paused' && phase !== 'over') return;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.code === 'KeyF') toggleFull();
      // the browser does this itself when it's a real full screen
      if (e.code === 'Escape' && !document.fullscreenElement) setFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, toggleFull]);

  if (!WINTER.enabled) return null;
  const live = phase === 'playing' || phase === 'paused' || phase === 'over';
  return (
    <section className="sleigh-section" id="sleigh-run" aria-label="Sleigh Run, a small game">
      <SleighTitle />
      <p className="sleigh-lede">Santa&rsquo;s running late. Dodge what&rsquo;s in the way and grab the presents.</p>

      <div className={`sleigh-frame is-${phase}${full ? ' is-full' : ''}${star ? ' is-star' : ''}`} ref={boxRef} tabIndex={-1}>
        <div className="sleigh-box">
          <canvas className="sleigh-canvas" ref={canvasRef} aria-label="Santa's sleigh flying over a snowy village" />
        </div>

        {live && (
          <div className="sleigh-hud">
            <div className="sleigh-lives" role="img" aria-label={`${lives} of 3 lives left`}>
              {[1, 2, 3].map((n) => <Heart key={n} full={n <= lives} />)}
            </div>
            <div className="sleigh-tally">
              <span className="sleigh-score" ref={scoreRef}>0</span>
              <span className="sleigh-gifts">
                <Icon><path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2 0-4.5-.6-4.5-2.5C7.5 3.2 8.6 3 9.3 3 11 3 12 5 12 7Zm0 0c2 0 4.5-.6 4.5-2.5C16.5 3.2 15.4 3 14.7 3 13 3 12 5 12 7Z" /></Icon>
                <span ref={giftsRef}>0</span>
              </span>
            </div>
          </div>
        )}

        {phase === 'demo' && (
          <div className="sleigh-start">
            <Keys label="Steer with the arrow keys" />
            <MainButton onClick={play}>Play</MainButton>
            <Keys letters="WASD" label="or with W, A, S and D" />
          </div>
        )}
        {phase === 'playing' && !result && <p className="sleigh-touch">Drag anywhere to steer</p>}
        {phase === 'paused' && (
          <div className="sleigh-card">
            <p className="sleigh-title">Paused</p>
            <MainButton ref={mainButton} onClick={() => game.current?.resume()}>Keep going</MainButton>
          </div>
        )}
        {phase === 'over' && result && (
          <div className="sleigh-card is-over" role="status">
            <p className="sleigh-title">Merry Crashmas</p>
            <p className="sleigh-final">{number(result.score)}</p>
            <p className="sleigh-note">
              {number(result.distance)} m and {result.gifts} {result.gifts === 1 ? 'present' : 'presents'}
              <br />
              {result.record ? 'That’s your new best!' : `Your best: ${number(best)}`}
            </p>
            <MainButton ref={mainButton} onClick={play}>Play again</MainButton>
          </div>
        )}
        {phase === 'failed' && <p className="sleigh-card sleigh-note">This game needs WebGL, which your browser has turned off.</p>}

        {phase !== 'loading' && phase !== 'failed' && (
          <div className="sleigh-tools">
            {(phase === 'playing' || phase === 'paused') && (
              <button
                type="button"
                onClick={() => (phase === 'paused' ? game.current?.resume() : game.current?.pause())}
                aria-label={phase === 'paused' ? 'Resume' : 'Pause'}
                title={phase === 'paused' ? 'Resume (P)' : 'Pause (P)'}
              >
                <Icon>{phase === 'paused' ? <path d="M7 4.5v15l12-7.5z" /> : <path d="M8 5v14M16 5v14" />}</Icon>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                store.set('sleigh-sound', sound ? 'off' : 'on');
                setSound(!sound);
              }}
              aria-pressed={sound}
              aria-label="Sound"
              title={sound ? 'Turn sound off' : 'Turn sound on'}
            >
              <Icon>
                <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
                {sound ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /> : <path d="m16 9.5 5 5M21 9.5l-5 5" />}
              </Icon>
            </button>
            <button type="button" onClick={toggleFull} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen (F)' : 'Full screen (F)'}>
              <Icon>
                {full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
              </Icon>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
