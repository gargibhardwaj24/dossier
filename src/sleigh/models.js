import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Every character and prop, built from simple rounded shapes like clay toys.
// Each model is merged into one geometry: colour, how much snow settles on it
// and how much it glows are stored per vertex, so one material draws them all.

// ---------- the clay material ----------
export const look = {
  uSnow: { value: new THREE.Color('#f3f5ff') },
  uRim: { value: new THREE.Color('#ffb48a') },
  uRimPower: { value: 0.5 },
};

export function clay(options = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...options });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, look);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFx; varying vec2 vFx; varying vec3 vUp;')
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        vFx = aFx;
        vec3 up = objectNormal;
        #ifdef USE_INSTANCING
          up = mat3(instanceMatrix) * up;
        #endif
        vUp = mat3(modelMatrix) * up;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFx; varying vec3 vUp; uniform vec3 uSnow; uniform vec3 uRim; uniform float uRimPower;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float upward = normalize(vUp).y;
        diffuseColor.rgb = mix(diffuseColor.rgb, uSnow, smoothstep(0.3, 0.5, upward) * vFx.x);`)
      .replace('#include <opaque_fragment>', `
        float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight += uRim * edge * uRimPower * (0.35 + 0.65 * clamp(upward + 0.4, 0.0, 1.0)) * (1.0 - vFx.y);
        outgoingLight = mix(outgoingLight, vColor.rgb * 1.6, vFx.y);
        #include <opaque_fragment>`);
  };
  return m;
}

