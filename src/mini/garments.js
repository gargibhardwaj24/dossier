// The clothes. Each piece draws itself onto the raster in the colours of the look;
// which pieces a look has, and their cut, is data (see wardrobe.js).
const lerp = (a, b, t) => a + (b - a) * t;
const snap = (v) => Math.round(v * 2) / 2;

// ---------- tops ----------
// widths: half the width in px at each height, 0 at the neck to 1 at the hem.
// hem: how far below the hips it ends (soles are 17 below the hips).
export const CUTS = {
  coat: { hem: 4, widths: [[0, 3.2], [0.1, 5.2], [0.3, 6], [0.62, 5.8], [1, 7.4]] },
  long: { hem: 10, widths: [[0, 3.2], [0.08, 5.2], [0.24, 6], [0.48, 5.6], [1, 8.2]] },
  puffer: { hem: 1, sleeve: 0.5, widths: [[0, 4.4], [0.12, 6.2], [0.45, 7.1], [0.85, 6.9], [1, 5.8]] },
  sweater: { hem: 2, sleeve: 0.2, widths: [[0, 3.4], [0.12, 5.4], [0.5, 6.3], [0.84, 6.6], [1, 5.9]] },
  jacket: { hem: -1, widths: [[0, 3.6], [0.14, 5.6], [0.5, 6], [1, 5.6]] },
};

/** Half the width at a height between 0 and 1. */
function halfWidth({ widths }, v) {
  for (let i = 1; i < widths.length; i++) {
    const [v0, w0] = widths[i - 1];
    const [v1, w1] = widths[i];
    if (v <= v1) return lerp(w0, w1, (v - v0) / (v1 - v0));
  }
  return widths.at(-1)[1];
}

export function top(r, look, { hip, swing, front, legs }, neck) {
  const { id } = look.palette;
  const cut = CUTS[look.top.cut];
  const { closing = 'none', texture, trim } = look.top;
  const y0 = Math.round(neck.y);
  const y1 = Math.round(Math.min(hip.y + cut.hem, Math.max(legs[0].y, legs[1].y) - 2)); // never under the soles
  const spot = (u, v) => [
    lerp(neck.x, hip.x, Math.min(1, (v * (y1 - y0)) / 12)) + swing * Math.max(0, v - 0.6) * 2.5 + u * halfWidth(cut, v),
    y0 + v * (y1 - y0),
  ];
  const open = front ? 0 : 0.44;
  for (let y = y0; y <= y1; y++) {
    const v = (y - y0) / (y1 - y0);
    const [cx] = spot(0, v);
    const w = halfWidth(cut, v);
    const row = y - y0;
    for (let x = Math.round(cx - w); x <= Math.round(cx + w) - 1; x++) {
      const u = (x + 0.5 - cx) / w;
      let ramp = id.coat;
      let tone = front ? (u < -0.62 || u > 0.8 ? 1 : u > 0.12 ? 3 : 2) : u < -0.5 ? 1 : u > 0.3 ? 3 : 2;
      if (texture === 'quilt') {
        if (row % 3 === 2) tone = 1;
        else if (row % 3 === 0) tone = Math.min(4, tone + 1);
      } else if (texture === 'cable') {
        const braid = Math.abs(Math.abs(u - (front ? 0 : 0.25)) - 0.42) < 0.13;
        if (braid) tone = row % 3 === 0 ? 1 : Math.min(4, tone + 1);
        if (v > 0.86) tone = x & 1 ? Math.max(1, tone - 1) : tone;
      } else if (texture === 'fairisle') {
        if (row === 4 || row === 8) {
          if (x & 1) ramp = id.trim;
        } else if (row === 5 || row === 7) {
          if ((x + (row === 5 ? 0 : 2)) % 4 === 0) ramp = id.trim;
        } else if (row === 6 && (x & 1) === 0) ramp = id.trim;
        if (v > 0.86) tone = x & 1 ? 1 : 2;
      } else if (v > 0.93) tone = Math.max(1, tone - 1);
      if (trim === 'fur' && row >= y1 - y0 - 1) ramp = id.fluff;
      r.dot(x, y, ramp, ramp === id.fluff ? (((x + row) % 3) + 3) % 3 === 0 ? 2 : 3 : tone);
    }
  }
  // folds towards the hem, then whatever closes it
  if (!texture) {
    const from = cut.hem > 5 ? 0.6 : 0.74;
    for (const u of front ? [-0.5, 0.5] : [-0.12]) for (let v = from; v < 1; v += 0.05) r.dot(...spot(u, v), id.coat, 1);
  }
  if (closing !== 'none') {
    for (let v = 0.16; v <= 1; v += 0.04) r.dot(...spot(open, v), closing === 'zip' ? id.trim : id.coat, closing === 'zip' ? 3 : 1);
    if (trim === 'fur') for (let v = 0.16; v <= 1; v += 0.04) r.dot(...spot(open + 0.12, v), id.fluff, 3);
  }
  if (closing === 'double' || closing === 'single') {
    const sides = closing === 'single' ? [open + 0.18] : front ? [-0.24, 0.26] : [open + 0.2];
    for (let y = y0 + 6; y < Math.min(y1 - 1, y0 + 15); y += 3) for (const u of sides) r.dot(spot(u, (y - y0) / (y1 - y0))[0], y, id.trim, 3);
  }
  if (closing === 'belt') {
    const v = 10 / (y1 - y0);
    const w = halfWidth(cut, v);
    const [cx, y] = spot(0, v);
    for (let x = Math.round(cx - w); x <= Math.round(cx + w) - 1; x++) r.dot(x, y, id.trim, 2);
    const [bx] = spot(open + 0.12, v);
    r.dot(bx, y, id.trim, 4);
    for (const j of [1, 2, 3]) r.dot(bx + (j > 1 ? 1 : 0), y + j, id.trim, 2);
  }
  if (cut.hem > 2 && closing !== 'belt') {
    for (const u of front ? [-0.55, 0.5] : [-0.05]) {
      const [x] = spot(u, 11 / (y1 - y0)).map(Math.round);
      r.row(x - 1, x + 1, y0 + 11, id.coat, 1);
      r.row(x - 1, x + 1, y0 + 12, id.coat, 3);
    }
  }
}

