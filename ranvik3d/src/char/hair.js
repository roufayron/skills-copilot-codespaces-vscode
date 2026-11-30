// Hair and beards as card strands grown from the scalp of each morphed head.
// Strands follow a comb field, fall under gravity and are pushed out of the body, then become
// textured ribbons skinned to Head / Neck / Spine2.
import * as THREE from 'three';
import { HD } from './human.js';
import { makeRng } from '../core/noise.js';
import { NOISE_GLSL } from './materials.js';

// ------------------------------------------------------------------ hairline (base-mesh coordinates)
const HC = { x: 0, y: 0.75, z: 0.03 };
const LINE = [[0, 0.800], [0.55, 0.795], [0.95, 0.782], [1.2, 0.745], [1.38, 0.752], [1.7, 0.752], [1.95, 0.70], [2.3, 0.66], [Math.PI, 0.652]];
export function hairlineY(x, z, recede = 0, sideburn = 0.5) {
  const th = Math.abs(Math.atan2(x, z - HC.z));
  let y = LINE[LINE.length - 1][1];
  for (let i = 0; i < LINE.length - 1; i++) {
    const [a, ya] = LINE[i], [b, yb] = LINE[i + 1];
    if (th <= b) { const t = (th - a) / (b - a); y = ya + (yb - ya) * (t * t * (3 - 2 * t)); break; }
  }
  // receding temples and crown
  y += recede * (0.03 * smooth(0.25, 0.9, th) * (1 - smooth(1.1, 1.3, th)) + 0.012 * (1 - smooth(0.0, 0.5, th)));
  // sideburns reach down in front of the ear
  y -= (sideburn - 0.5) * 0.04 * smooth(1.05, 1.2, th) * (1 - smooth(1.25, 1.35, th));
  return y;
}
function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
export function scalpMask(x, y, z, recede, sideburn) {
  if (y < 0.62) return 0;
  const ax = Math.abs(x);
  if (ax > 0.06 && y < 0.742 && y > 0.675 && z > 0.025 && z < 0.075) return 0; // ears
  return smooth(-0.004, 0.006, y - hairlineY(x, z, recede, sideburn));
}
export const HAIRLINE_GLSL = /* glsl */`
float hairlineY(vec3 p, float recede, float sideburn){
  float th = abs(atan(p.x, p.z - 0.03));
  float y;
  if (th < 0.55) y = mix(0.800, 0.795, smoothstep(0.0, 0.55, th));
  else if (th < 0.95) y = mix(0.795, 0.782, smoothstep(0.55, 0.95, th));
  else if (th < 1.2) y = mix(0.782, 0.745, smoothstep(0.95, 1.2, th));
  else if (th < 1.38) y = mix(0.745, 0.752, smoothstep(1.2, 1.38, th));
  else if (th < 1.7) y = 0.752;
  else if (th < 1.95) y = mix(0.752, 0.70, smoothstep(1.7, 1.95, th));
  else if (th < 2.3) y = mix(0.70, 0.66, smoothstep(1.95, 2.3, th));
  else y = mix(0.66, 0.652, smoothstep(2.3, 3.1416, th));
  y += recede * (0.03 * smoothstep(0.25, 0.9, th) * (1.0 - smoothstep(1.1, 1.3, th)) + 0.012 * (1.0 - smoothstep(0.0, 0.5, th)));
  y -= (sideburn - 0.5) * 0.04 * smoothstep(1.05, 1.2, th) * (1.0 - smoothstep(1.25, 1.35, th));
  return y;
}
float scalpMask(vec3 p, float recede, float sideburn){
  if (p.y < 0.62) return 0.0;
  if (abs(p.x) > 0.06 && p.y < 0.742 && p.y > 0.675 && p.z > 0.025 && p.z < 0.075) return 0.0;
  return smoothstep(-0.004, 0.006, p.y - hairlineY(p, recede, sideburn));
}
`;

