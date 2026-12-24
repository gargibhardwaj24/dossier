import * as THREE from 'three';
import { NOISE, SNOW_LIGHT, TO_CLIP } from './glsl';

const rand = (a, b) => a + Math.random() * (b - a);

/** A cloud of soft round sprites, positions in viewport px. */
class Sprites {
  constructor(count, shared) {
    this.count = count;
    this.pos = new Float32Array(count * 3); // x, y, diameter
    this.look = new Float32Array(count * 2); // alpha, softness
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('look', new THREE.BufferAttribute(this.look, 2).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: shared,
        vertexShader: /* glsl */ `
          in vec2 look;
          uniform float uDpr;
          ${TO_CLIP}
          out vec2 vLook;
          void main() {
            vLook = look;
            gl_Position = toClip(position.xy, 0.0);
            gl_PointSize = max(1.5, position.z * uDpr);
          }
        `,
        fragmentShader: /* glsl */ `
          in vec2 vLook;
          out vec4 outColor;
          void main() {
            vec2 q = gl_PointCoord * 2.0 - 1.0;
            float d = length(q);
            float a = 1.0 - smoothstep(mix(0.62, 0.0, vLook.y), 1.0, d);
            // a touch of shading so near flakes read as balls, not dots
            vec3 c = mix(vec3(0.80, 0.86, 0.97), vec3(1.0), smoothstep(0.7, -0.5, q.y + q.x * 0.4));
            outColor = vec4(c, a * vLook.x);
          }
        `,
      })
    );
    this.mesh.frustumCulled = false;
  }
  flush() {
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.look.needsUpdate = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** The snowfall itself: three depths, and only the middle one lands on things. */
export class Snowfall {
  constructor(max, shared) {
    this.sprites = new Sprites(max, shared);
    this.mesh = this.sprites.mesh;
    this.max = max;
    this.active = 0;
    this.flakes = Array.from({ length: max }, () => ({}));
  }

  resize(w, h, count) {
    this.w = w;
    this.h = h;
    const next = Math.min(this.max, count);
    for (let i = this.active; i < next; i++) this.spawn(this.flakes[i], true);
    this.active = next;
    this.mesh.geometry.setDrawRange(0, next);
  }

  spawn(f, first) {
    const roll = Math.random();
    // far haze / the plane of the page / big soft foreground flakes
    f.depth = roll < 0.45 ? rand(0.35, 0.7) : roll < 0.93 ? 1 : rand(1.5, 2.3);
    f.lands = f.depth === 1;
    f.size = (f.lands ? rand(3, 6.2) : rand(2.6, 4.4) * f.depth) * (f.depth > 1.2 ? 1.9 : 1);
    f.fall = rand(34, 62) * (0.55 + f.depth * 0.5) * (0.7 + f.size * 0.06);
    f.alpha = f.depth < 1 ? rand(0.35, 0.65) : f.lands ? rand(0.8, 1) : rand(0.16, 0.34);
    f.soft = f.depth < 1 ? 0.65 : f.lands ? 0.25 : 0.95;
    f.sway = rand(6, 22);
    f.rate = rand(0.4, 1.1);
    f.phase = rand(0, 6.28);
    f.vx = 0;
    f.x = rand(-40, this.w + 40);
    // the first batch starts above the fold so snow visibly arrives
    f.y = first ? rand(-this.h * 1.1, -10) : rand(-60, -10);
    f.arriving = first;
  }

  update(dt, t, env) {
    const { pos, look } = this.sprites;
    const w = env.window;
    const wind = Math.sin(t * 0.13) * 16 + Math.sin(t * 0.37 + 1.3) * 9;
    for (let i = 0; i < this.active; i++) {
      const f = this.flakes[i];
      const prev = f.y;
      // the cursor drags a little wake through nearby flakes
      const px = f.x - env.pointer.x;
      const py = f.y - env.pointer.y;
      const near = 1 - Math.min(1, Math.hypot(px, py) / 130);
      if (near > 0) f.vx += env.pointer.vx * near * dt * 1.6;
      f.vx *= Math.exp(-dt * 2.2);
      f.x += (wind * f.depth + Math.cos(t * f.rate + f.phase) * f.sway + f.vx) * dt;
      f.y += f.fall * dt;
      const shift = -env.scrollDy * Math.min(1.25, f.depth);
      if (f.lands && f.y > 0) {
        for (const L of env.ledges) {
          const c = L.column(f.x);
          if (c < 0 || !L.solid(c)) continue;
          const s = L.snowY(c);
          // compare in the ledge's own frame so scrolling can't tunnel
          if (prev <= s - shift + 1 && f.y >= s - shift) {
            L.deposit(f.x, f.size * f.size * 0.45, 9);
            this.spawn(f, false);
            break;
          }
        }
      }
      f.y += shift;
      if (f.y > this.h + 40) {
        f.y = rand(-60, -10);
        f.x = rand(-40, this.w + 40);
      } else if (f.arriving) {
        if (f.y > 0 || env.scrollDy > 1) f.arriving = false;
      } else if (f.y < -60) {
        // scrolled off the top: come back in from below, wherever that lands
        const span = this.h + 100;
        f.y = ((((f.y + 60) % span) + span) % span) - 60;
        f.x = rand(-40, this.w + 40);
      }
      if (f.x < -60) f.x += this.w + 120;
      else if (f.x > this.w + 60) f.x -= this.w + 120;
      pos[i * 3] = f.x;
      pos[i * 3 + 1] = f.y;
      pos[i * 3 + 2] = f.size;
      look[i * 2] = f.alpha * (w ? outside(f, w) : 1);
      look[i * 2 + 1] = f.soft;
    }
    this.sprites.flush();
  }

  dispose() {
    this.sprites.dispose();
  }
}

/** Flakes fade away in front of the sleigh game, which has snow of its own. */
const outside = (f, w) => {
  const depth = Math.min(f.x - w.left, w.right - f.x, f.y - w.top, w.bottom - f.y);
  return 1 - Math.max(0, Math.min(1, depth / 26));
};

/** Fine powder kicked up whenever snow is disturbed. */
export class Powder {
  constructor(count, shared) {
    this.sprites = new Sprites(count, shared);
    this.mesh = this.sprites.mesh;
    this.parts = Array.from({ length: count }, () => ({ life: 0 }));
    this.next = 0;
  }
  puff(x, y, n, speed, up = 0.6) {
    for (let k = 0; k < n; k++) {
      const p = this.parts[(this.next = (this.next + 1) % this.parts.length)];
      const a = rand(0, 6.28);
      const s = speed * Math.sqrt(Math.random());
      p.x = x + rand(-4, 4);
      p.y = y + rand(-3, 3);
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s - speed * up;
      p.span = p.life = rand(0.5, 1.4);
      p.size = rand(2, 7);
      p.alpha = rand(0.35, 0.9);
    }
  }
  update(dt, env) {
    const { pos, look } = this.sprites;
    const drag = Math.exp(-dt * 3.2);
    this.parts.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dt;
        p.vx *= drag;
        p.vy = p.vy * drag + 260 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt - env.scrollDy;
        const k = Math.max(0, p.life / p.span);
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.y;
        pos[i * 3 + 2] = p.size * (1.5 - k * 0.5);
        look[i * 2] = p.alpha * k;
        look[i * 2 + 1] = 0.8;
      } else {
        look[i * 2] = 0;
        pos[i * 3 + 1] = -999;
      }
    });
    this.sprites.flush();
  }
  dispose() {
    this.sprites.dispose();
  }
}

