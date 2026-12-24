import * as THREE from 'three';
import * as models from './models';
import { groundAt, TEAM } from './rules';

// Draws the game. Reads the rules' state every frame and never changes it.

const FOV = 28;
const SKY = 9.1; // from the snow to the top edge: room to fly as high as you can
const MIN_WIDTH = 15.5; // tall screens zoom out until this much track fits

// Depth of field: everything behind the track lives on its own layer, drawn
// small, blurred and hazy, then laid in behind. If it's sharp, you can hit it.
const BEHIND = 1;
const HAZE = { behind: [8, 62], track: [22, 74] }; // fog near, far, seen from 20 away
const LAMP_Z = -3.7;
const EDGE = [-3.4, -1.7]; // the snow goes from soft to sharp between these z
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rand = (a, b) => a + Math.random() * (b - a);

// The night moves on as you travel: dusk, northern lights, sunrise.
const MOODS = [
  {
    top: '#141c4d', mid: '#414f9e', low: '#b184bb', horizon: '#ffc79a', fog: '#a586b6', peak: '#5a5ea6', peakLit: '#e9d5ec',
    snow: '#e6e8ff', key: '#fff0dc', sky: '#93a4f0', bounce: '#c3a6d4', rim: '#ffb088', keyPower: 2.1, aurora: 0, stars: 0.55,
  },
  {
    top: '#060b2a', mid: '#10305f', low: '#1f6478', horizon: '#74c7b0', fog: '#2c6378', peak: '#1c3f66', peakLit: '#9fd0d8',
    snow: '#cfe2ff', key: '#dbe9ff', sky: '#6d92e0', bounce: '#6fa9b8', rim: '#8ff0cf', keyPower: 1.9, aurora: 1, stars: 1,
  },
  {
    top: '#36479c', mid: '#a873b0', low: '#ff9d86', horizon: '#ffe3ab', fog: '#dd9fa4', peak: '#8a6bab', peakLit: '#ffdccb',
    snow: '#fff0ea', key: '#ffe6bd', sky: '#b8aef0', bounce: '#eab0a8', rim: '#ffcf8a', keyPower: 2.3, aurora: 0, stars: 0.15,
  },
].map((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === 'string' ? new THREE.Color(v) : v])));
const MOOD_LENGTH = 420;

const HILL = /* glsl */ `
  float hillAt(float x, float z) {
    float back = -z;
    float road = 0.34 * sin(x * 0.11) + 0.2 * sin(x * 0.047 + 1.3) + 0.07 * sin(x * 0.31);
    float far = smoothstep(2.5, 26.0, back);
    float roll = far * (1.3 + 1.0 * sin(x * 0.085 + back * 0.07) + 0.55 * sin(x * 0.19 - back * 0.15 + 2.0));
    return road * (1.0 - far * 0.6) + roll + smoothstep(24.0, 50.0, back) * 1.6;
  }`;
function hillAt(x, z) {
  const back = -z;
  const far = smooth(2.5, 26, back);
  const roll = far * (1.3 + Math.sin(x * 0.085 + back * 0.07) + 0.55 * Math.sin(x * 0.19 - back * 0.15 + 2));
  return groundAt(x) * (1 - far * 0.6) + roll + smooth(24, 50, back) * 1.6;
}

const M = new THREE.Matrix4();
const N = new THREE.Matrix4();
const J = new THREE.Matrix4();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const place = (m, x, y, z, rx, ry, rz, s = 1) =>
  m.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YZX')), typeof s === 'number' ? S.set(s, s, s) : S.copy(s));

// ---------- loose snow and sparkles ----------
class Dust {
  constructor(count = 460) {
    this.count = count;
    this.items = [];
    const g = new THREE.BufferGeometry();
    const attr = (n) => new THREE.BufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', (this.pos = attr(3)));
    g.setAttribute('aColor', (this.col = attr(4)));
    g.setAttribute('aLook', (this.look = attr(3))); // size, glow, twinkle
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aColor; attribute vec3 aLook; uniform float uScale; varying vec4 vColor; varying vec3 vLook;
        void main() {
          vColor = aColor; vLook = aLook;
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = aLook.x * uScale / -p.z;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vColor; varying vec3 vLook;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float d = length(q);
          float puff = smoothstep(1.0, 0.25, d);
          float spike = max(0.0, 1.0 - abs(q.x) * 9.0) * max(0.0, 1.0 - abs(q.y)) + max(0.0, 1.0 - abs(q.y) * 9.0) * max(0.0, 1.0 - abs(q.x));
          float glint = pow(max(0.0, 1.0 - d), 2.5) + spike * 0.8;
          float a = mix(puff, glint, vLook.y) * vColor.a;
          gl_FragColor = vec4(vColor.rgb * a, a * (1.0 - vLook.y));
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  add(x, y, z, vx, vy, vz, life, size, color, { glow = 0, g = 0, drag = 1, floor = false, alpha = 1, grow = 0 } = {}) {
    if (this.items.length >= this.count) this.items.shift();
    this.items.push({ x, y, z, vx, vy, vz, life, span: life, size, color, glow, g, drag, floor, alpha, grow, seed: Math.random() * 6 });
  }

  update(dt, t) {
    let n = 0;
    this.items = this.items.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k - p.g * dt;
      p.vz *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.floor && p.y < groundAt(p.x) + 0.03) {
        p.y = groundAt(p.x) + 0.03;
        p.vy *= -0.25;
        p.vx *= 0.6;
      }
      const age = p.life / p.span;
      const twinkle = p.glow ? 0.65 + 0.35 * Math.sin(t * 18 + p.seed * 9) : 1;
      this.pos.setXYZ(n, p.x, p.y, p.z);
      this.col.setXYZW(n, p.color.r, p.color.g, p.color.b, p.alpha * Math.min(1, age * 2.2) * twinkle);
      this.look.setXYZ(n, p.size * (1 + p.grow * (1 - age)), p.glow, 0);
      n++;
      return true;
    });
    this.points.geometry.setDrawRange(0, n);
    this.pos.needsUpdate = this.col.needsUpdate = this.look.needsUpdate = true;
  }
}
const display = (hex) => new THREE.Color(hex).convertLinearToSRGB(); // particles are coloured in display space
const WHITE = display('#f6f8ff');
const GOLDEN = ['#ffd56b', '#fff0c0', '#ffb347'].map(display);
const CONFETTI = ['#ff5f6d', '#ffd45e', '#7de3ff', '#9dffa8'].map(display);

