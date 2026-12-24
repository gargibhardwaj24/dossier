import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Firecrackers for the footer. As BHARDWAJ stretches upward, candy-striped
// rockets and bangers are fired from the bottom of the screen.
//
// Everything solid is a cannon-es rigid body: rockets under thrust, tumbling
// bangers, shreds of casing. The letters are kinematic bodies that rise with
// the wordmark, so debris bounces off the serifs, rides up on the letter tops
// and gets thrown about by nearby blasts. Only the sparks are plain particles.
//
// World units: 1 = 100px, origin at the middle of the screen, letters at z = 0.
// The camera is placed so that plane maps 1:1 onto the page.

const PX = 100;
const FOV = 32;
const LETTER_DEPTH = 0.42;
const GROUP = { LETTER: 1, SHELL: 2, DEBRIS: 4 };

const SPARKS = 3000;
const SMOKE = 56;
const FLASHES = 4;
const ROCKETS = 9;
const BANGERS = 14;
const SHREDS = 120;
const SHARDS = 34;

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[(Math.random() * list.length) | 0];
const rgb = (hex) => new THREE.Color(hex).convertLinearToSRGB(); // sparks shade in display space

const PALETTES = [
  ['#ffc55a', '#ffe9b8'],
  ['#ff3d57', '#ffc27a'],
  ['#4dff9a', '#f0ffd8'],
  ['#7fd6ff', '#ffffff'],
  ['#ffe7b0', '#ff9d3c'],
].map((p) => p.map(rgb));
const PAPER = ['#c4142f', '#c4142f', '#e9bd62', '#efe9d8', '#1f7a4a'].map((c) => new THREE.Color(c));

/** Paint a geometry with vertex colours from a callback. */
function painted(geometry, colorAt) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = g.attributes.position;
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    // one colour per triangle keeps the stripes crisp
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const c = colorAt(x, y, z);
    for (let k = 0; k < 3; k++) c.toArray(out, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  g.deleteAttribute('uv');
  return g;
}
const RED = new THREE.Color('#c4142f');
const CREAM = new THREE.Color('#f6efdf');
const GOLD = new THREE.Color('#e9b54f');
const WOOD = new THREE.Color('#b98a55');
const FUSE = new THREE.Color('#3f8f5c');
const solid = (c) => () => c;
/** Straight stripes, then twist the mesh itself, so their edges stay crisp. */
function candyTube(radius, height, turns) {
  const g = painted(new THREE.CylinderGeometry(radius, radius, height, 32, 24), (x, _y, z) =>
    (Math.floor((Math.atan2(z, x) / (Math.PI * 2) + 1) * 4 + 1e-4) % 2 ? RED : CREAM));
  for (const { attr, along } of [{ attr: g.attributes.position }, { attr: g.attributes.normal, along: g.attributes.position }]) {
    for (let i = 0; i < attr.count; i++) {
      const a = (along || attr).getY(i) * turns * Math.PI * 2;
      const x = attr.getX(i);
      const z = attr.getZ(i);
      attr.setX(i, x * Math.cos(a) - z * Math.sin(a));
      attr.setZ(i, x * Math.sin(a) + z * Math.cos(a));
    }
  }
  return g;
}

function rocketGeometry() {
  const body = candyTube(0.115, 0.62, 0.9);
  const nose = painted(new THREE.ConeGeometry(0.155, 0.27, 28).translate(0, 0.44, 0), solid(GOLD));
  const ringA = painted(new THREE.CylinderGeometry(0.123, 0.123, 0.05, 28).translate(0, 0.28, 0), solid(GOLD));
  const ringB = painted(new THREE.CylinderGeometry(0.123, 0.123, 0.05, 28).translate(0, -0.28, 0), solid(GOLD));
  const stick = painted(new THREE.CylinderGeometry(0.017, 0.017, 1.15, 8).translate(0.12, -0.55, 0), solid(WOOD));
  return mergeGeometries([body, nose, ringA, ringB, stick]);
}
function bangerGeometry() {
  const body = painted(new THREE.CylinderGeometry(0.1, 0.1, 0.46, 24), solid(RED));
  const wrap = painted(new THREE.CylinderGeometry(0.104, 0.104, 0.15, 24), solid(GOLD));
  const capA = painted(new THREE.CylinderGeometry(0.092, 0.1, 0.035, 24).translate(0, 0.245, 0), solid(CREAM));
  const capB = painted(new THREE.CylinderGeometry(0.1, 0.092, 0.035, 24).translate(0, -0.245, 0), solid(CREAM));
  const fuse = painted(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.25, 0), new THREE.Vector3(0.02, 0.33, 0.01), new THREE.Vector3(0.08, 0.38, 0),
      ]), 8, 0.013, 6),
    solid(FUSE)
  );
  return mergeGeometries([body, wrap, capA, capB, fuse]);
}

