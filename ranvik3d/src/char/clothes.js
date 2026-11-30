// Clothing and armour. Garments are shells cut from the morphed body by region (so they fit every
// body and skin with it), plus generated pieces: skirts/robe hems, belts, cloaks, helmets.
import * as THREE from 'three';
import { HD, jointPos } from './human.js';
import { NOISE_GLSL } from './materials.js';

// ------------------------------------------------------------------ per-vertex body info (base mesh)
let INFO = null;
const GROUPS = {
  head: ['Head'], neck: ['Neck'], torso: ['Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder'], pelvis: ['Hips'],
  arm: ['LeftArm', 'RightArm'], forearm: ['LeftForeArm', 'RightForeArm'], thigh: ['LeftUpLeg', 'RightUpLeg'], shin: ['LeftLeg', 'RightLeg'],
  foot: ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'],
};
function info() {
  if (INFO) return INFO;
  const { A, meta, nv } = HD; const base = A.base;
  const bi = {}; meta.bones.forEach((b, i) => { bi[b.name] = i; });
  const groupOf = new Array(meta.bones.length).fill('hand');
  for (const [g, names] of Object.entries(GROUPS)) for (const n of names) groupOf[bi[n]] = g;
  const J = {}; for (const b of meta.bones) J[b.name] = { h: jointPos(base, b.h), t: jointPos(base, b.t) };
  const grp = new Array(nv), tAlong = new Float32Array(nv), bone = new Uint8Array(nv);
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  for (let v = 0; v < nv; v++) {
    const acc = {};
    let best = 0, bb = 0;
    for (let k = 0; k < 4; k++) { const w = A.skinWeight[4 * v + k]; if (!w) continue; const b = A.skinIndex[4 * v + k]; const g = groupOf[b]; acc[g] = (acc[g] || 0) + w; if (w > best) { best = w; bb = b; } }
    let gb = 'torso', gw = -1; for (const [g, w] of Object.entries(acc)) if (w > gw) { gw = w; gb = g; }
    grp[v] = gb; bone[v] = bb;
    // position along the dominant bone of that group (0 at head joint, 1 at tail)
    const bn = meta.bones[bb].name; const j = J[bn];
    p.fromArray(base, 3 * v); d.copy(j.t).sub(j.h);
    tAlong[v] = p.sub(j.h).dot(d) / d.lengthSq();
  }
  INFO = { grp, tAlong, bone, J, bi, base };
  return INFO;
}

// ------------------------------------------------------------------ regions
// Each returns a predicate over original vertex ids (base mesh coordinates).
const Y = { waist: 0.17, belly: 0.1, neckBase: 0.6, collar: 0.62 };
function region(name, o = {}) {
  const I = info(); const { grp, tAlong, base } = I;
  const y = (v) => base[3 * v + 1], z = (v) => base[3 * v + 2], x = (v) => base[3 * v];
  switch (name) {
    case 'shirt': {
      const sleeve = o.sleeve ?? 1; // 0 sleeveless, 0.5 short, 1 long
      const top = Y.neckBase + (o.collar ?? 0.01);
      return (v) => {
        const g = grp[v];
        if (g === 'torso') return y(v) < top + (z(v) < 0 ? 0.015 : 0) - (o.vneck ? Math.max(0, 0.03 - Math.abs(x(v))) * 1.6 * (z(v) > 0 ? 1 : 0) : 0);
        if (g === 'neck') return y(v) < top - 0.005 && !(z(v) > 0.02 && o.vneck);
        if (g === 'pelvis') return y(v) > Y.waist - (o.long ? 0.12 : 0);
        if (g === 'arm') return sleeve > 0.1 && tAlong[v] < (sleeve < 0.6 ? 0.55 : 1.2);
        if (g === 'forearm') return sleeve > 0.6 && tAlong[v] < (o.cuff ?? 0.94);
        return false;
      };
    }
    case 'trousers': return (v) => {
      const g = grp[v];
      if (g === 'pelvis') return y(v) < Y.waist + 0.03;
      if (g === 'torso') return y(v) < Y.waist + 0.03 && y(v) > 0.08;
      if (g === 'thigh') return true;
      if (g === 'shin') return tAlong[v] < (o.len ?? 0.95);
      if (g === 'foot') return o.feet === true;
      return false;
    };
    case 'boots': return (v) => {
      const g = grp[v];
      if (g === 'foot') return true;
      if (g === 'shin') return tAlong[v] > (o.top ?? 0.55);
      return false;
    };
    case 'gloves': return (v) => {
      const g = grp[v];
      if (g === 'hand') return true;
      if (g === 'forearm') return tAlong[v] > (o.cuff ?? 0.82);
      return false;
    };
    case 'cuirass': return (v) => {
      const g = grp[v];
      if (g === 'torso') return y(v) < Y.neckBase - 0.01 && (Math.abs(x(v)) < 0.17 || y(v) < 0.5);
      if (g === 'pelvis') return y(v) > Y.waist - (o.low ?? 0.06);
      return false;
    };
    case 'pauldrons': return (v) => {
      const g = grp[v];
      if (g === 'arm') return tAlong[v] < (o.len ?? 0.4);
      if (g === 'torso') return Math.abs(x(v)) > 0.11 && y(v) > 0.48;
      return false;
    };
    case 'vambraces': return (v) => grp[v] === 'forearm' && tAlong[v] > 0.18 && tAlong[v] < 0.93;
    case 'greaves': return (v) => grp[v] === 'shin' && tAlong[v] > 0.08 && tAlong[v] < 0.8 && (o.full || z(v) > base[3 * v + 2] - 1);
    case 'helmet': return (v) => {
      if (grp[v] !== 'head') return false;
      const yy = y(v), zz = z(v), ax = Math.abs(x(v));
      if (zz > 0.07) return yy > 0.755 + (o.open ? 0.02 : 0);           // brow line at the front
      if (ax > 0.055 && zz > 0.0) return yy > (o.cheeks ? 0.69 : 0.745); // over the ears
      return yy > (o.nape ?? 0.69);
    };
    case 'hood': return (v) => {
      const g = grp[v]; const yy = y(v), zz = z(v), ax = Math.abs(x(v));
      if (g === 'head') { const face = zz > 0.06 && yy < 0.79 && yy > 0.6 && ax < 0.07; return !face; }
      if (g === 'neck') return true;
      if (g === 'torso') return yy > 0.5;
      return false;
    };
    case 'cap': return (v) => grp[v] === 'head' && y(v) > (z(v) > 0.07 ? 0.79 : 0.755);
    default: return () => false;
  }
}