// ------------------------------------------------------------------ strand texture atlas
let ATLAS = null;
function atlas() {
  if (ATLAS) return ATLAS;
  const W = 512, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); const rng = makeRng(77);
  g.clearRect(0, 0, W, H);
  const cols = 4, cw = W / cols;
  for (let k = 0; k < cols; k++) {
    // soft body so the card reads as a lock rather than separate lines
    const body = g.createLinearGradient(k * cw, 0, (k + 1) * cw, 0);
    body.addColorStop(0, 'rgba(200,200,200,0)'); body.addColorStop(0.25, 'rgba(200,200,200,0.55)'); body.addColorStop(0.75, 'rgba(200,200,200,0.55)'); body.addColorStop(1, 'rgba(200,200,200,0)');
    const tipFade = g.createLinearGradient(0, 0, 0, H);
    g.save(); g.beginPath(); g.rect(k * cw, 0, cw, H); g.clip();
    g.fillStyle = body; g.globalAlpha = k === 3 ? 0.3 : 0.6; g.fillRect(k * cw, 0, cw, H * 0.82); g.globalAlpha = 1;
    const n = [420, 320, 260, 380][k];
    for (let i = 0; i < n; i++) {
      const edge = rng(); const x0 = k * cw + cw * (0.5 + (edge - 0.5) * Math.abs(edge - 0.5) * 3.2 * 0.5 + (rng() - 0.5) * 0.5);
      const b = 0.72 + rng() * 0.28, len = 0.6 + rng() * 0.4, al = 0.5 + rng() * 0.5;
      const c8 = `${255 * b | 0},${255 * b | 0},${255 * b | 0}`;
      const grad = g.createLinearGradient(0, 0, 0, H * len);
      grad.addColorStop(0, `rgba(${c8},${al})`); grad.addColorStop(0.75, `rgba(${c8},${al * 0.9})`); grad.addColorStop(1, `rgba(${c8},0)`);
      g.strokeStyle = grad; g.lineWidth = 0.6 + rng() * 1.1;
      g.beginPath(); g.moveTo(x0, 0);
      const wv = (rng() - 0.5) * (k === 2 ? 10 : 4), ph = rng() * 6;
      for (let y = 8; y <= H * len; y += 8) g.lineTo(x0 + Math.sin(y / 50 + ph) * wv, y);
      g.stroke();
    }
    g.restore();
  }
  ATLAS = new THREE.CanvasTexture(c);
  ATLAS.colorSpace = THREE.SRGBColorSpace; ATLAS.anisotropy = 4;
  return ATLAS;
}

export function hairMaterial(color) {
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color), map: atlas(), alphaTest: 0.42, side: THREE.DoubleSide,
    roughness: 0.55, metalness: 0, anisotropy: 0.5, specularIntensity: 0.35, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(color).multiplyScalar(0.6),
  });
  return m;
}

