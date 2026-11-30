// Figure sculpting: soft-tissue deformers placed on anatomical landmarks of each morphed body.
// Works like body sliders: every deformer has its own 0..1 (or -1..1) value, presets combine them.
// Coordinates: metres, y up, the body faces +z, the character's left side is +x.
import * as THREE from 'three';
import { HD } from './human.js';

export const FIGURE_SLIDERS = [
  // key, label, min, max
  ['posture', 'Осанка (прогиб)', 0, 1],
  ['glutes', 'Ягодицы', -0.5, 1],
  ['gluteLift', 'Подтянутость ягодиц', 0, 1],
  ['waist', 'Талия', -0.5, 1],
  ['hips', 'Бёдра', -0.5, 1],
  ['thighs', 'Полнота бёдер', -0.5, 1],
  ['breasts', 'Грудь', -0.5, 1],
  ['breastRound', 'Округлость груди', 0, 1],
  ['breastLift', 'Высота груди', -0.5, 1],
  ['breastGravity', 'Тяжесть груди', 0, 1],
  ['cleavage', 'Сведение груди', 0, 1],
  ['belly', 'Живот', -0.5, 1],
  ['shoulders', 'Узкие плечи', 0, 1],
  ['joints', 'Тонкие запястья и лодыжки', 0, 1],
  ['calves', 'Гладкие икры', 0, 1],
];

export const FIGURE_PRESETS = {
  none: {},
  slim: { posture: 0.6, glutes: 0.35, gluteLift: 0.6, waist: 0.5, hips: 0.25, thighs: 0.0, breasts: 0.15, breastRound: 0.8, breastLift: 0.3, breastGravity: 0.25, cleavage: 0.2, belly: -0.3, shoulders: 0.5, joints: 0.7, calves: 0.8 },
  curvy: { posture: 0.8, glutes: 0.8, gluteLift: 0.7, waist: 0.75, hips: 0.6, thighs: 0.35, breasts: 0.7, breastRound: 1, breastLift: 0.25, breastGravity: 0.45, cleavage: 0.4, belly: -0.2, shoulders: 0.4, joints: 0.7, calves: 0.9 },
  athletic: { posture: 0.6, glutes: 0.45, gluteLift: 0.8, waist: 0.45, hips: 0.3, thighs: 0.2, breasts: 0.25, breastRound: 0.9, breastLift: 0.45, breastGravity: 0.15, cleavage: 0.25, belly: -0.5, shoulders: 0.2, joints: 0.5, calves: 0.4 },
  petite: { posture: 0.5, glutes: 0.25, gluteLift: 0.6, waist: 0.45, hips: 0.15, thighs: -0.1, breasts: 0.0, breastRound: 0.8, breastLift: 0.4, breastGravity: 0.15, cleavage: 0.15, belly: -0.3, shoulders: 0.7, joints: 0.9, calves: 0.8 },
  full: { posture: 0.55, glutes: 0.8, gluteLift: 0.35, waist: 0.3, hips: 0.85, thighs: 0.8, breasts: 1, breastRound: 0.9, breastLift: 0.0, breastGravity: 0.75, cleavage: 0.5, belly: 0.25, shoulders: 0.3, joints: 0.4, calves: 0.6 },
};
export const PRESET_LABELS = { none: 'Естественная', slim: 'Стройная', curvy: 'Пышная', athletic: 'Спортивная', petite: 'Миниатюрная', full: 'Полная' };

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (x, c, w) => { const t = (x - c) / w; return t * t >= 1 ? 0 : (1 - t * t) * (1 - t * t); };
const gauss = (x, c, s) => Math.exp(-((x - c) * (x - c)) / (2 * s * s));