// ------------------------------------------------------------------ shell construction
function bodyFaces() {
  const { A, meta } = HD; const [s, c] = meta.groups.body; const out = new Uint32Array(c);
  for (let i = 0; i < c; i++) out[i] = A.remap[A.index[s + i]];
  return out;
}
let FACES = null;

function vertexNormals(pos, faces) {
  const n = new Float32Array(pos.length);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  for (let t = 0; t < faces.length; t += 3) {
    const i = faces[t], j = faces[t + 1], k = faces[t + 2];
    a.fromArray(pos, 3 * i); b.fromArray(pos, 3 * j).sub(a); d.fromArray(pos, 3 * k).sub(a); b.cross(d);
    for (const v of [i, j, k]) { n[3 * v] += b.x; n[3 * v + 1] += b.y; n[3 * v + 2] += b.z; }
  }
  for (let v = 0; v < n.length; v += 3) { const l = Math.hypot(n[v], n[v + 1], n[v + 2]) || 1; n[v] /= l; n[v + 1] /= l; n[v + 2] /= l; }
  return n;
}

// Build a shell for a region: returns { geometry, faces:Set of body face ids covered }
function shell(pos, nrm, pred, opt) {
  FACES = FACES || bodyFaces();
  const faces = FACES; const { A } = HD;
  const keepF = [];
  for (let f = 0; f < faces.length; f += 3) if (pred(faces[f]) && pred(faces[f + 1]) && pred(faces[f + 2])) keepF.push(f / 3);
  if (!keepF.length) return null;
  const local = new Map(), verts = [];
  for (const f of keepF) for (let q = 0; q < 3; q++) { const v = faces[3 * f + q]; if (!local.has(v)) { local.set(v, verts.length); verts.push(v); } }
  const n = verts.length;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) P[3 * i + q] = pos[3 * verts[i] + q];
  // adjacency + boundary
  const nb = Array.from({ length: n }, () => new Set());
  const edgeCount = new Map();
  const idx = new Uint32Array(keepF.length * 3);
  keepF.forEach((f, t) => {
    const a = local.get(faces[3 * f]), b = local.get(faces[3 * f + 1]), c = local.get(faces[3 * f + 2]);
    idx[3 * t] = a; idx[3 * t + 1] = b; idx[3 * t + 2] = c;
    for (const [u, w] of [[a, b], [b, c], [c, a]]) { nb[u].add(w); nb[w].add(u); const k = u < w ? u * 65536 + w : w * 65536 + u; edgeCount.set(k, (edgeCount.get(k) || 0) + 1); }
  });
  const boundary = new Uint8Array(n);
  for (const [k, c] of edgeCount) if (c === 1) { boundary[Math.floor(k / 65536)] = 1; boundary[k % 65536] = 1; }
  // Taubin smoothing removes anatomy (nipples, navel, toes) without shrinking the garment
  const it = opt.smooth ?? 4;
  const tmp = new Float32Array(n * 3);
  const lap = (lam) => {
    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0, sz = 0, c = 0;
      for (const j of nb[i]) { if (boundary[i] && !boundary[j]) continue; sx += P[3 * j]; sy += P[3 * j + 1]; sz += P[3 * j + 2]; c++; }
      if (!c) { tmp[3 * i] = P[3 * i]; tmp[3 * i + 1] = P[3 * i + 1]; tmp[3 * i + 2] = P[3 * i + 2]; continue; }
      tmp[3 * i] = P[3 * i] + lam * (sx / c - P[3 * i]); tmp[3 * i + 1] = P[3 * i + 1] + lam * (sy / c - P[3 * i + 1]); tmp[3 * i + 2] = P[3 * i + 2] + lam * (sz / c - P[3 * i + 2]);
    }
    P.set(tmp);
  };
  const P0 = P.slice();
  if (opt.blur) {
    // radius blur: removes toes, cleavage and folds of fat; the sole stays flat
    const r2 = opt.blur * opt.blur, B = new Float32Array(n * 3);
    let floorY = Infinity; for (let i = 0; i < n; i++) floorY = Math.min(floorY, P0[3 * i + 1]);
    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0, sz = 0, c = 0;
      const x = P0[3 * i], y = P0[3 * i + 1], z = P0[3 * i + 2];
      for (let j = 0; j < n; j++) { const dx = P0[3 * j] - x, dy = P0[3 * j + 1] - y, dz = P0[3 * j + 2] - z; const d = dx * dx + dy * dy + dz * dz; if (d < r2) { const w = 1 - d / r2; sx += P0[3 * j] * w; sy += P0[3 * j + 1] * w; sz += P0[3 * j + 2] * w; c += w; } }
      B[3 * i] = sx / c; B[3 * i + 1] = sy / c; B[3 * i + 2] = sz / c;
      if (opt.sole && y < floorY + 0.012) B[3 * i + 1] = y;
    }
    P.set(B);
  }
  for (let k = 0; k < (opt.relax ?? 0); k++) lap(0.6);  // plain Laplacian: bridges cleavage, toes, navel
  for (let k = 0; k < it; k++) { lap(0.5); lap(-0.53); }
  if (opt.hullSlices) hullSlices(P, verts, opt.hullSlices);
  // offset along smoothed normals (larger in loose regions)
  const SN = vertexNormals(P, idx);
  const off = opt.offset ?? 0.004;
  for (let i = 0; i < n; i++) {
    let o = off * (opt.loose ? opt.loose(verts[i]) : 1);
    if (opt.blur && opt.cover) { // make sure the garment still covers the body under it
      const d = (P[3 * i] - P0[3 * i]) * SN[3 * i] + (P[3 * i + 1] - P0[3 * i + 1]) * SN[3 * i + 1] + (P[3 * i + 2] - P0[3 * i + 2]) * SN[3 * i + 2];
      if (d < 0) o -= Math.max(d, -0.012);
    }
    P[3 * i] += SN[3 * i] * o; P[3 * i + 1] += SN[3 * i + 1] * o; P[3 * i + 2] += SN[3 * i + 2] * o;
  }
  if (opt.drape) { const I = info(); const part = verts.map((v) => I.grp[v]); drape(P, P0, idx, n, nb, boundary, off, opt.drape, lap, part); }
  // smooth the cloth over the nipples (and two rings around them) once more on the garment itself
  if (opt.fill) {
    const ring = new Set(); verts.forEach((v, i) => { if (opt.fill.has(v)) ring.add(i); });
    const core = new Set(HD.A.nipcore); const ring0 = new Set(); verts.forEach((v, i) => { if (core.has(v)) ring0.add(i); });

    const F = [...ring].filter((i) => !boundary[i]);
    const nbArr = nb.map((x) => [...x]);
    bilapFill(P, F, (u) => nbArr[u], 150);
  }
  // distance from the open edge (in rings) for hems and trims
  const E = new Float32Array(n).fill(99);
  let frontier = []; for (let i = 0; i < n; i++) if (boundary[i]) { E[i] = 0; frontier.push(i); }
  for (let r = 1; r < 6 && frontier.length; r++) { const nf = []; for (const i of frontier) for (const j of nb[i]) if (E[j] > r) { E[j] = r; nf.push(j); } frontier = nf; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), edge = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = verts[i]; for (let q = 0; q < 4; q++) { si[4 * i + q] = A.skinIndex[4 * v + q]; sw[4 * i + q] = A.skinWeight[4 * v + q] / 255; } edge[i] = Math.min(1, E[i] / 4); }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return { geometry: g, faces: new Set(keepF), list: keepF, tri: idx.slice(), drop: new Set() };
}

