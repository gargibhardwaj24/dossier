// Draws one frame of the little figure from a pose, an outfit and the current
// shape of the hair and scarf. The figure stands with its soles at y = 0; y grows
// downwards and one unit is one art pixel. It is always drawn facing right (or
// towards you, when `pose.front` is set) and mirrored afterwards.
import { CUTS, hat, neckwear, scarfTail, skirt, top } from './garments';

export const FRAME = { w: 104, h: 96, ox: 52, oy: 78 };

// ---------- the head ----------
// skin 1-4 · hair a-e · brow o · lash X · iris I · white W · lips P Q · blush B · bindi R
const SIDE = [
  '......ccccccc......',
  '....ccdddddcccc....',
  '...ccddddcddddccc..',
  '..bccddccdccddddcc.',
  '.bccddccdc33cddddc.',
  '.bccdccdc33333cddcc',
  'bbccdccd3333333cdcc',
  'bbccccd33333333cccc',
  'bbcccc23oo3R3oo3ccc',
  'bbccc223333333333cc',
  '.bbcc22XXXX33XXX3c.',
  '.bbcc222XWX33WX33b.',
  '.bbccc22XXI33XI32b.',
  '..bbcc233II333I32..',
  '..bbcc2BB3Q33QBB2..',
  '..bbccc2333PP3332..',
  '...bbcc.2333332....',
  '...bbbc..11111.....',
];
const FRONT = [
  '.....ccccccccc.....',
  '...ccdddddddddcc...',
  '..ccddddcddddddcc..',
  '.bccdddcccccdddccb.',
  '.bcddccc333cccddcb.',
  'bbcdccc33333cccdcbb',
  'bbccccc33333cccccbb',
  'bbcccc3333333ccccbb',
  'bbccc3ooo3R3ooo3cbb',
  'bbcc233333333333cbb',
  'bbcc2XXXX333XXXX2bb',
  '.bcc23XWX333XWX32b.',
  '.bcc23XXI333XXI32b.',
  '.bbc233II333II332b.',
  '.bbc2BB3Q333Q3BB2b.',
  '..bccc333PPP333cc..',
  '..bbcc.2333332.cb..',
  '...bbb..11111..b...',
];

const keyOf = (id) => ({
  1: [id.skin, 1], 2: [id.skin, 2], 3: [id.skin, 3], 4: [id.skin, 4],
  a: [id.hair, 0], b: [id.hair, 1], c: [id.hair, 2], d: [id.hair, 3], e: [id.hair, 4],
  o: [id.hair, 2], X: [id.eye, 0], I: [id.eye, 1], W: [id.eye, 4],
  P: [id.lip, 2], Q: [id.lip, 1], R: [id.lip, 1], B: [id.lip, 4],
});

/** Eyes shut, eyes smiling, mouth open: drawn over the face. */
function expression(r, id, x, y, pose) {
  const { front, eyes, mouth } = pose;
  if (eyes === 'shut' || eyes === 'happy') {
    for (const [a, b] of front ? [[-5, -2], [2, 5]] : [[-3, 0], [3, 5]]) {
      for (let j = 1; j < 5; j++) r.row(x + a, x + b, y + j, id.skin, 3);
      const ends = eyes === 'happy' ? 3 : 2;
      r.row(x + a + 1, x + b - 1, y + (eyes === 'happy' ? 2 : 3), id.eye, 0);
      r.dot(x + a, y + ends, id.eye, 0);
      r.dot(x + b, y + ends, id.eye, 0);
    }
  }
  if (mouth === 'open') {
    const m = x + (front ? 0 : 1);
    r.row(m - 1, m + 1, y + 5, id.eye, 4); // teeth
    r.row(m - 1, m + 1, y + 6, id.lip, 1);
    r.dot(m - 2, y + 5, id.lip, 0);
    r.dot(m + 2, y + 5, id.lip, 0);
  }
}