const LUMP_VERTEX = /* glsl */ `
  uniform float uRough;
  out vec3 vN;
  out vec2 vSeed;
  ${NOISE}
  ${TO_CLIP}
  vec3 spin(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  float bump(vec3 p) { return vnoise3(p * 2.1) * 0.62 + vnoise3(p * 5.3) * 0.38; }
  // Displace a unit sphere and rebuild its normal from two nearby samples.
  void lump(vec4 ball, vec4 q, float seed, float squash) {
    vec3 p = normalize(position);
    vec3 a = normalize(cross(p, abs(p.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
    vec3 b = cross(p, a);
    float e = 0.12;
    vec3 pa = normalize(p + a * e), pb = normalize(p + b * e);
    vec3 s = vec3(seed);
    vec3 P = p * (1.0 + (bump(p + s) - 0.5) * uRough);
    vec3 A = pa * (1.0 + (bump(pa + s) - 0.5) * uRough);
    vec3 B = pb * (1.0 + (bump(pb + s) - 0.5) * uRough);
    vec3 n = normalize(cross(A - P, B - P));
    vN = spin(q, dot(n, p) < 0.0 ? -n : n);
    P = spin(q, P);
    vSeed = p.xy * 40.0 + p.z * 17.0 + seed * 31.0;
    gl_Position = toClip(ball.xy + vec2(P.x, -P.y * squash) * ball.z, -P.z * ball.z * 0.001);
  }
`;
const LUMP_FRAGMENT = /* glsl */ `
  in vec3 vN;
  in vec2 vSeed;
  uniform float uAlpha;
  out vec4 outColor;
  ${NOISE}
  ${SNOW_LIGHT}
  void main() {
    vec3 n = normalize(vN);
    n.xy += (vec2(vnoise(vSeed * 0.8), vnoise(vSeed * 0.8 + 23.0)) - 0.5) * 0.20;
    outColor = vec4(shadeSnow(normalize(n), vSeed, mix(0.86, 1.0, smoothstep(-0.8, 0.2, n.y))), uAlpha);
  }
`;