// ------------------------------------------------------------------ styles
// Each style: per-root length (m), comb direction, gravity, lift, layers, density, card width.
const back = new THREE.Vector3(0, 0, -1), down = new THREE.Vector3(0, -1, 0);
export const HAIR_STYLES = {
  bald: null,
  cropped: { fur: 0.009, cards: false, len: () => 0.02, comb: () => new THREE.Vector3(0, -0.1, -1), lift: 0.02, grav: 0.1, layers: 1, density: 9000, width: 0.014, stiff: 0.9, offset: 0.002 },
  short: { fur: 0.012, cards: false, len: (p) => 0.045 + 0.02 * (p.z < 0 ? 1 : 0), comb: (p) => new THREE.Vector3(Math.sign(p.x) * 0.25, -0.15, -1), lift: 0.04, grav: 0.3, layers: 2, density: 6500, width: 0.018, stiff: 0.7, offset: 0.0025 },
  swept: { fur: 0.007, len: (p) => 0.1 + Math.max(0, -p.z) * 0.6, comb: () => back.clone().add(down.clone().multiplyScalar(0.12)), lift: 0.04, grav: 0.5, layers: 2, density: 5500, width: 0.02, stiff: 0.6, offset: 0.003 },
  shoulder: { fur: 0.006, len: (p) => 0.2 + (p.z < 0 ? 0.04 : 0) - Math.max(0, p.z - 0.09) * 1.5, comb: () => new THREE.Vector3(0, -0.6, -0.35), lift: 0.04, grav: 1, layers: 3, density: 5000, width: 0.02, stiff: 0.45, offset: 0.003, part: 0.012 },
  long: { fur: 0.006, len: (p) => 0.36 - Math.max(0, p.z - 0.09) * 2.5, comb: () => new THREE.Vector3(0, -0.6, -0.4), lift: 0.04, grav: 1, layers: 3, density: 5000, width: 0.02, stiff: 0.45, offset: 0.003, part: 0 },
  ponytail: { fur: 0.005, len: () => 0.3, comb: () => back.clone(), lift: 0.02, grav: 0.2, layers: 2, density: 5500, width: 0.018, stiff: 0.7, offset: 0.0025, gather: new THREE.Vector3(0, 0.735, -0.1) },
  warrior: { fur: 0.006, len: (p) => (Math.abs(p.x) < 0.035 ? 0.22 : 0.02), comb: (p) => (Math.abs(p.x) < 0.035 ? back.clone() : new THREE.Vector3(0, -0.4, -1)), lift: 0.03, grav: 0.8, layers: 2, density: 6500, width: 0.017, stiff: 0.6, offset: 0.0025 },
};
export const BEARD_STYLES = {
  none: null,
  short: { fur: () => 0.006 },
  full: { fur: (d) => 0.014 + Math.max(0, -d.y - 0.02) * 0.25 },
  long: { fur: (d) => 0.018 + Math.max(0, -d.y - 0.02) * 0.2, len: (d) => (d.y < -0.035 ? 0.04 + Math.max(0, -d.y - 0.035) * 2.4 : 0), density: 9000, width: 0.012, layers: 2 },
  chin: { fur: (d) => (Math.abs(d.x) < 0.03 || d.y > -0.01 ? 0.012 : 0.004), len: (d) => (Math.abs(d.x) < 0.025 && d.y < -0.035 ? 0.05 + Math.max(0, -d.y - 0.04) * 1.4 : 0), density: 12000, width: 0.011, layers: 2 },
  moustache: { fur: (d) => (d.y > -0.01 ? 0.012 : 0.003) },
};

// beard zone in base coordinates (same as the skin shader)
const MOUTH = new THREE.Vector3(0, 0.666, 0.145);
function beardZone(p) {
  const d = p.clone().sub(MOUTH); const ax = Math.abs(d.x);
  const side = smooth(0.072, 0.058, ax) || (ax < 0.058 ? 1 : 0);
  const topY = 0.016 + 0.02 * smooth(0.022, 0.055, ax) + 0.04 * smooth(0.058, 0.068, ax) * smooth(0.09, 0.075, p.z);
  const top = 1 - smooth(topY, topY + 0.012, d.y);
  const bottom = smooth(-0.105, -0.07, d.y);
  const front = smooth(-0.11, -0.07, d.z);
  const cheek = 1 - smooth(0, 0.012, d.y - 0.02 + 0.6 * Math.max(0, 0.045 - ax)) * smooth(0.022, 0.045, ax) * (1 - smooth(0.055, 0.064, ax));
  const lipGap = (ax < 0.03 && d.y > -0.012 && d.y < 0.006) ? 0 : 1;
  return (ax < 0.072 ? 1 : 0) * Math.min(side + (ax < 0.058 ? 1 : 0), 1) * top * bottom * front * (0.15 + 0.85 * cheek) * lipGap;
}