let BODY = null, BONE = null;
function bodyVerts() {
  if (!BODY) { const { A, meta } = HD; const [s, c] = meta.groups.body; const set = new Set(); for (let i = s; i < s + c; i++) set.add(A.remap[A.index[i]]); BODY = [...set]; }
  return BODY;
}
// dominant body part per vertex
function parts() {
  if (BONE) return BONE;
  const { A, meta, nv } = HD; const names = meta.bones.map((b) => b.name);
  const part = new Array(nv);
  for (let v = 0; v < nv; v++) {
    let best = -1, bw = -1;
    for (let k = 0; k < 4; k++) { const w = A.skinWeight[4 * v + k]; if (w > bw) { bw = w; best = A.skinIndex[4 * v + k]; } }
    const n = names[best] || '';
    part[v] = /Hand|ForeArm/.test(n) ? 'forearm' : /Arm/.test(n) ? 'arm' : /Shoulder/.test(n) ? 'shoulder' : /UpLeg/.test(n) ? 'thigh' : /Leg$/.test(n) ? 'shin' : /Foot|Toe/.test(n) ? 'foot' : n === 'Hips' ? 'pelvis' : /Spine/.test(n) ? 'torso' : /Neck|Head/.test(n) ? 'head' : 'other';
  }
  BONE = part; return part;
}
function normals(pos) {
  const { A, meta } = HD; const [s, c] = meta.groups.body; const n = new Float32Array(pos.length);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  for (let t = s; t < s + c; t += 3) {
    const i = A.remap[A.index[t]], j = A.remap[A.index[t + 1]], k = A.remap[A.index[t + 2]];
    a.fromArray(pos, 3 * i); b.fromArray(pos, 3 * j).sub(a); d.fromArray(pos, 3 * k).sub(a); b.cross(d);
    for (const v of [i, j, k]) { n[3 * v] += b.x; n[3 * v + 1] += b.y; n[3 * v + 2] += b.z; }
  }
  for (let v = 0; v < n.length; v += 3) { const l = Math.hypot(n[v], n[v + 1], n[v + 2]) || 1; n[v] /= l; n[v + 1] /= l; n[v + 2] /= l; }
  return n;
}
function mean(pos, ids) { const c = new THREE.Vector3(); for (const v of ids) { c.x += pos[3 * v]; c.y += pos[3 * v + 1]; c.z += pos[3 * v + 2]; } return c.multiplyScalar(1 / ids.length); }