// ---------- limbs ----------
/** Two-bone reach: where the knee or elbow goes. */
export function joint(ax, ay, bx, by, l1, l2, bend) {
  let dx = bx - ax;
  let dy = by - ay;
  let d = Math.hypot(dx, dy) || 1e-6;
  const max = l1 + l2 - 0.05;
  if (d > max) {
    bx = ax + (dx * max) / d;
    by = ay + (dy * max) / d;
    dx = bx - ax;
    dy = by - ay;
    d = max;
  }
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * bend;
  return { kx: ax + (dx * along) / d + (dy * off) / d, ky: ay + (dy * along) / d - (dx * off) / d, bx, by };
}
const snap = (v) => Math.round(v * 2) / 2;

// a boot flat on the ground, seen from the front
const BOOT = ['.2233.', '.1223.', '122233', '112223', 'ssssss'];
const lerp = (a, b, t) => a + (b - a) * t;

function leg(r, look, hx, hy, foot, dim, front) {
  const { id } = look.palette;
  const { shaft = 2.6, cuff = true } = look.boots;
  const c = Math.cos(foot.rot);
  const s = Math.sin(foot.rot);
  const k = joint(hx, hy, foot.x - s * 3, foot.y - c * 3.4, 6.8, 6.8, front ? foot.x < 0 ? -0.35 : 0.35 : 1);
  const opt = { rim: true, dim };
  r.limb(snap(hx), snap(hy), snap(k.kx), snap(k.ky), 2.7, 2.35, id.legs, opt);
  r.limb(snap(k.kx), snap(k.ky), snap(k.bx), snap(k.by), 2.35, 2.05, id.legs, opt);
  // boot: a shaft up the shin and a foot along `rot` (positive = toes down)
  const at = (x, y) => [k.bx + x * c - y * s, k.by + x * s + y * c];
  const up = Math.hypot(k.kx - k.bx, k.ky - k.by) || 1;
  const tx = k.bx + ((k.kx - k.bx) / up) * shaft;
  const ty = k.by + ((k.ky - k.by) / up) * shaft;
  r.limb(snap(tx), snap(ty), k.bx, k.by, 2.7, 2.5, id.boot, opt);
  const nx = -(k.ky - k.by) / up;
  const ny = (k.kx - k.bx) / up;
  const rimmed = () => {
    if (cuff) for (let i = -2.6; i <= 2.6; i += 0.5) r.dot(tx + nx * i, ty + ny * i, id.cuff, dim ? 1 : (front ? i < -0.5 : i > 0.5) ? 3 : 2);
  };
  if (front && Math.abs(foot.rot) < 0.15) {
    r.stamp(BOOT, Math.round(foot.x) - 3, Math.round(foot.y) - 5, {
      1: [id.boot, 1], 2: [id.boot, 2], 3: [id.boot, 3], s: [id.sole, 2],
    });
    rimmed();
    return;
  }
  const out = front ? (foot.x < 0 ? -1 : 1) : 0;
  const heel = front ? out * 1.4 - 0.7 : -0.7;
  const toe = front ? out * 1.4 + 0.7 : 3.4;
  r.limb(...at(heel, 1.5), ...at(toe, 1.9), 2.1, front ? 2.1 : 1.75, id.boot, opt);
  for (let i = heel - 1.9; i <= toe + (front ? 1.9 : 1.6); i += 0.5) r.dot(...at(i, 2.9), id.sole, dim ? 1 : 2);
  rimmed();
}

function arm(r, look, sx, sy, to, dim, bend, thin = 0) {
  const { id } = look.palette;
  const thick = thin - (CUTS[look.top.cut].sleeve ?? 0);
  const quilted = look.top.texture === 'quilt' ? { pattern: (t, side, tone) => (Math.abs(t - 0.5) < 0.12 ? 1 : tone) } : {};
  const k = joint(sx, sy, sx + to.x, sy + to.y, 5.4, 5.2, bend);
  const opt = { rim: true, dim };
  r.limb(snap(sx), snap(sy), snap(k.kx), snap(k.ky), 2.6 - thick, 2.4 - thick, id.coat, { ...opt, ...quilted });
  r.limb(snap(k.kx), snap(k.ky), snap(k.bx), snap(k.by), 2.4 - thick, 2.2 - thick / 2, id.coat, { ...opt, ...quilted });
  const d = Math.hypot(k.bx - k.kx, k.by - k.ky) || 1;
  const bare = look.hands === 'bare';
  r.disc(snap(k.bx + ((k.bx - k.kx) / d) * 1.6), snap(k.by + ((k.by - k.ky) / d) * 1.6), bare ? 1.7 : 2.1, bare ? id.skin : id.mitt, opt);
}