/** A skirt, swinging a little behind the hips. */
export function skirt(r, look, hip, swing, front) {
  const { id } = look.palette;
  const { length, flare = 2, pattern = 'pleats' } = look.skirt;
  const y0 = Math.round(hip.y - 1);
  for (let j = 0; j <= length; j++) {
    const v = j / length;
    const w = 5.4 + flare * v;
    const cx = hip.x + swing * v * 2;
    for (let x = Math.round(cx - w); x <= Math.round(cx + w) - 1; x++) {
      const u = (x + 0.5 - cx) / w;
      let tone = u < (front ? -0.6 : -0.3) ? 1 : u > 0.25 ? 3 : 2;
      if (pattern === 'pleats') {
        if (Math.abs(((u * 3 + 6) % 1) - 0.5) < 0.17) tone = 1;
      } else if (pattern === 'plaid') {
        const a = (((x % 4) + 4) % 4) === 0;
        const b = (j + 1) % 4 === 0;
        if (a && b) tone = 4;
        else if (a || b) tone = 1;
      }
      r.dot(x, y0 + j, id.skirt, j === length ? Math.max(1, tone - 1) : tone);
    }
  }
}

// ---------- scarves and collars ----------
export function scarfTail(r, look, pts) {
  if (look.scarf !== 'long') return;
  const { id } = look.palette;
  const last = pts.length - 1;
  for (let i = 0; i < last; i++) {
    r.limb(snap(pts[i].x), snap(pts[i].y), snap(pts[i + 1].x), snap(pts[i + 1].y), 1.9, 1.9, id.scarf, {
      rim: true,
      pattern: (t, side, tone) => ((i * 2 + (t > 0.5 ? 1 : 0)) % 4 === 2 ? 4 : tone),
    });
  }
  const e = pts[last];
  const p = pts[last - 1];
  const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
  const ux = (e.x - p.x) / d;
  const uy = (e.y - p.y) / d;
  for (const k of [-1.3, 0, 1.3]) for (const j of [2, 3]) r.dot(e.x + ux * j - uy * k, e.y + uy * j + ux * k, id.scarf, k > 0 ? 2 : 3);
}

const WRAPS = {
  long: ['.14423333442.', '1142233334421', '1112222223331', '.11112222211.'],
  snood: ['.12333233332.', '1223332333231', '1122322333221', '1112233223311', '.11112222211.'],
  roll: ['..1223332...', '..1122332...'],
  fur: ['.3343433433.', '233433433432', '122333233321', '.1222322221.'],
};

export function neckwear(r, look, x, y) {
  const { id } = look.palette;
  const kind = look.scarf === 'none' ? (look.top.trim === 'fur' ? 'fur' : 'roll') : look.scarf;
  const ramp = kind === 'fur' ? id.fluff : kind === 'roll' ? id.knit ?? id.coat : id.scarf;
  const rows = WRAPS[kind];
  r.stamp(rows, Math.round(x) - 6, Math.round(y), { 1: [ramp, 1], 2: [ramp, 2], 3: [ramp, 3], 4: [ramp, 4] });
}

