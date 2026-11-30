// Character materials: procedural skin (brows, stubble, wrinkles, pores, blush, paint), eyes, cloth.
// Everything is driven by uniforms so one shader serves every face in Ranvik.
import * as THREE from 'three';
import { tex } from '../core/assets.js';
import { HAIRLINE_GLSL } from './hair.js';

// Landmarks on the MakeHuman base mesh (metres, base coordinates; the face looks down +Z).
const EYE = new THREE.Vector3(0.0308, 0.7284, 0.1245);
const MOUTH = new THREE.Vector3(0, 0.666, 0.145);

export const NOISE_GLSL = /* glsl */`
float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm3(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
`;

function srgb(hex) { return new THREE.Color(hex); }

// Shared mask texture (UV): R lips, G eyelids, B nails, A ears.
let MASKS = null;
function masks() {
  if (!MASKS) { MASKS = new THREE.TextureLoader().load('./assets/char/masks.png'); MASKS.flipY = true; }
  return MASKS;
}

// Subsurface scattering approximation: per-channel wrapped diffuse (red light travels further in skin).
const SSS_CHUNK = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
  `#ifdef SKIN_SSS
    float ndlS = dot( geometryNormal, directLight.direction );
    vec3 wrapS = vec3( 0.55, 0.26, 0.16 );
    vec3 sssS = clamp( ( vec3( ndlS ) + wrapS ) / ( 1.0 + wrapS ), 0.0, 1.0 );
    sssS = mix( sssS * sssS, sssS, 0.35 );
    reflectedLight.directDiffuse += sssS * directLight.color * diffuseBRDF * ( 1.0 - F );
  #else
    reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );
  #endif`);