/** Soft additive light: quads that face the camera, brightest in the middle. */
export function haloMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uPower: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 aTint; varying vec2 vUv; varying vec4 vTint;
      void main() {
        vUv = uv * 2.0 - 1.0; vTint = aTint;
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec4 vTint; uniform float uPower;
      void main() {
        float d = clamp(1.0 - length(vUv), 0.0, 1.0);
        gl_FragColor = vec4(vTint.rgb * (d * d * d * 1.2) * vTint.a * uPower, 1.0);
      }`,
  });
}

/** @param {[number, number, number, number, string, number?][]} spots x, y, z, size, colour, strength */
export function halos(spots) {
  return mergeGeometries(spots.map(([x, y, z, size, hex, power = 1]) => {
    const g = new THREE.PlaneGeometry(size, size).translate(x, y, z);
    const c = new THREE.Color(hex);
    const tint = new Float32Array(16);
    for (let i = 0; i < 4; i++) tint.set([c.r, c.g, c.b, power], i * 4);
    g.setAttribute('aTint', new THREE.BufferAttribute(tint, 4));
    g.deleteAttribute('normal');
    return g;
  }));
}

// ---------- sculpting helpers ----------
const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const M = new THREE.Matrix4();
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

function part(g, color, { at = [0, 0, 0], rot = [0, 0, 0], scale = 1, snow = 0, glow = 0 } = {}) {
  const s = Array.isArray(scale) ? V(...scale) : V(scale, scale, scale);
  g.applyMatrix4(M.compose(V(...at), Q.setFromEuler(E.set(...rot)), s));
  const n = g.attributes.position.count;
  if (!g.attributes.color) {
    const c = new THREE.Color(color);
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  const fx = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) fx.set([snow, glow], i * 2);
  g.setAttribute('aFx', new THREE.BufferAttribute(fx, 2));
  g.deleteAttribute('uv');
  if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
  return g;
}
const ball = (r, color, opts, detail = 18) => part(new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7)), color, opts);
const pill = (r, length, color, opts) => part(new THREE.CapsuleGeometry(r, length, 5, 14), color, opts);
const rod = (r1, r2, h, color, opts, sides = 14) => part(new THREE.CylinderGeometry(r1, r2, h, sides), color, opts);
const ring = (r, tube, color, opts, arc = Math.PI * 2) => part(new THREE.TorusGeometry(r, tube, 8, 28, arc), color, opts);
const box = (w, h, d, color, opts) => part(new THREE.BoxGeometry(w, h, d), color, opts);
const tube = (points, r, color, opts, segments = 20) =>
  part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p))), segments, r, 8), color, opts);
const mirror = (make) => [make(1), make(-1)];

/** A slab with softened edges, for anything that would look harsh as a box. */
function slab(shape, depth, bevel, color, opts) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 14,
  }).translate(0, 0, -depth / 2 + bevel);
  return part(g, color, opts);
}
function rounded(w, h, r) {
  const s = new THREE.Shape();
  const [x, y] = [-w / 2, -h / 2];
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** A tube whose stripes are part of the mesh, so their edges stay sharp. */
export function candy(points, r, {
  stripes = 3, twist = 1.5, colors = ['#e0263f', '#fff6ec'], snow = 0, segments = 70, sides = 18,
  paint = (j) => Math.floor((j / sides) * stripes * 2) % 2, // which colour the jth strip round the tube is
} = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), false, 'catmullrom', 0.5);
  curve.arcLengthDivisions = segments * 3;
  const { normals, binormals } = curve.computeFrenetFrames(segments, false);
  const length = curve.getLength();
  const palette = colors.map((c) => new THREE.Color(c));
  const rows = segments + 1;
  const [pos, nor, col] = [0, 0, 0].map(() => new Float32Array(rows * sides * 2 * 3));
  const index = [];
  for (let i = 0; i < rows; i++) {
    const mid = curve.getPointAt(i / segments);
    const [n, b] = [normals[i], binormals[i]];
    for (let e = 0; e < sides * 2; e++) { // both edges of every strip
      const j = e >> 1;
      const a = ((j + (e & 1)) / sides) * Math.PI * 2 + (i / segments) * length * twist;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      const [x, y, z] = [n.x * cos + b.x * sin, n.y * cos + b.y * sin, n.z * cos + b.z * sin];
      const k = (i * sides * 2 + e) * 3;
      pos.set([mid.x + x * r, mid.y + y * r, mid.z + z * r], k);
      nor.set([x, y, z], k);
      palette[paint(j)].toArray(col, k);
      if (e & 1 && i < segments) {
        const [p, q] = [i * sides * 2 + e - 1, (i + 1) * sides * 2 + e - 1];
        index.push(p, p + 1, q, p + 1, q + 1, q);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  const tips = [0, 1].map((t) => ball(r, colors[t ? 1 : 0], { at: curve.getPointAt(t).toArray(), snow: 0 }, 14));
  return [part(g, null, { snow }), ...tips];
}

const RED = '#d8213b';
const DARK_RED = '#a3142c';
const CREAM = '#fff4e2';
const GOLD = '#f6bd4b';
const GREEN = '#2f8a5b';
const COAL = '#241a24';
const FUR = '#ffffff';

const merged = (parts) => mergeGeometries(parts.flat(9));

// ---------- reindeer ----------
export const HIPS = [
  [0.27, 0.5, 0.12], [0.27, 0.5, -0.12], // front
  [-0.27, 0.5, 0.12], [-0.27, 0.5, -0.12], // back
];
export const THIGH = 0.25;

export function deerBody() {
  const coat = '#a8683f';
  const pale = '#e3bd92';
  const horn = '#f0d29c';
  const antler = (side) => {
    const z = 0.09 * side;
    return [
      tube([[0.5, 1.26, z], [0.44, 1.42, z * 2], [0.45, 1.58, z * 2.9], [0.55, 1.7, z * 3.1]], 0.03, horn),
      tube([[0.445, 1.41, z * 1.95], [0.55, 1.47, z * 2.2], [0.6, 1.56, z * 2.2]], 0.024, horn, {}, 10),
      tube([[0.44, 1.53, z * 2.7], [0.34, 1.6, z * 3], [0.33, 1.7, z * 3]], 0.024, horn, {}, 10),
      ...[[0.55, 1.7, z * 3.1], [0.6, 1.56, z * 2.2], [0.33, 1.7, z * 3]].map((at) => ball(0.03, horn, { at }, 8)),
    ];
  };
  return merged([
    pill(0.215, 0.4, coat, { at: [-0.02, 0.68, 0], rot: [0, 0, Math.PI / 2 + 0.06], scale: [1.02, 1, 0.92] }),
    ball(0.2, pale, { at: [0.24, 0.63, 0], scale: [0.95, 1, 0.9] }),
    ball(0.225, coat, { at: [-0.24, 0.69, 0], scale: [1, 1, 0.94] }),
    pill(0.115, 0.26, coat, { at: [0.36, 0.92, 0], rot: [0, 0, -0.5] }),
    // head
    ball(0.185, coat, { at: [0.53, 1.13, 0], scale: [1.08, 0.98, 0.98] }),
    ball(0.125, pale, { at: [0.7, 1.07, 0], scale: [1.12, 0.86, 1] }),
    ball(0.045, COAL, { at: [0.82, 1.11, 0], scale: [0.8, 0.85, 1.2] }, 12),
    ...mirror((s) => ball(0.036, COAL, { at: [0.635, 1.19, 0.122 * s], scale: [0.8, 1.2, 0.7] }, 12)),
    ...mirror((s) => ball(0.012, '#ffffff', { at: [0.652, 1.212, 0.146 * s], glow: 0.6 }, 8)),
    ...mirror((s) => ball(0.038, '#ef9a8d', { at: [0.62, 1.09, 0.148 * s], scale: [1, 0.7, 0.4] }, 10)),
    ...mirror((s) => ball(0.075, coat, { at: [0.43, 1.23, 0.19 * s], rot: [0.5 * s, 0, 0.5], scale: [1.35, 0.55, 0.75] }, 12)),
    ...mirror((s) => ball(0.05, pale, { at: [0.445, 1.235, 0.205 * s], rot: [0.5 * s, 0, 0.5], scale: [1.25, 0.5, 0.6] }, 10)),
    ...mirror(antler),
    // tail, scarf, saddle, bells
    ball(0.085, FUR, { at: [-0.47, 0.8, 0], scale: [0.9, 1.15, 0.9] }, 12),
    ring(0.135, 0.055, RED, { at: [0.335, 0.87, 0], rot: [Math.PI / 2 - 0.02, 0.48, 0] }),
    pill(0.045, 0.16, RED, { at: [0.29, 0.72, 0.16], rot: [0.2, 0, 0.35], scale: [1.2, 1, 0.55] }),
    ring(0.222, 0.026, GOLD, { at: [0.12, 0.66, 0], rot: [0, Math.PI / 2, 0], scale: [0.94, 1.03, 1] }),
    pill(0.223, 0.13, GREEN, { at: [-0.1, 0.705, 0], rot: [0, 0, Math.PI / 2 + 0.06], scale: [1, 1, 0.93] }),
    ...[-0.12, 0, 0.12].map((z) => ball(0.032, GOLD, { at: [0.15, 0.45 + Math.abs(z) * 0.35, z], glow: 0.15 }, 10)),
  ]);
}
export const deerThigh = () => merged([pill(0.072, 0.17, '#a8683f', { at: [0, -0.11, 0] })]);
export const deerShin = () => merged([
  pill(0.045, 0.14, '#8a5230', { at: [0, -0.09, 0] }),
  rod(0.052, 0.062, 0.09, COAL, { at: [0.008, -0.2, 0] }, 10),
]);
export const nose = () => merged([ball(0.078, '#ff2b2b', { glow: 0.85 }, 14)]);

// ---------- Santa and the sleigh ----------
const present = (x, y, z, s, color, ribbon, rot = 0) => {
  const spin = { at: [x, y, z], rot: [0, rot, 0.06 * Math.sin(x * 9)] };
  const grow = (k) => ({ ...spin, scale: [s * k[0], s * k[1], s * k[2]] });
  return [
    part(new THREE.BoxGeometry(1, 1, 1), color, grow([1, 1, 1])),
    part(new THREE.BoxGeometry(1, 1, 1), ribbon, grow([0.2, 1.03, 1.03])),
    part(new THREE.BoxGeometry(1, 1, 1), ribbon, grow([1.03, 1.03, 0.2])),
  ];
};

export function sleighBody() {
  const s = new THREE.Shape();
  s.moveTo(-0.95, 0.4);
  s.lineTo(0.55, 0.36);
  s.bezierCurveTo(1.0, 0.36, 1.3, 0.62, 1.24, 1.0);
  s.bezierCurveTo(1.21, 1.2, 0.98, 1.22, 0.95, 1.06);
  s.bezierCurveTo(0.9, 0.84, 0.72, 0.78, 0.5, 0.78);
  s.lineTo(-0.05, 0.8);
  s.bezierCurveTo(-0.42, 0.84, -0.62, 1.08, -0.86, 1.4);
  s.bezierCurveTo(-1.0, 1.58, -1.32, 1.56, -1.34, 1.34);
  s.bezierCurveTo(-1.36, 1.0, -1.2, 0.5, -0.95, 0.4);

  const rim = [
    [1.24, 0.96], [1.2, 1.12], [1.06, 1.17], [0.95, 1.05], [0.84, 0.87], [0.66, 0.79], [0.35, 0.79], [0, 0.81], [-0.3, 0.88],
    [-0.55, 1.05], [-0.8, 1.34], [-0.98, 1.48], [-1.2, 1.5], [-1.33, 1.36],
  ];
  const bulbs = ['#ffd45e', '#7de3ff', '#ff8fa3', '#9dffa8'];
  return merged([
    slab(s, 1, 0.07, RED),
    slab(s, 1.02, 0.02, DARK_RED, { at: [0.02, 0.17, 0], scale: [0.72, 0.62, 1] }),
    ...mirror((k) => tube(rim.map(([x, y]) => [x, y, 0.47 * k]), 0.055, GOLD, { snow: 0.0 }, 60)),
    // runners
    ...mirror((k) => tube([
      [-1.42, 0.16, 0.4 * k], [-1.2, 0.06, 0.4 * k], [-0.6, 0.05, 0.4 * k], [0.7, 0.05, 0.4 * k], [1.2, 0.09, 0.4 * k],
      [1.58, 0.32, 0.4 * k], [1.62, 0.62, 0.4 * k], [1.42, 0.72, 0.4 * k], [1.32, 0.58, 0.4 * k],
    ], 0.045, GOLD, {}, 60)),
    ...mirror((k) => [-0.75, 0, 0.7].map((x) => rod(0.032, 0.032, 0.36, GOLD, { at: [x, 0.22, 0.4 * k], rot: [0, 0, x > 0.5 ? -0.25 : 0] }, 8))),
    // a string of lights along each side
    ...mirror((k) => Array.from({ length: 8 }, (_, i) => {
      const t = i / 7;
      return ball(0.045, bulbs[i % 4], { at: [lerp(-1.02, 0.98, t), 0.63 - Math.sin(((t * 3.5) % 1) * Math.PI) * 0.09 + (t < 0.2 ? 0.12 : 0), 0.535 * k], glow: 0.9 }, 10);
    })),
    // sack of presents
    ball(0.48, '#7b4a2c', { at: [-0.66, 1.3, 0], scale: [1.02, 0.96, 0.86] }, 22),
    ball(0.3, '#7b4a2c', { at: [-0.9, 1.56, 0.02], scale: [1, 0.9, 1] }),
    ring(0.27, 0.05, GOLD, { at: [-0.72, 1.72, 0], rot: [Math.PI / 2, 0.25, 0] }),
    ...present(-0.62, 1.88, 0.14, 0.27, '#3fae7a', CREAM, 0.5),
    ...present(-0.86, 1.92, -0.1, 0.3, '#4c7fe0', GOLD, 0.2),
    ...present(-0.7, 2.06, -0.08, 0.2, CREAM, RED, 0.9),
    ...candy([[-0.52, 1.7, -0.12], [-0.46, 2.05, -0.12], [-0.38, 2.2, -0.12], [-0.27, 2.16, -0.12], [-0.27, 2.06, -0.12]], 0.035, { twist: 14, stripes: 2, segments: 30, sides: 12 }),
  ]);
}
const lerp = (a, b, t) => a + (b - a) * t;

/** Origin at the seat. Hat and arms are separate so they can move. */
export function santaBody() {
  const skin = '#ffcfae';
  const curls = [
    [0.18, 0.62, 0.13, 0.11], [0.18, 0.62, -0.13, 0.11], [0.25, 0.55, 0.06, 0.12], [0.25, 0.55, -0.06, 0.12],
    [0.12, 0.7, 0.2, 0.09], [0.12, 0.7, -0.2, 0.09], [0.24, 0.44, 0, 0.13], [0.17, 0.5, 0.13, 0.1], [0.17, 0.5, -0.13, 0.1],
    [0.06, 0.78, 0.22, 0.075], [0.06, 0.78, -0.22, 0.075],
  ];
  return merged([
    ball(0.42, RED, { at: [0, 0.2, 0], scale: [1, 1.02, 0.95] }, 24),
    ring(0.405, 0.055, COAL, { at: [0.0, 0.13, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.95, 1] }),
    ...mirror((s) => slab(rounded(0.15, 0.13, 0.03), 0.05, 0.015, GOLD, { at: [0.31, 0.13, 0.27 * s], rot: [0, (Math.PI / 4) * s, 0] })),
    ring(0.2, 0.075, FUR, { at: [0.03, 0.55, 0], rot: [Math.PI / 2, -0.12, 0] }),
    ball(0.245, skin, { at: [0.08, 0.78, 0], scale: [1, 1, 0.98] }, 20),
    ...curls.map(([x, y, z, r]) => ball(r, FUR, { at: [x, y, z] }, 12)),
    ...mirror((s) => pill(0.042, 0.09, FUR, { at: [0.315, 0.71, 0.066 * s], rot: [1.25 * s, 0, 0.1] })),
    ball(0.052, '#ff9d8a', { at: [0.345, 0.775, 0] }, 12),
    ...mirror((s) => ball(0.05, '#ff9d8a', { at: [0.255, 0.755, 0.145 * s], scale: [0.6, 0.8, 1] }, 10)),
    ...mirror((s) => ball(0.031, COAL, { at: [0.288, 0.85, 0.092 * s], scale: [0.7, 1.2, 0.9] }, 10)),
    ...mirror((s) => ball(0.01, '#ffffff', { at: [0.311, 0.87, 0.095 * s], glow: 0.7 }, 6)),
    ...mirror((s) => pill(0.018, 0.05, FUR, { at: [0.275, 0.925, 0.095 * s], rot: [Math.PI / 2, 0, -0.2] })),
  ]);
}
/** Origin at the brim. */
export function santaHat() {
  return merged([
    ring(0.215, 0.07, FUR, { at: [0, 0, 0], rot: [Math.PI / 2, 0, 0] }),
    ball(0.215, RED, { at: [-0.01, 0.05, 0], scale: [1, 0.95, 1] }),
    ball(0.165, RED, { at: [-0.09, 0.2, 0] }),
    ball(0.12, RED, { at: [-0.2, 0.29, 0] }),
    ball(0.085, RED, { at: [-0.31, 0.31, 0] }),
    ball(0.06, RED, { at: [-0.4, 0.28, 0] }),
    ball(0.092, FUR, { at: [-0.48, 0.22, 0] }),
  ]);
}
/** Origin between the shoulders, reaching forward for the reins. */
export function santaArms() {
  return merged(mirror((s) => [
    pill(0.105, 0.3, RED, { at: [0.17, -0.06, 0.3 * s], rot: [0, 0, -1.25] }),
    ring(0.088, 0.045, FUR, { at: [0.345, -0.115, 0.29 * s], rot: [0, Math.PI / 2 - 0.3, 0] }),
    ball(0.095, '#2c7a51', { at: [0.43, -0.13, 0.28 * s] }, 14),
  ]));
}
export const HANDS = [0.47, -0.13, 0.28];

// ---------- obstacles ----------
/** One unit tall, scaled to fit. Lit up, so it stands out from the plain forest. */
export function christmasTree() {
  const tiers = [[0.13, 0.29, 0.34], [0.33, 0.235, 0.3], [0.52, 0.18, 0.26], [0.7, 0.12, 0.24]];
  const parts = [rod(0.035, 0.045, 0.14, '#6b4028', { at: [0, 0.05, 0] }, 8)];
  const lights = [];
  const tints = ['#ffd45e', '#ff5f6d', '#7de3ff', '#ffe9b0'];
  const spots = [[0, 0.985, 0.04, 0.34, '#ffcf6a', 0.75]];
  tiers.forEach(([y, r, h], t) => {
    parts.push(part(frill(r, h, 9), t % 2 ? '#1c8258' : '#17704c', { at: [0, y, 0], rot: [0, t * 0.7, 0] }));
    parts.push(part(frill(r * 0.66, h * 0.66, 7), '#f4f6ff', { at: [0, y + h * 0.355, 0], rot: [0, t * 0.9, 0] }));
    const n = 9 - t * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + t * 0.8;
      const at = [Math.cos(a) * r * 0.86, y + 0.035, Math.sin(a) * r * 0.86];
      const hex = tints[(i + t) % 4];
      lights.push(ball(0.018, hex, { at, glow: 1 }, 8));
      if (at[2] > 0) spots.push([at[0], at[1], at[2] + 0.02, 0.13, hex, 0.55]);
    }
  });
  parts.push(part(star(0.06, 0.028, 0.03), '#ffd45e', { at: [0, 0.975, 0], glow: 0.9 }));
  return { solid: merged([parts, lights]), halo: halos(spots) };
}
/** A drooping, scalloped cone: one tier of branches. */
function frill(r, h, lobes) {
  const g = new THREE.ConeGeometry(r, h, lobes * 6, 6, false).translate(0, h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const d = Math.hypot(x, z) / r;
    const wave = Math.abs(Math.sin((Math.atan2(z, x) * lobes) / 2));
    const k = 1 - 0.16 * (1 - wave) * d;
    p.setXYZ(i, x * k, y - d * d * h * 0.1 * wave + (1 - wave) * d * h * 0.05, z * k);
  }
  g.computeVertexNormals();
  return g;
}
function star(r, inner, depth) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const k = i % 2 ? inner : r;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: r * 0.14, bevelThickness: depth * 0.6, bevelSegments: 2 }).translate(0, 0, -depth / 2);
}

export function candyCane(h) {
  return {
    solid: merged([
      candy([[-0.42, -0.4, 0], [-0.42, h * 0.4, 0], [-0.42, h - 0.75, 0], [-0.32, h - 0.35, 0], [0, h - 0.18, 0], [0.32, h - 0.35, 0], [0.42, h - 0.72, 0]], 0.17, { snow: 0.9, twist: 2.3, segments: 90 }),
      // a bow round the stem
      ball(0.1, GREEN, { at: [-0.42, h * 0.52, 0.17] }, 12),
      ...mirror((s) => ball(0.17, GREEN, { at: [-0.42 + 0.19 * s, h * 0.52 + 0.05, 0.17], rot: [0, 0, 0.35 * s], scale: [1.15, 0.72, 0.5] }, 14)),
      ...mirror((s) => pill(0.05, 0.22, GREEN, { at: [-0.42 + 0.1 * s, h * 0.52 - 0.2, 0.18], rot: [0, 0, 0.35 * s], scale: [1.1, 1, 0.5] })),
      ball(0.62, '#ffffff', { at: [-0.42, -0.36, 0], scale: [1.2, 0.8, 1] }),
    ]),
  };
}

export function snowman() {
  const twig = (s) => [
    tube([[0.3 * s, 1.35, 0], [0.62 * s, 1.5, 0.05], [0.85 * s, 1.78, 0.05]], 0.028, '#6b4028', {}, 10),
    tube([[0.68 * s, 1.57, 0.05], [0.88 * s, 1.58, 0.06]], 0.02, '#6b4028', {}, 4),
  ];
  const smile = [-0.13, -0.075, 0, 0.075, 0.13].map((x) => ball(0.021, COAL, { at: [x, 1.69 - 0.035 + x * x * 3.2, 0.296 - Math.abs(x) * 0.18] }, 8));
  return {
    solid: merged([
      ball(0.6, '#f7f8ff', { at: [0, 0.48, 0], scale: [1, 0.94, 1] }, 24),
      ball(0.44, '#f7f8ff', { at: [0, 1.22, 0] }, 22),
      ball(0.315, '#f7f8ff', { at: [0, 1.76, 0] }, 20),
      part(new THREE.ConeGeometry(0.055, 0.32, 12), '#ff8a3c', { at: [0, 1.77, 0.44], rot: [Math.PI / 2, 0, 0] }),
      ...mirror((s) => ball(0.04, COAL, { at: [0.11 * s, 1.85, 0.278] }, 10)),
      ...mirror((s) => ball(0.055, '#ffb3b0', { at: [0.18 * s, 1.75, 0.245], scale: [1, 0.7, 0.4] }, 10)),
      smile,
      ...[1.08, 1.24, 1.4].map((y) => ball(0.038, COAL, { at: [0, y, 0.43 - Math.abs(y - 1.22) * 0.2] }, 8)),
      ring(0.27, 0.085, RED, { at: [0, 1.54, 0], rot: [Math.PI / 2, 0, 0] }),
      pill(0.075, 0.32, RED, { at: [0.2, 1.3, 0.38], rot: [-0.25, 0, 0.15], scale: [1.2, 1, 0.55] }),
      rod(0.36, 0.36, 0.045, COAL, { at: [0.02, 2.02, 0], rot: [0, 0, -0.1], snow: 0.95 }, 24),
      rod(0.235, 0.22, 0.32, COAL, { at: [0.035, 2.18, 0], rot: [0, 0, -0.1], snow: 0.95 }, 24),
      rod(0.238, 0.232, 0.075, RED, { at: [0.025, 2.08, 0], rot: [0, 0, -0.1] }, 24),
      ...mirror(twig),
    ]),
  };
}

export function gingerbreadHouse() {
  const ginger = '#c07a45';
  const icing = '#fff8f0';
  const roof = (s) => slab(rounded(1.62, 0.2, 0.09), 2.1, 0.05, '#8d4a2a', { at: [0.6 * s, 1.88, 0], rot: [0, 0, -0.78 * s], snow: 1 });
  const gable = new THREE.Shape();
  gable.moveTo(-1.02, 0).lineTo(1.02, 0).lineTo(1.02, 1.42).lineTo(0, 2.42).lineTo(-1.02, 1.42).closePath();
  const window = (x, y, s) => [
    slab(rounded(0.46 * s, 0.5 * s, 0.1 * s), 0.08, 0.02, icing, { at: [x, y, 0.93] }),
    slab(rounded(0.36 * s, 0.4 * s, 0.08 * s), 0.08, 0.01, '#ffc861', { at: [x, y, 0.955], glow: 1 }),
    box(0.03, 0.4 * s, 0.03, icing, { at: [x, y, 1] }),
    box(0.36 * s, 0.03, 0.03, icing, { at: [x, y, 1] }),
  ];
  const drops = Array.from({ length: 9 }, (_, i) => {
    const t = (i + 0.5) / 9;
    const x = lerp(-1.12, 1.12, t);
    return ball(0.085, icing, { at: [x, 2.38 - Math.abs(x) * 0.99, 0.98], scale: [1, 1.15 + 0.5 * ((i * 0.618) % 1), 0.7] }, 10);
  });
  const sweets = ['#ff5f6d', '#7de3ff', '#9dffa8', '#ffd45e'];
  return {
    solid: merged([
      slab(gable, 1.8, 0.05, ginger),
      ...mirror(roof),
      ...mirror((s) => slab(rounded(1.6, 0.2, 0.1), 2.0, 0.07, '#f7f8ff', { at: [0.66 * s, 2.0, 0], rot: [0, 0, -0.78 * s] })),
      drops,
      // door, windows
      slab(rounded(0.5, 0.86, 0.2), 0.1, 0.03, icing, { at: [0, 0.4, 0.92] }),
      slab(rounded(0.38, 0.76, 0.16), 0.1, 0.03, DARK_RED, { at: [0, 0.37, 0.95] }),
      ball(0.035, GOLD, { at: [0.11, 0.37, 1.03] }, 8),
      ring(0.1, 0.035, GREEN, { at: [0, 0.58, 1.02] }),
      window(-0.62, 0.78, 1), window(0.62, 0.78, 1), window(0, 1.58, 0.8),
      ...Array.from({ length: 10 }, (_, i) => ball(0.075, sweets[i % 4], { at: [lerp(-0.95, 0.95, i / 9), 0.1, 0.95], glow: 0.2 }, 10)).filter((_, i) => i < 4 || i > 5),
      // chimney
      box(0.36, 0.9, 0.36, '#a4452f', { at: [0.62, 2.35, 0] }),
      slab(rounded(0.5, 0.16, 0.07), 0.5, 0.05, '#f7f8ff', { at: [0.62, 2.84, 0] }),
      ball(0.9, '#ffffff', { at: [-0.9, -0.35, 0.5], scale: [1.3, 0.6, 1] }),
      ball(0.9, '#ffffff', { at: [0.95, -0.38, 0.4], scale: [1.3, 0.6, 1] }),
    ]),
    halo: halos([[-0.62, 0.78, 1.1, 1.5, '#ffb347', 0.5], [0.62, 0.78, 1.1, 1.5, '#ffb347', 0.5], [0, 1.58, 1.1, 1.2, '#ffb347', 0.45], [0, 0.1, 1.5, 3.4, '#ff9a3d', 0.22]]),
  };
}

export function bauble(main, accent) {
  const parts = [
    ball(0.74, main, { snow: 0.55 }, 30),
    ring(0.735, 0.045, accent, { rot: [Math.PI / 2, 0, 0], at: [0, 0.16, 0], scale: [0.99, 0.99, 1] }),
    ring(0.735, 0.045, accent, { rot: [Math.PI / 2, 0, 0], at: [0, -0.16, 0], scale: [0.99, 0.99, 1] }),
    ...Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      return ball(0.07, accent, { at: [Math.cos(a) * 0.73, 0, Math.sin(a) * 0.73], glow: 0.35 }, 10);
    }),
    rod(0.17, 0.2, 0.2, GOLD, { at: [0, 0.8, 0] }, 16),
    ring(0.09, 0.028, GOLD, { at: [0, 0.97, 0] }),
    // it hangs from a garland that runs up out of sight
    ...Array.from({ length: 46 }, (_, i) => ball(0.12 + 0.03 * Math.sin(i * 2.1), '#1f7a55', {
      at: [Math.sin(i * 0.9) * 0.03, 1.1 + i * 0.2, Math.cos(i * 0.9) * 0.03], scale: [1, 0.8, 1], snow: 0.35,
    }, 8)),
  ];
  const tints = ['#ffd45e', '#ff5f6d', '#7de3ff'];
  const spots = [[-0.24, 0.26, 0.8, 0.7, '#ffffff', 0.22]];
  for (let i = 0; i < 22; i++) {
    const at = [Math.sin(i * 2.4) * 0.12, 1.2 + i * 0.41, 0.09 + Math.cos(i * 2.4) * 0.05];
    parts.push(ball(0.042, tints[i % 3], { at, glow: 1 }, 8));
    spots.push([at[0], at[1], at[2] + 0.06, 0.42, tints[i % 3], 0.5]);
  }
  return { solid: merged(parts), halo: halos(spots) };
}

export function grumpyCloud() {
  const c = '#8f93bd';
  const face = (s) => [
    ball(0.075, COAL, { at: [0.2 * s, 0.12, 0.62], scale: [0.85, 1.15, 0.6] }, 12),
    ball(0.02, '#ffffff', { at: [0.2 * s + 0.02, 0.155, 0.665], glow: 0.7 }, 6),
    pill(0.03, 0.17, COAL, { at: [0.21 * s, 0.27, 0.6], rot: [0, 0, Math.PI / 2 + 0.42 * s] }),
    ball(0.075, '#d79ab8', { at: [0.36 * s, 0, 0.55], scale: [1, 0.65, 0.4] }, 10),
  ];
  return {
    solid: merged([
      ball(0.64, c, { at: [0, 0.14, 0] }, 24),
      ball(0.47, c, { at: [-0.72, 0, 0] }, 20),
      ball(0.45, c, { at: [0.74, -0.02, 0] }, 20),
      ball(0.42, c, { at: [-0.36, 0.42, -0.12] }, 20),
      ball(0.36, c, { at: [0.42, 0.4, -0.1] }, 20),
      ball(0.3, c, { at: [-1.1, -0.12, 0] }, 16),
      ball(0.28, c, { at: [1.12, -0.14, 0] }, 16),
      ...[-0.7, -0.25, 0.25, 0.7].map((x) => ball(0.34, '#7a7dab', { at: [x, -0.24, 0], scale: [1, 0.65, 1] }, 16)),
      ...mirror(face),
      tube([[-0.1, -0.1, 0.62], [0, -0.055, 0.65], [0.1, -0.1, 0.62]], 0.025, COAL, {}, 8),
    ]),
  };
}

/** A round robin. Wings are separate so they can flap. */
export const robinBody = () => merged([
  ball(0.32, '#8a5a3c', { scale: [1.05, 1, 0.95] }, 18),
  ball(0.27, '#f0603a', { at: [0.1, -0.05, 0], scale: [1, 1, 0.98] }, 18),
  ball(0.15, CREAM, { at: [0.02, -0.19, 0], scale: [1.2, 0.8, 1.1] }, 12),
  part(new THREE.ConeGeometry(0.055, 0.17, 10), '#ffc04d', { at: [0.4, 0.06, 0], rot: [0, 0, -Math.PI / 2] }),
  ...mirror((s) => ball(0.04, COAL, { at: [0.25, 0.13, 0.165 * s] }, 10)),
  ...mirror((s) => ball(0.012, '#ffffff', { at: [0.278, 0.15, 0.187 * s], glow: 0.7 }, 6)),
  ball(0.13, '#6f452d', { at: [-0.38, 0.06, 0], rot: [0, 0, -0.4], scale: [1.7, 0.45, 0.8] }, 12),
  // a tiny hat
  part(new THREE.ConeGeometry(0.15, 0.26, 16), RED, { at: [0.0, 0.4, 0], rot: [0, 0, 0.25] }),
  ring(0.145, 0.042, FUR, { at: [0.03, 0.3, 0], rot: [Math.PI / 2, 0.25, 0] }),
  ball(0.055, FUR, { at: [-0.04, 0.54, 0] }, 10),
]);
export const robinWing = () => merged([ball(0.2, '#6f452d', { at: [-0.05, 0, 0.17], scale: [1.05, 0.22, 1.15] }, 14)]);

// ---------- pickups ----------
export const GIFTS = [[RED, GOLD], ['#2f9e6b', CREAM], ['#3f78e0', '#ffe08a'], ['#ffc02e', RED]];
export function gift([color, ribbon]) {
  const loop = (s) => ring(0.1, 0.035, ribbon, { at: [0.1 * s, 0.33, 0], rot: [0.35, 0, 0.5 * s], scale: [1.15, 0.75, 1] });
  return merged([
    slab(rounded(0.52, 0.46, 0.05), 0.52, 0.04, color),
    box(0.13, 0.475, 0.535, ribbon), box(0.535, 0.475, 0.13, ribbon),
    ...mirror(loop), ball(0.05, ribbon, { at: [0, 0.3, 0] }, 10),
  ]);
}
export const powerStar = () => merged([
  part(star(0.44, 0.21, 0.14), '#ffcb45', { glow: 0.55 }),
  ...mirror((s) => ball(0.045, COAL, { at: [0.09 * s, 0.03, 0.17] }, 10)),
  tube([[-0.06, -0.07, 0.165], [0, -0.105, 0.17], [0.06, -0.07, 0.165]], 0.016, COAL, {}, 8),
]);
export function heart() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.36);
  s.bezierCurveTo(-0.5, 0, -0.42, 0.36, -0.2, 0.36).bezierCurveTo(-0.08, 0.36, 0, 0.27, 0, 0.18);
  s.bezierCurveTo(0, 0.27, 0.08, 0.36, 0.2, 0.36).bezierCurveTo(0.42, 0.36, 0.5, 0, 0, -0.36);
  return merged([slab(s, 0.3, 0.08, '#ff4663', { glow: 0.35 })]);
}

// ---------- scenery ----------
/** Plain dark pine for the forest, one unit tall. */
export const pine = () => merged([
  rod(0.03, 0.04, 0.16, '#4a2f2a', { at: [0, 0.05, 0] }, 6),
  ...[[0.12, 0.25, 0.4], [0.36, 0.19, 0.36], [0.6, 0.125, 0.4]].map(([y, r, h], i) => [
    part(new THREE.ConeGeometry(r, h, 10, 1).translate(0, h / 2, 0), '#1d5c66', { at: [0, y, 0], rot: [0, i, 0] }),
    part(new THREE.ConeGeometry(r * 0.6, h * 0.6, 9, 1).translate(0, h * 0.3, 0), '#eef2ff', { at: [0, y + h * 0.415, 0], rot: [0, i * 2, 0.02] }),
  ]),
]);

/** A plain village house for the background: darker and simpler than the obstacle. */
export function cottage() {
  const gable = new THREE.Shape();
  gable.moveTo(-1.02, 0).lineTo(1.02, 0).lineTo(1.02, 1.3).lineTo(0, 2.2).lineTo(-1.02, 1.3).closePath();
  const wall = new THREE.ExtrudeGeometry(gable, { depth: 1.7, bevelEnabled: false }).translate(0, 0, -0.85);
  const pane = (x, y, s) => box(0.36 * s, 0.42 * s, 0.04, '#ffbf5e', { at: [x, y, 0.86], glow: 1 });
  return {
    solid: merged([
      part(wall, '#6b4458'),
      ...mirror((s) => box(1.62, 0.12, 2, '#4d3047', { at: [0.62 * s, 1.72, 0], rot: [0, 0, -0.72 * s] })),
      ...mirror((s) => box(1.56, 0.17, 1.96, '#eef1ff', { at: [0.68 * s, 1.84, 0], rot: [0, 0, -0.72 * s] })),
      box(0.36, 0.72, 0.02, '#4d3047', { at: [0, 0.36, 0.86] }),
      pane(-0.6, 0.76, 1), pane(0.6, 0.76, 1), pane(0, 1.5, 0.8),
      box(0.32, 0.8, 0.32, '#5c3a4c', { at: [0.6, 2.1, 0] }), box(0.42, 0.13, 0.42, '#eef1ff', { at: [0.6, 2.55, 0] }),
    ]),
    halo: halos([[-0.6, 0.76, 1, 1.4, '#ffa844', 0.5], [0.6, 0.76, 1, 1.4, '#ffa844', 0.5], [0, 1.5, 1, 1, '#ffa844', 0.4]]),
  };
}

export const SPAN = 5.6;
/** One lamp post and the string of bulbs to the next. */
export function lamps() {
  const wire = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return [t * SPAN, 2.02 - Math.sin(t * Math.PI) * 0.55, 0];
  });
  const tints = ['#ffd45e', '#ff6b78', '#7de3ff', '#9dffa8'];
  const bulbs = wire.slice(1, 8);
  return {
    solid: merged([
      // plain posts: candy stripes are kept for the cane, which you have to dodge
      rod(0.045, 0.06, 2.3, '#4d3a5e', { at: [0, 0.85, 0] }, 8),
      rod(0.09, 0.11, 0.24, '#4d3a5e', { at: [0, 0.06, 0] }, 8),
      ball(0.15, '#ffc98a', { at: [0, 2.16, 0], glow: 1 }, 14),
      rod(0.02, 0.19, 0.12, COAL, { at: [0, 2.33, 0], snow: 1 }, 12),
      tube(wire, 0.014, '#39304a', {}, 24),
      bulbs.map((at, i) => ball(0.06, tints[i % 4], { at: [at[0], at[1] - 0.07, 0], glow: 1 }, 8)),
    ]),
    halo: halos([[0, 2.16, 0.16, 2, '#ffb95c', 0.75], ...bulbs.map((at, i) => [at[0], at[1] - 0.07, 0.07, 0.62, tints[i % 4], 0.6])]),
  };
}