// ---------- hats ----------
/** Rows of a dome: `shape(j)` gives the half width j rows above the brim. */
function dome(r, cx, base, rows, half, paint) {
  for (let j = 0; j < rows; j++) {
    const w = half * Math.sqrt(1 - ((j + 0.4) / (rows + 0.6)) ** 2);
    for (let x = Math.round(cx - w); x <= Math.round(cx + w) - 1; x++) paint(x, base - j, (x + 0.5 - cx) / w, j, w);
  }
}

const HATS = {
  beanie(r, id, x, y, bob, front, hat) {
    const base = Math.round(y - 4);
    const cx = x - 0.5;
    if (hat.bobble !== false) r.disc(bob.x, bob.y, 3, id.bob);
    const shade = (u, j) => (u < -0.5 ? 1 : u > 0.2 && j > 0 ? 3 : 2);
    dome(r, cx, base - 4, 7, 9.4, (xx, yy, u, j) => r.dot(xx, yy, id.hat, shade(u, j)));
    // knitted ribs running up to the crown
    for (let j = 0; j < 7; j++) {
      const w = 9.4 * Math.sqrt(1 - ((j + 0.4) / 7.6) ** 2);
      for (let k = -2; k <= 3; k++) {
        const u = Math.sin((k - (front ? 0.5 : 0.1)) * 0.5);
        r.dot(cx + u * w, base - 4 - j, id.hat, Math.max(1, shade(u, j) - 1));
      }
    }
    for (let j = 0; j < 4; j++) {
      const w = 9.4 + (j === 0 || j === 3 ? 0 : 0.6);
      for (let xx = Math.round(cx - w); xx <= Math.round(cx + w) - 1; xx++) {
        const u = (xx + 0.5 - cx) / w;
        let tone = u < -0.55 ? 1 : u > 0.2 ? 3 : 2;
        if (((xx % 2) + 2) % 2) tone = Math.max(1, tone - 1);
        if (j === 0) tone = 1; // under the fold
        r.dot(xx, base - j, id.fold, j === 3 ? Math.min(3, tone + 1) : tone);
      }
    }
  },

  beret(r, id, x, y, bob, front) {
    const base = Math.round(y - 5);
    const cx = x - (front ? 2 : 2.5);
    r.row(Math.round(x - 8), Math.round(x + 7), base, id.hat, 1); // the band
    // a soft disc, slouching to one side
    const rows = [9.5, 11, 11.4, 11, 9.8, 7.6, 4.4];
    rows.forEach((w, j) => {
      const shift = -j * 0.35;
      for (let xx = Math.round(cx + shift - w); xx <= Math.round(cx + shift + w) - 1; xx++) {
        const u = (xx + 0.5 - cx - shift) / w;
        const lit = u * 0.5 + (j - 2.5) * 0.28;
        r.dot(xx, base - 1 - j, id.hat, j === 0 || u < -0.75 ? 1 : lit > 0.62 ? 3 : 2);
      }
    });
    r.row(Math.round(cx - 3), Math.round(cx - 2), base - 8, id.hat, 1);
  },

  muffs(r, id, x, y, bob, front) {
    const cx = x - 0.5;
    const base = Math.round(y - 1);
    // the band over the crown, then a fluffy pad on each ear
    for (let a = 0; a <= 40; a++) {
      const t = Math.PI * (a / 40);
      r.dot(cx - Math.cos(t) * 9.6, base - 1 - Math.sin(t) * 9.6, id.fold, a > 24 ? 3 : 2);
      r.dot(cx - Math.cos(t) * 8.8, base - 1 - Math.sin(t) * 8.9, id.fold, 1);
    }
    const fluff = { pattern: (t, side, tone) => tone };
    if (front) r.disc(cx + 9.3, base + 1.5, 3.6, id.hat, fluff);
    r.disc(cx - (front ? 9.3 : 5.5), base + 1.5, front ? 3.6 : 4, id.hat, { rim: !front });
  },

  band(r, id, x, y, bob, front) {
    const cx = x - 0.5;
    const base = Math.round(y - 2);
    for (let j = 0; j < 4; j++) {
      const w = 9.2 + (j === 1 || j === 2 ? 0.6 : 0);
      for (let xx = Math.round(cx - w); xx <= Math.round(cx + w) - 1; xx++) {
        const u = (xx + 0.5 - cx) / w;
        const twist = Math.abs(u - (front ? 0 : 0.35)) < 0.16;
        let tone = u < -0.55 ? 1 : u > 0.2 ? 3 : 2;
        if (((xx + j) % 3 + 3) % 3 === 0) tone = Math.max(1, tone - 1);
        r.dot(xx, base - j, id.hat, twist ? (j & 1 ? 1 : 3) : tone);
      }
    }
  },

  none() {},
};

export function hat(r, look, x, y, bob, front) {
  HATS[look.hat.kind](r, look.palette.id, x, y, bob, front, look.hat);
}
