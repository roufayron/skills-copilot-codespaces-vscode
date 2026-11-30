import * as THREE from 'three';
import { tex } from '../core/assets.js';
import { heightAt, masksAt, WORLD } from './heightfield.js';
import { makeNoise, fbm } from '../core/noise.js';

const MASK_RES = 768;
let HGRID = null, MASKDATA = null;
// fast ground height: bilinear lookup in the terrain vertex grid
export function groundY(x, z) {
  const { size, seg } = WORLD; const n = seg + 1;
  const fx = (x / size + 0.5) * seg, fz = (z / size + 0.5) * seg;
  const i = Math.max(0, Math.min(seg - 1, Math.floor(fx))), j = Math.max(0, Math.min(seg - 1, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - i)), tz = Math.min(1, Math.max(0, fz - j));
  // same split as the PlaneGeometry triangles (diagonal from (i, j+1) to (i+1, j)), so things sit on the drawn ground
  const a = HGRID[j * n + i], d = HGRID[j * n + i + 1], b = HGRID[(j + 1) * n + i], c = HGRID[(j + 1) * n + i + 1];
  if (tx + tz <= 1) return a + (d - a) * tx + (b - a) * tz;
  return c + (b - c) * (1 - tx) + (d - c) * (1 - tz);
}
export function maskAt(x, z) {
  const { size } = WORLD;
  const i = Math.max(0, Math.min(MASK_RES - 1, Math.round((x / size + 0.5) * (MASK_RES - 1))));
  const j = Math.max(0, Math.min(MASK_RES - 1, Math.round((z / size + 0.5) * (MASK_RES - 1))));
  const k = (j * MASK_RES + i) * 4;
  return { road: MASKDATA[k] / 255, city: MASKDATA[k + 1] / 255, bank: MASKDATA[k + 2] / 255 };
}

export function buildTerrain() {
  const { size, seg } = WORLD;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  HGRID = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) { const h = heightAt(pos.getX(i), pos.getZ(i)); pos.setY(i, h); HGRID[i] = h; }
  geo.computeVertexNormals();

  // mask texture: R road, G city ground, B river bank, A macro variation
  const data = new Uint8Array(MASK_RES * MASK_RES * 4);
  const mn = makeNoise(99);
  for (let j = 0; j < MASK_RES; j++) {
    for (let i = 0; i < MASK_RES; i++) {
      const x = (i / (MASK_RES - 1) - 0.5) * size;
      const z = (j / (MASK_RES - 1) - 0.5) * size;
      const m = masksAt(x, z);
      const k = (j * MASK_RES + i) * 4;
      data[k] = m.road * 255; data[k + 1] = m.city * 255; data[k + 2] = m.bank * 255;
      data[k + 3] = (0.5 + 0.5 * fbm(mn, x / 90, z / 90, 4)) * 255;
    }
  }
  MASKDATA = data;
  const mask = new THREE.DataTexture(data, MASK_RES, MASK_RES, THREE.RGBAFormat);
  mask.magFilter = THREE.LinearFilter; mask.minFilter = THREE.LinearMipmapLinearFilter; mask.generateMipmaps = true;
  mask.needsUpdate = true;

  const L = {
    grass: ['meadow1', 4.0], grass2: ['meadow2', 5.0], leafy: ['leafy_grass', 5.0], road: ['stony_dirt_path', 3.2],
    city: ['grass_path_2', 4.0], rock: ['rock_ground', 9.0],
  };
  const uniforms = { uMask: { value: mask }, uWorld: { value: size } };
  for (const [k, [name, tile]] of Object.entries(L)) {
    uniforms['d_' + k] = { value: tex(name + '_diff', { srgb: true }) };
    uniforms['n_' + k] = { value: tex(name + '_nor_gl') };
    uniforms['t_' + k] = { value: 1 / tile };
  }

  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNor;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWPos = (modelMatrix * vec4(transformed,1.0)).xyz; vWNor = normalize(mat3(modelMatrix) * objectNormal);');
    const decl = Object.keys(L).map((k) => `uniform sampler2D d_${k}; uniform sampler2D n_${k}; uniform float t_${k};`).join('\n');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWNor; uniform sampler2D uMask; uniform float uWorld;