// ---------- burst shapes: unit directions scaled by launch speed ----------
const SHAPES = {
  peony(n) {
    return Array.from({ length: n }, () => new THREE.Vector3().randomDirection().multiplyScalar(rand(0.72, 1.05)));
  },
  ring(n) {
    const tilt = new THREE.Euler(rand(0.5, 1.1), rand(-0.6, 0.6), 0);
    return Array.from({ length: n }, (_, i) => {
      if (i % 3 === 0) return new THREE.Vector3().randomDirection().multiplyScalar(rand(0.2, 0.42));
      const a = (i / n) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a), Math.sin(a), 0).applyEuler(tilt);
    });
  },
  // six arms with side branches: an actual snowflake
  snowflake(n) {
    const turn = rand(0, 1);
    return Array.from({ length: n }, (_, i) => {
      const arm = ((i % 6) / 6) * Math.PI * 2 + turn;
      const reach = 0.12 + 0.88 * ((((i / 6) | 0) * 0.618) % 1);
      let r = reach;
      let off = 0;
      if (i % 4 > 1) {
        const joint = i % 8 > 3 ? 0.62 : 0.88;
        const branch = 0.3 * ((i * 0.37) % 1);
        r = joint + branch * 0.6;
        off = branch * 0.8 * (i % 2 ? 1 : -1);
      }
      return new THREE.Vector3(
        Math.cos(arm) * r - Math.sin(arm) * off, Math.sin(arm) * r + Math.cos(arm) * off, rand(-0.05, 0.05)
      );
    });
  },
};

export default class Fireworks {
  constructor({ renderer, blastSnow }) {
    this.renderer = renderer;
    this.blastSnow = blastSnow;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
    this.peak = 0; // furthest the wordmark has been stretched on this pass
    this.queue = [];
    this.wait = 0;
    this.idle = 1.2;
    this.night = 0;
    this.maskVersion = -1;

    this.buildWorld();
    this.buildLights();
    this.buildLetters();
    this.buildSolids();
    this.buildSparks();
    this.buildSmoke();
  }

