// The little pixel figure that lives on the page.
export const MINI = {
  enabled: true,
  // Height on screen from boots to bobble, in CSS px (rounded so that every art
  // pixel covers a whole number of screen pixels).
  tall: 104,
  tallSmall: 74, // on phones
  // Which look it wears: null follows the weekday, 0 (Sunday) to 6 (Saturday) pins
  // one. Adding ?day=5 to the address shows that day's look, to try them out.
  day: null,
  // Game mode: how often it may fall off the page before the game is over.
  lives: 5,
  // and whether there are bugs in the page that want to throw it off.
  bugs: true,
};

// Everything it can stand on. `give` is how far a thing dips when landed on:
// light things (single letters) more than heavy ones; leave it out for things that
// are part of the page itself. `row` joins neighbours into one path. `within` is for
// what waits behind the page: it counts once that section has scrolled up to it.
// `shows` is for what fades in late: how far down the window (0 to 1) its top edge is
// when that starts. `pinned` is for what only turns up once the page has been scrolled
// to it, and stays put in the window for a while. `zone` is the stage it belongs to in
// game mode, and `bugs: 2` puts a bug on every second one.
export const STAGE = [
  { sel: '.dive-section', kind: 'edge', zone: 0 },
  { sel: '.dive-section', kind: 'dive-text', brief: true, zone: 0 },
  { sel: '.dive-journey-title', kind: 'text', give: 0.6, pinned: true, zone: 0 },
  { sel: '.hero-headline', kind: 'text', give: 0.6, exclude: '.hero-rotating-word', zone: 1, bugs: 2 },
  { sel: '.hero-rotating-word', kind: 'text', give: 1, dynamic: true, brief: true, zone: 1 },
  { sel: '.hero-vid-btn', kind: 'box', zone: 1 },
  { sel: '.roles-item', kind: 'text', give: 1, zone: 2, bugs: 2 },
  { sel: '.fw-heading .vft-letter', kind: 'text', give: 2, variable: true, row: 'works', zone: 3 },
  { sel: '.proj-slide', kind: 'box', give: 0.45, shows: 0.79, zone: 3, bugs: 1 },
  { sel: '.reveal-bg', kind: 'planet', pinned: true, zone: 4 },
  { sel: '.cr-heading', kind: 'text', give: 0.8, exclude: '.cr-rotate', pinned: true, zone: 5, bugs: 2 },
  { sel: '.cr-rotate', kind: 'text', give: 1, dynamic: true, brief: true, pinned: true, zone: 5 },
  { sel: '.cr-email', kind: 'text', give: 1, pinned: true, zone: 5 },
  { sel: '.footer-wordmark', kind: 'text', stretched: true, within: '.footer-reveal', pinned: true, zone: 6 },
];
// What the stages are called, in capital letters.
export const ZONES = ['THE DIVE', 'THE PITCH', 'THE ROLES', 'THE WORK', 'LOW GRAVITY', 'SAY HELLO', 'FINAL STAGE'];