// ---------- hair ----------
function lock(r, look, pts, r0, r1, dim, flip = 1) {
  const { id } = look.palette;
  const last = pts.length - 1;
  for (let i = 0; i < last; i++) {
    // curls: the lock swells and narrows on its way down
    const ra = lerp(r0, r1, i / last) + (i % 2 ? 0.35 : -0.25);
    const rb = lerp(r0, r1, (i + 1) / last) + (i % 2 ? -0.25 : 0.35);
    r.limb(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, ra, rb, id.hair, {
      dim,
      pattern: (t, side, tone) => {
        const wave = Math.sin((i + t) * 1.9) * 0.45;
        const at = side * flip - wave;
        if (Math.abs(at) < 0.2) return Math.min(3, tone + 1);
        if (Math.abs(at - 0.62) < 0.2) return 1;
        return Math.min(2, tone);
      },
    });
  }
}

// ---------- putting it together ----------
/** Everything the hair and scarf hang from, for a pose. */
export function anchors({ hip, lean, head, front }) {
  const neck = { x: hip.x + Math.sin(lean) * 12, y: hip.y - Math.cos(lean) * 12 };
  const face = { x: Math.round(neck.x + (front ? 0 : 1) + head.x), y: Math.round(neck.y - 10 + head.y) };
  return {
    neck,
    face,
    back: { x: face.x - 6, y: face.y + 1 },
    side: { x: face.x - (front ? 7 : 5), y: face.y + (front ? 5 : 6) },
    far: { x: face.x + (front ? 6.5 : 6), y: face.y + (front ? 5 : 4) },
    tail: { x: neck.x + (front ? 3 : -4), y: neck.y + (front ? 2.5 : 1) },
    bob: { x: face.x - 0.5, y: face.y - 16.5 },
    // hair blown upwards goes round the face, never across it
    skull: front ? { x: face.x - 0.5, y: face.y - 2, r: 9.6 } : { x: face.x + 2.5, y: face.y, r: 7.6 },
  };
}

export function drawFigure(r, look, pose, strands) {
  const { hip, legs, arms, front } = pose;
  const { neck, face } = anchors(pose);
  const wide = front ? 6.4 : 0;
  r.clear();
  if (front) {
    lock(r, look, strands.back, 4.6, 2.6, 1);
    leg(r, look, hip.x + 2.6, hip.y, legs[1], 0, true);
    leg(r, look, hip.x - 2.6, hip.y, legs[0], 0, true);
    if (look.skirt) skirt(r, look, hip, pose.swing, true);
    top(r, look, pose, neck);
    scarfTail(r, look, strands.tail);
    r.stamp(FRONT, face.x - 10, face.y - 9, keyOf(look.palette.id));
  } else {
    arm(r, look, neck.x + 3, neck.y + 3.2, arms[1], 1, -1);
    lock(r, look, strands.far, 2.4, 1.5, 1);
    lock(r, look, strands.back, 5, 2.4, 1);
    leg(r, look, hip.x + 1.6, hip.y, legs[1], 1, false);
    leg(r, look, hip.x - 1.2, hip.y, legs[0], 0, false);
    if (look.skirt) skirt(r, look, hip, pose.swing, false);
    top(r, look, pose, neck);
    scarfTail(r, look, strands.tail);
    r.stamp(SIDE, face.x - 10, face.y - 9, keyOf(look.palette.id));
  }
  expression(r, look.palette.id, face.x, face.y, pose);
  neckwear(r, look, neck.x + (front ? 0 : 1), neck.y - 1);
  if (front) lock(r, look, strands.far, 2.7, 1.6, 0, -1);
  lock(r, look, strands.side, front ? 2.7 : 3, front ? 1.6 : 1.5, 0);
  if (front) arm(r, look, neck.x + wide, neck.y + 3.8, arms[1], 0, -1, 0.4);
  arm(r, look, neck.x - (wide || 2.4), neck.y + 3.7, arms[0], 0, front ? 1 : -1, front ? 0.4 : 0);
  hat(r, look, face.x, face.y, strands.bob, front);
  r.outline();
}
