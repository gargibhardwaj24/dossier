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
};

// Everything it can stand on. `give` is how far a thing dips when landed on:
// light things (single letters) more than heavy ones; leave it out for things that
// are part of the page itself. `row` joins neighbours into one path. `within` is for
// what waits behind the page: it counts once that section has scrolled up to it.
// `shows` is for what fades in late: how far down the window (0 to 1) its top edge is
// when that starts.
export const STAGE = [
  { sel: '.dive-section', kind: 'edge' },
  { sel: '.dive-section', kind: 'dive-text', brief: true },
  { sel: '.dive-journey-title', kind: 'text', give: 0.6 },
  { sel: '.hero-headline', kind: 'text', give: 0.6, exclude: '.hero-rotating-word' },
  { sel: '.hero-rotating-word', kind: 'text', give: 1, dynamic: true, brief: true },
  { sel: '.hero-vid-btn', kind: 'box' },
  { sel: '.roles-item', kind: 'text', give: 1 },
  { sel: '.fw-heading .vft-letter', kind: 'text', give: 2, variable: true, row: 'works' },
  { sel: '.proj-slide', kind: 'box', give: 0.45, shows: 0.79 },
  { sel: '.reveal-bg', kind: 'planet' },
  { sel: '.cr-heading', kind: 'text', give: 0.8, exclude: '.cr-rotate' },
  { sel: '.cr-rotate', kind: 'text', give: 1, dynamic: true, brief: true },
  { sel: '.cr-email', kind: 'text', give: 1 },
  { sel: '.footer-wordmark', kind: 'text', stretched: true, within: '.footer-reveal' },
];
