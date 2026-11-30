// Ranvik character system: MakeHuman (CC0) base mesh, morph targets and a Mixamo-named rig,
// assembled in the browser from a compact package (tools/mh_convert.py).
import * as THREE from 'three';
import { resolveUrl } from '../core/assets.js';

const BASE = './assets/char/';
export let HD = null; // loaded data

async function fetchBytes(url) {
  const u = await resolveUrl(url);
  let b = new Uint8Array(await (await fetch(u)).arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b) {
    const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
    b = new Uint8Array(await new Response(s).arrayBuffer());
  }
  return b;
}

const CTORS = { float32: Float32Array, uint16: Uint16Array, uint32: Uint32Array, int16: Int16Array, uint8: Uint8Array, int8: Int8Array };

export async function loadHumanData() {
  if (HD) return HD;
  const meta = await (await fetch(await resolveUrl(BASE + 'human.json'))).json();
  const bin = await fetchBytes(BASE + 'human.pak');
  const buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  const A = {};
  for (const [k, [off, n, t]] of Object.entries(meta.buffers)) A[k] = new CTORS[t](buf, off, n);
  // targets: decode delta-coded indices into absolute ones
  const idx = new Uint16Array(A.dIdx.length);
  const T = new Map();
  for (const t of meta.detail) {
    let acc = 0;
    for (let k = 0; k < t.c; k++) { acc += A.dIdx[t.o + k]; idx[t.o + k] = acc; }
    T.set(t.n, t);
  }
  A.dIdx = idx;
  // render vertices that share an original vertex (UV seams) — for smooth normals
  HD = { meta, A, T, nv: meta.nv, nr: meta.nr };
  HD.macro = meta.detail.filter((t) => t.n.startsWith('macro:')).map((t) => ({ t, tok: t.n.slice(6).split('-') }));
  HD.mods = new Map(meta.modifiers.map((m) => [m.id, m]));
  return HD;
}

// ------------------------------------------------------------------ parameters
// A character recipe. Every value is plain data, so it saves and shares as JSON.
export function defaultRecipe() {
  return {
    sex: 1,            // 0 female .. 1 male
    age: 30,           // years, 25..90
    muscle: 0.5, weight: 0.5, height: 0.5,
    race: { caucasian: 1, african: 0, asian: 0 },
    breast: 0.5, firmness: 0.5, proportions: 0.85,
    mods: {},          // modifier id -> -1..1 (or 0..1 for one-sided)
    seed: 1,
  };
}

function macroValues(r) {
  const age = 0.5 + Math.min(1, Math.max(0, (r.age - 25) / 65)) * 0.5;
  const old = Math.max(0, age * 2 - 1);
  const tri = (x, p) => { const mx = Math.max(0, x * 2 - 1), mn = Math.max(0, 1 - x * 2); return { ['min' + p]: mn, ['max' + p]: mx, ['average' + p]: 1 - mx - mn }; };
  const hv = { maxheight: Math.max(0, r.height * 2 - 1), minheight: Math.max(0, 1 - r.height * 2) };
  const cup = tri(r.breast, 'cup'), firm = tri(r.firmness, 'firmness');
  const pr = r.proportions ?? 0.85;
  const prop = { idealproportions: Math.max(0, pr * 2 - 1), uncommonproportions: Math.max(0, 1 - pr * 2) };
  const rs = r.race.caucasian + r.race.african + r.race.asian || 1;
  return {
    male: r.sex, female: 1 - r.sex, young: 1 - old, old,
    ...tri(r.muscle, 'muscle'), ...tri(r.weight, 'weight'), ...hv, ...cup, ...firm, ...prop,
    caucasian: r.race.caucasian / rs, african: r.race.african / rs, asian: r.race.asian / rs, universal: 1,
  };
}

export function targetWeights(r, extra) {
  const v = macroValues(r);
  const out = [];
  for (const { t, tok } of HD.macro) {
    const shapeOnly = tok.some((x) => x.endsWith('height') || x.endsWith('cup') || x.endsWith('proportions'));
    let w = 1;
    for (const k of tok) {
      if (shapeOnly && (k === 'averagemuscle' || k === 'averageweight')) continue;
      w *= v[k] ?? 0;
      if (!w) break;
    }
    if (w > 1e-4) out.push([t, w]);
  }
  for (const [id, val] of Object.entries(r.mods || {})) {
    const m = HD.mods.get(id); if (!m || !val) continue;
    if (m.lo) { const t = HD.T.get(val < 0 ? m.lo : m.hi); if (t) out.push([t, Math.abs(val)]); }
    else { const t = HD.T.get(m.hi); if (t) out.push([t, val]); }
  }
  if (extra) for (const [n, w] of extra) { const t = HD.T.get(n); if (t && w) out.push([t, w]); }
  return out;
}

