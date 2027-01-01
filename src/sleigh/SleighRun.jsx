import { useCallback, useEffect, useRef, useState } from 'react';
import { WINTER } from '../winter/config';
import { PixelIcon, PlayCross, SteerPad } from './Controls';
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
const SHOWN = WINTER.enabled && WINTER.game;
const number = (n) => n.toLocaleString('en-US');

const Present = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2 0-4.5-.6-4.5-2.5C7.5 3.2 8.6 3 9.3 3 11 3 12 5 12 7Zm0 0c2 0 4.5-.6 4.5-2.5C16.5 3.2 15.4 3 14.7 3 13 3 12 5 12 7Z" />
  </svg>
);
const Heart = ({ full }) => (
  <svg className={`sleigh-heart${full ? '' : ' is-lost'}`} viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
    <path d="M12 20.5C5 15.6 2.5 12 2.5 8.4 2.5 5.5 4.7 3.5 7.3 3.5c1.9 0 3.6 1 4.7 2.8 1.1-1.8 2.8-2.8 4.7-2.8 2.6 0 4.8 2 4.8 4.9 0 3.6-2.5 7.2-9.5 12.1Z" />
  </svg>
);

/** A little arcade break after the projects: Santa, his reindeer and a busy sky. */
export default function SleighRun() {
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  const scoreRef = useRef(null);
  const giftsRef = useRef(null);
  const crossRef = useRef(null);
  const padRef = useRef(null);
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
    if (!SHOWN) return;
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
            pad: padRef.current,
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

  // While someone plays, the page rests so the game gets the frames: its snow runs at
  // half speed and its background video is hidden. After a crash it waits for the
  // sleigh to come to a stop.
  useEffect(() => {
    const { classList } = document.documentElement;
    classList.toggle('is-sleigh-playing', phase === 'playing' || phase === 'over');
    const stopped = phase === 'over' && setTimeout(() => classList.remove('is-sleigh-playing'), 2400);
    return () => {
      clearTimeout(stopped);
      classList.remove('is-sleigh-playing');
    };
  }, [phase]);

  // Enter always presses the cross, except while playing: then no button holds focus
  useEffect(() => {
    if (phase === 'playing') boxRef.current?.focus({ preventScroll: true });
    if (phase === 'paused' || phase === 'over') crossRef.current?.focus({ preventScroll: true });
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
  const live = phase === 'playing' || phase === 'paused' || phase === 'over';
  useEffect(() => {
    if (!live) return;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.code === 'KeyF') toggleFull();
      // the browser does this itself when it's a real full screen
      if (e.code === 'Escape' && !document.fullscreenElement) setFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [live, toggleFull]); // not `phase`: Esc also pauses, and would take this away before its turn

  if (!SHOWN) return null;
  const [word, action] = { playing: ['PAUSE', 'Pause'], paused: ['PLAY', 'Keep going'], over: ['AGAIN', 'Play again'] }[phase] || ['PLAY', 'Play'];
  const press = () => {
    if (phase === 'playing') game.current?.pause();
    else if (phase === 'paused') game.current?.resume();
    else play();
  };
  return (
    <section className="sleigh-section" id="sleigh-run" aria-label="Sleigh Run, a small game">
      <SleighTitle />
      <p className="sleigh-lede">Santa&rsquo;s running late. Dodge what&rsquo;s in the way and grab the presents. <span>Steer with the arrow keys or WASD.</span></p>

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
                <Present />
                <span ref={giftsRef}>0</span>
              </span>
            </div>
          </div>
        )}

        {phase === 'playing' && !result && <p className="sleigh-touch">Drag anywhere to steer</p>}
        {phase === 'paused' && (
          <div className="sleigh-card">
            <p className="sleigh-title">Paused</p>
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
          </div>
        )}
        {phase === 'failed' && <p className="sleigh-card sleigh-note">This game needs WebGL, which your browser has turned off.</p>}

        <div className="sleigh-deck">
          <PlayCross ref={crossRef} word={word} aria-label={action} onPress={press} />
          <SteerPad ref={padRef} onSteer={(ways) => game.current?.steer(ways)} />
        </div>
        {phase !== 'loading' && phase !== 'failed' && (
          <div className="sleigh-tools">
            <button
              type="button"
              onClick={() => {
                store.set('sleigh-sound', sound ? 'off' : 'on');
                game.current?.setSound(!sound, true);
                setSound(!sound);
              }}
              aria-pressed={sound}
              aria-label="Sound"
              title={sound ? 'Turn sound off' : 'Turn sound on'}
            >
              <PixelIcon name={sound ? 'loud' : 'quiet'} />
            </button>
            <button type="button" onClick={toggleFull} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen (F)' : 'Full screen (F)'}>
              <PixelIcon name={full ? 'shrink' : 'expand'} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