${decl}
vec3 tNor; float tRough;
vec3 sampleN(sampler2D t, vec2 uv){ return texture2D(t, uv).xyz*2.0-1.0; }
`)
      .replace('#include <map_fragment>', `
  vec2 wuv = vWPos.xz;
  vec4 m = texture2D(uMask, vWPos.xz / uWorld + 0.5);
  float slope = 1.0 - clamp(vWNor.y, 0.0, 1.0);
  float macro = m.a;
  // layer weights
  float wRock = smoothstep(0.18, 0.34, slope + (macro-0.5)*0.12) ;
  wRock = max(wRock, smoothstep(95.0, 140.0, vWPos.y + macro*30.0) * 0.8);
  float wBank = m.b;
  float wRoad = m.r;
  float wCity = m.g;
  float wG2 = smoothstep(0.35, 0.75, macro);
  // rotate second grass uv to break tiling
  vec2 r2 = mat2(0.8,-0.6,0.6,0.8) * wuv;
  vec3 cG  = texture2D(d_grass, wuv*t_grass).rgb;
  vec3 cG2 = texture2D(d_grass2, r2*t_grass2).rgb;
  vec3 cGl = texture2D(d_grass, wuv*t_grass*0.23).rgb;
  vec3 grass = mix(cG, cG2, wG2);
  grass = mix(grass, grass*cGl*2.6, 0.4);
  vec3 nGrass = mix(sampleN(n_grass, wuv*t_grass), sampleN(n_grass2, r2*t_grass2), wG2);
  // dry leafy patches near roads, the city and on higher ground
  float wLeaf = clamp(smoothstep(0.62, 0.9, macro) * 0.8 + wRoad * 0.5 + smoothstep(30.0, 80.0, vWPos.y) * 0.4, 0.0, 1.0);
  vec3 cLeaf = texture2D(d_leafy, wuv*t_leafy).rgb;
  grass = mix(grass, cLeaf, wLeaf * 0.75);
  nGrass = mix(nGrass, sampleN(n_leafy, wuv*t_leafy), wLeaf * 0.75);
  vec3 cRoad = texture2D(d_road, wuv*t_road).rgb; vec3 nRoad = sampleN(n_road, wuv*t_road);
  vec3 cCity = texture2D(d_city, wuv*t_city).rgb; vec3 nCity = sampleN(n_city, wuv*t_city);
  // rock uses biplanar projection on steep slopes
  vec3 an = abs(vWNor);
  vec2 ruv = an.x > an.z ? vWPos.zy : vWPos.xy;
  vec2 rrv = mix(vWPos.xz, ruv, smoothstep(0.3,0.6,slope));
  vec3 cRock = texture2D(d_rock, rrv*t_rock).rgb; vec3 nRock = sampleN(n_rock, rrv*t_rock);
  vec3 col = grass; vec3 nn = nGrass; tRough = 0.95;
  col = mix(col, cCity, wCity); nn = mix(nn, nCity, wCity);
  col = mix(col, cRoad*vec3(1.02,0.98,0.92), wRoad); nn = mix(nn, nRoad, wRoad);
  col = mix(col, cRoad*vec3(0.62,0.58,0.5), wBank*0.85); nn = mix(nn, nRoad, wBank);
  col = mix(col, cRock*vec3(0.62,0.6,0.58), wRock); nn = mix(nn, nRock, wRock); tRough = mix(tRough, 0.88, wRock);
  col *= 0.86 + macro*0.28;
  diffuseColor.rgb = col;
  tNor = nn;
`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tRough;')
      .replace('#include <normal_fragment_maps>', `
  {
    vec3 wn = normalize(vWNor);
    vec3 tx = normalize(vec3(1.0,0.0,0.0) - wn * wn.x);
    vec3 tz = normalize(cross(tx, wn));
    vec3 pw = normalize(wn + (tx * tNor.x - tz * tNor.y) * 0.9);
    normal = normalize((viewMatrix * vec4(pw, 0.0)).xyz);
  }
`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