export function skinMaterial(look, skinTex = null, toneK = null) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: skinTex, roughness: 0.5, metalness: 0, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.5, 0.2, 0.14), specularIntensity: 0.5 });
  const u = {
    uToneK: { value: toneK || new THREE.Color(1, 1, 1) },
    uVulva: { value: look.vulva || 0 },
    uUseTex: { value: skinTex ? 1 : 0 },
    uMasks: { value: masks() },
    uTone: { value: srgb(look.skin || '#d7a98a') },
    uLip: { value: look.lips ? srgb(look.lips) : srgb(look.skin || '#d7a98a').multiply(new THREE.Color(0.78, 0.55, 0.52)) },
    uHair: { value: srgb(look.hair || '#3b2a1e') },
    uBrow: { value: new THREE.Vector4(look.browThick ?? 0.5, look.browArch ?? 0.5, look.browAngle ?? 0.5, look.browDensity ?? 0.75) },
    uStubble: { value: Math.max(look.stubble ?? 0, look.beard && look.beard !== 'none' ? 0.85 : 0) },
    uAge: { value: look.wrinkles ?? 0 },
    uFlush: { value: look.flush ?? 0.4 },
    uDirt: { value: look.dirt ?? 0 },
    uPaint: { value: new THREE.Vector4(...(look.paint ? srgb(look.paint.color).toArray() : [0, 0, 0]), look.paint ? look.paint.amount ?? 1 : 0) },
    uPaintType: { value: look.paint ? look.paint.type : 0 },
    uScar: { value: new THREE.Vector4(look.scar ? look.scar.x : 0, look.scar ? look.scar.y : 0, look.scar ? look.scar.angle : 0, look.scar ? 1 : 0) },
    uSeed: { value: (look.seed || 1) % 97 },
    uScalp: { value: new THREE.Vector3(look.hairStyle === 'bald' ? (look.scalpStubble ?? 0) : 0.9, look.recede ?? 0, look.sideburn ?? 0.5) },
    uEye: { value: EYE }, uMouth: { value: MOUTH },
  };
  m.userData.u = u;
  m.defines = { USE_UV: '', SKIN_SSS: '' }; if (typeof location !== 'undefined' && location.search.includes('dbgstub')) m.defines.DBG_STUB = '';
  m.customProgramCacheKey = () => 'ranvik-skin' + (skinTex ? 't' : '');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 rest; varying vec3 vRest;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvRest = rest;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', SSS_CHUNK)
      .replace('#include <common>', `#include <common>
uniform sampler2D uMasks; uniform vec3 uTone, uLip, uHair, uEye, uMouth; uniform vec4 uBrow, uPaint, uScar;
uniform float uStubble, uAge, uFlush, uDirt, uSeed, uUseTex, uVulva; uniform int uPaintType; uniform vec3 uScalp, uToneK;
${HAIRLINE_GLSL}
varying vec3 vRest;
${NOISE_GLSL}
float sstep(float a, float b, float x){ return smoothstep(a, b, x); }
// eyebrow coverage for one side; d = position relative to that eye (x mirrored outward)
float browMask(vec3 d, float aa){
  float u = (d.x + 0.006) / 0.034;                      // -0.2 inner .. 1 outer
  float arch = 0.002 + 0.004 * uBrow.y;
  float yc = 0.0125 + arch * (1.0 - pow(abs(u - 0.5) * 1.7, 2.0)) - (uBrow.z - 0.5) * 0.008 * u;
  float th = (0.0022 + 0.003 * uBrow.x) * mix(1.1, 0.4, sstep(0.25, 1.05, u));
  th *= 0.8 + 0.4 * vnoise(vec3(d.x * 900.0, d.y * 900.0, uSeed + 3.0));
  float band = sstep(-0.22, -0.02, u) * (1.0 - sstep(0.9, 1.1, u));
  float cov = band * (1.0 - sstep(th * 0.35, th, abs(d.y - yc)));
  if (cov <= 0.0) return 0.0;
  // hair strokes: inner hairs point up, outer ones sweep outwards
  float ang = mix(1.1, 0.12, sstep(-0.1, 0.5, u));
  vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * d.xy;
  float strands = 0.6 * vnoise(vec3(q.x * 5200.0, q.y * 520.0, uSeed)) + 0.4 * vnoise(vec3(q.x * 9000.0, q.y * 900.0, uSeed + 5.0));
  float s = sstep(0.55 - 0.3 * uBrow.w, 0.75, strands);
  float detail = clamp(1.0 - aa * 900.0, 0.0, 1.0);    // fade the strands when they are smaller than a pixel
  return cov * mix(0.55 * uBrow.w + 0.15, s, detail);
}
// Where a man's facial hair grows, with soft borders and a density map (chin and lip densest,
// cheeks and neck thinner). Base-mesh coordinates relative to the mouth.
float beardZone(vec3 p){
  vec3 d = p - uMouth; float ax = abs(d.x);
  float ty = 0.019 + 0.36 * max(0.0, ax - 0.024) + 0.03 * sstep(0.06, 0.07, ax) * (1.0 - sstep(0.06, 0.08, p.z));
  float top = 1.0 - sstep(ty - 0.008, ty + 0.008, d.y);
  float noseGap = 1.0 - (1.0 - sstep(0.004, 0.012, abs(d.x))) * sstep(0.016, 0.024, d.y) * 0.6;
  float side = 1.0 - sstep(0.064, 0.076, ax);
  float back = sstep(-0.125, -0.09, d.z);
  float bottom = sstep(-0.125, -0.075, d.y);
  float dens = mix(0.8, 1.0, 1.0 - sstep(0.02, 0.05, ax) * sstep(-0.015, 0.01, d.y));
  dens *= mix(0.75, 1.0, sstep(-0.1, -0.06, d.y));
  return top * side * back * bottom * noseGap * dens;
}
float wrinkleH(vec3 p){
  vec3 e = p - vec3(0.0, uEye.y, uEye.z); float ax = abs(e.x);
  float h = 0.0;
  // forehead lines
  float fh = sstep(0.03, 0.045, e.y) * (1.0 - sstep(0.075, 0.09, e.y)) * (1.0 - sstep(0.04, 0.06, ax));
  h += fh * sin(e.y * 900.0 + vnoise(p * 80.0) * 3.0) * 0.35 * sstep(0.35, 0.65, vnoise(vec3(p.x * 55.0, p.y * 140.0, 1.0)));
  // crow's feet: short lines fanning out of the outer eye corner
  vec2 c = vec2(ax - 0.05, e.y);
  float cf = (1.0 - sstep(0.006, 0.016, length(c))) * sstep(0.046, 0.052, ax);
  h += cf * (vnoise(vec3(c.y * 1800.0 - c.x * 600.0, c.x * 120.0, 2.0)) - 0.5) * 1.2;
  // nasolabial folds
  vec3 m = p - uMouth; float nl = abs(ax - (0.024 + (m.y - 0.0) * -0.35)) ;
  h -= (1.0 - sstep(0.0, 0.004, nl)) * sstep(-0.012, 0.0, m.y) * (1.0 - sstep(0.035, 0.045, m.y)) * 1.2;
  // under-eye bags
  float ub = (1.0 - sstep(0.004, 0.009, abs(e.y + 0.013 + 0.003 * (ax - 0.03) * 30.0))) * sstep(0.015, 0.02, ax) * (1.0 - sstep(0.045, 0.05, ax));
  h -= ub * 0.6;
  return h;
}
`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  vec4 mk = texture2D(uMasks, vUv);
  vec3 p = vRest;
  float aa = length(fwidth(p));
  float mott = fbm3(p * 38.0 + uSeed) - 0.5;
  vec3 tone = uUseTex > 0.5 ? diffuseColor.rgb * uToneK : uTone * (1.0 + mott * 0.1);
  float photo = uUseTex;
  // warm, thin-skinned areas: ears, nose tip, cheeks, knuckles
  vec3 fm = p - uMouth;
  float cheek = (1.0 - sstep(0.012, 0.03, length(vec2(abs(fm.x) - 0.042, fm.y - 0.035)))) * sstep(0.0, 0.04, fm.z + 0.04);
  float nose = 1.0 - sstep(0.004, 0.016, length(vec2(fm.x, fm.y - 0.042)));
  vec3 flush = vec3(0.92, 0.55, 0.5);
  float fl = photo > 0.5 ? 0.35 : 1.0;
  tone = mix(tone, tone * flush, clamp((mk.a * 0.55 + cheek * uFlush * 0.6 + nose * 0.35 * uFlush) * fl, 0.0, 0.8));
  tone *= 1.0 - mk.g * 0.12 * fl;                                    // eye sockets
  tone = mix(tone, tone * 0.9 + vec3(0.05, 0.03, 0.03), mk.b * fl);  // nails
  // lips
  float lip = sstep(0.2, 0.75, mk.r);
  tone = mix(tone, uLip * (0.92 + 0.12 * vnoise(vec3(p.x * 2400.0, p.y * 300.0, 1.0))), lip * (photo > 0.5 ? 0.1 : 0.8));
  // stubble
  // shaved stubble darkens the skin like a shadow; the photo skin stays visible through it
  float bz = beardZone(p) * (1.0 - sstep(0.05, 0.4, mk.r));
  float dots = sstep(0.42, 0.72, vnoise(p * 3400.0 + uSeed)) * 0.7 + sstep(0.4, 0.8, vnoise(p * 1300.0 + uSeed * 2.0)) * 0.3;
  float close = clamp(1.0 - aa * 450.0, 0.0, 1.0);
  float stub = clamp(bz * uStubble * 1.15, 0.0, 1.0);
  float shade = stub * (0.6 + 0.4 * mix(0.5, dots, close));
  // a shaved beard reads as a blue-grey shadow (hair stumps under translucent skin)
  float tl = dot(tone, vec3(0.2126, 0.7152, 0.0722));
  vec3 sbCol = mix(vec3(tl) * vec3(0.62, 0.66, 0.78) * 0.42, uHair * 0.6, 0.3);
  tone = mix(tone, sbCol, clamp(shade, 0.0, 1.0) * 0.82);
  // scalp under the hair
  float sc = scalpMask(p, uScalp.y, uScalp.z) * uScalp.x;
  float sf = sstep(0.4, 0.75, vnoise(p * 1800.0 + uSeed));
  tone = mix(tone, uHair * (0.5 + 0.2 * sf), clamp(sc * (0.88 + 0.12 * sf), 0.0, 0.97));
  // brows
  vec3 de = p - vec3(sign(p.x) * uEye.x, uEye.y, uEye.z); de.x *= sign(p.x);
  float brow = (uBrow.x >= 0.0 && p.y > uEye.y && p.z > 0.08) ? browMask(de, aa) : 0.0;
  tone = mix(tone, uHair * 0.8, clamp(brow, 0.0, 1.0));
  // war paint
  if (uPaint.w > 0.0) {
    vec3 e2 = p - vec3(0.0, uEye.y, uEye.z); float pa = 0.0;
    if (uPaintType == 1) pa = (1.0 - sstep(0.008, 0.011, abs(e2.y + 0.002))) * (1.0 - sstep(0.06, 0.068, abs(e2.x))) * sstep(0.06, 0.09, p.z);
    else if (uPaintType == 2) pa = (1.0 - sstep(0.003, 0.005, abs(abs(e2.x) - 0.04 - e2.y * 0.25))) * sstep(-0.06, -0.01, e2.y) * (1.0 - sstep(0.005, 0.02, e2.y));
    else if (uPaintType == 3) pa = (1.0 - sstep(0.004, 0.006, abs(e2.x))) * sstep(-0.11, -0.08, e2.y) * (1.0 - sstep(0.08, 0.1, e2.y));
    else pa = (1.0 - sstep(0.012, 0.016, length(vec2(abs(e2.x) - 0.031, e2.y)))) * sstep(0.08, 0.1, p.z);
    pa *= 0.75 + 0.25 * vnoise(p * 400.0);
    tone = mix(tone, uPaint.rgb, clamp(pa * uPaint.w, 0.0, 0.92));
  }
  // grime
  float grime = uDirt * sstep(0.45, 0.75, fbm3(p * 22.0 + 3.0 + uSeed));
  tone *= 1.0 - grime * 0.35;
  diffuseColor.rgb = tone;
  #ifdef DBG_STUB
  diffuseColor.rgb = tone;
  #endif
`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + sc * 0.3 - lip * 0.22 - mk.b * 0.25 + stub * 0.12 + brow * 0.3 + grime * 0.2 + mott * 0.15, 0.25, 1.0);
  float hgt = (vnoise(p * 1500.0) - 0.5) * 0.00012 * clamp(1.0 - aa * 400.0, 0.0, 1.0);
  hgt += wrinkleH(p) * uAge * 0.00045 * (uUseTex > 0.5 ? 0.25 : 1.0);
  if (uVulva > 0.0) {
    float vw = sstep(-0.045, -0.03, p.y) * (1.0 - sstep(0.004, 0.016, p.y)) * sstep(0.03, 0.06, p.z);
    float ax = abs(p.x);
    float crease = exp(-ax * ax / (2.0 * 0.0013 * 0.0013));
    float lab = exp(-(ax - 0.0055) * (ax - 0.0055) / (2.0 * 0.0035 * 0.0035));
    hgt += (lab * 0.0007 - crease * 0.0011) * vw * uVulva;
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.6, 0.6), crease * vw * uVulva);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.95, 0.86, 0.85), lab * vw * uVulva);
  }
  if (uScar.w > 0.0) { vec2 sp = vec2(p.x - uScar.x, p.y - uScar.y); vec2 sd = vec2(cos(uScar.z), sin(uScar.z)); float along = dot(sp, sd), across = dot(sp, vec2(-sd.y, sd.x));
    float sc = (1.0 - sstep(0.0008, 0.0022, abs(across))) * (1.0 - sstep(0.018, 0.028, abs(along))) * sstep(0.08, 0.1, p.z);
    hgt += sc * 0.0004; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 0.8, 0.78), sc); }
`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
    float hx = dFdx(hgt), hy = dFdy(hgt);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
    float det = dot(dpx, r1) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 grad = sign(det) * (hx * r1 + hy * r2);
    normal = normalize(abs(det) * normal - grad);
  }
