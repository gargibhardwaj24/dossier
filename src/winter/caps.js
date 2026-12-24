import * as THREE from 'three';
import { NOISE, SNOW_LIGHT, TO_CLIP } from './glsl';

// Draws a Ledge as a pillow of snow. The heightfield is uploaded as a tiny
// texture and expanded on the GPU: each column becomes a strip whose surface
// normal rolls from straight up at the crest, to facing you, to tucked under
// at the lip, so it is lit as a rounded 3D volume. The last row is the contact
// shadow the lip casts on whatever it rests on.

const vertexShader = /* glsl */ `
  precision highp float;
  uniform sampler2D uField;
  uniform vec4 uMap;          // x of column 0, y of element top, column step, unused
  uniform float uShadow;
  ${TO_CLIP}
  out float vT;
  out float vShade;
  out float vH;
  out float vSlope;
  out float vEdge;
  out vec2 vPx;
  out vec2 vLocal;
  void main() {
    int col = gl_InstanceID + int(position.x);
    vec4 f = texelFetch(uField, ivec2(col, 0), 0);
    float linked = texelFetch(uField, ivec2(gl_InstanceID, 1), 0).x;
    if (linked < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec4 g = texelFetch(uField, ivec2(col, 1), 0);
    float crest = f.x - f.y;
    float lip = f.x + f.z;
    vT = position.y;
    vShade = position.z;         // 0 on the snow, 1 on the shadow strip
    float y = vShade < 0.5 ? mix(crest, lip, vT) : lip + vT * uShadow * (0.4 + f.z * 0.16);
    vH = f.y + f.z;
    vSlope = f.w;
    vEdge = g.y;
    float x = (float(col) + 0.5) * uMap.z;
    vPx = vec2(uMap.x + x, uMap.y + y);
    vLocal = vec2(x, y);
    gl_Position = toClip(vPx, 0.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  uniform float uAlpha;
  uniform vec4 uHole;         // a rect that sits in front of the snow
  in float vT;
  in float vShade;
  in float vH;
  in float vSlope;
  in float vEdge;
  in vec2 vPx;
  in vec2 vLocal;
  out vec4 outColor;
  ${NOISE}
  ${SNOW_LIGHT}
  void main() {
    if (vPx.x > uHole.x && vPx.y > uHole.y && vPx.x < uHole.z && vPx.y < uHole.w) discard;
    float body = smoothstep(0.25, 1.4, vH);
    float t = clamp(vT, 0.0, 1.0);
    if (vShade > 0.5) {
      float s = 1.0 - t;
      outColor = vec4(0.05, 0.03, 0.10, 0.42 * s * s * body * vEdge * vEdge * uAlpha);
      return;
    }
    // surface angle: crest (up) -> face -> tucked under
    float cy = 1.0 - t * 1.42;
    float sy = sqrt(max(0.0, 1.0 - cy * cy));
    vec3 n = vec3(vSlope * (0.35 + 0.65 * max(cy, 0.0)), max(cy, -0.42), sy);
    float detail = clamp(vH / 14.0, 0.0, 1.0);
    // soft dimples, then a whisper of powder grain
    vec2 q = vLocal;
    float calm = min(1.0, 26.0 / vH);
    n.xy += (vec2(vnoise(q * 0.11), vnoise(q * 0.11 + 41.0)) - 0.5) * 0.36 * detail * calm;
    n.xy += (vec2(vnoise(q * 0.55), vnoise(q * 0.55 + 17.0)) - 0.5) * 0.18 * detail * calm;
    n = normalize(n);
    float ao = mix(1.0, 0.84, smoothstep(0.62, 1.0, t) * detail);
    vec3 c = shadeSnow(n, vLocal, ao);
    // one-pixel feather on crest and lip
    float aa = smoothstep(0.0, 1.1, t * vH) * smoothstep(0.0, 1.1, (1.0 - t) * vH + 0.3);
    outColor = vec4(c, aa * body * uAlpha);
  }
`;

// x = column side, y = 0..1 down the strip, z = snow (0) or its shadow (1)
const STRIP = new Float32Array([
  0, 0, 0, 1, 0, 0, 0, 0.5, 0, 1, 0.5, 0, 0, 1, 0, 1, 1, 0,
  0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1,
]);
const INDEX = [6, 7, 8, 7, 9, 8, 0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4];

export default class SnowCap {
  constructor(ledge, shared) {
    this.ledge = ledge;
    this.data = new Float32Array(ledge.n * 2 * 4);
    this.texture = new THREE.DataTexture(this.data, ledge.n, 2, THREE.RGBAFormat, THREE.FloatType);
    this.lumps = new Float32Array(ledge.n);
    this.lumpStep = 0;

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(STRIP, 3));
    geo.setIndex(INDEX);
    geo.instanceCount = Math.max(0, ledge.n - 1);
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        ...shared,
        uField: { value: this.texture },
        uMap: { value: new THREE.Vector4() },
        uAlpha: { value: 0 },
        uShadow: { value: 1 },
      },
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Uneven, drooping lower lip. */
  makeLumps(step) {
    if (Math.abs(step - this.lumpStep) < 0.01) return;
    this.lumpStep = step;
    const { seed, depth } = this.ledge;
    const f = 3.4 / Math.max(6, Math.min(depth, 26));
    for (let i = 0; i < this.lumps.length; i++) {
      const x = i * step;
      const v = Math.sin(x * f * 0.55 + seed) * 0.5 + Math.sin(x * f * 0.23 + seed * 3) * 0.5;
      this.lumps[i] = 0.5 + 0.75 * Math.max(0, 0.5 + 0.5 * v) ** 1.4;
    }
  }

  sync() {
    const L = this.ledge;
    this.mesh.visible = L.visible && L.alpha > 0.01;
    if (!this.mesh.visible) return;
    const { n, view, edge, link, base, sy } = L;
    const d = this.data;
    const step = L.dx * L.sx;
    this.makeLumps(step);
    const maxDroop = Math.min(16, L.depth * 0.62);
    for (let i = 0, p = 0, q = n * 4; i < n; i++, p += 4, q += 4) {
      const solid = base[i] !== Infinity;
      const v = solid ? view[i] : 0;
      d[p] = solid ? base[i] * sy : 0;
      d[p + 1] = v;
      d[p + 2] = Math.min(v * 0.6, maxDroop) * this.lumps[i];
      const l = i > 0 && link[i - 1] ? i - 1 : i;
      const r = link[i] ? i + 1 : i;
      const rise = r > l ? (view[r] - base[r] * sy - (view[l] - base[l] * sy)) / ((r - l) * step) : 0;
      d[p + 3] = Math.max(-2.5, Math.min(2.5, -rise));
      d[q] = link[i];
      d[q + 1] = edge[i];
    }
    this.texture.needsUpdate = true;
    const u = this.material.uniforms;
    u.uMap.value.set(L.left + L.x0 * L.sx, L.top, step, 0);
    u.uAlpha.value = L.alpha;
    u.uShadow.value = Math.min(9, 2.5 + L.depth * 0.32);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}
