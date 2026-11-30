import * as THREE from 'three';
import { gltf } from '../core/assets.js';
import { groundY, maskAt } from './terrain.js';
import { heightAt, masksAt, WATER_Y } from './heightfield.js';
import { insideCity, ROADS, RIVER, STABLES, SUBURB } from './layout.js';
import { makeNoise, makeRng, fbm, polyDist } from '../core/noise.js';
import { COLLIDERS, addCollider } from './builder.js';
import { treeMaterials, coniferVariant, broadleafVariant, bushVariant } from './trees.js';

export const WIND = { value: 0 };

// patch a material so instanced foliage sways in the wind
export function windify(m, strength = 0.12, foliage = true) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev && prev(sh, r);
    sh.uniforms.uTime = WIND;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz;
  #else
    vec3 ip = vec3(0.0);
  #endif
  float hgt = max(position.y, 0.0);
  float ph = uTime * 1.6 + ip.x * 0.13 + ip.z * 0.11;
  float sway = (sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.25) * ${strength.toFixed(3)} * hgt * hgt * ${foliage ? '0.06' : '0.02'};
  transformed.x += sway; transformed.z += sway * 0.6;`);
    if (foliage) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal); // cards keep their crown normals on both faces');
  };
  m.customProgramCacheKey = () => 'wind' + strength;
}

async function species(name, lod1Name = null) {
  const load = async (n) => {
    const g = await gltf(n);
    const parts = [];
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m.transparent || m.alphaMode === 'BLEND' || /twig|leaves|leaf|branch/i.test(m.name)) {
        m.transparent = false; m.alphaTest = 0.45; m.side = THREE.DoubleSide; m.depthWrite = true;
        windify(m, 0.12, true);
      }
      parts.push({ geo: o.geometry, mat: m, mtx: o.matrixWorld.clone() });
    });
    const box = new THREE.Box3().setFromObject(g.scene);
    return { parts, box };
  };
  return { lod0: await load(name), lod1: lod1Name ? await load(lod1Name) : null };
}

class InstancedLOD {
  constructor(scene, sp, transforms, nearDist = 150) {
    this.sp = sp; this.T = transforms; this.near = nearDist;
    const mk = (lod) => lod.parts.map((p) => {
      const im = new THREE.InstancedMesh(p.geo, p.mat, transforms.length);
      im.castShadow = true; im.receiveShadow = true; im.count = 0; im.frustumCulled = false; im.userData.kind = 'rock';
      scene.add(im); return { im, mtx: p.mtx };
    });
    this.l0 = mk(sp.lod0);
    this.l1 = sp.lod1 ? mk(sp.lod1) : null;
    if (this.l1) this.l1.forEach((x) => (x.im.castShadow = false));
    this.tmp = new THREE.Matrix4();
    this.last = new THREE.Vector3(1e9, 0, 0);
  }
  update(cam) {
    if (cam.distanceToSquared(this.last) < 36) return;
    this.last.copy(cam);
    let n0 = 0, n1 = 0;
    for (const t of this.T) {
      const d2 = (t.x - cam.x) ** 2 + (t.z - cam.z) ** 2;
      const near = !this.l1 || d2 < this.near * this.near;
      const set = near ? this.l0 : this.l1;
      const idx = near ? n0++ : n1++;
      for (const x of set) { this.tmp.multiplyMatrices(t.m, x.mtx); x.im.setMatrixAt(idx, this.tmp); }
    }
    for (const x of this.l0) { x.im.count = n0; x.im.instanceMatrix.needsUpdate = true; }
    if (this.l1) for (const x of this.l1) { x.im.count = n1; x.im.instanceMatrix.needsUpdate = true; }
  }
}

function okGround(x, z, { city = 22, road = 5, river = 8 } = {}) {
  if (Math.abs(x) > 880 || Math.abs(z) > 880) return false;
  if (insideCity(x, z, -city)) return false;
  if (Math.hypot(x - STABLES.x, z - STABLES.z) < 27) return false;
  { const [x0, z0, x1, z1] = SUBURB.box; if (x > x0 && x < x1 && z > z0 && z < z1) return false; }
  for (const r of ROADS) if (polyDist(x, z, r.pts).d < r.w / 2 + road) return false;
  if (polyDist(x, z, RIVER.pts).d < RIVER.w / 2 + river) return false;
  return true;
}

function plantVariants(scene, variants, mats, list, shadow = true, kind = 'tree') {
  // list: [{v: variantIndex, m: Matrix4}]
  const byV = variants.map(() => []);
  for (const it of list) byV[it.v].push(it.m);
  variants.forEach((vr, i) => {
    const ms = byV[i]; if (!ms.length) return;
    for (const [geo, mat] of [[vr.trunk, mats.trunk], [vr.leaves, mats.leaves]]) {
      if (!geo) continue;
      const im = new THREE.InstancedMesh(geo, mat, ms.length);
      ms.forEach((m, k) => im.setMatrixAt(k, m));
      im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); im.userData.kind = kind;
      scene.add(im);
    }
  });
}

export async function buildNature(scene) {
  const rng = makeRng(77), fn = makeNoise(5);
  const lods = [];
  const m4 = (x, y, z, s, ry) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));
  const TM = treeMaterials(windify);

  // conifers: forests on the northern and eastern slopes
  const firV = [0, 1, 2, 3].map((i) => coniferVariant(100 + i));
  const firs = [];
  for (let k = 0; k < 30000 && firs.length < 2200; k++) {
    const x = (rng() * 2 - 1) * 880, z = (rng() * 2 - 1) * 880;
    const forest = fbm(fn, x / 260, z / 260, 3) + 0.4 * Math.max(0, (x + 0.4 * -z) / 700);
    if (forest < 0.02) continue;
    if (!okGround(x, z, { city: 70 })) continue;
    const y = heightAt(x, z); if (y > 170) continue;
    firs.push({ v: Math.floor(rng() * 4), m: m4(x, y - 0.3, z, 0.8 + rng() * 0.6, rng() * 6.28) });
    addCollider(x, z, 0.45, 0.45, 0, 'tree');
  }
  plantVariants(scene, firV, { trunk: TM.firBark, leaves: TM.needles }, firs);

  // broadleaf trees: meadows, river banks, a few inside the walls
  const oakV = [0, 1, 2, 3, 4].map((i) => broadleafVariant(200 + i));
  const oaks = [], autumn = [];
  for (let k = 0; k < 16000 && oaks.length < 900; k++) {
    const x = (rng() * 2 - 1) * 760, z = (rng() * 2 - 1) * 760;
    const nearRiver = polyDist(x, z, RIVER.pts).d < 110;
    if (!nearRiver && fbm(fn, x / 140 + 9, z / 140, 2) < 0.02) continue;
    if (!okGround(x, z, { city: 30 })) continue;
    const y = heightAt(x, z); if (y > 110) continue;
    const it = { v: Math.floor(rng() * 5), m: m4(x, y - 0.2, z, 0.9 + rng() * 0.5, rng() * 6.28) };
    (rng() < 0.12 ? autumn : oaks).push(it);
    addCollider(x, z, 0.4, 0.4, 0, 'tree');
  }
  for (const [x, z] of [[-30, 40], [40, -36], [-88, -30], [92, 40], [-20, -120], [30, 108], [-48, 36], [52, 36]]) {
    oaks.push({ v: Math.floor(rng() * 5), m: m4(x, 0, z, 0.8, rng() * 6.28) }); addCollider(x, z, 0.4, 0.4, 0, 'tree');
  }
  plantVariants(scene, oakV, { trunk: TM.bark, leaves: TM.leaf }, oaks);
  plantVariants(scene, oakV, { trunk: TM.bark, leaves: TM.leafAutumn }, autumn);

  // bushes
  const bushV = [0, 1, 2].map((i) => bushVariant(300 + i));
  const bushes = [];
  for (let k = 0; k < 9000 && bushes.length < 700; k++) {
    const x = (rng() * 2 - 1) * 640, z = (rng() * 2 - 1) * 640;
    if (!okGround(x, z, { city: 14, road: 2 })) continue;
    if (fbm(fn, x / 90 + 3, z / 90, 2) < -0.05) continue;
    bushes.push({ v: Math.floor(rng() * 3), m: m4(x, heightAt(x, z) - 0.2, z, 0.7 + rng() * 0.7, rng() * 6.28) });
  }
  plantVariants(scene, bushV, { trunk: null, leaves: TM.leaf }, bushes, false, 'bush');

  // rocks
  for (const [name, count, sc] of [['rock_moss_set_01', 120, 1.6]]) {
    const sp = await species(name);
    const T = [];
    for (let k = 0; k < count * 12 && T.length < count; k++) {
      const x = (rng() * 2 - 1) * 700, z = (rng() * 2 - 1) * 700;
      if (!okGround(x, z, { city: 16, road: 2 })) continue;
      const y = heightAt(x, z);
      T.push({ x, z, m: m4(x, y - 0.2, z, sc * (0.7 + rng() * 0.9), rng() * 6.28) });
      addCollider(x, z, 1.0 * sc, 1.0 * sc, 0, 'rock');
    }
    lods.push(new InstancedLOD(scene, sp, T, 1e9));
  }

  const grass = makeGrass(scene);
  return { update(camPos, t) { WIND.value = t; for (const l of lods) l.update(camPos); grass.update(camPos); } };
}

// --- dense grass cards around the camera (procedural blade texture) ---------
function grassTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(88,112,52)'; g.fillRect(0, 0, 256, 256);
  const im = g.getImageData(0, 0, 256, 256); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 0; g.putImageData(im, 0, 0);
  const r = makeRng(3);
  for (let i = 0; i < 170; i++) {
    const x = 6 + r() * 244, h = 70 + r() * 175, w = 1.2 + r() * 2.2, bend = (r() - 0.5) * 60;
    const grd = g.createLinearGradient(0, 256, 0, 256 - h);
    const hue = 78 + r() * 22, s = 38 + r() * 18, l = 30 + r() * 12;
    grd.addColorStop(0, `hsl(${hue},${s}%,${l * 0.75}%)`); grd.addColorStop(0.6, `hsl(${hue},${s}%,${l}%)`); grd.addColorStop(1, `hsl(${hue - 8},${s + 6}%,${l + 16}%)`);
    g.fillStyle = grd; g.beginPath(); g.moveTo(x - w, 256); g.quadraticCurveTo(x + bend * 0.35, 256 - h * 0.6, x + bend, 256 - h); g.quadraticCurveTo(x + bend * 0.35 + w * 0.2, 256 - h * 0.6, x + w, 256); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function makeGrass(scene) {
  const geo = new THREE.BufferGeometry();
  const pos = [], uv = [], nor = [], idx = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI; const c = Math.cos(a) * 0.45, s = Math.sin(a) * 0.45; const b = pos.length / 3;
    pos.push(-c, 0, -s, c, 0, s, c, 0.55, s, -c, 0.55, -s); uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let i = 0; i < 4; i++) nor.push(0, 1, 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map: grassTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95, color: 0xa4b47e });
  windify(mat, 0.9, true);
  const N = 14000;
  const im = new THREE.InstancedMesh(geo, mat, N); im.frustumCulled = false; im.receiveShadow = true; im.userData.kind = 'grass';
  scene.add(im);
  const last = new THREE.Vector3(1e9, 0, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const R = 70, cell = 1.15;
  return {
    update(cam) {
      if (cam.distanceToSquared(last) < 25) return;
      last.copy(cam);
      let n = 0;
      const cx = Math.round(cam.x / cell), cz = Math.round(cam.z / cell), rc = Math.ceil(R / cell);
      for (let j = -rc; j <= rc && n < N; j++) for (let i = -rc; i <= rc && n < N; i++) {
        const gx = cx + i, gz = cz + j;
        let h = Math.sin(gx * 127.1 + gz * 311.7) * 43758.5453; h -= Math.floor(h);
        let h2 = Math.sin(gx * 269.5 + gz * 183.3) * 12345.678; h2 -= Math.floor(h2);
        const x = (gx + h - 0.5) * cell, z = (gz + h2 - 0.5) * cell;
        const d = Math.hypot(x - cam.x, z - cam.z); if (d > R) continue;
        if (h * 1.3 < d / R) continue; // thin out with distance
        const mk = maskAt(x, z);
        if (mk.road > 0.3 || mk.bank > 0.4) continue;
        if (mk.city > 0.35) continue;
        if (insideCity(x, z, -3)) continue;
        if (Math.abs(x - STABLES.x - 2) < 14 && Math.abs(z - STABLES.z + 2) < 16) continue;
        if (SUBURB.noGrass.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1)) continue;
        const y = groundY(x, z);
        if (y < WATER_Y + 0.4) continue;
        const sc = 0.6 + h2 * 0.6;
        m.compose(v.set(x, y - 0.05, z), q.setFromEuler(e.set(0, h * 6.28, 0)), s.set(sc, sc * (0.8 + h * 0.6), sc));
        im.setMatrixAt(n++, m);
      }
      im.count = n; im.instanceMatrix.needsUpdate = true;
    },
  };
}

// --- the Heim: water ribbon -------------------------------------------------
export function buildRiver(scene) {
  const pts = RIVER.pts;
  const pos = [], uv = [], idx = [];
  let acc = 0;
  const steps = 160;
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const sp = curve.getSpacedPoints(steps);
  for (let i = 0; i <= steps; i++) {
    const p = sp[i], q = sp[Math.min(steps, i + 1)], o = sp[Math.max(0, i - 1)];
    const dx = q.x - o.x, dz = q.z - o.z, L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L, w = RIVER.w / 2 + 8;
    pos.push(p.x + nx * w, WATER_Y, p.z + nz * w, p.x - nx * w, WATER_Y, p.z - nz * w);
    if (i > 0) acc += p.distanceTo(sp[i - 1]);
    uv.push(0, acc / 20, (2 * w) / 20, acc / 20);
    if (i < steps) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mat = waterMaterial();
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true;
  scene.add(mesh);
  return mat;
}

let _waterNormal = null;
export function waterMaterial() {
  if (!_waterNormal) {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'); const img = g.createImageData(S, S); const n = makeNoise(17);
    const hgt = (x, y) => fbm(n, x / 26, y / 26, 4) * 0.5 + fbm(n, x / 9 + 40, y / 9, 2) * 0.2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const hx = hgt((x + 1) % S, y) - hgt((x - 1 + S) % S, y), hy = hgt(x, (y + 1) % S) - hgt(x, (y - 1 + S) % S);
      const v = new THREE.Vector3(-hx * 6, -hy * 6, 1).normalize();
      const k = (y * S + x) * 4; img.data[k] = (v.x * 0.5 + 0.5) * 255; img.data[k + 1] = (v.y * 0.5 + 0.5) * 255; img.data[k + 2] = (v.z * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    _waterNormal = new THREE.CanvasTexture(c); _waterNormal.wrapS = _waterNormal.wrapT = THREE.RepeatWrapping;
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0x1f3a3e, roughness: 0.04, metalness: 0.0, normalMap: _waterNormal, transparent: true, opacity: 0.88, envMapIntensity: 1.3 });
  mat.normalScale.set(0.35, 0.35);
  mat.userData.flow = true;
  return mat;
}
