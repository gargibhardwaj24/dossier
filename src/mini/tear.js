// The glitch: tears the page that is really there into strips, and pulls its red and
// its cyan apart. It is a filter on the root element, the only place where a filter
// leaves everything that is pinned to the window where it is.
const SVG = 'http://www.w3.org/2000/svg';
const STRIPS = 7;
const RATE = 1 / 6; // s between two different tears. More than 3 flashes a second are dangerous for some people
const SLOW = 0.1; // s a frame may take; some browsers do this without the graphics card
const { min, random, round } = Math;

const make = (tag, attrs, ...inside) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...inside);
  return el;
};
const only = (from, r, g, b, result) =>
  make('feColorMatrix', { in: from, result, values: `${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0` });

/** `still` is an element that is fixed to the top of the window. */
export function createTear(still) {
  const root = document.documentElement;
  const shift = (from, result) => make('feOffset', { in: from, result, dx: 0, dy: 0 });
  const strips = Array.from({ length: STRIPS }, (_, i) => shift('page', `strip${i}`));
  const red = shift('torn', 'left');
  const cyan = shift('torn', 'right');
  const down = shift('SourceGraphic', 'down');
  const over = shift('SourceGraphic', 'over');
  const merge = (result, ...from) => make('feMerge', { result }, ...from.map((name) => make('feMergeNode', { in: name })));
  const filter = make(
    'filter',
    { id: 'game-tear', filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' },
    down, over, merge('page', 'down', 'over'), // rolling, like a television that lost its hold
    ...strips, merge('torn', 'page', ...strips.map((_, i) => `strip${i}`)),
    red, only('left', 1, 0, 0, 'red'),
    cyan, only('right', 0, 1, 1, 'cyan'),
    make('feBlend', { in: 'red', in2: 'cyan', mode: 'screen' }),
  );
  const host = make('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' }, filter);

  const torn = strips.map(() => ({ dx: 0, v: 0 })); // how far each is out of place, and drifting

  let on = false;
  let works = true;
  let wait = 0;
  let late = 0;
  const set = (el, attrs) => {
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  };

  function off() {
    if (!on) return;
    on = false;
    root.style.filter = '';
  }

  return {
    off,
    /** Call it every frame: `power` (0 to 1) says how badly it is torn, `split` how many
     *  px red and cyan are apart, `roll` how far down the picture slipped (0 to 1), and
     *  `now` whether to tear it anew; by itself it does that 6 times a second.
     *  False if this browser can't do it. */
    step(dt, power, split, { roll = 0, now = null } = {}) {
      if (!works) return false;
      if (power <= 0 && split < 0.5) {
        off();
        return true;
      }
      const w = window.innerWidth;
      const h = window.innerHeight;
      const y = window.scrollY;
      if (!on) {
        if (!host.isConnected) document.body.append(host);
        on = true;
        wait = late = 0;
        set(filter, { x: 0, y, width: w, height: h });
        root.style.filter = 'url(#game-tear)';
        // pinned things must not have moved
        works = Math.abs(still.getBoundingClientRect().top) < 2;
      } else late = dt > SLOW ? late + 1 : 0;
      if (!works || late > 3) {
        works = false;
        off();
        return false;
      }
      set(filter, { x: 0, y, width: w, height: h });
      // what goes out at the bottom comes in again at the top
      const from = round(roll * h);
      set(down, { x: 0, y: y + from, width: w, height: h - from, dy: from });
      set(over, { x: 0, y: from ? y : y - 9, width: w, height: from || 1, dy: from - h });
      wait -= dt;
      if (!(now ?? wait <= 0)) {
        torn.forEach((s, i) => {
          s.dx += s.v * dt;
          if (s.v) set(strips[i], { dx: round(s.dx) });
        });
        return true;
      }
      wait = RATE;
      const some = round(power * STRIPS + random() * 0.8);
      strips.forEach((strip, i) => {
        const way = i < some ? (random() < 0.5 ? -1 : 1) : 0;
        const tall = way ? 4 + random() ** 2.2 * h * 0.2 : 1;
        // two of them slide on
        torn[i] = { dx: way * (0.03 + random() * 0.14 * power) * min(w, 1200), v: i < 2 ? way * (40 + 160 * power) : 0 };
        set(strip, { x: 0, y: round(y + random() * (h - tall)), width: w, height: round(tall), dx: round(torn[i].dx) });
      });
      const apart = split * (0.7 + random() * 0.6);
      set(red, { dx: -apart, dy: power > 0.5 ? round((random() - 0.5) * 5) : 0 });
      set(cyan, { dx: apart });
      return true;
    },
    dispose() {
      off();
      host.remove();
    },
  };
}
