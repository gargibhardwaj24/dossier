// Every way the figure can hold itself. A pose is plain numbers (art pixels and
// radians), so poses can be blended, and physics can push them around.
//   hip   where the hips are; standing is y = -17
//   lean  forward tilt of the back
//   head  offset of the head from its natural place
//   legs  [near, far] feet: ground point and tilt (+ = toes down)
//   arms  [near, far] hands, measured from their shoulder
//   front facing you instead of sideways ([left, right] limbs then)
//   eyes  'shut' | 'happy', mouth 'open'
export const HIP = -17;

const wrap = (t) => t - Math.floor(t);

/** Smooth loop through evenly spaced keys (each an array of numbers). */
function loop(keys, t) {
  const n = keys.length;
  const at = wrap(t) * n;
  const i = Math.floor(at);
  const f = at - i;
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => keys[(i + k + n) % n]);
  return b.map((_, j) => b[j] + 0.5 * f * (c[j] - a[j] + f * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + f * (3 * (b[j] - c[j]) + d[j] - a[j]))));
}

// one foot through a running stride: x, y, tilt
const STRIDE = [
  [8, -1.5, -0.35], // heel strikes
  [4, 0, 0], // weight on
  [-1.5, 0, 0], // passing under
  [-7, -0.8, 0.5], // pushing off
  [-11, -6, 1.15], // leg trails
  [-7.5, -10, 1.3], // heel kicks up
  [1, -9, 0.6], // knee drives through
  [7.5, -5.5, -0.1], // reaching
];
const PUMP = [
  [-6, 5], [-5, 6], [-1, 7.5], [3, 6], [5.5, 3], [5, 3.5], [1.5, 6.5], [-3, 6.5],
];
const foot = ([x, y, rot]) => ({ x, y, rot });
const hand = ([x, y]) => ({ x, y });

export function run(phase, effort = 1) {
  const bob = Math.cos((phase * 2 - 0.25) * Math.PI * 2);
  return {
    hip: { x: 0, y: HIP + 1 + bob * 1.4 },
    lean: 0.12 + 0.12 * effort,
    head: { x: 1, y: bob * 0.4 },
    swing: -1.2 * effort,
    legs: [foot(loop(STRIDE, phase)), foot(loop(STRIDE, phase + 0.5))],
    arms: [hand(loop(PUMP, phase)), hand(loop(PUMP, phase + 0.5))],
  };
}

export function stand(t) {
  const breath = Math.sin(t * 2.1);
  return {
    hip: { x: 0, y: HIP + (breath > 0.2 ? 0 : 0.5) },
    lean: 0,
    head: { x: 0, y: breath > 0.5 ? 0 : 0.4 },
    swing: 0,
    legs: [{ x: -3.2, y: 0, rot: 0 }, { x: 3.2, y: 0, rot: 0 }],
    arms: [{ x: -1.4, y: 9.9 }, { x: 1.4, y: 9.9 }],
    front: true,
  };
}

/** Standing side-on, the way a run faces. */
export function look(t) {
  const p = stand(t);
  p.front = false;
  p.lean = 0.03;
  p.legs = [{ x: -2.5, y: 0, rot: 0 }, { x: 2, y: 0, rot: 0 }];
  p.arms = [{ x: -1.5, y: 9.6 }, { x: 2.5, y: 9.4 }];
  return p;
}

export function wave(t) {
  const p = stand(t);
  const a = Math.sin(t * 13);
  p.arms[1] = { x: 5.5 + 2 * a, y: -7.5 + Math.abs(a) * 0.5 };
  p.lean = -0.03;
  p.eyes = 'happy';
  p.mouth = 'open';
  return p;
}

/** Warming cold hands at the mouth. */
export function chilly(t) {
  const p = stand(t);
  p.hip.x = Math.sin(t * 40) * 0.35;
  p.hip.y += 1;
  p.head = { x: 0, y: 1 };
  p.arms = [{ x: 5.4, y: -1 }, { x: -5.4, y: -1 }];
  p.eyes = 'shut';
  return p;
}