// ------------------------------------------------------------------ body collision grid
function bodyGrid(pos, nrm, ids) {
  const cs = 0.025, map = new Map();
  const key = (x, y, z) => ((Math.floor(x / cs) + 512) * 1024 + (Math.floor(y / cs) + 512)) * 1024 + (Math.floor(z / cs) + 512);
  for (const i of ids) { const k = key(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]); let a = map.get(k); if (!a) map.set(k, a = []); a.push(i); }
  return {
    // signed distance of p above the surface (along the nearest vertex normal) and that normal
    probe(p, out) {
      const cx = Math.floor(p.x / cs), cy = Math.floor(p.y / cs), cz = Math.floor(p.z / cs);
      let best = 1e9, bi = -1;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const a = map.get(((cx + dx + 512) * 1024 + (cy + dy + 512)) * 1024 + (cz + dz + 512)); if (!a) continue;
        for (const i of a) { const ex = p.x - pos[3 * i], ey = p.y - pos[3 * i + 1], ez = p.z - pos[3 * i + 2]; const d = ex * ex + ey * ey + ez * ez; if (d < best) { best = d; bi = i; } }
      }
      if (bi < 0) return 1;
      out.set(nrm[3 * bi], nrm[3 * bi + 1], nrm[3 * bi + 2]);
      return (p.x - pos[3 * bi]) * out.x + (p.y - pos[3 * bi + 1]) * out.y + (p.z - pos[3 * bi + 2]) * out.z;
    },
  };
}

// per-original-vertex normals of the morphed body
function vertexNormals(pos) {
  const { A, meta } = HD; const [s, c] = meta.groups.body;
  const n = new Float32Array(pos.length);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3();
  for (let t = s; t < s + c; t += 3) {
    const i = A.remap[A.index[t]], j = A.remap[A.index[t + 1]], k = A.remap[A.index[t + 2]];
    a.fromArray(pos, 3 * i); b.fromArray(pos, 3 * j).sub(a); d.fromArray(pos, 3 * k).sub(a); e.crossVectors(b, d);
    for (const v of [i, j, k]) { n[3 * v] += e.x; n[3 * v + 1] += e.y; n[3 * v + 2] += e.z; }
  }
  for (let v = 0; v < n.length; v += 3) { const l = Math.hypot(n[v], n[v + 1], n[v + 2]) || 1; n[v] /= l; n[v + 1] /= l; n[v + 2] /= l; }
  return n;
}

// sample root points on body triangles where weightFn(rest) > 0
function sampleRoots(pos, nrm, weightFn, density, rng) {
  const { A, meta } = HD; const [s, c] = meta.groups.body; const base = A.base;
  const roots = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), r = new THREE.Vector3();
  for (let t = s; t < s + c; t += 3) {
    const i = A.remap[A.index[t]], j = A.remap[A.index[t + 1]], k = A.remap[A.index[t + 2]];
    r.set((base[3 * i] + base[3 * j] + base[3 * k]) / 3, (base[3 * i + 1] + base[3 * j + 1] + base[3 * k + 1]) / 3, (base[3 * i + 2] + base[3 * j + 2] + base[3 * k + 2]) / 3);
    if (r.y < 0.55) continue;
    const w = weightFn(r); if (w <= 0.01) continue;
    a.fromArray(pos, 3 * i); b.fromArray(pos, 3 * j).sub(a); d.fromArray(pos, 3 * k).sub(a);
    const area = b.clone().cross(d).length() / 2;
    let n = area * density * w;
    while (n > 0) {
      if (n < 1 && rng() > n) break; n -= 1;
      let u = rng(), v = rng(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const p = a.clone().addScaledVector(b, u).addScaledVector(d, v);
      const q = new THREE.Vector3(base[3 * i], base[3 * i + 1], base[3 * i + 2]).multiplyScalar(1 - u - v)
        .add(new THREE.Vector3(base[3 * j], base[3 * j + 1], base[3 * j + 2]).multiplyScalar(u)).add(new THREE.Vector3(base[3 * k], base[3 * k + 1], base[3 * k + 2]).multiplyScalar(v));
      const nn = new THREE.Vector3().fromArray(nrm, 3 * i).multiplyScalar(1 - u - v).addScaledVector(new THREE.Vector3().fromArray(nrm, 3 * j), u).addScaledVector(new THREE.Vector3().fromArray(nrm, 3 * k), v).normalize();
      roots.push({ p, n: nn, rest: q, w });
    }
  }
  return roots;
}