// Drape: the cloth rests on the convex parts of the body and bridges the hollows (under the chest,
// between the shoulder blades). Each garment vertex is pushed out until every body point near its
// normal line lies inside, then the surface is relaxed again.
function drape(P, Praw, idx, n, nb, boundary, off, iters, lap, part) {
  const P0 = Praw; // the body under the cloth (nipples already smoothed away)
  const cs = 0.03, grid = new Map();
  const key = (x, y, z) => ((Math.floor(x / cs) + 512) * 1024 + (Math.floor(y / cs) + 512)) * 1024 + (Math.floor(z / cs) + 512);
  for (let j = 0; j < n; j++) { const k = key(P0[3 * j], P0[3 * j + 1], P0[3 * j + 2]); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(j); }
  for (let pass = 0; pass < iters; pass++) {
    const SN = vertexNormals(P, idx);
    for (let i = 0; i < n; i++) {
      const gx = P[3 * i], gy = P[3 * i + 1], gz = P[3 * i + 2], nx = SN[3 * i], ny = SN[3 * i + 1], nz = SN[3 * i + 2];
      let push = 0;
      const cx = Math.floor(gx / cs), cy = Math.floor(gy / cs), cz = Math.floor(gz / cs);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const L = grid.get(((cx + a + 512) * 1024 + (cy + b + 512)) * 1024 + (cz + c + 512)); if (!L) continue;
        for (const j of L) {
          if (part[j] !== part[i]) continue;
          const dx = P0[3 * j] - gx, dy = P0[3 * j + 1] - gy, dz = P0[3 * j + 2] - gz;
          const along = dx * nx + dy * ny + dz * nz;
          if (along < -0.03) continue;
          const lx = dx - nx * along, ly = dy - ny * along, lz = dz - nz * along;
          if (lx * lx + ly * ly + lz * lz < 0.016 * 0.016) push = Math.max(push, along + off);
        }
      }
      if (push > 0) { P[3 * i] += nx * push; P[3 * i + 1] += ny * push; P[3 * i + 2] += nz * push; }
    }
    lap(0.5); lap(-0.53); lap(0.5); lap(-0.53);
  }
}

// Make each cross-section convex: boots lose their toes, cuirasses their cleavage.
function hullSlices(P, verts, mode) {
  const I = info(); const { J, grp, base } = I;
  const bins = new Map();
  const tmp = new THREE.Vector3();
  const coords = verts.map((v, i) => {
    const side = base[3 * v] > 0 ? 'Left' : 'Right';
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    if (mode === 'boots' && grp[v] === 'foot') {
      const f = J[side + 'Foot'].h, t = J[side + 'ToeBase'].t; const d = tmp.copy(t).sub(f).setY(0).normalize();
      const s = (base[3 * v] - f.x) * d.x + (base[3 * v + 2] - f.z) * d.z;
      return { key: side + 'f' + Math.floor(s / 0.012), u: x * d.z - z * d.x, v: y };
    }
    const key = (mode === 'boots' || mode === 'limbs' ? side : '') + 'y' + Math.floor(base[3 * v + 1] / 0.012);
    return { key, u: x, v: z };
  });
  coords.forEach((c, i) => { let b = bins.get(c.key); if (!b) bins.set(c.key, b = []); b.push(i); });
  for (const ids of bins.values()) {
    if (ids.length < 4) continue;
    const pts = ids.map((i) => [coords[i].u, coords[i].v]);
    const hull = cross2DHull(pts.map((p) => p.slice()));
    if (hull.length < 3) continue;
    let cu = 0, cv = 0; for (const [u, v] of hull) { cu += u; cv += v; } cu /= hull.length; cv /= hull.length;
    for (const i of ids) {
      const c = coords[i]; const du = c.u - cu, dv = c.v - cv; const r = Math.hypot(du, dv); if (r < 1e-6) continue;
      const ang = Math.atan2(du, dv);
      const R = hullRadius(hull, cu, cv, ang);
      if (R <= r) continue;
      const k = R / r;
      const nu = cu + du * k, nv = cv + dv * k;
      if (mode === 'boots' && c.key.includes('f')) {
        // u was measured across the foot: move the vertex sideways/up within the slice plane
        const v = verts[i]; const side = base[3 * v] > 0 ? 'Left' : 'Right';
        const f = J[side + 'Foot'].h, t = J[side + 'ToeBase'].t; const d = tmp.copy(t).sub(f).setY(0).normalize();
        const du2 = nu - c.u; P[3 * i] += du2 * d.z; P[3 * i + 2] -= du2 * d.x; P[3 * i + 1] = nv;
      } else { P[3 * i] = nu; P[3 * i + 2] = nv; }
    }
  }
}