export function applyTargets(pos, list) {
  pos.set(HD.A.base);
  const I = HD.A.dIdx, D = HD.A.dVal;
  for (const [t, w] of list) {
    const s = t.s * w, o = t.o, c = t.c, d = 3 * o;
    for (let k = 0; k < c; k++) {
      const i = 3 * I[o + k];
      pos[i] += D[d + k] * s; pos[i + 1] += D[d + c + k] * s; pos[i + 2] += D[d + 2 * c + k] * s;
    }
  }
  // stand on y = 0 (soles of the feet)
  let lo = Infinity; for (let i = 1; i < pos.length; i += 3) if (pos[i] < lo) lo = pos[i];
  for (let i = 1; i < pos.length; i += 3) pos[i] -= lo;
  return pos;
}

export function sparseDelta(name, scale = 1) {
  // dense render-vertex delta for a target (used for GPU morphs such as blinking)
  const t = HD.T.get(name); const nr = HD.nr, remap = HD.A.remap;
  const per = new Float32Array(HD.nv * 3);
  const I = HD.A.dIdx, D = HD.A.dVal, s = t.s * scale, c = t.c, d = 3 * t.o;
  for (let k = 0; k < c; k++) { const i = 3 * I[t.o + k]; per[i] = D[d + k] * s; per[i + 1] = D[d + c + k] * s; per[i + 2] = D[d + 2 * c + k] * s; }
  const out = new Float32Array(nr * 3);
  for (let r = 0; r < nr; r++) { const o = 3 * remap[r]; out[3 * r] = per[o]; out[3 * r + 1] = per[o + 1]; out[3 * r + 2] = per[o + 2]; }
  return out;
}

export function jointPos(pos, ids, out = new THREE.Vector3()) {
  out.set(0, 0, 0);
  for (const i of ids) { out.x += pos[3 * i]; out.y += pos[3 * i + 1]; out.z += pos[3 * i + 2]; }
  return out.multiplyScalar(1 / ids.length);
}

// ------------------------------------------------------------------ build
// Returns { root, mesh, skeleton, bones, pos, restDir }.
export function buildBody(pos, groups = ['body', 'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue']) {
  const { meta, A, nr } = HD;
  const P = new Float32Array(nr * 3);
  for (let r = 0; r < nr; r++) { const o = 3 * A.remap[r]; P[3 * r] = pos[o]; P[3 * r + 1] = pos[o + 1]; P[3 * r + 2] = pos[o + 2]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(A.uv, 2));
  g.setAttribute('rest', restAttr());
  const si = new Uint16Array(nr * 4), sw = new Float32Array(nr * 4);
  for (let r = 0; r < nr; r++) { const o = A.remap[r]; for (let k = 0; k < 4; k++) { si[4 * r + k] = A.skinIndex[4 * o + k]; sw[4 * r + k] = A.skinWeight[4 * o + k] / 255; } }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  // one index buffer, one draw group per requested mesh group
  const parts = groups.map((n) => meta.groups[n]);
  const total = parts.reduce((a, p) => a + p[1], 0);
  const ix = new Uint32Array(total); let o = 0;
  groups.forEach((n, gi) => { const [s, c] = meta.groups[n]; ix.set(A.index.subarray(s, s + c), o); g.addGroup(o, c, gi); o += c; });
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  smoothNormals(g);
  g.computeBoundingSphere();
  return g;
}

let REST = null;
export function restAttr() {
  if (!REST) {
    const { A, nr } = HD; const P = new Float32Array(nr * 3);
    for (let r = 0; r < nr; r++) { const o = 3 * A.remap[r]; P[3 * r] = A.base[o]; P[3 * r + 1] = A.base[o + 1]; P[3 * r + 2] = A.base[o + 2]; }
    REST = new THREE.BufferAttribute(P, 3);
  }
  return REST;
}

export function smoothNormals(g) {
  g.computeVertexNormals();
  const n = g.attributes.normal.array, remap = HD.A.remap, nv = HD.nv;
  const acc = new Float32Array(nv * 3);
  const count = n.length / 3;
  for (let r = 0; r < count; r++) { const o = 3 * remap[r]; acc[o] += n[3 * r]; acc[o + 1] += n[3 * r + 1]; acc[o + 2] += n[3 * r + 2]; }
  for (let r = 0; r < count; r++) {
    const o = 3 * remap[r]; const x = acc[o], y = acc[o + 1], z = acc[o + 2]; const l = Math.hypot(x, y, z) || 1;
    n[3 * r] = x / l; n[3 * r + 1] = y / l; n[3 * r + 2] = z / l;
  }
  g.attributes.normal.needsUpdate = true;
}

export function buildSkeleton(pos) {
  const bones = [], byName = {}, heads = {}, tails = {};
  for (const b of HD.meta.bones) {
    heads[b.name] = jointPos(pos, b.h); tails[b.name] = jointPos(pos, b.t);
  }
  for (const b of HD.meta.bones) {
    const bone = new THREE.Bone(); bone.name = b.name;
    const h = heads[b.name];
    if (b.parent) { bone.position.copy(h).sub(heads[b.parent]); byName[b.parent].add(bone); }
    else bone.position.copy(h);
    byName[b.name] = bone; bones.push(bone);
  }
  const restDir = {};
  for (const b of HD.meta.bones) restDir[b.name] = tails[b.name].clone().sub(heads[b.name]).normalize();
  return { bones, byName, heads, tails, restDir, skeleton: new THREE.Skeleton(bones) };
}