// ------------------------------------------------------------------ strand growth + ribbon mesh
function growStrand(root, st, len, grid, rng, layer, extra) {
  const pts = [root.p.clone()];
  if (extra.gather) {
    // gathered hair: run along the head straight to the tie point
    const G = extra.gather, tn = new THREE.Vector3(), off = (st.offset ?? 0.003) + layer * 0.003;
    const n = Math.max(2, Math.ceil(root.p.distanceTo(G) / 0.012));
    for (let i = 1; i <= n; i++) {
      const p = root.p.clone().lerp(G, i / n);
      for (let it = 0; it < 3; it++) { const sd = grid.probe(p, tn); if (sd < off) p.addScaledVector(tn, off - sd); }
      pts.push(p);
    }
    return pts;
  }
  const seg = Math.max(2, Math.min(18, Math.ceil(len / 0.012)));
  const ds = len / seg;
  const tn = new THREE.Vector3();
  let dir = extra.comb.clone();
  dir.addScaledVector(root.n, -dir.dot(root.n)); // tangent to the scalp
  if (dir.lengthSq() < 1e-6) dir.set(0, -1, 0);
  dir.normalize().addScaledVector(root.n, st.lift ?? 0.2).normalize();
  const jitter = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(0.25);
  const minOff = (st.offset ?? 0.004) + layer * 0.004;
  let p = root.p.clone();
  for (let i = 1; i <= seg; i++) {
    const f = i / seg;
    const g = (st.grav ?? 0.5) * Math.pow(f, st.stiff ?? 0.6);
    const want = extra.comb.clone();
    if (!(p.y > extra.followY && extra.followY < 50)) { want.y -= 1.5; }
    dir.lerp(want.normalize(), 0.18).add(new THREE.Vector3(0, -g * 0.35, 0)).add(jitter.clone().multiplyScalar(0.12)).normalize();
    p = p.clone().addScaledVector(dir, ds);
    // hug the head while above followY, afterwards only keep outside the body
    const follow = p.y > extra.followY && extra.followY < 50 && !extra.gather;
    for (let it = 0; it < 2; it++) {
      const sd = grid.probe(p, tn);
      if (follow && sd < 0.03) { p.addScaledVector(tn, minOff - sd); dir.addScaledVector(tn, -dir.dot(tn)).normalize(); }
      else if (sd < minOff) { p.addScaledVector(tn, minOff - sd); dir.addScaledVector(tn, Math.max(0, -dir.dot(tn))).normalize(); }
    }
    pts.push(p);
  }
  return pts;
}