// Apply the figure to `pos` in place. `sk` is the skeleton built from the same pos (landmarks).
export function sculptBody(pos, sk, fig, female) {
  if (!fig || !Object.keys(fig).some((k) => fig[k])) return pos;
  const F = (k) => fig[k] || 0;
  const P = parts(), ids = bodyVerts(), N = normals(pos);
  const H = sk.heads, ground = 0;
  const hipY = H.LeftUpLeg.y, hipX = Math.abs(H.LeftUpLeg.x), pelvisY = H.Hips.y;
  const s1 = H.Spine1.y, s2 = H.Spine2.y, kneeY = H.LeftLeg.y, ankleY = H.LeftFoot.y;
  const shoulderY = H.LeftArm.y, height = H.Head.y + 0.2;
  const D = new Float32Array(pos.length); // accumulated displacement
  const add = (v, x, y, z) => { D[3 * v] += x; D[3 * v + 1] += y; D[3 * v + 2] += z; };
  // --- landmarks found on the surface
  // glute apex per side: most posterior point near the hip joint height
  const glute = {};
  for (const sx of [-1, 1]) {
    let best = null, bz = 1e9;
    for (const v of ids) {
      const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2];
      if (Math.sign(x) !== sx || Math.abs(Math.abs(x) - hipX * 0.75) > 0.05 || Math.abs(y - (hipY - 0.03)) > 0.05) continue;
      if (P[v] !== 'pelvis' && P[v] !== 'thigh') continue;
      if (z < bz) { bz = z; best = v; }
    }
    glute[sx] = new THREE.Vector3().fromArray(pos, 3 * best);
  }
  // breast apex per side (nipples) and the chest wall under it
  const breast = {};
  for (const sx of [-1, 1]) {
    const core = [...HD.A.nipcore].filter((v) => Math.sign(pos[3 * v]) === sx);
    const apex = mean(pos, core);
    breast[sx] = { apex };
  }
  const tmp = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (const v of ids) {
    const part = P[v]; if (part === 'head') continue;
    const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2], ax = Math.abs(x), sx = Math.sign(x) || 1;
    nrm.fromArray(N, 3 * v);
    const trunk = part === 'torso' || part === 'pelvis' || part === 'shoulder';
    const trunkOrThigh = trunk || part === 'thigh';

    // ---------- posture: lumbar curve (small of the back goes in, the sacrum and glutes go back)
    if (F('posture') && trunkOrThigh && nrm.z < -0.2) {
      const lumbarY = pelvisY + (s1 - pelvisY) * 0.55;
      const w = bump(y, lumbarY, (s2 - pelvisY) * 0.55) * (1 - smooth(0.07, 0.14, ax)) * Math.min(1, -nrm.z * 1.6);
      add(v, 0, 0, w * 0.022 * F('posture'));
    }
    // chest lifts and comes forward a little, the lower belly tucks in
    if (F('posture') && trunk) {
      const wc = bump(y, s2 + 0.02, 0.16) * smooth(-0.2, 0.4, nrm.z);
      add(v, 0, wc * 0.004 * F('posture'), wc * 0.01 * F('posture'));
    }

    // ---------- glutes: round volume, lift and the fold underneath
    if (glute[sx] && (part === 'pelvis' || part === 'thigh' || part === 'torso') && nrm.z < 0.35) {
      const g = glute[sx];
      tmp.set(x - g.x, (y - g.y) / 1.15, (z - g.z) * 0.8);
      const r = 0.15 * (1 + 0.12 * F('glutes')); const d = tmp.length() / r;
      if (d < 1) {
        const w = (1 - d * d) ** 3 * smooth(0.35, -0.4, nrm.z);
        const amt = 0.03 * F('glutes');
        // push out along the normal, mostly backwards, a little outwards and up
        add(v, nrm.x * w * amt * 0.5 + sx * w * amt * 0.15, w * amt * 0.25, -w * amt * 0.9);
        // lift: the lower half moves up, so the round shape sits high
        const low = smooth(0.0, -0.09, y - g.y);
        add(v, 0, w * low * 0.016 * F('gluteLift'), -w * low * 0.006 * F('gluteLift'));
      }
      // gluteal fold: a crease just under the buttock, on the back of the thigh
      const foldY = g.y - 0.085 + 0.012 * F('gluteLift');
      if (nrm.z < -0.2 && Math.abs(ax - Math.abs(g.x)) < 0.075) {
        const w = gauss(y, foldY, 0.012) * (1 - smooth(0.04, 0.075, Math.abs(ax - Math.abs(g.x)))) * Math.min(1, -nrm.z * 1.5);
        add(v, 0, 0.003 * w * F('gluteLift'), 0.009 * w * (0.4 + F('gluteLift')));
      }
      // the crack between the buttocks gets deeper with volume
      if (ax < 0.03 && y < pelvisY + 0.04 && y > g.y - 0.09 && nrm.z < -0.3) {
        const w = (1 - ax / 0.03) * bump(y, g.y, 0.08);
        add(v, 0, 0, w * 0.01 * F('glutes'));
      }
    }

    // ---------- waist: narrower at the sides and back, smooth to ribs and hips
    if (F('waist') && trunk) {
      const waistY = pelvisY + (s2 - pelvisY) * 0.42;
      const w = bump(y, waistY, (s2 - pelvisY) * 0.62);
      const side = Math.min(1, ax / 0.12);
      add(v, -x * w * 0.13 * F('waist') * side, 0, -(z - H.Spine1.z) * w * 0.03 * F('waist'));
    }
    // ---------- hips: wider at the trochanters, rounded into the waist and thigh
    if (F('hips') && (part === 'pelvis' || part === 'thigh' || part === 'torso')) {
      const w = bump(y, hipY - 0.01, 0.13) * smooth(0.03, 0.11, ax) * smooth(-0.95, -0.3, -Math.abs(nrm.x));
      add(v, sx * w * 0.022 * F('hips'), 0, 0);
    }
    // ---------- thighs: fuller upper thighs (outer and front), knees stay slim
    if (F('thighs') && part === 'thigh') {
      const w = smooth(kneeY + 0.08, kneeY + 0.25, y) * (1 - smooth(hipY - 0.02, hipY + 0.06, y));
      const inner = ax < hipX * 0.75 ? 0.5 : 1;
      add(v, nrm.x * w * 0.012 * F('thighs') * inner, 0, nrm.z * w * 0.01 * F('thighs'));
    }
    // ---------- belly
    if (F('belly') && trunk && nrm.z > 0.3) {
      const w = bump(y, pelvisY + 0.07, 0.11) * (1 - smooth(0.05, 0.12, ax));
      add(v, 0, 0, w * 0.018 * F('belly'));
    }
    // ---------- shoulders: narrower deltoids and upper arms
    if (F('shoulders') && (part === 'shoulder' || part === 'arm') && y > shoulderY - 0.15) {
      const w = smooth(0.13, 0.19, ax);
      add(v, -sx * w * 0.012 * F('shoulders'), 0, 0);
    }
    // ---------- thin wrists and ankles, smooth calves
    if (F('joints') && part === 'forearm') {
      const wr = H.LeftHand.y, wrx = Math.abs(H.LeftHand.x);
      const d = Math.hypot(ax - wrx, y - wr);
      const w = 1 - smooth(0.0, 0.09, d);
      const cx = sx * wrx, cz = H.LeftHand.z;
      add(v, -(x - cx) * w * 0.14 * F('joints'), 0, -(z - cz) * w * 0.14 * F('joints'));
    }
    if ((F('joints') || F('calves')) && (part === 'shin' || part === 'foot')) {
      const cx = sx * Math.abs(H.LeftFoot.x), cz = H.LeftFoot.z;
      const wa = bump(y, ankleY + 0.03, 0.07);
      add(v, -(x - cx) * wa * 0.12 * F('joints'), 0, -(z - cz) * wa * 0.1 * F('joints') * (z > cz ? 0.4 : 1));
      // calves: fuller and rounder at the top, sleek towards the ankle
      const wc = bump(y, kneeY - 0.12, 0.1) * smooth(0.0, -0.4, nrm.z);
      add(v, nrm.x * wc * 0.004 * F('calves'), 0, -wc * 0.007 * F('calves'));
    }
  }

  // ---------- breasts (female): round dome, lift, gravity, cleavage
  if (female && (F('breasts') || F('breastRound') || F('breastLift') || F('breastGravity') || F('cleavage'))) {
    for (const sx of [-1, 1]) {
      const apex = breast[sx].apex;
      const R = 0.085 * (1 + 0.2 * Math.max(0, F('breasts')));
      // chest wall estimate: average of a ring of surface points around the breast
      const ring = ids.filter((v) => { const dx = pos[3 * v] - apex.x, dy = pos[3 * v + 1] - apex.y; const r = Math.hypot(dx, dy); return r > R * 0.95 && r < R * 1.1 && pos[3 * v + 2] > apex.z - 0.12 && P[v] !== 'arm'; });
      const wallZ = ring.length ? ring.reduce((a, v) => a + pos[3 * v + 2], 0) / ring.length : apex.z - 0.04;
      const h0 = Math.max(0.01, apex.z - wallZ);
      for (const v of ids) {
        if (Math.sign(pos[3 * v]) !== sx && Math.abs(pos[3 * v]) > 0.01) continue;
        const part = P[v]; if (part === 'arm' || part === 'head') continue;
        const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2];
        if (z < wallZ - 0.02) continue;
        const dx = x - apex.x, dy = y - apex.y; const rho = Math.hypot(dx * 1.05, dy) / R;
        if (rho >= 1.25) continue;
        const inside = Math.max(0, 1 - rho);
        const edge = 1 - smooth(0.85, 1.25, rho);
        const hCur = Math.max(0, z - wallZ);
        // target profile: a dome (sqrt) instead of a cone; volume scales the height
        const hVol = h0 * (1 + 0.5 * F('breasts'));
        const dome = hVol * Math.pow(Math.max(0, 1 - rho * rho), 0.5);
        let dz = (dome - hCur) * F('breastRound') * edge + (hVol - h0) * Math.pow(inside, 1.2) * (1 - F('breastRound'));
        // gravity: the lower half fills and sags, the upper slope flattens
        const lower = smooth(0.2, -0.8, dy / R), upper = smooth(-0.1, 0.8, dy / R);
        const gy = -0.012 * F('breastGravity') * edge * (0.4 + 0.6 * lower) * Math.min(1, hCur / Math.max(h0, 0.01) + 0.2);
        dz += 0.006 * F('breastGravity') * lower * edge - 0.006 * F('breastGravity') * upper * edge * inside;
        // lift
        const ly = 0.018 * F('breastLift') * edge * (0.5 + 0.5 * inside);
        // cleavage: the inner sides move towards the centre
        const cx = -sx * 0.008 * F('cleavage') * edge * smooth(0.6, -0.4, sx * dx / R) * inside;
        D[3 * v] += cx; D[3 * v + 1] += gy + ly; D[3 * v + 2] += dz;
      }
      // under-bust crease: a soft fold where the breast meets the ribs
      for (const v of ids) {
        if (Math.sign(pos[3 * v]) !== sx || P[v] === 'arm') continue;
        const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2];
        const dx = (x - apex.x) / R, dy = (y - apex.y) / R; const rr = Math.hypot(dx, dy);
        if (dy > -0.5 || rr < 0.85 || rr > 1.35 || z < wallZ - 0.03) continue;
        const w = bump(rr, 1.08, 0.22) * smooth(-0.5, -0.9, dy);
        D[3 * v + 2] -= w * 0.004 * (0.5 + F('breastGravity') + 0.5 * Math.max(0, F('breasts')));
      }
    }
  }
  // smooth the displacement field over the surface so no deformer leaves a seam
  const nb = neighbours();
  for (let it = 0; it < 7; it++) {
    const T = D.slice();
    for (const v of ids) {
      const L = nb[v]; if (!L) continue; let x = 0, y = 0, z = 0;
      for (const u of L) { x += T[3 * u]; y += T[3 * u + 1]; z += T[3 * u + 2]; }
      const c = L.length; D[3 * v] = (T[3 * v] + x / c) / 2; D[3 * v + 1] = (T[3 * v + 1] + y / c) / 2; D[3 * v + 2] = (T[3 * v + 2] + z / c) / 2;
    }
  }
  for (let i = 0; i < pos.length; i++) pos[i] += D[i];
  return pos;
}

