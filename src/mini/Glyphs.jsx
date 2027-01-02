// The pixel pictures and the pixel lettering on the game's controls.
import { ARROW, HEART, LOUD, SHADE, SHINE, SILENT, SPEAKER } from './drawings';
import { TALL, spell } from './font';

const TURN = { up: 0, right: 90, down: 180, left: 270 };

/** The pixels marked with one of `marks`, as an SVG path, one unit to the pixel. */
const blocks = (rows, marks = '#') =>
  rows
    .map((row, y) => [...row.matchAll(new RegExp(`[${marks}]+`, 'g'))].map((m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`).join(''))
    .join('');

export function Arrow({ way }) {
  return (
    <svg className="game-arrow" viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden="true">
      <path d={blocks(ARROW)} transform={`rotate(${TURN[way]} 4 4)`} />
    </svg>
  );
}

/** Breaks in two when it is lost; what stays behind is its place. */
export function Heart({ lost }) {
  const half = (side) => (
    <g className={`is-${side}`}>
      <path className="is-red" d={blocks(HEART, side === 'left' ? 'L' : 'R')} />
      <path className={side === 'left' ? 'is-shine' : 'is-shade'} d={blocks(side === 'left' ? SHINE : SHADE)} />
    </g>
  );
  return (
    <svg className={`game-heart${lost ? ' is-lost' : ''}`} viewBox="0 0 9 8" shapeRendering="crispEdges" aria-hidden="true">
      <path className="is-place" d={blocks(HEART, 'LR')} />
      {half('left')}
      {half('right')}
    </svg>
  );
}

export function Speaker({ on }) {
  return (
    <svg className="game-speaker" viewBox="0 0 11 8" shapeRendering="crispEdges" aria-hidden="true">
      <path d={blocks(SPEAKER)} />
      <path className={on ? 'is-loud' : 'is-silent'} d={blocks(on ? LOUD : SILENT)} />
    </svg>
  );
}

/** A text in the game's own letters, `size` px to the pixel. */
export function Lettering({ size = 2, children }) {
  const { runs, w } = spell(children.toUpperCase());
  return (
    <svg className="game-lettering" width={w * size} height={TALL * size} viewBox={`0 0 ${w} ${TALL}`} shapeRendering="crispEdges" role="img" aria-label={children}>
      <path d={runs.map(([x, y, n]) => `M${x} ${y}h${n}v1h-${n}z`).join('')} />
    </svg>
  );
}