/** Chunks of snow: 3D, tumbling, and they add back to whatever they land on. */
export class Clumps {
  constructor(count, shared) {
    this.count = count;
    const geo = new THREE.InstancedBufferGeometry();
    const ico = new THREE.IcosahedronGeometry(1, 2);
    geo.setAttribute('position', ico.attributes.position);
    this.ball = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.quat = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('ball', this.ball);
    geo.setAttribute('quat', this.quat);
    geo.instanceCount = count;
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        uniforms: { ...shared, uRough: { value: 0.75 }, uAlpha: { value: 1 } },
        vertexShader: `in vec4 ball; in vec4 quat; ${LUMP_VERTEX}
          void main() { lump(ball, quat, ball.w, 1.0); }`,
        fragmentShader: LUMP_FRAGMENT,
      })
    );
    this.mesh.frustumCulled = false;
    this.parts = Array.from({ length: count }, () => ({ r: 0, q: new THREE.Quaternion(), axis: new THREE.Vector3() }));
    this.next = 0;
    this.turn = new THREE.Quaternion();
  }

  throwUp(x, y, r, vx, vy) {
    const p = this.parts[(this.next = (this.next + 1) % this.count)];
    p.x = x;
    p.y = y;
    p.r = r;
    p.vx = vx;
    p.vy = vy;
    p.age = 0;
    p.seed = Math.random() * 50;
    p.spin = rand(3, 14);
    p.axis.randomDirection();
    p.q.random();
  }

  burst(x, y, n, speed, size) {
    for (let k = 0; k < n; k++) {
      const a = rand(-Math.PI * 0.95, -Math.PI * 0.05);
      const s = speed * rand(0.25, 1);
      this.throwUp(x + rand(-6, 6), y + rand(-4, 4), size * rand(0.4, 1), Math.cos(a) * s, Math.sin(a) * s);
    }
  }

  update(dt, env) {
    this.parts.forEach((p, i) => {
      if (p.r > 0) {
        const prev = p.y;
        p.age += dt;
        p.vy += 1500 * dt;
        p.vx *= Math.exp(-dt * 0.7);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.q.premultiply(this.turn.setFromAxisAngle(p.axis, p.spin * dt));
        if (p.vy > 0 && p.age > 0.12) {
          for (const L of env.ledges) {
            const c = L.column(p.x);
            if (c < 0 || !L.solid(c)) continue;
            const s = L.snowY(c) + env.scrollDy;
            if (prev <= s + 2 && p.y >= s) {
              L.deposit(p.x, p.r * p.r * 1.4, p.r * 1.6);
              env.powder.puff(p.x, s, 2, 40);
              p.r = 0;
              break;
            }
          }
        }
        p.y -= env.scrollDy;
        if (p.y > env.h + 60) p.r = 0;
      }
      this.ball.setXYZW(i, p.x ?? 0, p.y ?? 0, p.r, p.seed ?? 0);
      this.quat.setXYZW(i, p.q.x, p.q.y, p.q.z, p.q.w);
    });
    this.ball.needsUpdate = true;
    this.quat.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export { LUMP_VERTEX, LUMP_FRAGMENT };
