// Turns a DOM element into the outline that falling snow would meet first:
// for every column, the y of the topmost solid pixel. Text is rasterised with
// the page's own fonts at the exact glyph positions the browser laid out, so
// snow settles in the bowl of a U, on the foot of an L, in the notch of a Y.

let canvas;
let ctx;
function surface2d(w, h) {
  if (!canvas) {
    canvas = document.createElement('canvas');
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  }
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return ctx;
}

const familyName = (stack) => stack.split(',')[0].trim().replace(/["']/g, '');

// index.css sets `font-synthesis: none`, but canvas would happily fake an
// oblique. Only ask for italic when a real italic face is loaded.
function realStyle(cs) {
  if (cs.fontStyle === 'normal') return 'normal';
  const name = familyName(cs.fontFamily);
  for (const f of document.fonts) {
    if (f.style !== 'normal' && f.family.replace(/["']/g, '') === name) return cs.fontStyle;
  }
  return 'normal';
}

function fontOf(cs, variable) {
  const size = parseFloat(cs.fontSize);
  // Variable headings rest at wght 820 / wdth 151 (see VariableFontText).
  const weight = variable ? 820 : cs.fontWeight;
  return {
    size,
    css: `${realStyle(cs)} ${weight} ${size}px ${cs.fontFamily}`,
    stretch: variable ? 'ultra-expanded' : 'normal',
    upper: cs.textTransform === 'uppercase',
  };
}

function applyFont(c, font) {
  c.font = font.css;
  if ('fontStretch' in c) c.fontStretch = font.stretch;
}

/** Every visible glyph under `root`: character, left edge and baseline, relative to root. */
function readGlyphs(root, { exclude, variable } = {}) {
  const box = root.getBoundingClientRect();
  // offsetWidth is rounded, so a sub-pixel difference is not a transform
  const scale = Math.abs(box.width - root.offsetWidth) > 1.5 ? box.width / root.offsetWidth : 1;
  const c = surface2d(1, 1);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const glyphs = [];
  let node;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (exclude && parent.closest(exclude)) continue;
    const font = fontOf(getComputedStyle(parent), variable);
    applyFont(c, font);
    // browsers lay lines out on whole-pixel ascents
    const ascent = Math.round(c.measureText('H').fontBoundingBoxAscent);
    let i = 0;
    for (const raw of node.data) {
      range.setStart(node, i);
      range.setEnd(node, i + raw.length);
      i += raw.length;
      if (!raw.trim()) continue;
      const r = range.getBoundingClientRect();
      if (!r.width) continue;
      const ch = font.upper ? raw.toUpperCase() : raw;
      glyphs.push({
        ch,
        // a flexing letter is measured at its resting width, not its current one
        x: variable ? 0 : (r.left - box.left) / scale,
        w: variable ? c.measureText(ch).width : r.width / scale,
        baseline: (r.top - box.top) / scale + ascent,
        font,
      });
    }
  }
  return glyphs;
}

function groupLines(glyphs) {
  const lines = [];
  for (const g of glyphs) {
    const line = lines.find((l) => Math.abs(l.baseline - g.baseline) < g.font.size * 0.35);
    if (line) line.glyphs.push(g);
    else lines.push({ baseline: g.baseline, glyphs: [g] });
  }
  return lines;
}

const columnStep = (size) => (size < 40 ? 0.75 : size < 160 ? 1.5 : 2.5);

/** Topmost solid pixel per column of whatever is on the scratch canvas. */
function scanTop(c, cols, rows) {
  const { data } = c.getImageData(0, 0, cols, rows);
  const top = new Float32Array(cols).fill(Infinity);
  for (let x = 0; x < cols; x++) {
    for (let y = 0, p = x * 4 + 3; y < rows; y++, p += cols * 4) {
      if (data[p] > 110) {
        // the pixel above carries the anti-aliased remainder of the edge
        top[x] = y - (y > 0 ? data[p - cols * 4] / 255 : 0);
        break;
      }
    }
  }
  return top;
}

function rasterLine(line) {
  const size = Math.max(...line.glyphs.map((g) => g.font.size));
  const dx = columnStep(size);
  const ky = size < 40 ? 3 : 1.5;
  const x0 = Math.min(...line.glyphs.map((g) => g.x)) - size * 0.12;
  const x1 = Math.max(...line.glyphs.map((g) => g.x + g.w)) + size * 0.12;
  const y0 = line.baseline - size * 1.05;
  const cols = Math.ceil((x1 - x0) / dx);
  const rows = Math.ceil(size * 1.4 * ky);
  const c = surface2d(cols, rows);
  c.setTransform(1 / dx, 0, 0, ky, -x0 / dx, -y0 * ky);
  c.fillStyle = '#000';
  for (const g of line.glyphs) {
    applyFont(c, g.font);
    c.fillText(g.ch, g.x, g.baseline);
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  const base = scanTop(c, cols, rows);
  for (let i = 0; i < cols; i++) base[i] = base[i] / ky + y0;
  return { x0, dx, base, size, width: line.glyphs[0].w };
}

export function profileText(el, opts) {
  return groupLines(readGlyphs(el, opts)).map(rasterLine);
}

/**
 * The footer wordmark sits at scaleY(0) until you reach it, which flattens
 * every glyph rect. Measure an untransformed twin instead.
 */
export function profileStretched(el) {
  const twin = el.cloneNode(true);
  twin.style.transform = 'none';
  twin.style.position = 'fixed';
  twin.style.left = '0';
  twin.style.top = '0';
  twin.style.visibility = 'hidden';
  el.parentElement.appendChild(twin);
  const glyphs = readGlyphs(twin);
  const width = twin.offsetWidth;
  const height = twin.offsetHeight;
  twin.remove();
  const lines = groupLines(glyphs).map(rasterLine);

  // A mask of the letters, used by the fireworks as a depth occluder. The
  // wordmark stretches several times taller, so the mask is drawn taller too.
  const mask = document.createElement('canvas');
  const k = Math.min(1, 2048 / width);
  const ky = Math.min(k * 4, 1600 / height);
  mask.width = Math.round(width * k);
  mask.height = Math.round(height * ky);
  const c = mask.getContext('2d');
  c.setTransform(k, 0, 0, ky, 0, 0);
  c.fillStyle = '#fff';
  for (const g of glyphs) {
    applyFont(c, g.font);
    c.fillText(g.ch, g.x, g.baseline);
  }
  return { lines, mask, width, height };
}

/** "DELVE IN" lives in an SVG mask, so its glyphs come from the SVG text API. */
export function profileSvgText(textEl) {
  const cs = getComputedStyle(textEl);
  const size = parseFloat(textEl.getAttribute('font-size')) || 140;
  const font = {
    size,
    css: `${textEl.getAttribute('font-weight') || cs.fontWeight} ${size}px ${cs.fontFamily}`,
    stretch: 'normal',
  };
  const c = surface2d(1, 1);
  applyFont(c, font);
  const m = c.measureText('H');
  const ascent = m.fontBoundingBoxAscent / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
  const text = textEl.textContent;
  const glyphs = [];
  for (let i = 0; i < textEl.getNumberOfChars(); i++) {
    if (!text[i]?.trim()) continue;
    const e = textEl.getExtentOfChar(i);
    glyphs.push({ ch: text[i], x: e.x, w: e.width, baseline: e.y + e.height * ascent, font });
  }
  return groupLines(glyphs).map(rasterLine);
}

/** Flat top with rounded corners: cards, the inline video, the ground. */
export function profileBox(el, bleed = 0) {
  const width = (el.offsetWidth ?? el.getBoundingClientRect().width) + bleed * 2; // svg has no offset*
  const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const dx = width > 900 ? 2.5 : 1.5;
  const cols = Math.max(2, Math.ceil(width / dx));
  const base = new Float32Array(cols);
  for (let i = 0; i < cols; i++) {
    const x = (i + 0.5) * dx;
    const inset = Math.min(x, width - x);
    base[i] = inset < radius ? radius - Math.sqrt(Math.max(0, radius ** 2 - (radius - inset) ** 2)) : 0;
  }
  return [{ x0: -bleed, dx, base, size: 0 }];
}

/** Outline of a drawn <canvas> (the bow). Empty until it has painted. */
export function profileAlpha(el) {
  const w = el.clientWidth;
  const h = el.clientHeight;
  if (!w || !h || !el.width) return [];
  const dx = 1;
  const c = surface2d(w, h);
  c.drawImage(el, 0, 0, w, h);
  const base = scanTop(c, w, h);
  return base.some(Number.isFinite) ? [{ x0: 0, dx, base, size: 0 }] : [];
}