function ribbon(strands, joints) {
  // strands: [{pts, width, col}] -> BufferGeometry with uv, tangent, skinning
  let nv = 0, ni = 0;
  for (const s of strands) { nv += s.pts.length * 2; ni += (s.pts.length - 1) * 6; }
  const P = new Float32Array(nv * 3), UV = new Float32Array(nv * 2), T = new Float32Array(nv * 4), SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4);
  const I = new Uint32Array(ni);
  let v = 0, ii = 0;
  const side = new THREE.Vector3(), tan = new THREE.Vector3(), out = new THREE.Vector3();
  for (const s of strands) {
    const n = s.pts.length, base = v;
    for (let k = 0; k < n; k++) {
      const p = s.pts[k];
      tan.copy(s.pts[Math.min(n - 1, k + 1)]).sub(s.pts[Math.max(0, k - 1)]).normalize();
      out.copy(p).sub(joints.headC).normalize();
      side.crossVectors(tan, out); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
      const w = s.width * (1 - 0.55 * Math.pow(k / (n - 1), 2));
      const f = k / (n - 1);
      for (const sgn of [-1, 1]) {
        P[3 * v] = p.x + side.x * w * 0.5 * sgn; P[3 * v + 1] = p.y + side.y * w * 0.5 * sgn; P[3 * v + 2] = p.z + side.z * w * 0.5 * sgn;
        UV[2 * v] = s.col * 0.25 + (sgn < 0 ? 0.002 : 0.248); UV[2 * v + 1] = 1 - f * s.vLen;
        T[4 * v] = tan.x; T[4 * v + 1] = tan.y; T[4 * v + 2] = tan.z; T[4 * v + 3] = 1;
        // skinning: head above the neck joint, blend into neck and upper spine below
        const y = p.y;
        const wHead = smooth(joints.neckY - 0.02, joints.headY, y);
        const wSpine = 1 - smooth(joints.shoulderY - 0.1, joints.neckY - 0.03, y);
        const wNeck = Math.max(0, 1 - wHead - wSpine);
        SI[4 * v] = joints.head; SI[4 * v + 1] = joints.neck; SI[4 * v + 2] = joints.spine;
        SW[4 * v] = wHead; SW[4 * v + 1] = wNeck; SW[4 * v + 2] = wSpine;
        v++;
      }
    }
    for (let k = 0; k < n - 1; k++) {
      const a = base + 2 * k; I.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], ii); ii += 6;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  g.setAttribute('tangent', new THREE.BufferAttribute(T, 4));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function jointInfo(sk) {
  const ix = (n) => sk.bones.findIndex((b) => b.name === n);
  return {
    head: ix('Head'), neck: ix('Neck'), spine: ix('Spine2'),
    headY: sk.heads.Head.y + 0.02, neckY: sk.heads.Neck.y + 0.02, shoulderY: sk.heads.LeftArm.y,
    headC: sk.heads.Head.clone().add(new THREE.Vector3(0, 0.07, 0.02)),
    chinY: sk.heads.Head.y - 0.085,
  };
}