// ------------------------------------------------------------------ generated pieces
function cross2DHull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up);
}
function hullRadius(hull, cx, cz, ang) {
  const dx = Math.sin(ang), dz = Math.cos(ang); let best = 0;
  for (let i = 0; i < hull.length; i++) {
    const [ax, az] = hull[i], [bx, bz] = hull[(i + 1) % hull.length];
    const ex = bx - ax, ez = bz - az; const den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((ax - cx) * ez - (az - cz) * ex) / den, s = ((ax - cx) * dz - (az - cz) * dx) / den;
    if (t > 0 && s >= -1e-6 && s <= 1 + 1e-6) best = Math.max(best, t);
  }
  return best;
}
let BODYV = null;
function bodyVerts() { if (!BODYV) { FACES = FACES || bodyFaces(); BODYV = [...new Set(FACES)]; } return BODYV; }
function crossSection(pos, y, band, allow) {
  const I = info(); const pts = [];
  for (const v of bodyVerts()) {
    if (Math.abs(pos[3 * v + 1] - y) > band) continue;
    if (!allow(I.grp[v])) continue;
    pts.push([pos[3 * v], pos[3 * v + 2]]);
  }
  return pts;
}

// A flared skirt / robe / tunic hem from the waist down. Skinned to hips and thighs.
function skirtGeometry(pos, sk, o) {
  const bi = {}; sk.bones.forEach((b, i) => { bi[b.name] = i; });
  const top = o.topAbs ?? sk.heads.Hips.y + (o.top ?? 0.07), bottom = top - o.len;
  const arc = o.arc || 0, S = arc ? 28 : 48, R = Math.max(6, Math.ceil(o.len / 0.035));
  const NS = arc ? S + 1 : S;
  const a0 = o.back ? Math.PI : 0;
  const ang = (s) => (arc ? a0 + (s / S - 0.5) * 2 * Math.PI * arc : (s / S) * Math.PI * 2);
  const ring = [];
  let prev = null; const cz = sk.heads.Hips.z;
  for (let r = 0; r <= R; r++) {
    const y = top - (top - bottom) * r / R;
    const pts = crossSection(pos, y, 0.015, (g) => g === 'pelvis' || g === 'thigh' || g === 'shin' || g === 'torso' || g === 'foot' || (o.back && g === 'neck'));
    const hull = pts.length > 3 ? cross2DHull(pts) : null;
    const rad = [];
    for (let s = 0; s < NS; s++) {
      let rr = hull ? hullRadius(hull, 0, cz, ang(s)) + o.offset : (prev ? prev[s] : 0.15);
      if (prev) rr = Math.max(rr, prev[s] + (o.flare ?? 0.12) * (top - bottom) / R);
      rad.push(rr);
    }
    for (let k = 0; k < 2; k++) { const c = rad.slice(); for (let s = 0; s < NS; s++) { const a = arc ? Math.max(0, s - 1) : (s + NS - 1) % NS, b = arc ? Math.min(NS - 1, s + 1) : (s + 1) % NS; rad[s] = (c[a] + 2 * c[s] + c[b]) / 4; } }
    ring.push({ y, rad }); prev = rad;
  }
  const n = (R + 1) * (S + 1);
  const P = new Float32Array(n * 3), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), E = new Float32Array(n);
  for (let r = 0; r <= R; r++) {
    const f = r / R;
    for (let s = 0; s <= S; s++) {
      const a = ang(s), rr = ring[r].rad[arc ? s : s % S], i = r * (S + 1) + s;
      const wob = 1 + (o.folds ?? 0.03) * f * Math.sin(a * 9 + r * 0.3);
      P[3 * i] = Math.sin(a) * rr * wob; P[3 * i + 1] = ring[r].y; P[3 * i + 2] = cz + Math.cos(a) * rr * wob;
      const side = THREE.MathUtils.smoothstep(Math.sin(a), -0.35, 0.35); // 1 = left (+x)
      const y = ring[r].y, hy = sk.heads.Hips.y;
      if (y > hy) { // above the hips (cloaks): follow the spine
        const w2 = THREE.MathUtils.smoothstep(y, sk.heads.Spine1.y, sk.heads.Spine2.y + 0.08);
        SI[4 * i] = bi.Spine2; SW[4 * i] = w2; SI[4 * i + 1] = bi.Spine; SW[4 * i + 1] = 1 - w2; SI[4 * i + 2] = bi.Hips; SW[4 * i + 2] = 0;
      } else {
        const legW = Math.min(0.85, ((hy - y) / Math.max(0.05, hy - bottom)) * 1.1) * (o.stiff ? 0.5 : 1) * (o.back ? 0.35 : 1);
        SI[4 * i] = bi.Hips; SW[4 * i] = 1 - legW;
        SI[4 * i + 1] = bi.LeftUpLeg; SW[4 * i + 1] = legW * side;
        SI[4 * i + 2] = bi.RightUpLeg; SW[4 * i + 2] = legW * (1 - side);
      }
      E[i] = Math.min(1, (R - r) / 2, arc ? Math.min(s, S - s) / 2 : 1);
    }
  }
  const idx = [];
  for (let r = 0; r < R; r++) for (let s = 0; s < S; s++) {
    const a = r * (S + 1) + s, b = a + 1, c = a + S + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  g.setAttribute('edge', new THREE.BufferAttribute(E, 1));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

// Boots: stacked convex rings around each leg from the boot top down to the sole, closed underneath.
function bootGeometry(pos, sk, o) {
  const I = info(); FACES = FACES || bodyFaces();
  const S = 40, P = [], SI = [], SW = [], E = [], idx = [];
  for (const side of ['Left', 'Right']) {
    const sg = side === 'Left' ? 1 : -1;
    const knee = sk.heads[side + 'Leg'], ankle = sk.heads[side + 'Foot'];
    const yTop = ankle.y + (knee.y - ankle.y) * (1 - (o.top ?? 0.55));
    const ids = bodyVerts().filter((v) => (I.grp[v] === 'shin' || I.grp[v] === 'foot') && Math.sign(pos[3 * v]) === sg);
    let floor = Infinity; for (const v of ids) floor = Math.min(floor, pos[3 * v + 1]);
    const ys = [];
    for (let y = yTop; y > ankle.y + 0.03; y -= 0.02) ys.push(y);
    for (let y = ankle.y + 0.03; y > floor + 0.004; y -= 0.006) ys.push(y);
    ys.push(floor + 0.002);
    const base0 = P.length / 3; let prev = null; const rings = [];
    for (const y of ys) {
      const band = y < ankle.y + 0.03 ? 0.004 : 0.012;
      const pts = []; for (const v of ids) if (Math.abs(pos[3 * v + 1] - y) < band) pts.push([pos[3 * v], pos[3 * v + 2]]);
      if (pts.length < 8) { if (prev) rings.push({ y, ...prev }); continue; }
      const hull = cross2DHull(pts);
      let cx = 0, cz = 0; for (const [x, z] of hull) { cx += x; cz += z; } cx /= hull.length; cz /= hull.length;
      if (prev && y > ankle.y + 0.03) { cx = prev.cx * 0.5 + cx * 0.5; cz = prev.cz * 0.5 + cz * 0.5; }
      const rad = [];
      for (let k = 0; k < S; k++) {
        const a = (k / S) * Math.PI * 2;
        let r = hullRadius(hull, cx, cz, a) + (o.offset ?? 0.008);
        // a boot never narrows on the way down: compare with the previous ring in world space
        if (prev) { const px = prev.cx + Math.sin(a) * prev.rad[k] - cx, pz = prev.cz + Math.cos(a) * prev.rad[k] - cz; r = Math.max(r, (px * Math.sin(a) + pz * Math.cos(a)) * 0.98); }
        rad.push(r);
      }
      for (let it = 0; it < 2; it++) { const c = rad.slice(); for (let k = 0; k < S; k++) rad[k] = (c[(k + S - 1) % S] + 2 * c[k] + c[(k + 1) % S]) / 4; }
      prev = { cx, cz, rad }; rings.push({ y, cx, cz, rad });
    }
    // the upper rings may not shrink below the lower ones at the front: keep the toe box rounded
    rings.forEach((r, ri) => {
      for (let k = 0; k <= S; k++) {
        const a = (k / S) * Math.PI * 2, rr = r.rad[k % S];
        const y = ri === rings.length - 1 ? r.y - 0.004 : r.y;
        P.push(r.cx + Math.sin(a) * rr, Math.max(floor - 0.004, y), r.cz + Math.cos(a) * rr);
        E.push(ri === 0 ? 0 : Math.min(1, ri / 3));
      }
    });
    const R = rings.length;
    for (let r = 0; r < R - 1; r++) for (let k = 0; k < S; k++) {
      const a = base0 + r * (S + 1) + k, b = a + 1, c = a + S + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    // sole
    const last = rings[R - 1]; const ci = P.length / 3; P.push(last.cx, floor - 0.004, last.cz); E.push(1);
    for (let k = 0; k < S; k++) { const a = base0 + (R - 1) * (S + 1) + k; idx.push(a, ci, a + 1); }
    // skin each new vertex like its nearest leg vertex
    for (let i = base0; i < P.length / 3; i++) {
      let best = 1e9, bv = ids[0];
      for (const v of ids) { const dx = P[3 * i] - pos[3 * v], dy = P[3 * i + 1] - pos[3 * v + 1], dz = P[3 * i + 2] - pos[3 * v + 2]; const d = dx * dx + dy * dy + dz * dz; if (d < best) { best = d; bv = v; } }
      for (let q = 0; q < 4; q++) { SI.push(HD.A.skinIndex[4 * bv + q]); SW.push(HD.A.skinWeight[4 * bv + q] / 255); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(E, 1));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

// A band around the body at a height (belts, cuffs). Skinned to one bone.
function bandGeometry(pos, sk, o) {
  const bi = {}; sk.bones.forEach((b, i) => { bi[b.name] = i; });
  const S = 48, y0 = o.y, h = o.h ?? 0.04;
  const pts = crossSection(pos, y0, 0.02, (g) => g === 'pelvis' || g === 'torso');
  const hull = cross2DHull(pts); const cz = sk.heads.Hips.z;
  const P = [], SI = [], SW = [], E = [], idx = [];
  for (let k = 0; k < 2; k++) for (let s = 0; s <= S; s++) {
    const a = (s / S) * Math.PI * 2, rr = hullRadius(hull, 0, cz, a) + o.offset;
    P.push(Math.sin(a) * rr, y0 + (k ? h / 2 : -h / 2), cz + Math.cos(a) * rr);
    SI.push(bi[o.bone || 'Hips'], 0, 0, 0); SW.push(1, 0, 0, 0); E.push(1);
  }
  for (let s = 0; s < S; s++) { const a = s, b = s + 1, c = s + S + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  if (o.buckle) {
    const base = P.length / 3, rr = hullRadius(hull, 0, cz, 0) + o.offset + 0.004, bw = 0.03, bh = h * 1.15, bd = 0.008;
    const c = [0, y0, cz + rr];
    const corners = [];
    for (const [dx, dy, dz] of [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) corners.push(c[0] + dx * bw / 2, c[1] + dy * bh / 2, c[2] + dz * bd);
    for (let i = 0; i < 8; i++) { P.push(corners[3 * i], corners[3 * i + 1], corners[3 * i + 2]); SI.push(bi[o.bone || 'Hips'], 0, 0, 0); SW.push(1, 0, 0, 0); E.push(-1); }
    for (const f of [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) idx.push(base + f[0], base + f[1], base + f[2], base + f[0], base + f[2], base + f[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(E, 1));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

// A cloak hanging from the shoulders down the back.
function cloakGeometry(pos, sk, o) {
  const bi = {}; sk.bones.forEach((b, i) => { bi[b.name] = i; });
  const L = sk.heads.LeftArm, Rr = sk.heads.RightArm, N = sk.heads.Neck;
  const cols = 28, len = o.len ?? 1.0, rows = Math.ceil(len / 0.04);
  const P = [], SI = [], SW = [], E = [], idx = [];
  const nrm = vertexNormals(pos, FACES || (FACES = bodyFaces()));
  const I = info();
  const ids = bodyVerts().filter((v) => { const g = I.grp[v]; return g !== 'hand' && g !== 'forearm' && g !== 'head' && g !== 'arm'; });
  const probe = (p) => { // nearest body vertex: signed distance + normal
    let best = 1e9, bv = -1;
    for (const v of ids) { const dx = p.x - pos[3 * v], dy = p.y - pos[3 * v + 1], dz = p.z - pos[3 * v + 2]; const d = dx * dx + dy * dy + dz * dz; if (d < best) { best = d; bv = v; } }
    const n = new THREE.Vector3(nrm[3 * bv], nrm[3 * bv + 1], nrm[3 * bv + 2]);
    return [(p.x - pos[3 * bv]) * n.x + (p.y - pos[3 * bv + 1]) * n.y + (p.z - pos[3 * bv + 2]) * n.z, n];
  };
  for (let c = 0; c <= cols; c++) {
    const f = c / cols, a = (f - 0.5) * Math.PI * 0.95;
    // top edge: an arc over the shoulders and behind the neck
    const p = new THREE.Vector3(Math.sin(a) * (L.x - Rr.x) * 0.62, N.y - 0.02 - Math.abs(Math.sin(a)) * 0.05, N.z - Math.cos(a) * 0.09);
    let sd = probe(p); p.addScaledVector(sd[1], 0.03 - sd[0]);
    const spread = Math.sin(a) * (o.spread ?? 0.16);
    for (let r = 0; r <= rows; r++) {
      if (r > 0) {
        p.y -= len / rows; p.x += spread / rows; p.z -= 0.004;
        for (let it = 0; it < 3; it++) { sd = probe(p); if (sd[0] < 0.035) p.addScaledVector(sd[1], 0.035 - sd[0]); }
      }
      P.push(p.x, p.y, p.z);
      const fr = r / rows;
      const wTop = 1 - THREE.MathUtils.smoothstep(fr, 0.0, 0.5);
      SI.push(bi.Spine2, bi.Spine1, bi.Hips, 0); SW.push(wTop * 0.8 + 0.2 * (1 - fr), (1 - wTop) * 0.5, (1 - wTop) * 0.5 + fr * 0.1, 0);
      E.push(Math.min(1, Math.min(r, rows - r, c, cols - c) / 2));
    }
  }
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const a = c * (rows + 1) + r, b = a + 1, d = a + rows + 1, e = d + 1;
    idx.push(a, b, d, b, e, d);
  }
  // normalise weights
  for (let i = 0; i < SW.length; i += 4) { const s = SW[i] + SW[i + 1] + SW[i + 2] || 1; SW[i] /= s; SW[i + 1] /= s; SW[i + 2] /= s; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(E, 1));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ materials
const TYPES = { linen: 0, wool: 1, leather: 2, mail: 3, plate: 4, padded: 5, fur: 6, velvet: 7 };
const matCache = new Map();
const SCALE = { linen: 0.045, wool: 0.06, velvet: 0.2, padded: 0.2, leather: 0.16, mail: 0.075, plate: 0.35, fur: 0.11 };
const AMP = { linen: 0.00018, wool: 0.00028, velvet: 0.0002, padded: 0.0035, leather: 0.0006, mail: 0.0013, plate: 0.0004, fur: 0.0025 };
const TEXC = new Map();
function clothTex(name) {
  if (!TEXC.has(name)) {
    const t = new THREE.TextureLoader().load(`./assets/char/cloth/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace;
    TEXC.set(name, t);
  }
  return TEXC.get(name);
}
export function clothMaterial(m) {
  const key = JSON.stringify(m);
  if (matCache.has(key)) return matCache.get(key);
  const type = TYPES[m.type || 'linen'];
  const metal = type === 3 || type === 4;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: metal ? 0.42 : 0.88, metalness: metal ? 0.85 : 0, side: THREE.DoubleSide });
  const u = {
    uColor: { value: new THREE.Color(m.color || '#7a6a55') }, uTrim: { value: new THREE.Color(m.trim || m.color || '#7a6a55') },
    uTrimW: { value: m.trim ? (m.trimWidth ?? 0.6) : 0 }, uType: { value: type }, uWear: { value: m.wear ?? 0.3 }, uPattern: { value: m.pattern ?? 0 },
    uColor2: { value: new THREE.Color(m.color2 || m.color || '#7a6a55') },
    uTex: { value: clothTex(m.type || 'linen') }, uScale: { value: SCALE[m.type || 'linen'] * (m.scale ?? 1) }, uAmp: { value: AMP[m.type || 'linen'] },
  };
  mat.customProgramCacheKey = () => 'ranvik-cloth';
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float edge; varying vec3 vRest; varying float vEdge;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vEdge = edge;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uColor, uTrim, uColor2; uniform float uTrimW, uWear, uScale, uAmp; uniform sampler2D uTex; uniform int uType, uPattern; varying vec3 vRest; varying float vEdge;
${NOISE_GLSL}
// triplanar 2D coordinate on the rest surface
vec2 tri(vec3 p, vec3 n){ vec3 a = abs(n); return a.x > a.y && a.x > a.z ? p.zy : (a.y > a.z ? p.xz : p.xy); }
`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  vec3 rn = normalize(cross(dFdx(vRest), dFdy(vRest)));
  vec2 uv = tri(vRest, rn);
  float aa = length(fwidth(vRest)) * 1.0;
  float hgt = 0.0;
  vec3 col = uColor;
  float n1 = fbm3(vRest * 9.0), n2 = vnoise(vRest * 70.0);
  // baked material texture, triplanar in bind-pose space: R = albedo, G = height
  vec3 bw = pow(abs(rn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
  vec3 sp = vRest / uScale;
  vec4 tx = texture2D(uTex, sp.zy) * bw.x + texture2D(uTex, sp.xz + 0.37) * bw.y + texture2D(uTex, sp.xy + 0.71) * bw.z;
  float fadeT = clamp(1.0 - aa / uScale * 6.0, 0.25, 1.0);
  hgt += (tx.g - 0.5) * uAmp * fadeT;
  col *= mix(0.85, tx.r * 1.12, fadeT * 0.9 + 0.1) * (0.92 + 0.14 * n1);
  if (uPattern == 1) { float st = step(0.5, fract(uv.x * 22.0)); col = mix(col, uColor2 * tx.r, st * 0.85); }
  if (uPattern == 2) { float ch = step(0.5, fract(uv.x * 14.0)) + step(0.5, fract(uv.y * 14.0)); col = mix(col, uColor2 * tx.r, mod(ch, 2.0) * 0.6); }
  if (uType == 7) col *= 0.8 + 0.4 * pow(1.0 - max(0.0, dot(normalize(vViewPosition), vNormal)), 2.0);
  if (uType == 2) col = mix(col, col * 1.3 + 0.03, smoothstep(0.55, 0.8, vnoise(vRest * 30.0)) * uWear * 0.5);
  if (uType == 4) col = mix(col, col * 0.55 + vec3(0.06, 0.04, 0.02), smoothstep(0.6, 0.85, n1) * uWear);
  float metalMask = tx.r;
  // folds along the garment
  hgt += (fbm3(vRest * vec3(18.0, 7.0, 18.0)) - 0.5) * 0.004 * (uType == 4 ? 0.0 : uType == 3 ? 0.4 : 1.0);
  // trim at the open edges
  if (uTrimW > 0.0 && vEdge >= 0.0) { float t = 1.0 - smoothstep(uTrimW * 0.55, uTrimW * 0.65, vEdge); col = mix(col, uTrim, t); }
  // grime and wear towards the hem
  col *= 1.0 - uWear * 0.25 * smoothstep(0.5, 0.9, fbm3(vRest * 5.0 + 3.0));
  if (vEdge < 0.0) col = vec3(0.55, 0.5, 0.42);       // buckle
  diffuseColor.rgb = col;
`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  if (uType == 4 || uType == 3) roughnessFactor = clamp(0.28 + 0.3 * n1 + uWear * 0.2 + (1.0 - metalMask) * 0.5, 0.2, 0.95);
  if (uType == 0 || uType == 1 || uType == 5 || uType == 6) roughnessFactor = 0.92;
  if (uType == 7) roughnessFactor = 0.75;
  if (uType == 2) roughnessFactor = 0.6 + 0.25 * n1;
  if (vEdge < 0.0) roughnessFactor = 0.35;
`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  if (vEdge < 0.0) metalnessFactor = 0.9;
`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
    float hx = dFdx(hgt), hy = dFdy(hgt);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (hx * r1 + hy * r2);
    normal = normalize(abs(det) * normal - grad);
  }
`);
  };
  mat.userData.u = u;
  matCache.set(key, mat);
  return mat;
}

// ------------------------------------------------------------------ outfit assembly
// outfit: [{ piece:'shirt'|'trousers'|..., mat:{type,color,trim}, ...options }]
const OFFS = { shirt: 0.009, trousers: 0.004, boots: 0.007, gloves: 0.003, cuirass: 0.02, pauldrons: 0.03, vambraces: 0.012, greaves: 0.012, helmet: 0.012, hood: 0.012, cap: 0.006 };
const RELAX = { trousers: 3 };
const HULL = {};
const DRAPE = { shirt: 3, cuirass: 3, trousers: 2, hood: 2 };
const BLUR = { cuirass: 0.035, helmet: 0.05, hood: 0.04, pauldrons: 0.04, greaves: 0.03, vambraces: 0.025 };
const SMOOTH = { shirt: 14, trousers: 8, boots: 14, gloves: 2, cuirass: 16, pauldrons: 12, vambraces: 8, greaves: 8, helmet: 16, hood: 10, cap: 10 };

// Clothes never show nipples: the areolae are filled with a smooth membrane (harmonic fill from the
// surrounding skin) before any garment is shaped.
let NIP = null, NIPSET = null;
// Fill the vertices in `ids` so the surface continues the curvature around them (bilaplacian
// smoothing): a nipple on a breast becomes part of a round dome instead of a flat patch.
function harmFill(P, ids, nbOf, iters) {
  for (let it = 0; it < iters; it++) for (const v of ids) {
    const nb = nbOf(v); let x = 0, y = 0, z = 0; for (const u of nb) { x += P[3 * u]; y += P[3 * u + 1]; z += P[3 * u + 2]; }
    const c = nb.length; P[3 * v] += (x / c - P[3 * v]) * 0.6; P[3 * v + 1] += (y / c - P[3 * v + 1]) * 0.6; P[3 * v + 2] += (z / c - P[3 * v + 2]) * 0.6;
  }
}
function bilapFill(P, ids, nbOf, iters = 200) {
  const inSet = new Set(ids);
  const lap = new Map();
  const L = (u) => { const nb = nbOf(u); let x = 0, y = 0, z = 0; for (const w of nb) { x += P[3 * w]; y += P[3 * w + 1]; z += P[3 * w + 2]; } const c = nb.length; return [x / c - P[3 * u], y / c - P[3 * u + 1], z / c - P[3 * u + 2]]; };
  for (let it = 0; it < iters; it++) {
    lap.clear();
    for (const v of ids) for (const u of nbOf(v)) if (!lap.has(u)) lap.set(u, L(u));
    for (const v of ids) {
      const nb = nbOf(v); let x = 0, y = 0, z = 0, lx = 0, ly = 0, lz = 0;
      for (const u of nb) { x += P[3 * u]; y += P[3 * u + 1]; z += P[3 * u + 2]; const l = lap.get(u); lx += l[0]; ly += l[1]; lz += l[2]; }
      const c = nb.length;
      // want L(v) = mean of neighbour laplacians  ->  v = avg(nb) - mean(L(nb))
      const tx = x / c - lx / c, ty = y / c - ly / c, tz = z / c - lz / c;
      P[3 * v] += (tx - P[3 * v]) * 0.5; P[3 * v + 1] += (ty - P[3 * v + 1]) * 0.5; P[3 * v + 2] += (tz - P[3 * v + 2]) * 0.5;
    }
  }
}
function flattenNipples(pos) {
  FACES = FACES || bodyFaces();
  if (!NIP) {
    const set = new Set(HD.A.nipples); const nb = new Map();
    for (let f = 0; f < FACES.length; f += 3) for (let a = 0; a < 3; a++) {
      const v = FACES[f + a]; if (!set.has(v)) continue;
      let L = nb.get(v); if (!L) nb.set(v, L = new Set());
      for (let b = 0; b < 3; b++) if (b !== a) L.add(FACES[f + b]);
    }
    NIP = [...nb.entries()].map(([v, L]) => [v, [...L]]);
  }
  if (!NIP.nbAll) {
    const all = new Map();
    for (let f = 0; f < FACES.length; f += 3) for (let a = 0; a < 3; a++) {
      const v = FACES[f + a]; let L = all.get(v); if (!L) all.set(v, L = new Set());
      for (let b = 0; b < 3; b++) if (b !== a) L.add(FACES[f + b]);
    }
    NIP.nbAll = new Map([...all].map(([k, v]) => [k, [...v]]));
  }
  const p = pos.slice();
  if (!NIP.grown) {
    const g = new Set(NIP.map(([v]) => v));

    NIP.grown = [...g];
  }
  bilapFill(p, NIP.grown, (u) => NIP.nbAll.get(u), 400);
  // crotch: a smooth harmonic patch, so trousers never show a bulge
  if (!NIP.crotch) {
    const g = new Set([...HD.A.crotch].filter((v) => NIP.nbAll.has(v)));
    for (let r = 0; r < 3; r++) for (const v of [...g]) for (const u of NIP.nbAll.get(v)) g.add(u);
    // only the front of the groin: the seam between the legs stays where it is
    const B = HD.A.base; let zc = 0, yc = 0; for (const v of HD.A.crotch) { zc += B[3 * v + 2]; yc += B[3 * v + 1]; } zc /= HD.A.crotch.length; yc /= HD.A.crotch.length;
    NIP.crotch = [...g].filter((v) => B[3 * v + 2] > zc - 0.03 && B[3 * v + 1] > yc - 0.045);
  }
  harmFill(p, NIP.crotch, (u) => NIP.nbAll.get(u), 300);
  return p;
}

export function buildOutfit(posIn, sk, outfit) {
  FACES = FACES || bodyFaces();
  NIPSET = NIPSET || new Set([...HD.A.nipples]);
  const pos = outfit.length ? flattenNipples(posIn) : posIn;
  const nrm = vertexNormals(pos, FACES);
  const meshes = [];
  const hidden = new Set(); // body faces covered by something opaque
  const order = outfit.slice().sort((a, b) => (a.offset ?? OFFS[a.piece] ?? 0.01) - (b.offset ?? OFFS[b.piece] ?? 0.01));
  const shells = [];
  for (const o of order) {
    if (['skirt', 'belt', 'cloak', 'boots'].includes(o.piece)) continue;
    const pred = region(o.piece, o);
    const sh = shell(pos, nrm, pred, { offset: o.offset ?? OFFS[o.piece], smooth: o.smooth ?? SMOOTH[o.piece], relax: o.relax ?? RELAX[o.piece], blur: o.blur ?? BLUR[o.piece], sole: o.piece === 'boots', hullSlices: o.hull ?? HULL[o.piece], cover: o.cover ?? true, drape: o.drape ?? DRAPE[o.piece], fill: NIPSET });
    if (!sh) continue;
    shells.push({ o, sh });
    for (const f of sh.faces) hidden.add(f);
  }
  // inner layers: drop faces fully covered by an outer layer
  for (let i = 0; i < shells.length; i++) {
    const outer = new Set(); for (let j = i + 1; j < shells.length; j++) for (const f of shells[j].sh.faces) outer.add(f);
    for (const f of shells[i].sh.list) if (outer.has(f)) shells[i].sh.drop.add(f);
  }
  // long skirts hide legs (and trouser legs) above the hem, so thighs never poke through
  const sk0 = outfit.filter((o) => o.piece === 'skirt' && !o.arc).sort((a, b) => (b.len ?? 0.3) - (a.len ?? 0.3))[0];
  if (sk0) {
    const I = info(); FACES = FACES || bodyFaces();
    const hemY = sk.heads.Hips.y + (sk0.top ?? 0.07) - (sk0.len ?? 0.3) + 0.06;
    const under = (v) => (I.grp[v] === 'thigh' || I.grp[v] === 'pelvis' || I.grp[v] === 'shin') && pos[3 * v + 1] > hemY && pos[3 * v + 1] < sk.heads.Hips.y - 0.02;
    const hideF = new Set();
    for (let f = 0; f < FACES.length; f += 3) if (under(FACES[f]) && under(FACES[f + 1]) && under(FACES[f + 2])) hideF.add(f / 3);
    for (const f of hideF) hidden.add(f);
    for (const { sh } of shells) for (const f of sh.list) if (hideF.has(f)) sh.drop.add(f);
  }
  for (const { o, sh } of shells) meshes.push({ geometry: sh.geometry, material: clothMaterial(o.mat || {}), piece: o.piece });
  for (const o of outfit) {
    if (o.piece === 'skirt') meshes.push({ geometry: skirtGeometry(pos, sk, { len: o.len ?? 0.3, offset: o.offset ?? 0.012, flare: o.flare, top: o.top, folds: o.folds, stiff: o.stiff, arc: o.arc }), material: clothMaterial(o.mat || {}), piece: 'skirt' });
    if (o.piece === 'belt') meshes.push({ geometry: bandGeometry(pos, sk, { y: sk.heads.Hips.y + (o.y ?? 0.06), h: o.h ?? 0.04, offset: o.offset ?? 0.016, buckle: o.buckle !== false }), material: clothMaterial(o.mat || { type: 'leather', color: '#4a3020' }), piece: 'belt' });
    if (o.piece === 'boots') {
      meshes.push({ geometry: bootGeometry(pos, sk, o), material: clothMaterial(o.mat || { type: 'leather', color: '#3a2618' }), piece: 'boots' });
      const pred = region('boots', { top: (o.top ?? 0.55) - 0.04 });
      for (let f = 0; f < FACES.length; f += 3) if (pred(FACES[f]) && pred(FACES[f + 1]) && pred(FACES[f + 2])) hidden.add(f / 3);
      for (const { sh } of shells) for (const f of sh.list) { const a = FACES[3 * f], b = FACES[3 * f + 1], c = FACES[3 * f + 2]; if (pred(a) && pred(b) && pred(c)) sh.drop.add(f); }
    }
    if (o.piece === 'cloak') meshes.push({ geometry: skirtGeometry(pos, sk, { topAbs: sk.heads.Neck.y - 0.015, len: o.len ?? 1.0, offset: o.offset ?? 0.035, flare: o.flare ?? 0.06, back: true, arc: o.arc ?? 0.44, folds: 0.05 }), material: clothMaterial(o.mat || {}), piece: 'cloak' });
  }
  for (const { sh } of shells) {
    if (!sh.drop.size) continue;
    const keep = []; sh.list.forEach((f, t) => { if (!sh.drop.has(f)) keep.push(sh.tri[3 * t], sh.tri[3 * t + 1], sh.tri[3 * t + 2]); });
    sh.geometry.setIndex(keep);
  }
  return { meshes, hidden, pos };
}

// Body index buffer without the covered faces.
export function bodyIndexWithout(geo, hidden, groupName = 'body') {
  const [s, c] = HD.meta.groups[groupName];
  const idx = geo.index.array; const g0 = geo.groups[0];
  const keep = [];
  for (let t = 0; t < c / 3; t++) if (!hidden.has(t)) keep.push(idx[g0.start + 3 * t], idx[g0.start + 3 * t + 1], idx[g0.start + 3 * t + 2]);
  return keep;
}
