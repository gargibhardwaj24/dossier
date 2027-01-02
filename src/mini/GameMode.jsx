import { useEffect, useRef, useState } from 'react';
import { MINI } from './config';
import { Arrow, Heart, Lettering, Speaker } from './Glyphs';
import { wantsSound } from './sound';
import './game.css';

const KEYS = {
  ArrowUp: 'up', KeyW: 'up', Space: 'up',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowDown: 'down', KeyS: 'down',
  ArrowRight: 'right', KeyD: 'right',
};
const NAMES = { up: 'Jump', left: 'Run left', down: 'Drop down', right: 'Run right' };
const WAYS = Object.keys(NAMES);
const LIVES = Array.from({ length: MINI.lives }, (_, i) => i);
// the keyboard belongs to these while they are open
const OPEN = '.menu-overlay.is-open, .hero-modal, .fw-modal';

const left = (lives) => (lives === 1 ? '1 life left' : `${lives} lives left`);
const result = (lives) => {
  if (lives === MINI.lives) return 'without losing a life';
  return lives === 1 ? 'on your last life' : `with ${left(lives)}`;
};

/**
 * Two keys, a finger and the mouse can all hold the same arrow down: it stays down
 * until the last one has let go. `press(way, down)` hears about every change.
 */
function createHolds(press) {
  const by = new Map(); // who holds something → which way
  const down = (way) => [...by.values()].includes(way);
  const hold = (who, way = null) => {
    const was = by.get(who) ?? null;
    if (was === way) return;
    if (way) by.set(who, way);
    else by.delete(who);
    if (was) press(was, down(was));
    if (way) press(way, true);
  };
  return { hold, has: (who) => by.has(who), letGo: () => [...by.keys()].forEach((who) => hold(who)) };
}

