import { useRef } from 'react';
import { lettering, picture } from './pixels';

// Red console controls: a cross that says PLAY and four round buttons to steer
// with. Each is a flat face on a darker side that it sinks into when pressed.

/** Pixel lettering centred on a point. `size` is how big one pixel is. */
function Word({ children, x = 0, y = 0, size }) {
  const { d, width, height } = lettering(children);
  return <path className="is-ink" d={d} transform={`translate(${x - (width * size) / 2} ${y - (height * size) / 2}) scale(${size})`} />;
}

const CROSS = 'M81 0h18a18 18 0 0 1 18 18v45h45a18 18 0 0 1 18 18v18a18 18 0 0 1-18 18h-45v45a18 18 0 0 1-18 18h-18a18 18 0 0 1-18-18v-45h-45a18 18 0 0 1-18-18v-18a18 18 0 0 1 18-18h45v-45a18 18 0 0 1 18-18z';

/**
 * The one big button. `word` is what it does right now: PLAY, PAUSE or AGAIN.
 * Browsers only send a click for the first finger on the screen, so a thumb that
 * taps PAUSE while the other one steers is heard by itself.
 */
export function PlayCross({ word, onPress, ...props }) {
  const heard = useRef(-1e4);
  return (
    <button
      type="button"
      className="sleigh-cross"
      onPointerUp={(e) => {
        if (e.isPrimary) return;
        heard.current = e.timeStamp;
        onPress();
      }}
      onClick={(e) => {
        if (e.timeStamp - heard.current > 500) onPress();
      }}
      {...props}
    >
      <svg viewBox="0 0 180 190" aria-hidden="true">
        <path className="is-side" d={CROSS} transform="translate(0 10)" />
        <g className="is-top">
          <path d={CROSS} />
          <Word x={90} y={90} size={2.13}>{word}</Word>
        </g>
      </svg>
    </button>
  );
}

const WAYS = [
  { way: 'up', x: 96, y: 32, words: [['UP', 0, 1.74]] },
  { way: 'left', x: 32, y: 96, words: [['LEFT', 0, 1.12]] },
  { way: 'right', x: 160, y: 96, words: [['RIGHT', 0, 1.06]] },
  { way: 'down', x: 96, y: 160, words: [['DO', -9.4, 1.36], ['WN', 9.4, 1.36]] },
];

/**
 * Hold a button to steer that way, slide to another without letting go, or press
 * between two for both. The game itself presses them down (`is-down`), so they
 * move with the keyboard too.
 */
export function SteerPad({ ref, onSteer }) {
  const steer = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = ((e.clientY - r.top) / r.height) * 2 - 1;
    const [across, down] = Math.hypot(x, y) > 0.2 ? [Math.abs(x) / 2, Math.abs(y) / 2] : [9, 9]; // dead in the middle
    onSteer({ up: -y > across, down: y > across, left: -x > down, right: x > down });
  };
  return (
    <svg
      ref={ref}
      className="sleigh-pad"
      viewBox="0 0 192 198"
      role="img"
      aria-label="Steer with the arrow keys or W, A, S and D"
      onPointerDown={(e) => {
        if (e.button) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        steer(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) steer(e);
      }}
      onLostPointerCapture={() => onSteer({})}
    >
      {WAYS.map(({ way, x, y, words }) => (
        <g key={way} data-way={way} transform={`translate(${x} ${y})`}>
          <circle className="is-side" cy="6" r="32" />
          <g className="is-top">
            <circle r="32" />
            {words.map(([word, dy, size]) => <Word key={word} y={dy} size={size}>{word}</Word>)}
          </g>
        </g>
      ))}
    </svg>
  );
}

export function PixelIcon({ name }) {
  const { d, width, height } = picture(name);
  return <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true"><path d={d} /></svg>;
}