// Eyes: the high-poly eye proxy, fitted to the morphed head. Returns geometry in model space
// split into left/right meshes with pivots at the eyeball centres.
export function eyeGeometry(pos) {
  const { A, meta } = HD;
  const n = A.eyeW.length / 3;
  const sc = {};
  for (const ax of ['x', 'y', 'z']) {
    const [a, b, ref] = meta.eyeScale[ax]; const i = 3 * a, j = 3 * b; const k = ax === 'x' ? 0 : ax === 'y' ? 1 : 2;
    sc[ax] = Math.abs(pos[i + k] - pos[j + k]) / ref;
  }
  const V = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 3; k++) {
      const r = A.eyeRef[3 * v + k], w = A.eyeW[3 * v + k];
      V[3 * v] += w * pos[3 * r]; V[3 * v + 1] += w * pos[3 * r + 1]; V[3 * v + 2] += w * pos[3 * r + 2];
    }
    V[3 * v] += A.eyeOff[3 * v] * sc.x; V[3 * v + 1] += A.eyeOff[3 * v + 1] * sc.y; V[3 * v + 2] += A.eyeOff[3 * v + 2] * sc.z;
  }
  const nr = meta.eyeNr, P = new Float32Array(nr * 3);
  for (let r = 0; r < nr; r++) { const o = 3 * A.eyeRemap[r]; P[3 * r] = V[o]; P[3 * r + 1] = V[o + 1]; P[3 * r + 2] = V[o + 2]; }
  const out = {};
  for (const side of ['l', 'r']) {
    const keep = [], cornea = [];
    for (let t = 0; t < A.eyeIndex.length; t += 3) {
      const a = A.eyeIndex[t], x = P[3 * a];
      if ((side === 'l') !== (x > 0)) continue;
      const isC = A.eyeUv[2 * a] > 0.8 && A.eyeUv[2 * a + 1] < 0.2;
      (isC ? cornea : keep).push(A.eyeIndex[t], A.eyeIndex[t + 1], A.eyeIndex[t + 2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P.slice(), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(A.eyeUv, 2));
    g.setIndex(keep);
    g.addGroup(0, keep.length, 0);
    g.setIndex([...keep, ...cornea]); g.addGroup(keep.length, cornea.length, 1);
    // centre on the eyeball: bounding sphere of the used vertices
    const used = [...new Set([...keep, ...cornea])]; const c = new THREE.Vector3();
    for (const i of used) c.add(new THREE.Vector3(P[3 * i], P[3 * i + 1], P[3 * i + 2]));
    c.multiplyScalar(1 / used.length);
    g.translate(-c.x, -c.y, -c.z);
    g.computeVertexNormals();
    out[side] = { geometry: g, center: c };
  }
  return out;
}

// Fitted proxy (brows, lashes): MakeHuman mhclo data packed by the converter. Returns a skinned geometry.
export function proxyGeometry(pos, name) {
  const { A, meta } = HD; const px = meta.proxies.find((p) => p.name === name);
  if (!px) return null;
  const B = (k) => A['px_' + name + '_' + k];
  const ref = B('ref'), w = B('w'), off = B('off'), remap = B('remap');
  const n = w.length / 3;
  const sc = {};
  for (const ax of ['x', 'y', 'z']) { const [a, b, r] = px.scale[ax]; const k = ax === 'x' ? 0 : ax === 'y' ? 1 : 2; sc[ax] = Math.abs(pos[3 * a + k] - pos[3 * b + k]) / r; }
  const V = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 3; k++) { const r = ref[3 * v + k], ww = w[3 * v + k]; V[3 * v] += ww * pos[3 * r]; V[3 * v + 1] += ww * pos[3 * r + 1]; V[3 * v + 2] += ww * pos[3 * r + 2]; }
    V[3 * v] += off[3 * v] * sc.x; V[3 * v + 1] += off[3 * v + 1] * sc.y; V[3 * v + 2] += off[3 * v + 2] * sc.z;
  }
  const nr = px.nr, P = new Float32Array(nr * 3), SI = new Uint16Array(nr * 4), SW = new Float32Array(nr * 4);
  const si = B('si'), sw = B('sw');
  for (let r = 0; r < nr; r++) {
    const o = remap[r]; P[3 * r] = V[3 * o]; P[3 * r + 1] = V[3 * o + 1]; P[3 * r + 2] = V[3 * o + 2];
    for (let q = 0; q < 4; q++) { SI[4 * r + q] = si[4 * o + q]; SW[4 * r + q] = sw[4 * o + q] / 255; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(B('uv'), 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  g.setIndex(new THREE.BufferAttribute(B('index'), 1));
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