// Build hair (and beard) geometry for one morphed character. Returns BufferGeometry or null.
export function buildHair(pos, sk, look) {
  const st = HAIR_STYLES[look.hairStyle || 'short'];
  const bd = null; // facial hair is shading on the skin now (see beardZone in materials.js)
  if (!st && !bd) return null;
  const rng = makeRng((look.seed || 1) * 7919 + 13);
  const nrm = vertexNormals(pos);
  const { meta } = HD;
  const ids = new Set(); { const [s, c] = meta.groups.body; for (let t = s; t < s + c; t++) ids.add(HD.A.remap[HD.A.index[t]]); }
  const grid = bodyGrid(pos, nrm, ids);
  const J = jointInfo(sk);
  const strands = [];
  const recede = look.recede ?? 0, sideburn = look.sideburn ?? 0.5;
  if (st && st.cards !== false) {
    const roots = sampleRoots(pos, nrm, (r) => scalpMask(r.x, r.y, r.z, recede, sideburn), st.density * (look.hairDensity ?? 1), rng);
    for (const root of roots) {
      for (let layer = 0; layer < st.layers; layer++) {
        if (layer > 0 && rng() > 0.7) continue;
        const L = Math.max(0.006, st.len(root.rest) * (look.hairLength ?? 1) * (0.85 + rng() * 0.3));
        let comb = st.comb(root.rest).normalize();
        if (st.part !== undefined) comb = new THREE.Vector3(Math.sign(root.rest.x - st.part) || 1, 0, 0).multiplyScalar(0.7).add(new THREE.Vector3(0, -0.6, -0.35)).normalize();
        if (root.rest.z > 0.06 && (look.hairStyle === 'long' || look.hairStyle === 'shoulder')) comb.add(new THREE.Vector3(0, 0, 0.2)).normalize();
        const pts = growStrand(root, st, L, grid, rng, layer, { comb, followY: J.neckY + 0.05, gather: st.gather ? st.gather.clone().add(sk.heads.Head).sub(new THREE.Vector3(0, 0.6975, 0.0161)) : null });
        if (pts.length > 1) strands.push({ pts, width: st.width * (0.8 + rng() * 0.4), col: (rng() * 3) | 0, vLen: Math.min(1, 0.35 + L * 2.2) });
      }
    }
    if (st.gather) {
      const G = st.gather.clone().add(sk.heads.Head).sub(new THREE.Vector3(0, 0.6975, 0.0161));
      for (let i = 0; i < 150; i++) {
        const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * 0.02;
        const p0 = G.clone().add(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr * 0.8, -0.006));
        const root = { p: p0, n: new THREE.Vector3(0, -0.3, -1).normalize(), rest: p0 };
        const L = st.len() * (look.hairLength ?? 1) * (0.8 + rng() * 0.3);
        const pts = growStrand(root, { lift: 0.3, grav: 1, stiff: 0.3, offset: 0.006 }, L, grid, rng, 0, { comb: new THREE.Vector3(Math.cos(a) * 0.15, -1, -0.25).normalize(), followY: 99 });
        strands.push({ pts, width: st.width * (0.7 + rng() * 0.4), col: (rng() * 3) | 0, vLen: 1 });
      }
    }
  }
  if (bd && bd.len) {
    const roots = sampleRoots(pos, nrm, (r) => beardZone(r) * (r.y < 0.69 ? 1 : 0.6) * (bd.len(r.clone().sub(MOUTH)) > 0 ? 1 : 0), bd.density * (look.beardDensity ?? 1), rng);
    for (const root of roots) {
      const d = root.rest.clone().sub(MOUTH);
      for (let layer = 0; layer < bd.layers; layer++) {
        const L = bd.len(d) * (look.beardLength ?? 1) * (0.8 + rng() * 0.4);
        if (L < 0.004) continue;
        const comb = d.y > 0.0 && Math.abs(d.x) < 0.03 ? new THREE.Vector3(Math.sign(d.x) * 0.5, -1, 0.1) : new THREE.Vector3(0, -1, 0.15);
        const pts = growStrand(root, { lift: 0.02, grav: 0.6, stiff: 0.5, offset: 0.0015 }, L, grid, rng, layer, { comb: comb.normalize(), followY: J.chinY });
        strands.push({ pts, width: bd.width * (0.8 + rng() * 0.4), col: 3, vLen: Math.min(1, 0.3 + L * 3) });
      }
    }
  }
  const cards = strands.length ? ribbon(strands, J) : null;
  const fur = buildFur(pos, nrm, st, bd, look);
  return { cards, fur };
}

