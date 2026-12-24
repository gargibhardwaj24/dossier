// Blocky lettering and icons for the game's controls. Drawn by hand, because a
// whole font is a lot to load for seven words. Everything is made of blocks:
// [x, y, width, height]. Letters are 11 pixels tall with strokes 3 thick.

const LETTERS = {
  A: [[2, 0, 7, 3], [0, 2, 3, 9], [8, 2, 3, 9], [3, 6, 5, 3]],
  D: [[0, 0, 9, 3], [0, 3, 3, 5], [8, 2, 3, 7], [0, 8, 9, 3]],
  E: [[0, 0, 11, 3], [0, 3, 3, 5], [3, 4, 6, 3], [0, 8, 11, 3]],
  F: [[0, 0, 11, 3], [0, 3, 3, 8], [3, 4, 6, 3]],
  G: [[2, 0, 9, 3], [0, 2, 3, 7], [2, 8, 9, 3], [6, 5, 5, 3], [8, 5, 3, 6]],
  H: [[0, 0, 3, 11], [8, 0, 3, 11], [3, 4, 5, 3]],
  I: [[0, 0, 3, 11]],
  L: [[0, 0, 3, 9], [2, 8, 9, 3]],
  N: [[0, 0, 3, 11], [2, 2, 3, 3], [4, 4, 3, 3], [6, 6, 3, 3], [8, 0, 3, 11]],
  O: [[2, 0, 7, 3], [0, 2, 3, 7], [8, 2, 3, 7], [2, 8, 7, 3]],
  P: [[0, 0, 9, 3], [0, 3, 3, 8], [8, 2, 3, 5], [3, 6, 6, 3]],
  R: [[0, 0, 9, 3], [0, 3, 3, 8], [8, 2, 3, 5], [3, 6, 6, 3], [8, 8, 3, 3]],
  S: [[2, 0, 9, 3], [0, 2, 3, 4], [2, 4, 7, 3], [8, 5, 3, 4], [0, 8, 9, 3]],
  T: [[0, 0, 11, 3], [4, 3, 3, 8]],
  U: [[0, 0, 3, 9], [8, 0, 3, 9], [2, 8, 7, 3]],
  W: [[0, 0, 3, 9], [6, 2, 3, 7], [12, 0, 3, 9], [2, 8, 11, 3]],
  Y: [[0, 0, 3, 5], [8, 0, 3, 5], [2, 4, 3, 3], [6, 4, 3, 3], [4, 6, 3, 5]],
};

const SPEAKER = [[0, 4, 3, 5], [3, 3, 2, 7], [5, 1, 2, 11]];
const PICTURES = {
  loud: [...SPEAKER, [9, 4, 2, 5], [12, 2, 2, 9]],
  quiet: [...SPEAKER, [9, 3.5, 2, 2], [13, 3.5, 2, 2], [11, 5.5, 2, 2], [9, 7.5, 2, 2], [13, 7.5, 2, 2]],
  expand: [[0, 0, 5, 2], [0, 0, 2, 5], [8, 0, 5, 2], [11, 0, 2, 5], [0, 11, 5, 2], [0, 8, 2, 5], [8, 11, 5, 2], [11, 8, 2, 5]],
  shrink: [[3, 0, 2, 5], [0, 3, 5, 2], [8, 0, 2, 5], [8, 3, 5, 2], [3, 8, 2, 5], [0, 8, 5, 2], [8, 8, 2, 5], [8, 8, 5, 2]],
};

const right = (blocks) => Math.max(...blocks.map(([x, , w]) => x + w));
const draw = (blocks, dx = 0) => blocks.map(([x, y, w, h]) => `M${x + dx} ${y}h${w}v${h}h${-w}z`).join('');

/** A word as an SVG path, one unit to the pixel. */
export function lettering(word) {
  let width = -1;
  let d = '';
  for (const letter of word) {
    d += draw(LETTERS[letter], width + 1);
    width += 1 + right(LETTERS[letter]);
  }
  return { d, width, height: 11 };
}

/** An icon as an SVG path: loud, quiet, expand or shrink. */
export const picture = (name) => ({ d: draw(PICTURES[name]), width: right(PICTURES[name]), height: 13 });