let NB = null;
function neighbours() {
  if (NB) return NB;
  const { A, meta, nv } = HD; const [s, c] = meta.groups.body; const sets = new Array(nv);
  for (let t = s; t < s + c; t += 3) {
    const a = A.remap[A.index[t]], b = A.remap[A.index[t + 1]], d = A.remap[A.index[t + 2]];
    for (const [p, q] of [[a, b], [b, d], [d, a]]) { (sets[p] = sets[p] || new Set()).add(q); (sets[q] = sets[q] || new Set()).add(p); }
  }
  NB = sets.map((x) => (x ? [...x] : null));
  return NB;
}

// Anatomical refinements applied to every body (independent of the figure presets):
// shapely calves, slim ankles with the Achilles tendon and ankle bones, and (women) a sloped,
// rounded shoulder line instead of the square MakeHuman one.
export function refineBody(pos, sk, female) {
  const P = parts(), ids = bodyVerts(), N = normals(pos), H = sk.heads;
  const D = new Float32Array(pos.length);
  const nrm = new THREE.Vector3(), axis = new THREE.Vector3(), r = new THREE.Vector3(), q = new THREE.Vector3();
  for (const side of ['Left', 'Right']) {
    const sx = side === 'Left' ? 1 : -1;
    const knee = H[side + 'Leg'], ankle = H[side + 'Foot'];
    axis.copy(ankle).sub(knee); const L = axis.length(); axis.normalize();
    for (const v of ids) {
      if (P[v] !== 'shin' && P[v] !== 'foot') continue;
      if (Math.sign(pos[3 * v]) !== sx) continue;
      q.fromArray(pos, 3 * v).sub(knee);
      const t = q.dot(axis) / L; if (t < 0.02 || t > 1.04) continue;
      r.copy(q).addScaledVector(axis, -q.dot(axis)); const rad = r.length(); if (rad < 1e-4) continue;
      r.multiplyScalar(1 / rad);
      nrm.fromArray(N, 3 * v);
      const back = Math.max(0, -r.z), front = Math.max(0, r.z), medial = Math.max(0, -sx * r.x), lateral = Math.max(0, sx * r.x);
      let dr = 0;
      // calf muscle: full upper back of the shin, the inner head a bit lower and fuller
      dr += 0.003 * gauss(t, 0.27, 0.11) * back * (0.75 + 0.5 * medial);
      dr += 0.001 * gauss(t, 0.33, 0.1) * medial * (1 - front);
      // the shin stays lean at the front
      dr -= 0.003 * smooth(0.25, 0.7, t) * front * (1 - smooth(0.85, 1.0, t));
      // taper towards a slim ankle
      const taper = smooth(0.5, 0.82, t) * (1 - smooth(0.86, 0.98, t));
      dr -= rad * 0.1 * taper;
      // just under the knee: a little slimmer
      dr -= rad * 0.1 * gauss(t, 0.15, 0.1) * (1 - 0.3 * back);
      // slimmer calf muscle (back and sides of the upper shin)
      dr -= rad * 0.13 * gauss(t, 0.3, 0.13) * (0.35 + 0.65 * back) * (1 - 0.6 * front);
      // Achilles tendon: hollows either side of the tendon, the tendon itself stays
      const achil = smooth(0.7, 0.85, t) * (1 - smooth(0.97, 1.04, t));
      dr -= 0.003 * achil * back * (1 - Math.pow(Math.abs(r.x), 0.6) < 0.5 ? 1 : 0.35);
      // ankle bones: the inner one higher, the outer one lower
      dr += 0.0032 * gauss(t, 0.95, 0.025) * Math.pow(medial, 3);
      dr += 0.0032 * gauss(t, 0.985, 0.025) * Math.pow(lateral, 3);
      D[3 * v] += r.x * dr; D[3 * v + 1] += r.y * dr; D[3 * v + 2] += r.z * dr;
    }
  }
  let capMask = null;
  if (female) {
    const nk = H.Neck, la = H.LeftArm;
    const spanX = Math.abs(la.x) - 0.05;
    capMask = new Float32Array(HD.nv);
    for (const v of ids) {
      const part = P[v]; if (part !== 'shoulder' && part !== 'torso' && part !== 'arm' && part !== 'head') continue;
      const x = pos[3 * v], y = pos[3 * v + 1], z = pos[3 * v + 2], ax = Math.abs(x);
      if (y > nk.y + 0.04) continue;
      // trapezius slope: a smooth field in space (no dependence on the normal, so no edges)
      const f = smooth(0.05, 0.05 + spanX, ax);
      const w = smooth(la.y - 0.07, la.y + 0.06, y);
      D[3 * v + 1] -= 0.019 * f * w;
      // the outer corner of the shoulder sits lower and rounder
      const dc = Math.hypot(ax - Math.abs(la.x) - 0.015, y - la.y - 0.045);
      
      // mask of the shoulder cap (top of the deltoid) for the rounding pass below
      const d = Math.hypot(ax - Math.abs(la.x), (y - la.y - 0.02) * 1.1, (z - la.z) * 0.9);
      capMask[v] = Math.max(0, 1 - d / 0.13) ** 1.2;
    }
  }
  const nb = neighbours();
  for (let it = 0; it < 10; it++) {
    const T = D.slice();
    for (const v of ids) {
      const L = nb[v]; if (!L) continue; let x = 0, y = 0, z = 0;
      for (const u of L) { x += T[3 * u]; y += T[3 * u + 1]; z += T[3 * u + 2]; }
      const c = L.length; D[3 * v] = (T[3 * v] + x / c) / 2; D[3 * v + 1] = (T[3 * v + 1] + y / c) / 2; D[3 * v + 2] = (T[3 * v + 2] + z / c) / 2;
    }
  }
  for (let i = 0; i < pos.length; i++) pos[i] += D[i];
  if (capMask) {
    const T = new Float32Array(pos.length);
    const step = (lam) => {
      T.set(pos);
      for (const v of ids) {
        const m = capMask[v]; if (!m) continue; const L = nb[v]; if (!L) continue;
        let x = 0, y = 0, z = 0; for (const u of L) { x += T[3 * u]; y += T[3 * u + 1]; z += T[3 * u + 2]; }
        const c = L.length, k = lam * m;
        pos[3 * v] += (x / c - T[3 * v]) * k; pos[3 * v + 1] += (y / c - T[3 * v + 1]) * k; pos[3 * v + 2] += (z / c - T[3 * v + 2]) * k;
      }
    };
    for (let it = 0; it < 60; it++) { step(0.6); step(-0.61); }
  }
  return pos;
}

