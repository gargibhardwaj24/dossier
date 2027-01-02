// Seasonal layer: snow, snowballs, the headline bow, the footer firecrackers and
// the sleigh game.
// Flip `enabled` to false after the holidays and none of it is even downloaded.
export const WINTER = {
  enabled: true,

  // The Santa sleigh game after the projects. Off for now; true brings it back.
  game: false,

  // Flakes per million px² of viewport, and the hard cap.
  flakeDensity: 170,
  flakeMax: 360,

  // Seconds for a bare ledge to grow most of its snow back.
  regrowSeconds: 26,

  // Largest snowball you can roll (radius, px).
  ballMax: 36,

  // Canvas resolution cap. Snow is soft, so 1.75 looks the same as 3.
  maxDpr: 1.75,
};

// Everything that catches snow. `depth` is how deep the snow can get: a
// fraction of the font size for text, px for boxes. Small text (nav labels, the
// email address) is left out: at that size the snow reads as accents.
export const LEDGES = [
  { sel: '.nav-menu svg line:first-child', kind: 'box', depth: 4 },
  // Top edge of the panel that slides over the portrait: at rest it sits on
  // the bottom of the first screen, so it reads as snow on the ground.
  { sel: '.dive-section', kind: 'edge', depth: 58, drift: true },
  { sel: '.dive-section', kind: 'dive-text', depth: 0.2 },
  { sel: '.dive-journey-title', kind: 'text', depth: 0.2 },
  { sel: '.hero-headline', kind: 'text', depth: 0.2, exclude: '.hero-rotating-word' },
  { sel: '.hero-bow-front', kind: 'alpha', depth: 8 },
  { sel: '.hero-vid-btn', kind: 'box', depth: 17 },
  { sel: '.hero-rotating-word', kind: 'text', depth: 0.2, dynamic: true },
  { sel: '.roles-item', kind: 'text', depth: 0.19 },
  { sel: '.fw-heading .vft-letter', kind: 'text', depth: 0.19, variable: true },
  { sel: '.proj-slide', kind: 'box', depth: 30, drift: true },
  { sel: '.sleigh-word canvas', kind: 'alpha', depth: 11 },
  { sel: '.sleigh-box', kind: 'box', depth: 26, drift: true },
  { sel: '.cr-heading', kind: 'text', depth: 0.19, exclude: '.cr-rotate' },
  { sel: '.cr-rotate', kind: 'text', depth: 0.16, dynamic: true },
  { sel: '.footer-wordmark', kind: 'text', depth: 0.1, stretched: true },
];

// Clicks and hovers on these sit above the snow and must never be hijacked.
export const OVERLAYS = '.menu-overlay, .hero-modal, .fw-modal, .hero-scroll-cue, .sleigh-frame, .game';