/** Knees bent: about to spring, or taking a landing. `k` 0…1 is how deep. */
export function crouch(k, back = 0) {
  return {
    hip: { x: -2.2 * k, y: HIP + 8.5 * k },
    lean: 0.05 + 0.5 * k,
    head: { x: 0.5 * k, y: 1.2 * k },
    swing: 0.8 * k,
    legs: [{ x: -3 - 1.5 * k, y: 0, rot: 0 }, { x: 3.5 + 1.5 * k, y: 0, rot: 0 }],
    arms: [{ x: -2 - 5.5 * back * k, y: 9.4 - 4 * k }, { x: 2.5 + 3.5 * (1 - back) * k - 3 * back * k, y: 9 - 5 * k }],
  };
}

/** In the air. `v` runs from -1 (shooting up) through 0 (the top) to 1 (dropping). */
export function air(v) {
  const up = Math.max(0, -v);
  const down = Math.max(0, v);
  const top = 1 - Math.abs(v);
  return {
    hip: { x: 0, y: HIP },
    lean: 0.18 * up - 0.06 * down + 0.08 * top,
    head: { x: 0.5 * up, y: 0.4 * down - 0.4 * up },
    swing: -0.6,
    legs: [
      { x: -5 * up - 5 * top - 3.5 * down, y: -0.5 * up - 7 * top - 4.5 * down, rot: 0.9 * up + 0.9 * top + 0.25 * down },
      { x: 4.5 * up + 5 * top + 5 * down, y: -9 * up - 8 * top - 3 * down, rot: 0.15 * up + 0.2 * top - 0.1 * down },
    ],
    arms: [
      { x: -5.5 * up - 6 * top - 8 * down, y: 5.5 * up + 2.5 * top - 4 * down },
      { x: 5 * up + 7 * top + 6.5 * down, y: -8 * up - 1 * top - 6.5 * down },
    ],
  };
}

/** Falling a long way, spread out on the wind. */
export function dive(t) {
  const a = Math.sin(t * 5.2);
  const b = Math.sin(t * 4.1 + 1);
  return {
    hip: { x: 0, y: HIP },
    lean: 0.05 * a,
    head: { x: 0, y: 0 },
    swing: 0,
    legs: [{ x: -8 + a, y: -7 + b, rot: 0.5 }, { x: 8 + b, y: -7.5 - a, rot: -0.5 }],
    arms: [{ x: -8, y: -6 + a * 1.2 }, { x: 8, y: -6 - b * 1.2 }],
    front: true,
    mouth: 'open',
  };
}

/** Sitting on an edge at y = 0, legs swinging over it. */
export function sit(t) {
  const a = Math.sin(t * 2.6);
  const b = Math.sin(t * 2.6 + 2.4);
  return {
    hip: { x: 0, y: -3 },
    lean: 0,
    head: { x: 0, y: a > 0 ? 0 : 0.4 },
    swing: 0,
    legs: [{ x: -3.4 + 0.6 * a, y: 9.5 - 1.4 * Math.max(0, a), rot: 0 }, { x: 3.4 + 0.6 * b, y: 9.5 - 1.4 * Math.max(0, b), rot: 0 }],
    arms: [{ x: -2.6, y: 8.6 }, { x: 2.6, y: 8.6 }],
    front: true,
  };
}

/** From one pose to another; `k` = 1 is all of `b`. */
export function blend(a, b, k) {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const mix = (p, q) => p + (q - p) * k;
  const pt = (p, q) => ({ x: mix(p.x, q.x), y: mix(p.y, q.y), ...('rot' in p ? { rot: mix(p.rot, q.rot) } : {}) });
  return {
    hip: pt(a.hip, b.hip), lean: mix(a.lean, b.lean), head: pt(a.head, b.head), swing: mix(a.swing, b.swing),
    legs: [pt(a.legs[0], b.legs[0]), pt(a.legs[1], b.legs[1])], arms: [pt(a.arms[0], b.arms[0]), pt(a.arms[1], b.arms[1])],
    front: k < 0.5 ? a.front : b.front, eyes: k < 0.5 ? a.eyes : b.eyes, mouth: k < 0.5 ? a.mouth : b.mouth,
  };
}