// Smooth the skin weights around the shoulder joints. With the arms lowered from the A-pose, linear
// blend skinning folds the top of the shoulder into a corner; diffusing the weights between the
// clavicle and the upper arm turns that fold into a round deltoid.
export function smoothShoulderWeights(geo, pos, sk) {
  const { A, nv } = HD; const ids = bodyVerts(); const nb = neighbours();
  const mask = new Float32Array(nv);
  for (const side of ['Left', 'Right']) {
    const a = sk.heads[side + 'Arm'];
    for (const v of ids) {
      const d = Math.hypot(pos[3 * v] - a.x, (pos[3 * v + 1] - a.y) * 0.9, (pos[3 * v + 2] - a.z) * 0.9);
      mask[v] = Math.max(mask[v], Math.max(0, 1 - d / 0.11));
    }
  }
  // sparse weights per original vertex
  let W = new Array(nv);
  for (let v = 0; v < nv; v++) {
    const m = new Map(); for (let k = 0; k < 4; k++) { const w = A.skinWeight[4 * v + k] / 255; if (w > 0) m.set(A.skinIndex[4 * v + k], (m.get(A.skinIndex[4 * v + k]) || 0) + w); }
    W[v] = m;
  }
  for (let it = 0; it < 30; it++) {
    const N = W.slice();
    for (const v of ids) {
      const m = mask[v]; if (!m || !nb[v]) continue;
      const acc = new Map();
      for (const u of nb[v]) for (const [b, w] of W[u]) acc.set(b, (acc.get(b) || 0) + w / nb[v].length);
      const out = new Map();
      const k = 0.5 * m;
      for (const [b, w] of W[v]) out.set(b, w * (1 - k));
      for (const [b, w] of acc) out.set(b, (out.get(b) || 0) + w * k);
      N[v] = out;
    }
    W = N;
  }
  const si = geo.attributes.skinIndex.array, sw = geo.attributes.skinWeight.array;
  for (let r = 0; r < HD.nr; r++) {
    const v = A.remap[r]; if (!mask[v]) continue;
    const top = [...W[v]].sort((p, q) => q[1] - p[1]).slice(0, 4); const s = top.reduce((a, x) => a + x[1], 0) || 1;
    for (let k = 0; k < 4; k++) { si[4 * r + k] = top[k] ? top[k][0] : 0; sw[4 * r + k] = top[k] ? top[k][1] / s : 0; }
  }
  geo.attributes.skinIndex.needsUpdate = true; geo.attributes.skinWeight.needsUpdate = true;
  return W;
}