/** The switch for game mode, and while it is on: lives, arrows, and the game's screen. */
export default function GameMode({ engine, game, onPlay }) {
  const { on, lives, over, finished } = game;
  const face = useRef(null);
  const toggle = useRef(null);
  const pad = useRef(null);
  const holds = useRef(null);
  const again = useRef(null);
  const screen = useRef(null);
  const hearts = useRef(null);
  const [hint, setHint] = useState(false);
  const [loud, setLoud] = useState(wantsSound);

  useEffect(() => engine.screen(screen.current), [engine]);

  // the figure keeps clear of the switch, and the page of what the buttons cover
  useEffect(() => {
    const place = () => {
      engine.portrait(face.current);
      const s = toggle.current.getBoundingClientRect();
      const wide = pad.current.offsetWidth > window.innerWidth * 0.7;
      engine.place({
        sign: on ? null : { left: s.left, right: s.right, top: s.top },
        covered: on && wide ? window.innerHeight - pad.current.offsetTop : 0,
      });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [engine, on]);

  useEffect(() => {
    if (!on) return;
    let hide = setTimeout(() => setHint(false), 10000);
    let moved = false;
    const mine = createHolds((way, down) => {
      engine.press(way, down);
      pad.current?.querySelector(`[data-way=${way}]`).classList.toggle('is-down', down);
      if (moved) return;
      moved = true;
      clearTimeout(hide);
      hide = setTimeout(() => setHint(false), 2600);
    });
    holds.current = mine;

    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector(OPEN)) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      if (e.code === 'Escape') return onPlay(false);
      const way = KEYS[e.code];
      if (!way) return;
      // the space bar presses the button that has the focus, but not by being held
      if (e.code === 'Space' && !e.repeat && e.target.closest?.('button, a')) return;
      e.preventDefault();
      if (!e.repeat) mine.hold(e.code, way);
    };
    const onKeyUp = (e) => mine.hold(e.code);
    const onHide = () => document.hidden && mine.letGo();
    window.addEventListener('keydown', onKeyDown, true); // before an open menu hears it and closes
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', mine.letGo);
    document.addEventListener('visibilitychange', onHide);
    document.documentElement.classList.add('is-mini-playing');
    return () => {
      clearTimeout(hide);
      mine.letGo();
      holds.current = null;
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', mine.letGo);
      document.removeEventListener('visibilitychange', onHide);
      document.documentElement.classList.remove('is-mini-playing');
    };
  }, [engine, on, onPlay]);

  useEffect(() => {
    if (!over) return;
    again.current.focus({ preventScroll: true });
    window.__lenis?.stop(); // nothing to see behind it
    return () => window.__lenis?.start();
  }, [over]);

  useEffect(() => {
    if (!on || lives === MINI.lives || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    hearts.current.animate({ translate: ['0', '-7px 2px', '6px -2px', '-4px', '3px 1px', '0'] }, { duration: 340, easing: 'steps(6)' });
  }, [on, lives]);

  const flip = (e) => {
    if (e.detail) e.currentTarget.blur(); // clicked: the space bar is for jumping now
    setHint(!on);
    onPlay(!on);
  };

  /** Which button a finger is on. It may slide from one to the next. */
  const aim = (e) => {
    for (const key of pad.current.children) {
      const r = key.getBoundingClientRect();
      if (Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) < r.width * 0.62) return key.dataset.way;
    }
    return null;
  };
  const letGo = (e) => holds.current?.hold(e.pointerId);

  const tone = `game${on ? ' is-on' : ''}${on && lives === 1 ? ' is-last' : ''}${over ? ' is-over' : ''}`;
  return (
    <div className={tone}>
      <div className="game-alarm" />
      <canvas ref={screen} className="game-screen" aria-hidden="true" />
      <div className="game-bar">
        <button ref={toggle} type="button" className="game-switch" role="switch" aria-checked={on} onClick={flip}>
          <span className="game-track">
            <span className="game-knob">
              <canvas ref={face} />
            </span>
          </span>
          Game mode
        </button>
        <div ref={hearts} className="game-lives" role="img" aria-label={left(lives)} aria-hidden={!on}>
          {LIVES.map((i) => <Heart key={i} lost={i >= lives} />)}
        </div>
        <button
          type="button"
          className="game-sound"
          aria-label="Sound"
          aria-pressed={loud}
          tabIndex={on ? 0 : -1}
          onClick={(e) => {
            if (e.detail) e.currentTarget.blur();
            setLoud(!loud);
            engine.sound(!loud);
          }}
        >
          <Speaker on={loud} />
        </button>
      </div>

      <div
        ref={pad}
        className="game-pad"
        onPointerDown={(e) => {
          if (e.button) return;
          const key = e.target.closest('[data-way]');
          key.setPointerCapture(e.pointerId);
          holds.current?.hold(e.pointerId, key.dataset.way);
        }}
        onPointerMove={(e) => {
          if (!holds.current?.has(e.pointerId)) return;
          const way = aim(e);
          if (way) holds.current.hold(e.pointerId, way);
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onLostPointerCapture={letGo}
        onContextMenu={(e) => e.preventDefault()}
      >
        {WAYS.map((way) => (
          <button key={way} type="button" className="game-key" data-way={way} aria-label={NAMES[way]} tabIndex={-1}>
            <span><Arrow way={way} /></span>
          </button>
        ))}
      </div>

      <p className={`game-note${on && hint && !over ? ' is-up' : ''}`} aria-hidden="true">
        <span><Arrow way="left" /><Arrow way="right" /> Run</span>
        <span><Arrow way="up" /> Jump</span>
        <span><Arrow way="down" /> Drop down</span>
        <span><Heart /> Don’t fall off</span>
      </p>
      <div className={`game-over${over ? ' is-up' : ''}`} role="dialog" aria-label="Game over" inert={!over}>
        <button ref={again} type="button" className="game-again" onClick={() => engine.again()}>
          <span><Lettering>Insert coin</Lettering></span>
        </button>
        <button type="button" className="game-leave" onClick={() => onPlay(false)}><Lettering>Back to the page</Lettering></button>
      </div>

      <p className="game-news" role="status">
        {on && (finished ? `You made it to the end ${result(lives)}.` : over ? 'Game over.' : `Game mode is on. ${left(lives)}.`)}
      </p>
    </div>
  );
}
