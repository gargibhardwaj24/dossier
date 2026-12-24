// Shared by the snow caps, snowballs and clumps so they all look like the same
// snow under the same light. Positions are viewport px with y pointing down;
// normals are y-up.
export const NOISE = /* glsl */ `
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x),
               mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
  }
  float vnoise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x),
          mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x),
          mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
`;

export const SNOW_LIGHT = /* glsl */ `
  uniform vec3 uLight;
  uniform float uTime;
  vec3 shadeSnow(vec3 n, vec2 grainPos, float ao) {
    float wrap = clamp(dot(n, uLight) * 0.6 + 0.4, 0.0, 1.0);
    vec3 shade = vec3(0.50, 0.58, 0.76);
    vec3 lit = vec3(1.0, 0.993, 0.98);
    vec3 c = mix(shade, lit, smoothstep(0.08, 0.92, wrap));
    c += vec3(0.30, 0.13, 0.07) * max(0.0, -n.y) * 0.7;          // warm bounce from the page
    c += vec3(0.08, 0.11, 0.17) * pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
    c *= ao;
    float g = hash12(floor(grainPos * 0.7));                      // glints
    c += step(0.99, g) * pow(max(0.0, sin(uTime * 1.3 + g * 4000.0)), 12.0) * 0.5 * wrap;
    return c;
  }
`;

// px (y down) -> clip space, no camera involved
export const TO_CLIP = /* glsl */ `
  uniform vec2 uRes;
  vec4 toClip(vec2 px, float depth) {
    return vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, depth, 1.0);
  }
`;