export default class SleighScene {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#a586b6', 22, 74);
    this.camera = new THREE.PerspectiveCamera(FOV, 1.6, 1, 140);
    this.clay = models.clay();
    this.haloMat = models.haloMaterial();
    this.t = 0;
    this.shake = 0;
    this.wobble = 0;
    this.boost = 0;
    this.phase = 0;
    this.camY = 0;
    this.mood = {};
    this.lean = TEAM.map(() => 0);
    this.views = new Map(); // obstacle id -> object
    this.pools = {};
    this.smashed = [];
    this.geometries = {};
    this.shared = {
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3() },
      uScale: { value: 1 },
      uRoom: { value: 14 },
    };

    this.buildLights();
    this.buildSky();
    this.buildMountains();
    this.buildGround();
    this.buildForest();
    this.buildTeam();
    this.buildPickups();
    this.buildSnowfall();
    this.dust = new Dust();
    this.scene.add(this.dust.points);
    this.buildBackdrop();
    this.setMood(0);
  }

  // ---------- setup ----------
  buildLights() {
    this.hemi = new THREE.HemisphereLight('#ffffff', '#ffffff', 1.75);
    this.key = new THREE.DirectionalLight('#ffffff', 2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1536, 1024);
    this.key.shadow.radius = 5;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.03;
    const c = this.key.shadow.camera;
    Object.assign(c, { left: -14, right: 14, top: 8.5, bottom: -7, near: 1, far: 46 });
    c.updateProjectionMatrix();
    this.back = new THREE.DirectionalLight('#ffffff', 1.1);
    this.scene.add(this.hemi, this.key, this.key.target, this.back, this.back.target);
    for (const light of [this.hemi, this.key, this.back]) light.layers.enable(BEHIND);
  }

  buildSky() {
    const u = (this.skyUniforms = {
      ...this.shared,
      uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uLine: { value: -0.25 }, uAspect: { value: 1.6 }, uAurora: { value: 0 }, uStars: { value: 1 },
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const sky = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: u, depthWrite: false, fog: false,
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vP;
        uniform vec3 uTop, uMid, uLow, uHorizon; uniform float uLine, uAspect, uAurora, uStars, uTime; uniform vec3 uCam;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float h = clamp((vP.y - uLine) / (1.0 - uLine), 0.0, 1.0);
          vec3 c = mix(uHorizon, uLow, smoothstep(0.0, 0.24, h));
          c = mix(c, uMid, smoothstep(0.16, 0.56, h));
          c = mix(c, uTop, smoothstep(0.45, 1.0, h));
          vec2 q = vec2(vP.x * uAspect, vP.y);

          vec2 grid = (q + vec2(uCam.x * 0.0012, 0.0)) * 17.0;
          vec2 cell = floor(grid);
          float r = hash(cell);
          vec2 off = fract(grid) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.7;
          float tw = 0.6 + 0.4 * sin(uTime * (1.0 + r * 3.0) + r * 40.0);
          float star = smoothstep(0.075 * (0.4 + r), 0.0, length(off)) * step(0.62, r) * tw;
          c += star * uStars * smoothstep(0.2, 0.7, h);

          if (uAurora > 0.01) {
            float x = q.x * 1.5 + uCam.x * 0.004;
            float fold = 0.13 * sin(x * 1.7 + uTime * 0.16) + 0.07 * sin(x * 3.9 - uTime * 0.23);
            for (int i = 0; i < 2; i++) {
              float base = 0.44 + float(i) * 0.17 + fold * (1.0 - float(i) * 0.5);
              float up = h - base;
              float rays = 0.65 + 0.35 * sin(x * 21.0 + sin(x * 6.0 + uTime * 0.3) * 3.0 + float(i) * 2.0);
              float glow = smoothstep(-0.03, 0.02, up) * exp(-max(up, 0.0) * (6.5 - float(i))) * rays;
              c += mix(vec3(0.12, 0.85, 0.5), vec3(0.45, 0.25, 0.85), clamp(up * 3.2, 0.0, 1.0)) * glow * uAurora * (0.42 - float(i) * 0.14);
            }
          }

          vec2 m = q - vec2(uAspect * 0.52, 0.56);
          float d = length(m);
          c += vec3(1.0, 0.9, 0.78) * (exp(-d * 5.5) * 0.26 + exp(-d * 17.0) * 0.25);
          float disc = smoothstep(0.152, 0.146, d);
          float spots = smoothstep(0.05, 0.03, length(m - vec2(-0.05, 0.035))) + smoothstep(0.034, 0.02, length(m - vec2(0.045, -0.03))) + smoothstep(0.024, 0.012, length(m - vec2(0.03, 0.07)));
          vec3 moon = mix(vec3(1.0, 0.95, 0.84), vec3(0.93, 0.84, 0.72), clamp(spots, 0.0, 1.0) * 0.55) * (1.0 - 0.16 * smoothstep(0.0, 0.19, length(m - vec2(-0.04, 0.04))));
          c = mix(c, moon, disc);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    sky.frustumCulled = false;
    sky.renderOrder = 1; // after the solid things, so hidden sky costs nothing
    sky.layers.set(BEHIND);
    this.scene.add(sky);
  }

  buildMountains() {
    this.ranges = [[-58, 17, 0.052, 0.62], [-74, 25, 0.034, 0.8]].map(([z, height, pitch, haze]) => {
      const uniforms = {
        uX: { value: 0 }, uPitch: { value: pitch }, uHaze: { value: haze },
        uDark: { value: new THREE.Color() }, uLit: { value: new THREE.Color() }, uFog: { value: new THREE.Color() },
      };
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(190, height).translate(0, height / 2, 0),
        new THREE.ShaderMaterial({
          uniforms, transparent: true, depthWrite: false,
          vertexShader: 'uniform float uX; varying vec2 vP; varying float vH; void main() { vP = vec2(position.x + uX, uv.y); vH = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: /* glsl */ `
            uniform float uPitch, uHaze; uniform vec3 uDark, uLit, uFog; varying vec2 vP; varying float vH;
            float tri(float x) { return abs(fract(x) - 0.5) * 2.0; }
            float ridge(float x) { x *= uPitch; return 0.2 + 0.42 * tri(x) * (0.6 + 0.4 * tri(x * 0.37 + 0.2)) + 0.2 * tri(x * 2.3 + 0.35) + 0.07 * tri(x * 6.1 + 0.1); }
            void main() {
              float r = ridge(vP.x);
              float a = smoothstep(0.0, fwidth(r - vH) * 1.5 + 0.0001, r - vH);
              if (a < 0.01) discard;
              // facets: follow the slope down from the ridge above
              float below = r - vH;
              float lean = ridge(vP.x + 0.35 + below * 9.0) - ridge(vP.x - 0.35 + below * 9.0);
              float lit = smoothstep(-0.004, 0.004, lean);
              vec3 rock = mix(uDark, mix(uDark, uLit, 0.3), lit);
              float cap = smoothstep(0.02, 0.0, below - 0.13 - 0.09 * tri(vP.x * uPitch * 9.0) - 0.05 * tri(vP.x * uPitch * 21.0));
              vec3 c = mix(rock, mix(mix(uDark, uLit, 0.55), uLit, lit), cap * step(0.36, r));
              c = mix(c, uFog, clamp(uHaze - 0.3 + (1.0 - smoothstep(0.02, 0.5, vH)) * 0.75, 0.0, 1.0));
              gl_FragColor = vec4(c, a);
              #include <colorspace_fragment>
            }`,
        })
      );
      mesh.position.set(0, -1.5, z);
      mesh.renderOrder = z < -60 ? 2 : 3;
      mesh.frustumCulled = false;
      mesh.layers.set(BEHIND);
      this.scene.add(mesh);
      return mesh;
    });
  }

  buildGround() {
    const cols = 150;
    const rows = 57;
    const step = 0.56;
    const pos = [];
    const near = [];
    const far = [];
    // fine near the track, coarse far away; the first row reaches under the camera on tall screens
    const depth = (j) => (j ? 13 - 17 * ((j - 1) / 56) - 50 * ((j - 1) / 56) ** 2.6 : 64);
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) pos.push((i - cols / 2) * step, 0, depth(j));
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = j * (cols + 1) + i;
        const b = a + cols + 1;
        const cell = [a, a + 1, b, a + 1, b + 1, b];
        if (depth(j) > EDGE[0]) near.push(...cell);
        if (depth(j + 1) < EDGE[1] + 1.2) far.push(...cell);
      }
    }
    const position = new THREE.Float32BufferAttribute(pos, 3);
    const normal = new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3);
    this.groundUniforms = { uX: { value: 0 }, uTime: this.shared.uTime };
    const compile = (s) => {
      Object.assign(s.uniforms, this.groundUniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uX; varying vec3 vSpot;\n${HILL}`)
        .replace('#include <beginnormal_vertex>', `
          float gx = position.x + uX;
          float gy = hillAt(gx, position.z);
          vec3 objectNormal = normalize(vec3(gy - hillAt(gx + 0.4, position.z), 0.4, gy - hillAt(gx, position.z + 0.4)));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, gy, position.z); vSpot = vec3(gx, gy, position.z);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vSpot; uniform float uTime;
          float hash2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
          float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + 1.0), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          // the packed trail, with two grooves from the runners
          float trail = smoothstep(1.25, 0.75, abs(vSpot.z) + (soft(vSpot.xz * 1.3) - 0.5) * 0.5);
          float groove = smoothstep(0.1, 0.02, abs(abs(vSpot.z) - 0.42));
          diffuseColor.rgb *= 1.0 - trail * 0.07 - groove * trail * 0.12;
          diffuseColor.rgb *= 0.95 + 0.07 * soft(vSpot.xz * vec2(0.45, 1.1));
          #ifdef TRACK
            diffuseColor.a *= smoothstep(${EDGE[0].toFixed(2)}, ${EDGE[1].toFixed(2)}, vSpot.z);
          #endif`)
        .replace('#include <opaque_fragment>', `
          vec2 g = vSpot.xz * 7.0;
          float grain = hash2(floor(g));
          float dist = length(fract(g) - 0.5);
          outgoingLight += step(0.975, grain) * smoothstep(0.34, 0.0, dist) * (0.5 + 0.5 * sin(uTime * 3.0 + grain * 900.0)) * smoothstep(-14.0, 2.0, vSpot.z) * 0.8;
          #include <opaque_fragment>`);
    };
    this.groundStep = step;
    this.ground = [near, far].map((index, i) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', position);
      g.setAttribute('normal', normal);
      g.setIndex(index);
      const m = new THREE.MeshLambertMaterial({ transparent: i === 0 });
      if (i === 0) m.defines = { TRACK: 1 };
      m.onBeforeCompile = compile;
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = i === 0 ? 2 : 0;
      if (i === 1) mesh.layers.set(BEHIND);
      this.scene.add(mesh);
      return mesh;
    });

    // soft shadows straight below the team show how high they are flying
    this.blobs = TEAM.map((_, i) => {
      const blob = new THREE.Mesh(
        new THREE.PlaneGeometry(i === 2 ? 3 : 1.5, i === 2 ? 1.5 : 0.95).rotateX(-Math.PI / 2),
        new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, uniforms: { uPower: { value: 0.4 } }, polygonOffset: true, polygonOffsetFactor: -4,
          vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'varying vec2 vUv; uniform float uPower; void main() { gl_FragColor = vec4(0.13, 0.1, 0.3, smoothstep(1.0, 0.0, length(vUv)) * uPower); }',
        })
      );
      blob.renderOrder = 4;
      this.scene.add(blob);
      return blob;
    });
  }

  instanced(geometry, count, { material = this.clay, cast = true } = {}) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.castShadow = cast;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, HIDDEN);
    this.scene.add(mesh);
    return mesh;
  }

  buildForest() {
    this.pines = this.instanced(models.pine(), 120);
    this.pineSpots = Array.from({ length: 120 }, (_, i) => {
      const z = -5 - 33 * (i / 120) ** 1.35;
      return { z, half: 14 - z * 0.66, x: null, size: rand(1.5, 3.1) + (-z > 14 ? 1 : 0), turn: rand(0, 6) };
    });
    // cottages back in the trees, so the lights in the valley feel lived in
    const home = models.cottage();
    this.homes = this.instanced(home.solid, 6, { cast: false });
    this.homeGlow = this.instanced(home.halo, 6, { material: this.haloMat, cast: false });
    this.homeGlow.renderOrder = 4;
    this.homeSpots = Array.from({ length: 6 }, (_, i) => ({ z: [-13, -17, -22, -15, -26, -19][i], half: 20 + i * 2.6, x: null, size: rand(0.85, 1.15), turn: rand(-0.5, 0.4) }));
    const lamp = models.lamps();
    this.lamps = this.instanced(lamp.solid, 8);
    this.lampGlow = this.instanced(lamp.halo, 8, { material: this.haloMat, cast: false });
    this.lampGlow.renderOrder = 4;
    this.lampAt = null;
    for (const m of [this.pines, this.homes, this.homeGlow, this.lamps, this.lampGlow]) m.layers.set(BEHIND);
  }

  buildBackdrop() {
    this.valley = new THREE.WebGLRenderTarget(4, 4);
    // Treat it as finished picture: tone-mapped sRGB, exactly as if on screen.
    this.valley.isXRRenderTarget = true;
    this.valley.texture.colorSpace = THREE.SRGBColorSpace;
    this.valley.texture.internalFormat = 'RGBA8';
    this.softened = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }));

    const screen = new THREE.BufferGeometry();
    screen.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const vertexShader = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }';
    this.blur = new THREE.Mesh(screen, new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader,
      uniforms: { uMap: { value: null }, uStep: { value: new THREE.Vector2() } },
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uStep;
        void main() { // nine-tap gaussian in five reads
          vec3 c = texture2D(uMap, vUv).rgb * 0.227027;
          c += (texture2D(uMap, vUv + uStep * 1.384615).rgb + texture2D(uMap, vUv - uStep * 1.384615).rgb) * 0.316216;
          c += (texture2D(uMap, vUv + uStep * 3.230769).rgb + texture2D(uMap, vUv - uStep * 3.230769).rgb) * 0.07027;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.blur.frustumCulled = false;
    this.blur.layers.set(BEHIND); // drawn while the camera is still looking there
    this.backdrop = new THREE.Mesh(screen, new THREE.ShaderMaterial({
      depthWrite: false, vertexShader,
      uniforms: { uMap: { value: this.softened[1].texture } },
      fragmentShader: 'varying vec2 vUv; uniform sampler2D uMap; void main() { gl_FragColor = vec4(texture2D(uMap, vUv).rgb, 1.0); }',
    }));
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = 1; // behind the solid things, under the snow
    this.scene.add(this.backdrop);
  }

  buildTeam() {
    this.deer = this.instanced(models.deerBody(), 3);
    this.thighs = this.instanced(models.deerThigh(), 12);
    this.shins = this.instanced(models.deerShin(), 12);
    const solid = (g, parent) => {
      const m = new THREE.Mesh(g, this.clay);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    this.nose = solid(models.nose(), this.scene);
    this.nose.matrixAutoUpdate = false;
    this.sleigh = new THREE.Group();
    solid(models.sleighBody(), this.sleigh);
    this.santa = new THREE.Group();
    this.santa.position.set(0.16, 0.86, 0);
    solid(models.santaBody(), this.santa);
    this.hat = solid(models.santaHat(), this.santa);
    this.hat.position.set(0.045, 0.96, 0);
    this.arms = solid(models.santaArms(), this.santa);
    this.arms.position.set(0.04, 0.42, 0);
    this.sleigh.add(this.santa);
    this.scene.add(this.sleigh);

    const halo = (spots) => {
      const m = new THREE.Mesh(models.halos(spots), this.haloMat.clone());
      m.renderOrder = 6;
      this.scene.add(m);
      return m;
    };
    this.noseGlow = halo([[0, 0, 0, 1.15, '#ff1f12', 1.1]]);
    this.aura = halo([[0, 0, 0, 7.5, '#ffb52e', 0.75], [0, 0, 0, 3.5, '#fff1b8', 0.5]]);

    // reins: two ribbons, reshaped every frame
    this.reinLength = 18;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.reinLength * 2 * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const index = [];
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < this.reinLength - 1; i++) {
        const a = (r * this.reinLength + i) * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    g.setIndex(index);
    this.reins = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#6b2a22', side: THREE.DoubleSide }));
    this.reins.frustumCulled = false;
    this.scene.add(this.reins);
  }

  buildPickups() {
    this.gifts = models.GIFTS.map((colors) => this.instanced(models.gift(colors), 26));
    this.stars = this.instanced(models.powerStar(), 3);
    this.hearts = this.instanced(models.heart(), 3);
    this.pickupGlow = this.instanced(models.halos([[0, 0, 0, 3.4, '#ffc25e', 0.8]]), 6, { material: this.haloMat, cast: false });
    this.pickupGlow.renderOrder = 4;
  }

  buildSnowfall() {
    const n = 300;
    const seeds = new Float32Array(n * 4).map(() => Math.random());
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.snowfall = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.shared,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform float uTime, uScale, uRoom; uniform vec3 uCam; varying float vA;
        void main() {
          vec3 room = vec3(34.0, uRoom, 24.0);
          vec3 p = aSeed.xyz * room;
          p.y -= uTime * (0.9 + aSeed.w * 0.9);
          p.x += sin(uTime * 0.7 + aSeed.w * 20.0) * 0.5 - uCam.x;
          p = mod(p, room);
          p += vec3(uCam.x - 17.0, -2.0, -14.0);
          vec4 v = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * v;
          gl_PointSize = (0.06 + aSeed.w * 0.08) * uScale / -v.z;
          vA = 0.55 + 0.4 * aSeed.x;
        }`,
      fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(1.0, 0.2, length(gl_PointCoord * 2.0 - 1.0)) * vA); }',
    }));
    this.snowfall.frustumCulled = false;
    this.snowfall.renderOrder = 7;
    this.scene.add(this.snowfall);
  }

  /**
   * `foot` is the share of the picture below the track, where the controls stand.
   * @returns half the width of track on screen, which the rules need to know
   */
  resize(w, h, pixelRatio, foot) {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.viewH = Math.max(SKY / (1 - foot), MIN_WIDTH / aspect);
    this.camera.aspect = aspect;
    this.middle = this.viewH * (0.5 - foot);
    this.far = this.viewH / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.shared.uScale.value = (h * pixelRatio) / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.dust.points.material.uniforms.uScale.value = this.shared.uScale.value;
    this.skyUniforms.uAspect.value = aspect;
    this.halfW = (this.viewH * aspect) / 2;
    this.shared.uRoom.value = Math.max(14, this.viewH + 3);
    this.unit = this.viewH / h; // world units per css px, for steering by touch
    const rows = Math.min(460, Math.round((h * pixelRatio) / 2));
    for (const t of [this.valley, ...this.softened]) t.setSize(Math.round(rows * aspect), rows);
    return this.halfW;
  }

  // ---------- mood ----------
  setMood(distance) {
    const at = distance / MOOD_LENGTH;
    const i = Math.floor(at) % MOODS.length;
    const t = smooth(0.72, 1, at % 1);
    const a = MOODS[i];
    const b = MOODS[(i + 1) % MOODS.length];
    const key = `${i}|${t.toFixed(3)}`;
    if (key === this.moodKey) return;
    this.moodKey = key;
    const m = this.mood;
    for (const k of Object.keys(a)) {
      if (typeof a[k] === 'number') m[k] = lerp(a[k], b[k], t);
      else (m[k] ||= new THREE.Color()).copy(a[k]).lerp(b[k], t);
    }
    const u = this.skyUniforms;
    u.uTop.value.copy(m.top);
    u.uMid.value.copy(m.mid);
    u.uLow.value.copy(m.low);
    u.uHorizon.value.copy(m.horizon);
    u.uAurora.value = m.aurora;
    u.uStars.value = m.stars;
    this.scene.fog.color.copy(m.fog);
    for (const r of this.ranges) {
      r.material.uniforms.uDark.value.copy(m.peak);
      r.material.uniforms.uLit.value.copy(m.peakLit);
      r.material.uniforms.uFog.value.copy(m.fog);
    }
    for (const g of this.ground) g.material.color.copy(m.snow);
    this.key.color.copy(m.key);
    this.key.intensity = m.keyPower;
    this.hemi.color.copy(m.sky);
    this.hemi.groundColor.copy(m.bounce);
    this.back.color.copy(m.rim);
    models.look.uRim.value.copy(m.rim);
  }

  // ---------- obstacles ----------
  geometry(key, make) {
    return (this.geometries[key] ||= make());
  }

  make(o) {
    const g = new THREE.Group();
    const add = (made) => {
      const m = new THREE.Mesh(made.solid, this.clay);
      m.castShadow = true;
      m.receiveShadow = false;
      g.add(m);
      if (made.halo) {
        const glow = new THREE.Mesh(made.halo, this.haloMat);
        glow.renderOrder = 4;
        g.add(glow);
      }
    };
    switch (o.kind) {
      case 'tree': add(this.geometry('tree', models.christmasTree)); break;
      case 'snowman': add(this.geometry('snowman', models.snowman)); break;
      case 'house': add(this.geometry('house', models.gingerbreadHouse)); break;
      case 'cloud': add(this.geometry('cloud', models.grumpyCloud)); break;
      case 'cane': add(this.geometry(o.look, () => models.candyCane(+o.look.slice(4)))); break;
      case 'bauble': {
        const [main, accent] = [['#d8213b', '#ffd98a'], ['#3560c9', '#e8f1ff'], ['#f0a92e', '#fff3d4'], ['#8a3fb0', '#ffc9e6']][+o.look.slice(6)];
        add(this.geometry(o.look, () => models.bauble(main, accent)));
        break;
      }
      default: { // robin
        add({ solid: this.geometry('robin', models.robinBody) });
        g.userData.wings = [1, -1].map((s) => {
          const w = new THREE.Mesh(this.geometry('wing', models.robinWing), this.clay);
          w.castShadow = true;
          w.position.set(-0.02, 0.06, 0.2 * s);
          w.scale.z = s;
          g.add(w);
          return w;
        });
      }
    }
    this.scene.add(g);
    return g;
  }

  syncObstacles(game, dt) {
    const { t } = this;
    const seen = new Set();
    for (const o of game.obstacles) {
      if (o.x > game.scroll + this.halfW + 5) continue;
      seen.add(o.id);
      let v = this.views.get(o.id);
      if (!v) {
        o.look ||= o.kind === 'cane' ? `cane${clamp(Math.round(o.h), 2, 5)}` : o.kind === 'bauble' ? `bauble${Math.floor(o.tint * 4)}` : o.kind;
        const pool = (this.pools[o.look] ||= []);
        v = pool.pop() || this.make(o);
        v.visible = true;
        v.userData.look = o.look;
        v.userData.shake = 0;
        v.userData.fly = null;
        v.rotation.set(0, 0, 0);
        v.scale.setScalar(o.kind === 'tree' ? o.h : o.kind === 'cane' ? o.h / +o.look.slice(4) : 1);
        this.views.set(o.id, v);
      }
      const d = v.userData;
      if (o.gone && !d.fly) d.fly = { x: o.x, y: o.y, vx: game.speed + rand(3, 7), vy: rand(6, 9), spin: rand(-9, -5), age: 0, scale: v.scale.x };
      if (d.fly) {
        const f = d.fly;
        f.age += dt;
        f.vy -= 16 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        v.position.set(f.x, f.y, f.age * 3);
        v.rotation.z += f.spin * dt;
        v.scale.setScalar(f.scale * Math.max(0.001, 1 - f.age / 0.9));
        continue;
      }
      d.shake *= Math.exp(-dt * 5);
      const jolt = Math.sin(t * 38) * d.shake;
      v.position.set(o.x, o.y, 0);
      if (o.kind === 'tree') v.rotation.set(0, (o.seed - 0.5) * 0.7, Math.sin(t * 1.4 + o.seed * 9) * 0.012 + jolt * 0.12);
      else if (o.kind === 'snowman') v.rotation.set(0, -0.42, Math.sin(t * 2.6 + o.seed * 9) * 0.05 + jolt * 0.2);
      else if (o.kind === 'bauble') v.rotation.set(0, t * 0.5 + o.seed * 6, Math.sin(t * 1.1 + o.seed * 9) * 0.02 + jolt * 0.05);
      else if (o.kind === 'cloud') {
        const s = 1 + Math.sin(t * 2.2 + o.seed * 6) * 0.025;
        v.scale.set(s, 2 - s, 1);
        v.rotation.set(0, -0.32, jolt * 0.2);
      } else if (o.kind === 'house') {
        v.rotation.y = -0.2;
        if (Math.random() < dt * 5) this.dust.add(o.x + 0.62 + rand(-0.05, 0.05), o.y + 2.95, 0.1, rand(0.1, 0.4), rand(0.5, 0.8), 0, 2.2, 0.55, WHITE, { alpha: 0.24, drag: 0.4, grow: 1.8 });
      } else if (o.kind === 'cane') v.rotation.set(0, 0, jolt * 0.06);
      else {
        v.rotation.set(0, Math.PI + 0.45, 0.08);
        const flap = Math.sin(t * 26 + o.seed * 9) * 0.85;
        d.wings[0].rotation.x = -flap;
        d.wings[1].rotation.x = flap;
      }
    }
    for (const [id, v] of this.views) {
      if (seen.has(id)) continue;
      v.visible = false;
      this.views.delete(id);
      this.pools[v.userData.look].push(v);
    }
  }

  // ---------- things that react ----------
  react(e, game) {
    const { dust } = this;
    const burst = (n, colors, speed, opts = {}) => {
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2);
        const v = speed * rand(0.35, 1);
        dust.add(e.x, e.y, 0.4, Math.cos(a) * v + game.speed * 0.75, Math.sin(a) * v, rand(-1, 2), rand(0.4, 0.85), rand(0.18, 0.42), colors[i % colors.length], { glow: 1, drag: 2.4, ...opts });
      }
    };
    const snow = (n, power) => {
      for (let i = 0; i < n; i++) {
        dust.add(e.x + rand(-0.5, 0.5), e.y + rand(-0.4, 0.4), rand(-0.4, 0.6), rand(-3, 3) * power + game.speed * 0.5, rand(0.5, 5) * power, rand(-1, 2), rand(0.6, 1.2), rand(0.12, 0.4), WHITE, { g: 9, drag: 0.8, floor: true });
      }
    };
    if (e.type === 'gift') burst(9, GOLDEN, 3.6);
    else if (e.type === 'heart') burst(22, [CONFETTI[0], GOLDEN[1]], 5);
    else if (e.type === 'star') {
      burst(46, [...GOLDEN, ...CONFETTI], 8);
      this.boost = 1;
    } else if (e.type === 'land') {
      if (e.force > 3) snow(14, 0.5);
    } else if (e.type === 'hit') {
      snow(34, 1);
      this.shake = 1;
      this.wobble = 1;
      const v = this.views.get(e.ob.id);
      if (v) v.userData.shake = 1;
      // a few presents tumble out of the sack
      for (let i = 0; i < 10; i++) dust.add(e.x, e.y + 0.4, 0.5, rand(-2, 5) + game.speed * 0.4, rand(3, 7), rand(0, 2), 1.1, rand(0.16, 0.26), CONFETTI[i % 4], { g: 12, drag: 0.4, floor: true });
    } else if (e.type === 'shove') snow(22, 1);
    else if (e.type === 'smash') {
      snow(26, 1.3);
      burst(20, CONFETTI, 7);
      this.shake = Math.max(this.shake, 0.45);
    }
  }

  // ---------- the team ----------
  poseTeam(game, dt) {
    const { t } = this;
    const pace = game.grounded ? game.speed * 1.75 : 5 + game.speed * 0.75;
    this.phase += dt * Math.min(pace, game.speed * 3);
    this.wobble *= Math.exp(-dt * 2.6);
    const shown = !(game.safe > 0 && game.star <= 0 && !game.over && Math.sin(game.safe * 26) < -0.25);

    const at = TEAM.map((m, i) => {
      const p = game.along(m.d);
      const a = game.along(Math.max(0, m.d - 0.45));
      const b = game.along(m.d + 0.45);
      const slope = i === 0 ? Math.atan2(game.vy * (game.grounded ? 0 : 1), game.speed + 1) : Math.atan2(a.y - b.y, Math.max(0.2, a.x - b.x));
      this.lean[i] = lerp(this.lean[i], slope * 0.8, 1 - Math.exp(-dt * 13));
      return { x: p.x, y: p.y, turn: this.lean[i] + Math.sin(t * 21 + i) * 0.16 * this.wobble, up: smooth(0.05, 0.5, p.y - groundAt(p.x)) };
    });

    const deerSpots = [
      { ...at[0], z: 0, phase: 0 },
      { ...at[1], x: at[1].x - 0.17, z: 0.42, phase: 1.7 },
      { ...at[1], x: at[1].x + 0.27, z: -0.46, phase: 3.4 },
    ];
    const collars = [];
    deerSpots.forEach((d, i) => {
      const f = this.phase + d.phase;
      const amp = Math.min(1, game.speed / 5);
      const bob = Math.sin(f * 2) * 0.035 * amp;
      place(M, d.x, d.y + bob, d.z, 0, -0.24, d.turn + Math.sin(f) * 0.055 * amp);
      collars[i] = new THREE.Vector3(0.3, 0.86, 0.1 * (d.z < 0 ? -1 : 1)).applyMatrix4(M);
      if (i === 0) {
        this.nose.matrix.multiplyMatrices(M, N.makeTranslation(0.835, 1.115, 0));
        this.noseGlow.position.set(0.9, 1.115, 0.06).applyMatrix4(M);
      }
      models.HIPS.forEach((hip, k) => {
        const back = k > 1;
        const g = f + (back ? 2.7 : 0) + (k % 2) * 0.55;
        // on the snow they gallop; in the air the stride loosens and the feet tuck up
        const swing = Math.sin(g) * lerp(0.85, 0.6, d.up) * amp + (back ? -0.3 : 0.35) * d.up * amp;
        const knee = (Math.max(0, Math.sin(g + (back ? 0.9 : -0.9))) * 1.25 + 0.35 * d.up) * amp * (back ? 1 : -1) * (back ? 1 : 0.95);
        N.compose(P.set(...hip), Q.setFromEuler(E.set(0, 0, swing)), S.set(1, 1, 1)).premultiply(M);
        this.thighs.setMatrixAt(i * 4 + k, shown ? N : HIDDEN);
        N.multiply(place(J, 0, -models.THIGH, 0, 0, 0, back ? -knee * 0.75 : -knee));
        this.shins.setMatrixAt(i * 4 + k, shown ? N : HIDDEN);
      });
      this.deer.setMatrixAt(i, shown ? M : HIDDEN);
      if (d.up < 0.3 && game.speed > 2 && Math.random() < dt * 16) {
        this.dust.add(d.x - 0.2, d.y + 0.08, d.z + 0.1, game.speed * 0.45 - rand(0, 2), rand(0.8, 2.4), rand(-0.3, 0.8), rand(0.35, 0.6), rand(0.1, 0.26), WHITE, { g: 7, drag: 1.4, alpha: 0.9 });
      }
    });
    for (const m of [this.deer, this.thighs, this.shins]) m.instanceMatrix.needsUpdate = true;
    this.nose.visible = this.noseGlow.visible = shown;
    this.noseGlow.material.uniforms.uPower.value = 0.75 + Math.sin(t * 5) * 0.15 + (game.star > 0 ? 0.6 : 0);

    const s = at[2];
    this.sleigh.visible = this.reins.visible = shown;
    this.sleigh.position.set(s.x, s.y + (s.up < 0.2 ? Math.abs(Math.sin(t * 17)) * 0.018 * Math.min(1, game.speed / 5) : Math.sin(t * 3) * 0.03), 0);
    this.sleigh.rotation.set(0, -0.2, s.turn, 'YZX');
    const lift = clamp(game.vy / 6, -1, 1);
    this.santa.rotation.z = -s.turn * 0.45 + Math.sin(t * 6) * 0.015;
    this.arms.rotation.z = lift * 0.35 + Math.sin(this.phase * 2) * 0.05;
    this.hat.rotation.z = -lift * 0.22 + Math.sin(t * 9) * 0.07 - 0.05;
    this.sleigh.updateMatrixWorld(true);

    // reins: hands to the pair, then on to the leader
    const pos = this.reins.geometry.attributes.position;
    const n = this.reinLength;
    [1, -1].forEach((side, r) => {
      const hand = P.set(models.HANDS[0], models.HANDS[1], models.HANDS[2] * side).applyMatrix4(this.arms.matrixWorld).clone();
      const mid = collars[side > 0 ? 1 : 2];
      const tip = collars[0];
      const spot = (k) => {
        const first = k < 0.62;
        const u = first ? k / 0.62 : (k - 0.62) / 0.38;
        const [a, b] = first ? [hand, mid] : [mid, tip];
        const sag = Math.sin(u * Math.PI) * (first ? 0.16 : 0.05) * (1 + Math.sin(t * 13 + r) * 0.25);
        return [lerp(a.x, b.x, u), lerp(a.y, b.y, u) - sag, lerp(a.z, b.z, u) + 0.02];
      };
      for (let i = 0; i < n; i++) {
        const [x, y, z] = spot(i / (n - 1));
        pos.setXYZ((r * n + i) * 2, x, y + 0.017, z);
        pos.setXYZ((r * n + i) * 2 + 1, x, y - 0.017, z);
      }
    });
    pos.needsUpdate = true;

    this.blobs.forEach((b, i) => {
      const high = Math.max(0, at[i].y - groundAt(at[i].x));
      b.position.set(at[i].x + (i === 2 ? 0 : 0.05), groundAt(at[i].x) + 0.03, 0);
      b.scale.setScalar(1 + high * 0.07);
      b.material.uniforms.uPower.value = shown ? 0.5 / (1 + high * 0.55) : 0;
    });

    // magic trail in the air, spray on the snow
    const flying = s.up > 0.4;
    const rate = game.star > 0 ? 130 : flying ? 46 : 34;
    for (let i = Math.floor(rate * dt + Math.random()); i > 0 && game.speed > 2; i--) {
      if (flying || game.star > 0) {
        const c = game.star > 0 ? CONFETTI[(Math.random() * 4) | 0] : GOLDEN[(Math.random() * 3) | 0];
        this.dust.add(s.x - rand(0.6, 1.5), s.y + rand(0, 0.25), rand(-0.45, 0.45), game.speed * 0.32 + rand(-1, 0.5), rand(-0.9, 0.4), 0, rand(0.6, 1.3), rand(0.12, 0.34), c, { glow: 1, drag: 1.2, g: 0.7 });
      } else {
        this.dust.add(s.x - rand(1, 1.5), s.y + 0.06, rand(-0.45, 0.6), game.speed * 0.4 - rand(0, 2), rand(0.6, 2.8), rand(-0.3, 0.7), rand(0.4, 0.8), rand(0.14, 0.34), WHITE, { g: 7, drag: 1.2, alpha: 0.85 });
      }
    }
    this.aura.visible = game.star > 0 && shown;
    if (this.aura.visible) {
      this.aura.position.set(at[1].x - 1.2, (at[1].y + s.y) / 2 + 0.8, -0.6);
      this.aura.material.uniforms.uPower.value = Math.min(1, game.star) * (0.75 + 0.2 * Math.sin(t * 10));
    }
  }

  syncPickups(game) {
    const { t } = this;
    const counts = [0, 0, 0, 0];
    let stars = 0;
    let hearts = 0;
    let glows = 0;
    for (const p of game.pickups) {
      if (p.x > game.scroll + this.halfW + 3) continue;
      const bob = Math.sin(t * 2.6 + p.x * 0.7) * 0.09;
      if (p.kind === 'gift') {
        const k = Math.floor(p.seed * 4);
        if (counts[k] < 26) this.gifts[k].setMatrixAt(counts[k]++, place(M, p.x, p.y + bob, 0, 0.18, t * 1.5 + p.x, Math.sin(t * 2 + p.x) * 0.1));
        continue;
      }
      if (glows < 6) this.pickupGlow.setMatrixAt(glows++, place(M, p.x, p.y + bob, -0.3, 0, 0, 0, 1 + Math.sin(t * 5) * 0.08));
      const beat = 1 + Math.max(0, Math.sin(t * 6)) * 0.1;
      if (p.kind === 'star' && stars < 3) this.stars.setMatrixAt(stars++, place(M, p.x, p.y + bob, 0, 0, Math.sin(t * 2.2) * 0.6, Math.sin(t * 3) * 0.12, 1.15));
      if (p.kind === 'heart' && hearts < 3) this.hearts.setMatrixAt(hearts++, place(M, p.x, p.y + bob, 0, 0, Math.sin(t * 2) * 0.5, 0, beat));
    }
    const apply = (mesh, n) => {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    };
    this.gifts.forEach((m, k) => apply(m, counts[k]));
    apply(this.stars, stars);
    apply(this.hearts, hearts);
    apply(this.pickupGlow, glows);
  }

  syncScenery(x) {
    this.groundUniforms.uX.value = Math.round(x / this.groundStep) * this.groundStep;
    for (const g of this.ground) g.position.x = this.groundUniforms.uX.value;
    for (const r of this.ranges) r.position.x = r.material.uniforms.uX.value = x;
    const settle = (spots, apply) => {
      let moved = false;
      spots.forEach((s, i) => {
        if (s.x !== null && s.x > x - s.half && s.x < x + s.half * 1.5) return;
        // first time (or after a jump) scatter across the view, later re-enter on the right
        s.x = s.x === null || s.x > x + s.half || s.x < x - s.half * 3 ? x + rand(-s.half, s.half) : s.x + s.half * 2 + rand(0, 2);
        apply(s, i);
        moved = true;
      });
      return moved;
    };
    if (settle(this.pineSpots, (s, i) => this.pines.setMatrixAt(i, place(M, s.x, hillAt(s.x, s.z) - 0.1, s.z, 0, s.turn, 0, s.size)))) this.pines.instanceMatrix.needsUpdate = true;
    if (settle(this.homeSpots, (s, i) => {
      place(M, s.x, hillAt(s.x, s.z) - 0.1, s.z, 0, s.turn, 0, s.size);
      this.homes.setMatrixAt(i, M);
      this.homeGlow.setMatrixAt(i, M);
    })) this.homes.instanceMatrix.needsUpdate = this.homeGlow.instanceMatrix.needsUpdate = true;

    const first = Math.floor((x - 20) / models.SPAN);
    if (first !== this.lampAt) {
      this.lampAt = first;
      for (let i = 0; i < 8; i++) {
        const a = (first + i) * models.SPAN;
        const y = hillAt(a, LAMP_Z);
        // shear each string so it meets the next post on uneven snow
        M.identity().setPosition(a, y, LAMP_Z);
        M.elements[1] = (hillAt(a + models.SPAN, LAMP_Z) - y) / models.SPAN;
        this.lamps.setMatrixAt(i, M);
        this.lampGlow.setMatrixAt(i, M);
      }
      this.lamps.instanceMatrix.needsUpdate = this.lampGlow.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------- frame ----------
  /** Forget everything tied to a previous run. */
  reset() {
    for (const s of [...this.pineSpots, ...this.homeSpots]) s.x = null;
    this.lampAt = null;
    this.dust.items = [];
    this.shake = this.wobble = this.boost = 0;
    this.lean.fill(0);
    this.camY = 0;
  }

  frame(game, dt, { calm = false } = {}) {
    this.t += dt;
    const { t, camera } = this;
    this.shared.uTime.value = t;
    this.setMood(game.demo ? 0 : game.distance);

    this.shake *= Math.exp(-dt * 5.5);
    this.boost = lerp(this.boost, game.star > 0 ? 1 : 0, 1 - Math.exp(-dt * 3));
    this.camY = lerp(this.camY, clamp(game.y - 2.4, -2, 4) * 0.13, 1 - Math.exp(-dt * 3));
    const jolt = calm ? 0 : this.shake * 0.22;
    const x = game.scroll;
    camera.position.set(x + Math.sin(t * 47) * jolt, 2.6 + this.camY + Math.cos(t * 53) * jolt, this.far);
    camera.lookAt(x + Math.sin(t * 47) * jolt, this.middle + this.camY * 0.8, 0);
    camera.fov = FOV + (calm ? 0 : this.boost * 1.6);
    camera.updateProjectionMatrix();
    this.shared.uCam.value.copy(camera.position);
    const pitch = Math.atan2(this.middle - 2.6 - this.camY * 0.2, this.far);
    this.skyUniforms.uLine.value = -Math.tan(pitch) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) - 0.02;

    this.key.position.set(x - 5, 13, 11);
    this.key.target.position.set(x, 1.6, -1);
    this.back.position.set(x + 8, 5, -12);
    this.back.target.position.set(x, 1, 0);

    this.syncScenery(x);
    this.syncObstacles(game, dt);
    this.syncPickups(game);
    this.poseTeam(game, dt);
    this.dust.update(dt, t);
    this.draw();
  }

  draw() {
    const { renderer, scene, camera, blur, valley, softened } = this;
    const pass = (layer, haze, target) => {
      camera.layers.set(layer);
      [scene.fog.near, scene.fog.far] = haze.map((d) => d + this.far - 20);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    };
    pass(BEHIND, HAZE.behind, valley);
    const u = blur.material.uniforms;
    [[valley, 1 / valley.width, 0], [softened[0], 0, 1 / valley.height]].forEach(([from, x, y], i) => {
      u.uMap.value = from.texture;
      u.uStep.value.set(x, y);
      renderer.setRenderTarget(softened[i]);
      renderer.render(blur, camera);
    });
    pass(0, HAZE.track, null);
  }

  dispose() {
    const seen = new Set();
    this.scene.traverse((o) => {
      for (const d of [o.geometry, o.material]) {
        if (d && !seen.has(d)) {
          seen.add(d);
          d.dispose();
        }
      }
      if (o.isInstancedMesh) o.dispose();
    });
    for (const d of [this.key.shadow.map, this.valley, ...this.softened, this.blur.material]) d?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