// ------------------------------------------------------------------ fur shells (beards, stubble, short hair, hair base)
const SHELLS = 16;
function buildFur(pos, nrm, st, bd, look) {
  const { A, meta, nv } = HD; const base = A.base;
  const recede = look.recede ?? 0, sideburn = look.sideburn ?? 0.5;
  const L = new Float32Array(nv), C = new Float32Array(nv * 3);
  const r = new THREE.Vector3();
  let any = false;
  for (let v = 0; v < nv; v++) {
    r.set(base[3 * v], base[3 * v + 1], base[3 * v + 2]);
    if (r.y < 0.55) continue;
    let len = 0;
    if (st) {
      const m = scalpMask(r.x, r.y, r.z, recede, sideburn);
      if (m > 0) { len = st.fur * (look.hairLength && st.cards === false ? look.hairLength : 1) * m; C[3 * v] = 0; C[3 * v + 1] = -0.25; C[3 * v + 2] = -0.6; if (r.z > 0.1) { C[3 * v + 1] = -0.1; C[3 * v + 2] = -0.8; } }
    }
    if (bd) {
      const z = beardZone(r);
      if (z > 0) {
        const d = r.clone().sub(MOUTH);
        const bl = bd.fur(d) * (look.beardLength ?? 1) * Math.min(1, z * 1.6);
        if (bl > len) { len = bl; C[3 * v] = d.y > 0 && Math.abs(d.x) < 0.03 ? Math.sign(d.x) * 0.4 : 0; C[3 * v + 1] = -0.9; C[3 * v + 2] = 0.15; }
      }
    }
    L[v] = len; if (len > 0) any = true;
  }
  if (!any) return null;
  const [s, c] = meta.groups.body;
  const tris = [];
  for (let t = s; t < s + c; t += 3) {
    const i = A.remap[A.index[t]], j = A.remap[A.index[t + 1]], k = A.remap[A.index[t + 2]];
    if (L[i] > 0 || L[j] > 0 || L[k] > 0) tris.push(i, j, k);
  }
  const local = new Map(); const verts = [];
  for (const v of tris) if (!local.has(v)) { local.set(v, verts.length); verts.push(v); }
  const n = verts.length, N = n * SHELLS;
  const P = new Float32Array(N * 3), NR = new Float32Array(N * 3), R = new Float32Array(N * 3), F = new Float32Array(N * 2), CB = new Float32Array(N * 3);
  const SI = new Uint16Array(N * 4), SW = new Float32Array(N * 4);
  for (let k = 0; k < SHELLS; k++) {
    const t = (k + 1) / SHELLS;
    for (let a = 0; a < n; a++) {
      const v = verts[a], o = k * n + a;
      for (let q = 0; q < 3; q++) { P[3 * o + q] = pos[3 * v + q]; NR[3 * o + q] = nrm[3 * v + q]; R[3 * o + q] = base[3 * v + q]; CB[3 * o + q] = C[3 * v + q]; }
      F[2 * o] = t; F[2 * o + 1] = L[v];
      for (let q = 0; q < 4; q++) { SI[4 * o + q] = A.skinIndex[4 * v + q]; SW[4 * o + q] = A.skinWeight[4 * v + q] / 255; }
    }
  }
  const I = new Uint32Array(tris.length * SHELLS);
  for (let k = 0; k < SHELLS; k++) for (let q = 0; q < tris.length; q++) I[k * tris.length + q] = k * n + local.get(tris[q]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(NR, 3));
  g.setAttribute('rest', new THREE.BufferAttribute(R, 3));
  g.setAttribute('fur', new THREE.BufferAttribute(F, 2));
  g.setAttribute('comb', new THREE.BufferAttribute(CB, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere(); g.boundingSphere.radius += 0.05;
  return g;
}

export function furMaterial(color, look = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  const u = { uColor: { value: new THREE.Color(color) }, uFreq: { value: look.furFreq ?? 1500 }, uCurl: { value: look.curl ?? 0.3 } };
  m.customProgramCacheKey = () => 'ranvik-fur';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 rest; attribute vec2 fur; attribute vec3 comb; varying vec3 vRest; varying vec2 vFur;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
  vRest = rest; vFur = fur;
  { vec3 nO = normalize(objectNormal);
    vec3 cO = comb;
    #ifdef USE_SKINNING
      cO = (skinMatrix * vec4(comb, 0.0)).xyz;
    #endif
    float h = fur.x * fur.y;
    vec3 dir = normalize(nO + cO * fur.x * 1.6);
    transformed += dir * h; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uColor; uniform float uFreq, uCurl; varying vec3 vRest; varying vec2 vFur;
${NOISE_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  if (vFur.y < 0.0008) discard;
  float t = vFur.x;
  vec3 q = vRest * uFreq + vec3(0.0, t * uCurl * 3.0, 0.0);
  float n = vnoise(q), n2 = vnoise(vRest * uFreq * 0.18 + 5.0);
  float strand = n * 0.78 + n2 * 0.22;
  float thr = mix(0.18, 0.9, pow(t, 0.8)) + (1.0 - smoothstep(0.0, 0.004, vFur.y)) * 0.25;
  if (strand < thr) discard;
  diffuseColor.rgb = uColor * mix(0.32, 1.05, t) * (0.85 + 0.3 * n2);
`);
  };
  m.userData.u = u;
  return m;
}