// Pose-space correction for the shoulders: skin the body into the idle pose, round the shoulder
// caps there (masked Taubin smoothing), and bake the change back into the bind shape.
export function correctShoulders(pos, geo, sk, clip) {
  const { A, nv, nr } = HD; const ids = bodyVerts(); const nb = neighbours();
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  const root = sk.bones[0]; const parent0 = root.parent;
  mesh.add(root); mesh.bind(sk.skeleton);
  const mixer = new THREE.AnimationMixer(mesh); mixer.clipAction(clip).play(); mixer.setTime(0);
  mesh.updateMatrixWorld(true); sk.skeleton.update();
  // one render vertex per original vertex
  const rep = new Int32Array(nv).fill(-1); for (let r = 0; r < nr; r++) if (rep[A.remap[r]] < 0) rep[A.remap[r]] = r;
  const mask = new Float32Array(nv);
  for (const side of ['Left', 'Right']) {
    const a = sk.heads[side + 'Arm'];
    for (const v of ids) {
      const d = Math.hypot(pos[3 * v] - a.x, (pos[3 * v + 1] - a.y - 0.02), (pos[3 * v + 2] - a.z) * 0.9);
      mask[v] = Math.max(mask[v], Math.max(0, 1 - d / 0.12) ** 1.3);
    }
  }
  const S = new Float32Array(nv * 3); const t = new THREE.Vector3();
  const act = ids.filter((v) => mask[v] > 0 || (nb[v] && nb[v].some((u) => mask[u] > 0)));
  for (const v of act) { mesh.getVertexPosition(rep[v], t); S[3 * v] = t.x; S[3 * v + 1] = t.y; S[3 * v + 2] = t.z; }
  const S0 = S.slice(); const T = new Float32Array(S.length);
  // deltoid cap: in the posed shape, push the top-outer shoulder gently outwards into a round dome
  for (const side of ['Left', 'Right']) {
    const sx = side === 'Left' ? 1 : -1;
    const J = new THREE.Vector3(); sk.byName[side + 'Arm'].getWorldPosition(J);
    const cap = J.clone().add(new THREE.Vector3(sx * 0.02, 0.035, 0));
    for (const v of act) {
      if (Math.sign(S[3 * v]) !== sx) continue;
      const px = S[3 * v], py = S[3 * v + 1], pz = S[3 * v + 2];
      const d = Math.hypot(px - cap.x, (py - cap.y) * 0.85, (pz - cap.z) * 1.1); if (d > 0.11) continue;
      const f = 1 - d / 0.11, w = f * f * (3 - 2 * f);
      const ox = px - J.x, oy = py - J.y, oz = pz - J.z, ol = Math.hypot(ox, oy, oz) || 1;
      const amt = 0.0065;
      S[3 * v] += ox / ol * amt * w; S[3 * v + 1] += oy / ol * amt * w; S[3 * v + 2] += oz / ol * amt * w * 0.6;
    }
  }
  const step = (lam) => {
    T.set(S);
    for (const v of act) {
      const m = mask[v]; if (!m || !nb[v]) continue; let x = 0, y = 0, z = 0;
      for (const u of nb[v]) { x += T[3 * u]; y += T[3 * u + 1]; z += T[3 * u + 2]; }
      const c = nb[v].length, k = lam * m;
      S[3 * v] += (x / c - T[3 * v]) * k; S[3 * v + 1] += (y / c - T[3 * v + 1]) * k; S[3 * v + 2] += (z / c - T[3 * v + 2]) * k;
    }
  };
  for (let it = 0; it < 60; it++) { step(0.6); step(-0.61); }
  // bring each change back to bind space with the inverse of the vertex's blended skin matrix
  const M = new THREE.Matrix4(), B = new THREE.Matrix4(), d = new THREE.Vector3();
  const P = geo.attributes.position.array, si = geo.attributes.skinIndex.array, sw = geo.attributes.skinWeight.array;
  const bones = sk.skeleton.bones, inv = sk.skeleton.boneInverses;
  const delta = new Float32Array(nv * 3);
  for (const v of act) {
    if (!mask[v]) continue; const r = rep[v];
    M.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = sw[4 * r + k]; if (!w) continue;
      B.multiplyMatrices(bones[si[4 * r + k]].matrixWorld, inv[si[4 * r + k]]);
      for (let e = 0; e < 16; e++) M.elements[e] += B.elements[e] * w;
    }
    M.premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix);
    const m3 = new THREE.Matrix3().setFromMatrix4(M).invert();
    d.set(S[3 * v] - S0[3 * v], S[3 * v + 1] - S0[3 * v + 1], S[3 * v + 2] - S0[3 * v + 2]).applyMatrix3(m3);
    delta[3 * v] = d.x; delta[3 * v + 1] = d.y; delta[3 * v + 2] = d.z;
  }
  { let mx = 0, ms = 0; for (const v of act) { mx = Math.max(mx, Math.hypot(delta[3*v], delta[3*v+1], delta[3*v+2])); ms = Math.max(ms, Math.hypot(S[3*v]-S0[3*v], S[3*v+1]-S0[3*v+1], S[3*v+2]-S0[3*v+2])); }  }
  for (let v = 0; v < nv; v++) { pos[3 * v] += delta[3 * v]; pos[3 * v + 1] += delta[3 * v + 1]; pos[3 * v + 2] += delta[3 * v + 2]; }
  for (let r = 0; r < nr; r++) { const o = A.remap[r]; P[3 * r] += delta[3 * o]; P[3 * r + 1] += delta[3 * o + 1]; P[3 * r + 2] += delta[3 * o + 2]; }
  geo.attributes.position.needsUpdate = true;
  // restore the skeleton for the real mesh
  mixer.stopAllAction(); sk.skeleton.pose();
  if (parent0) parent0.add(root); else mesh.remove(root);
}

// Narrower shoulders: the whole arm (with its joints and helper geometry) moves towards the body,
// the shoulder girdle follows with a smooth falloff so the neck-to-arm line stays one curve.
// The skeleton must be rebuilt from pos afterwards.
export function narrowShoulders(pos, sk, amt) {
  if (!amt) return pos;
  const P = parts(), H = sk.heads; const la = H.LeftArm, nk = H.Neck;
  const ax0 = 0.035, ax1 = Math.abs(la.x) + 0.01;
  for (let v = 0; v < HD.nv; v++) {
    const part = P[v]; if (part === 'head' || part === 'shin' || part === 'foot' || part === 'thigh' || part === 'pelvis') continue;
    const x = pos[3 * v], y = pos[3 * v + 1], ax = Math.abs(x);
    let w;
    if (part === 'arm' || part === 'forearm') w = 1;
    else {
      const fx = smooth(ax0, ax1, ax);
      const fy = smooth(la.y - 0.2, la.y - 0.04, y) * (1 - smooth(nk.y, nk.y + 0.06, y));
      w = fx * fy;
    }
    if (w > 0) pos[3 * v] -= Math.sign(x) * amt * w;
  }
  return pos;
}