`);
  };
  return m;
}

// Eyes: brown MakeHuman eye texture, iris recoloured in the shader.
export function eyeMaterial(look, map = null) {
  const m = new THREE.MeshStandardMaterial({ map: map || tex('../char/eye', { srgb: true, repeat: false }), roughness: 0.25 });
  const u = { uIris: { value: srgb(look.eyes || '#5a3a22') }, uRed: { value: look.eyeRed ?? 0 }, uRecolor: { value: map ? 0 : 1 } };
  m.customProgramCacheKey = () => 'ranvik-eye';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEyeP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEyeP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uIris; uniform float uRed, uRecolor; varying vec3 vEyeP;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 c = diffuseColor.rgb; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
    float sat = (mx - mn) / max(mx, 1e-3); float iris = smoothstep(0.25, 0.45, sat) * smoothstep(0.02, 0.06, mx);
    float l = dot(c, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(c, uIris * (0.35 + l * 3.2), iris * uRecolor);
    float sclera = (1.0 - iris) * smoothstep(0.35, 0.6, l);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.0, 0.82, 0.8), sclera * uRed);
    // the upper lid shades the eyeball; irises slightly calmer than the texture
    float lid = smoothstep(-0.002, 0.009, vEyeP.y);
    diffuseColor.rgb *= (1.0 - 0.5 * lid) * mix(1.0, 0.6, smoothstep(0.15, 0.35, sat) * (1.0 - uRecolor)) * 0.9; }
`);
  };
  m.userData.u = u;
  return m;
}

export function corneaMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.04, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
}