  // ---------- setup ----------
  buildWorld() {
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.broadphase.axisIndex = 0; // letters are spread along x
    // the letter boxes are 12 units tall: as bounding spheres they'd touch everything
    world.broadphase.useBoundingBoxes = true;
    world.allowSleep = true;
    world.solver.iterations = 6;
    const letter = new CANNON.Material('letter');
    this.casing = new CANNON.Material('casing');
    world.addContactMaterial(new CANNON.ContactMaterial(letter, this.casing, { friction: 0.45, restitution: 0.42 }));
    world.addContactMaterial(new CANNON.ContactMaterial(this.casing, this.casing, { friction: 0.4, restitution: 0.3 }));
    this.letterMaterial = letter;
    this.world = world;
    this.letterBodies = [];
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight('#ffe9d0', '#5a1620', 1.5));
    const key = new THREE.DirectionalLight('#fff4e4', 2.4);
    key.position.set(-3, 6, 7);
    this.scene.add(key);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.12, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    this.haloMap = new THREE.CanvasTexture(c);
    this.flashes = Array.from({ length: FLASHES }, () => {
      const light = new THREE.PointLight('#ffffff', 0, 14, 1.4);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.haloMap, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      }));
      halo.visible = false;
      halo.renderOrder = 4;
      this.scene.add(light, halo);
      return { light, halo, power: 0, color: new THREE.Color(), pos: new THREE.Vector3(0, 99, 0) };
    });
  }

  // The DOM draws the real letters. This plane carries the same outline: it
  // hides anything behind them (z < 0) and catches the light of each blast.
  buildLetters() {
    this.letters = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true,
        uniforms: {
          uMask: { value: null },
          uNight: { value: 0 },
          uFlash: { value: this.flashes.map((f) => f.pos) },
          uColor: { value: this.flashes.map((f) => f.color) },
          uPower: { value: new Float32Array(FLASHES) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vWorld;
          void main() {
            vUv = uv;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vWorld = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMask; uniform float uNight;
          uniform vec3 uFlash[${FLASHES}]; uniform vec3 uColor[${FLASHES}]; uniform float uPower[${FLASHES}];
          varying vec2 vUv; varying vec3 vWorld;
          void main() {
            if (texture2D(uMask, vUv).a < 0.5) discard;
            vec3 glow = vec3(0.0);
            float total = 0.0;
            for (int i = 0; i < ${FLASHES}; i++) {
              vec3 d = uFlash[i] - vWorld;
              float k = uPower[i] * exp(-dot(d, d) * 0.085);
              glow += uColor[i] * k;
              total += k;
            }
            float lit = clamp(total, 0.0, 1.0);
            vec3 dusk = vec3(0.07, 0.03, 0.12);
            float fall = 0.02 + 0.09 * (1.0 - vUv.y);
            gl_FragColor = vec4(mix(dusk, glow / max(total, 0.001), lit), mix(fall * uNight, 0.55, lit));
          }
        `,
      })
    );
    this.letters.renderOrder = -10;
    this.letters.visible = false;
    this.scene.add(this.letters);
  }

  buildSolids() {
    const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08 });
    const paper = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide });
    const pool = (geometry, material, count, makeShape, mass, opts = {}) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
      const items = Array.from({ length: count }, (_, i) => {
        const body = new CANNON.Body({
          mass, shape: makeShape(), material: this.casing, allowSleep: true, sleepSpeedLimit: 0.25, sleepTimeLimit: 0.6, ...opts,
        });
        mesh.setMatrixAt(i, HIDDEN);
        return { i, body, alive: false, age: 0, scale: 1 };
      });
      return { mesh, items };
    };
    const shell = {
      collisionFilterGroup: GROUP.SHELL, collisionFilterMask: GROUP.LETTER | GROUP.SHELL, linearDamping: 0.02, angularDamping: 0.12,
    };
    const debris = { collisionFilterGroup: GROUP.DEBRIS, collisionFilterMask: GROUP.LETTER };
    this.rockets = pool(rocketGeometry(), matte, ROCKETS, () => new CANNON.Box(new CANNON.Vec3(0.12, 0.4, 0.12)), 0.5, shell);
    this.bangers = pool(bangerGeometry(), matte, BANGERS, () => new CANNON.Box(new CANNON.Vec3(0.1, 0.25, 0.1)), 0.3, shell);
    // curled scraps of paper, light enough to flutter
    const scrap = new THREE.PlaneGeometry(0.17, 0.085, 5, 1);
    const sp = scrap.attributes.position;
    for (let i = 0; i < sp.count; i++) sp.setZ(i, 0.05 * Math.cos(sp.getX(i) * 17));
    scrap.computeVertexNormals();
    this.shreds = pool(scrap, paper, SHREDS, () => new CANNON.Sphere(0.045), 0.012, { ...debris, linearDamping: 0.62, angularDamping: 0.35 });
    // torn halves of cardboard tube
    const shard = new THREE.CylinderGeometry(0.1, 0.105, 0.24, 12, 1, true, 0, Math.PI * 0.85);
    this.shards = pool(shard, paper, SHARDS, () => new CANNON.Box(new CANNON.Vec3(0.09, 0.12, 0.05)), 0.06, { ...debris, linearDamping: 0.12, angularDamping: 0.2 });
    for (const [set, colors] of [[this.shreds, PAPER], [this.shards, [PAPER[0], PAPER[0], PAPER[3]]]]) {
      set.items.forEach((it) => set.mesh.setColorAt(it.i, pick(colors)));
    }
    this.solids = [this.rockets, this.bangers, this.shreds, this.shards];
  }

  buildSparks() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (n) => new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * n), n).setUsage(THREE.DynamicDrawUsage);
    this.sp = { pos: attr(4), vel: attr(3), col: attr(4) };
    g.setAttribute('aPos', this.sp.pos); // xyz, width
    g.setAttribute('aVel', this.sp.vel); // trail vector
    g.setAttribute('aCol', this.sp.col); // rgb, brightness
    g.instanceCount = 0;
    this.sparkMesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide, // streaks point every which way
        blending: THREE.CustomBlending,
        // adds light without adding coverage, so it glows over the page itself
        blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        vertexShader: /* glsl */ `
          attribute vec4 aPos; attribute vec3 aVel; attribute vec4 aCol;
          varying vec2 vQ; varying vec4 vCol; varying float vLong;
          void main() {
            vec4 head = viewMatrix * vec4(aPos.xyz, 1.0);
            vec4 tail = viewMatrix * vec4(aPos.xyz - aVel, 1.0);
            vec2 dir = head.xy - tail.xy;
            float len = length(dir);
            dir = len > 1e-4 ? dir / len : vec2(0.0, 1.0);
            vec2 side = vec2(-dir.y, dir.x);
            float k = position.y * 0.5 + 0.5;
            vec4 p = mix(tail, head, k);
            p.xy += side * position.x * aPos.w + dir * position.y * aPos.w;
            vQ = position.xy; vCol = aCol; vLong = len / (aPos.w * 2.0);
            gl_Position = projectionMatrix * p;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vQ; varying vec4 vCol; varying float vLong;
          void main() {
            float along = vQ.y * 0.5 + 0.5;
            float across = 1.0 - vQ.x * vQ.x;
            float ends = smoothstep(0.0, 0.5 / (1.0 + vLong), 1.0 - along);
            float body = across * across * ends * mix(1.0, along * along, clamp(vLong, 0.0, 1.0));
            float hot = pow(max(across, 0.0), 7.0) * ends * smoothstep(0.45, 1.0, along);
            gl_FragColor = vec4((vCol.rgb * body + vec3(1.0, 0.95, 0.85) * hot * 0.55) * vCol.a * 1.25, 0.0);
          }
        `,
      })
    );
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 5;
    this.scene.add(this.sparkMesh);
    this.sparks = [];
  }

  buildSmoke() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    for (let i = 0; i < 26; i++) {
      const a = rand(0, 6.28);
      const d = rand(0, 26);
      const r = rand(14, 34);
      const g = x.createRadialGradient(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 0, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r);
      g.addColorStop(0, 'rgba(255,255,255,0.16)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 128, 128);
    }
    this.smokeMap = new THREE.CanvasTexture(c);
    this.smoke = Array.from({ length: SMOKE }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeMap, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false;
      s.renderOrder = 2;
      this.scene.add(s);
      return { s, life: 0, span: 1, v: new THREE.Vector3(), spin: 0, tint: new THREE.Color() };
    });
    this.smokeAt = 0;
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
    this.halfW = w / PX / 2;
    this.halfH = h / PX / 2;
    this.camera.aspect = w / h;
    this.camera.position.z = this.halfH / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camera.updateProjectionMatrix();
    this.dropLetters();
    // fewer sparks on phones
    this.rich = Math.min(1, 0.45 + (w * h) / 2.4e6);
  }

  // ---------- letters as solid ground ----------
  dropLetters() {
    this.letterBodies.forEach((l) => this.world.removeBody(l.body));
    this.letterBodies = [];
    this.lettersFrom = null;
  }

  /** Tall kinematic boxes along the wordmark, topped at its outline. Flat runs share one. */
  raiseLetters(ledge, dt) {
    if (this.lettersFrom !== ledge) {
      this.dropLetters();
      this.lettersFrom = ledge;
      const slice = Math.max(1, Math.round(20 / ledge.dx));
      const runs = [];
      for (let i = 0; i < ledge.n; i += slice) {
        const tops = Array.from(ledge.base.subarray(i, i + slice)).filter(Number.isFinite).sort((a, b) => a - b);
        if (tops.length < slice * 0.5) continue;
        const top = tops[tops.length >> 1];
        const prev = runs[runs.length - 1];
        if (prev && prev.to === i && Math.abs(prev.top - top) < 2.5) prev.to = i + slice;
        else runs.push({ from: i, to: i + slice, top });
      }
      for (const { from, to, top } of runs) {
        const half = ((to - from) * ledge.dx) / PX / 2;
        const body = new CANNON.Body({
          type: CANNON.Body.KINEMATIC,
          mass: 0,
          shape: new CANNON.Box(new CANNON.Vec3(half, 6, LETTER_DEPTH)),
          material: this.letterMaterial,
          collisionFilterGroup: GROUP.LETTER,
          collisionFilterMask: GROUP.SHELL | GROUP.DEBRIS,
        });
        this.world.addBody(body);
        this.letterBodies.push({ body, x: ledge.x0 + ((from + to) / 2) * ledge.dx, top, half, y: null });
      }
    }
    for (const l of this.letterBodies) {
      const x = (ledge.left + l.x * ledge.sx) / PX - this.halfW;
      const y = this.halfH - (ledge.top + l.top * ledge.sy) / PX;
      // giving the box its real speed lets rising letters carry debris up
      const vy = l.y === null ? 0 : Math.max(-14, Math.min(14, (y - l.y) / dt));
      l.y = y;
      l.wx = x;
      l.body.position.set(x, y - 6, 0);
      l.body.velocity.set(0, vy, 0);
      l.body.aabbNeedsUpdate = true;
      if (Math.abs(vy) > 0.05) this.stirred = true;
    }
  }

  topAt(x) {
    for (const l of this.letterBodies) if (Math.abs(x - l.wx) <= l.half) return l.y;
    return -99;
  }

  // ---------- launching ----------
  wake(set) {
    const it = set.items.find((k) => !k.alive) || set.items.reduce((a, b) => (a.age > b.age ? a : b));
    if (!it.alive) this.world.addBody(it.body);
    it.alive = true;
    it.age = 0;
    it.scale = 1;
    const { body } = it;
    body.velocity.setZero();
    body.angularVelocity.setZero();
    body.force.setZero();
    body.torque.setZero();
    body.quaternion.set(0, 0, 0, 1);
    body.wakeUp();
    return it;
  }
  retire(set, it) {
    if (!it.alive) return;
    it.alive = false;
    this.world.removeBody(it.body);
    set.mesh.setMatrixAt(it.i, HIDDEN);
  }

  /** @param {number} x @param {number} apex world height to burst at */
  rocket(x, apex, aim = 0) {
    const it = this.wake(this.rockets);
    const from = -this.halfH - 0.9;
    // behind or in front of the letters, never through them
    const z = Math.random() < 0.55 ? rand(-2.2, -1) : rand(0.9, 1.9);
    const rise = Math.max(2, apex - from);
    const thrust = 9;
    it.burn = rand(0.3, 0.42);
    // speed needed at launch so thrust + gravity still peaks at `apex`
    const g = 9.82;
    const v0 = Math.sqrt(2 * g * rise) - thrust * it.burn * 0.82;
    it.body.position.set(x, from, z);
    it.body.velocity.set(aim || rand(-0.8, 0.8), v0, 0);
    it.thrust = thrust;
    it.palette = pick(PALETTES);
    it.shape = Math.random() < 0.42 ? 'snowflake' : Math.random() < 0.5 ? 'peony' : 'ring';
    it.wobble = rand(0, 6.28);
  }

  banger(x) {
    const it = this.wake(this.bangers);
    const lift = Math.max(this.topAt(x), -this.halfH) + this.halfH + rand(1.1, 2.6);
    it.body.position.set(x, -this.halfH - 0.4, rand(0.75, 1.15));
    it.body.velocity.set(rand(-1.1, 1.1), Math.sqrt(2 * 9.82 * lift), rand(-0.95, -0.5));
    it.body.quaternion.setFromEuler(rand(0, 6), rand(0, 6), rand(0, 6));
    it.body.angularVelocity.set(rand(-9, 9), rand(-5, 5), rand(-11, 11));
    it.fuse = rand(1.05, 1.9);
  }

  launchAt(px, py) {
    const x = px / PX - this.halfW;
    this.rocket(x, Math.max(-this.halfH + 2, this.halfH - py / PX));
    if (Math.random() < 0.6) this.banger(x + rand(-0.6, 0.6));
  }

  volley(size) {
    if (this.queue.length > 12) return;
    for (let i = 0; i < size; i++) this.queue.push(Math.random() < 0.52 ? 'rocket' : 'banger');
  }

  conduct(dt, progress) {
    // each bit of new height sets something off; scrolling back re-arms it
    if (progress < this.peak - 0.12) this.peak = Math.max(0, progress);
    if (progress > 0.02 && progress > this.peak) {
      if (Math.floor(progress / 0.045) > Math.floor(this.peak / 0.045)) this.volley(progress > 0.9 ? 3 : 2);
      if (progress > 0.985 && this.peak <= 0.985) this.volley(9); // finale
      this.peak = progress;
    }
    // keep a slow show going for anyone who lingers at the end
    if (progress > 0.94) {
      this.idle -= dt;
      if (this.idle < 0) {
        this.idle = rand(1.5, 3.2);
        this.volley(1 + (Math.random() < 0.4));
      }
    }
    this.wait -= dt;
    if (this.queue.length && this.wait <= 0) {
      this.wait = rand(0.07, 0.2);
      const x = rand(-0.9, 0.9) * this.halfW;
      if (this.queue.shift() === 'rocket') {
        const floor = Math.max(this.topAt(x), -this.halfH) + 1.2;
        const ceiling = this.halfH - 1.1;
        this.rocket(x, floor < ceiling ? rand(floor, ceiling) : ceiling);
      } else this.banger(x);
    }
  }

  // ---------- explosions ----------
  spark(x, y, z, vx, vy, vz, color, life, width, opts = {}) {
    if (this.sparks.length >= SPARKS) this.sparks.shift();
    this.sparks.push({
      x, y, z, vx, vy, vz, c: color, life, span: life, width,
      drag: opts.drag ?? 1.7, g: opts.g ?? 2.6, trail: opts.trail ?? 0.075, crackle: opts.crackle ?? false,
    });
  }

  explode(p, { palette, shape, speed, count, blast }) {
    const n = Math.round(count * this.rich);
    const dirs = SHAPES[shape](n);
    dirs.forEach((d, i) => {
      const c = palette[i % 5 === 0 ? 1 : 0];
      const k = speed * (shape === 'peony' ? 1 : 1.12);
      this.spark(p.x, p.y, p.z, d.x * k, d.y * k, d.z * k, c, rand(1.0, 1.85), rand(0.026, 0.05), {
        trail: 0.115,
        crackle: i % 6 === 0, drag: shape === 'snowflake' ? 2.1 : 1.7, g: shape === 'snowflake' ? 1.2 : 2.6,
      });
    });
    const f = this.flashes.reduce((a, b) => (a.power < b.power ? a : b));
    f.power = blast;
    f.color.copy(palette[0]).lerp(palette[1], 0.35);
    f.pos.set(p.x, p.y, p.z);

    // the shockwave shoves every loose body, then shakes snow off the letters
    const reach = 2.2 + blast * 1.6;
    const push = new CANNON.Vec3();
    for (const { items } of this.solids) {
      for (const it of items) {
        if (!it.alive) continue;
        push.set(it.body.position.x - p.x, it.body.position.y - p.y, it.body.position.z - p.z);
        const d = push.length();
        if (d > reach || d < 0.001) continue;
        push.scale((it.body.mass * blast * 7 * (1 - d / reach)) / d, push);
        it.body.wakeUp();
        it.body.applyImpulse(push, new CANNON.Vec3(rand(-0.05, 0.05), rand(-0.05, 0.05), 0));
      }
    }
    this.blastSnow((p.x + this.halfW) * PX, (this.halfH - p.y) * PX, reach * PX * 0.8, blast * 0.5);

    for (let i = 0; i < 4 + blast * 3; i++) {
      const m = this.smoke[(this.smokeAt = (this.smokeAt + 1) % SMOKE)];
      m.life = m.span = rand(1.4, 2.6);
      m.s.position.set(p.x + rand(-0.2, 0.2), p.y + rand(-0.2, 0.2), p.z + rand(-0.3, 0.3));
      m.v.set(rand(-0.7, 0.7), rand(-0.2, 0.7), rand(-0.3, 0.3)).multiplyScalar(0.8 + blast * 0.5);
      m.size = rand(0.7, 1.3) * (0.6 + blast * 0.5);
      m.spin = rand(-0.5, 0.5);
      m.tint.copy(palette[0]);
      m.s.material.rotation = rand(0, 6.28);
      m.s.visible = true;
    }
  }

  /** Casing torn apart: real bodies that inherit the shell's momentum. */
  tear(body, shreds, shards, force) {
    const v = new THREE.Vector3();
    const fling = (set, n, k) => {
      for (let i = 0; i < n; i++) {
        const it = this.wake(set);
        v.randomDirection();
        it.body.position.set(body.position.x + v.x * 0.12, body.position.y + v.y * 0.12, body.position.z + v.z * 0.12);
        it.body.velocity.set(
          body.velocity.x * 0.4 + v.x * k * rand(0.4, 1), body.velocity.y * 0.4 + v.y * k * rand(0.4, 1) + 1.2, body.velocity.z * 0.4 + v.z * k * 0.5
        );
        it.body.angularVelocity.set(rand(-22, 22), rand(-22, 22), rand(-22, 22));
        it.scale = rand(0.75, 1.35);
      }
    };
    fling(this.shreds, Math.round(shreds * this.rich), force);
    fling(this.shards, shards, force * 0.75);
  }

  // ---------- per frame ----------
  stepShells(dt) {
    const axis = this.tmpAxis || (this.tmpAxis = new CANNON.Vec3());
    const UP = this.tmpUp || (this.tmpUp = new CANNON.Vec3(0, 1, 0));
    const cross = this.tmpCross || (this.tmpCross = new CANNON.Vec3());
    for (const it of this.rockets.items) {
      if (!it.alive) continue;
      it.age += dt;
      const { body } = it;
      const p = body.position;
      const v = body.velocity;
      body.quaternion.vmult(UP, axis);
      if (it.age < it.burn) {
        body.applyForce(axis.scale(it.thrust * body.mass), new CANNON.Vec3());
      }
      // fins: turn the nose into the direction of travel, with a little wobble
      const speed = v.length() || 1;
      axis.cross(v, cross);
      const w = 9 / speed;
      body.angularVelocity.set(
        cross.x * w + Math.cos(it.age * 11 + it.wobble) * 0.35, body.angularVelocity.y * 0.96 + 0.25, cross.z * w + Math.sin(it.age * 11 + it.wobble) * 0.35
      );
      // exhaust
      const tail = 0.42;
      const lit = it.age < it.burn + 0.5 ? 5 : 2;
      for (let i = 0; i < lit; i++) {
        this.spark(
          p.x - axis.x * tail, p.y - axis.y * tail, p.z - axis.z * tail,
          v.x * 0.15 - axis.x * rand(1, 3.4) + rand(-0.5, 0.5), v.y * 0.15 - axis.y * rand(1, 3.4) + rand(-0.5, 0.5), rand(-0.5, 0.5),
          PALETTES[0][i % 2], rand(0.25, 0.65), rand(0.01, 0.024), { drag: 2.4, trail: 0.05 }
        );
      }
      if (v.y < 1.3 || it.age > 3) {
        this.explode(p, { palette: it.palette, shape: it.shape, speed: rand(5, 7), count: 230, blast: 1.15 });
        this.tear(body, 10, 3, 4.6);
        this.retire(this.rockets, it);
      }
    }
    for (const it of this.bangers.items) {
      if (!it.alive) continue;
      it.age += dt;
      const { body } = it;
      const p = body.position;
      const tip = body.quaternion.vmult(new CANNON.Vec3(0.08, 0.38, 0), axis);
      for (let i = 0; i < 2; i++) {
        this.spark(p.x + tip.x, p.y + tip.y, p.z + tip.z, rand(-1.6, 1.6), rand(-0.6, 2.4), rand(-1, 1), PALETTES[0][i], rand(0.12, 0.34), rand(0.009, 0.018), { g: 5 });
      }
      if (it.age > it.fuse || p.y < -this.halfH - 1.2) {
        if (p.y > -this.halfH - 0.3) {
          this.explode(p, { palette: pick(PALETTES), shape: 'peony', speed: rand(2.8, 4.2), count: 76, blast: 0.72 });
          this.tear(body, 12, 3, 3.8);
        }
        this.retire(this.bangers, it);
      }
    }
  }

  stepDebris(dt, t) {
    for (const set of [this.shreds, this.shards]) {
      for (const it of set.items) {
        if (!it.alive) continue;
        it.age += dt;
        const { body } = it;
        if (set === this.shreds && body.velocity.y < -0.4) {
          // paper slips sideways as it falls
          body.velocity.x += Math.sin(t * 5 + it.i * 1.7) * 3.2 * dt;
          body.velocity.z += Math.cos(t * 4.1 + it.i * 2.3) * 1.6 * dt;
        }
        if (this.stirred && body.sleepState === CANNON.Body.SLEEPING) body.wakeUp();
        if (it.age > 9) it.scale -= dt * 0.9;
        if (it.scale <= 0 || body.position.y < -this.halfH - 0.8) this.retire(set, it);
      }
    }
    this.stirred = false;
  }

  stepSparks(dt, t) {
    const { pos, vel, col } = this.sp;
    let n = 0;
    const alive = [];
    for (const s of this.sparks) {
      s.life -= dt;
      if (s.life <= 0) continue;
      const k = Math.exp(-s.drag * dt);
      s.vx *= k;
      s.vy = s.vy * k - s.g * dt;
      s.vz *= k;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      // embers skip off the tops of the letters
      if (s.vy < 0 && Math.abs(s.z) < LETTER_DEPTH + 0.15) {
        const top = this.topAt(s.x);
        if (s.y < top && s.y > top - 0.35) {
          s.y = top;
          s.vy *= -0.45;
          s.vx *= 0.8;
        }
      }
      const age = s.life / s.span;
      let glow = Math.min(1, age * 1.9) * 0.95;
      if (s.crackle && age < 0.5) glow *= 0.25 + 1.5 * (Math.sin(t * 60 + s.x * 90) > 0.35);
      pos.setXYZW(n, s.x, s.y, s.z, s.width * (0.55 + 0.45 * age));
      vel.setXYZ(n, s.vx * s.trail, s.vy * s.trail, s.vz * s.trail);
      col.setXYZW(n, s.c.r, s.c.g, s.c.b, glow);
      n++;
      alive.push(s);
    }
    this.sparks = alive;
    this.sparkMesh.geometry.instanceCount = n;
    if (n) pos.needsUpdate = vel.needsUpdate = col.needsUpdate = true;
  }

  stepLight(dt) {
    const power = this.letters.material.uniforms.uPower.value;
    this.flashes.forEach((f, i) => {
      f.power *= Math.exp(-dt * 4.6);
      if (f.power < 0.004) f.power = 0;
      f.light.position.copy(f.pos);
      f.light.color.copy(f.color);
      f.light.intensity = f.power * 60;
      f.halo.visible = f.power > 0.01;
      f.halo.position.copy(f.pos);
      f.halo.material.color.copy(f.color);
      f.halo.material.opacity = Math.min(1, f.power * f.power * 1.3);
      f.halo.scale.setScalar(2.2 + f.power * 3.4);
      power[i] = f.power;
    });
    for (const m of this.smoke) {
      if (m.life <= 0) continue;
      m.life -= dt;
      const k = Math.max(0, m.life / m.span);
      m.v.multiplyScalar(Math.exp(-dt * 1.3));
      m.s.position.addScaledVector(m.v, dt);
      m.s.position.y += 0.12 * dt;
      m.s.scale.setScalar(m.size * (1 + (1 - k) * 2.2));
      m.s.material.rotation += m.spin * dt;
      m.s.material.opacity = 0.2 * k * Math.min(1, (1 - k) * 9);
      const hot = Math.max(0, k - 0.72) * 3;
      m.s.material.color.setRGB(0.46, 0.3, 0.28).lerp(m.tint, Math.min(0.9, hot));
      if (m.life <= 0) m.s.visible = false;
    }
  }

  placeSolids() {
    for (const { mesh, items } of this.solids) {
      let dirty = false;
      for (const it of items) {
        if (!it.alive) continue;
        dirty = true;
        const { position: p, quaternion: q } = it.body;
        M.compose(P.set(p.x, p.y, p.z), Q.set(q.x, q.y, q.z, q.w), S.setScalar(Math.max(0.001, it.scale)));
        mesh.setMatrixAt(it.i, M);
      }
      if (dirty || mesh.userData.wasDirty) mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.wasDirty = dirty;
    }
  }

  placeLetters(wordmark, ledge, progress) {
    const ok = !!(wordmark && ledge?.visible && ledge.sy > 0.02);
    this.letters.visible = ok;
    if (!ok) return;
    if (this.maskVersion !== wordmark.version) {
      this.maskVersion = wordmark.version;
      this.mask?.dispose();
      this.mask = new THREE.CanvasTexture(wordmark.mask);
      this.mask.generateMipmaps = false;
      this.mask.minFilter = THREE.LinearFilter;
      this.letters.material.uniforms.uMask.value = this.mask;
    }
    const w = wordmark.width * ledge.sx;
    const h = wordmark.height * ledge.sy;
    this.letters.position.set((ledge.left + w / 2) / PX - this.halfW, this.halfH - (ledge.top + h / 2) / PX, 0);
    this.letters.scale.set(w / PX, h / PX, 1);
    this.letters.material.uniforms.uNight.value = Math.max(0, Math.min(1, progress * 2.4));
  }

  /** Returns true while there is anything to draw. */
  update(dt, t, { progress, wordmark, letters }) {
    const busy = this.sparks.length > 0 || this.solids.some((s) => s.items.some((i) => i.alive)) || this.smoke.some((m) => m.life > 0);
    if (progress <= 0) this.peak = 0;
    if (progress <= 0 && !busy) return false;
    if (letters) this.raiseLetters(letters, dt);
    this.conduct(dt, progress);
    this.stepShells(dt);
    this.stepDebris(dt, t);
    this.world.step(1 / 60, dt, 3);
    this.stepSparks(dt, t);
    this.stepLight(dt);
    this.placeSolids();
    this.placeLetters(wordmark, letters, progress);
    return true;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
    this.renderer.clearDepth(); // the snow layer draws over this one
  }

  dispose() {
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) o.material.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
    this.mask?.dispose();
    this.smokeMap.dispose();
    this.haloMap.dispose();
  }
}

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const M = new THREE.Matrix4();
const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
