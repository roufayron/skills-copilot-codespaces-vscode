import * as THREE from 'three';
import { Builder, addCollider, COLLIDERS, pyramidRoof } from './builder.js';
import { house, landmark, DOORS, LIGHTS, SIGNS } from './buildings.js';
import { CITY, WALL_PTS, GATES, STREETS, PLAZAS, LANDMARKS, NAMED_HOUSES, insideCity } from './layout.js';
import { makeRng, segDist } from '../core/noise.js';

const GATE_IDX = { 0: 'E', 12: 'S', 24: 'W', 36: 'N' };
const GATE_HALF = 4.6;

// --- 2D rectangle overlap (SAT) -------------------------------------------
function corners(r) {
  const c = Math.cos(r.rot), s = Math.sin(r.rot);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [r.x + a * r.hw * c + b * r.hd * s, r.z - a * r.hw * s + b * r.hd * c]);
}
function overlap(a, b) {
  const A = corners(a), B = corners(b);
  for (const P of [A, B]) for (let i = 0; i < 4; i++) {
    const p0 = P[i], p1 = P[(i + 1) % 4];
    const nx = p1[1] - p0[1], nz = p0[0] - p1[0];
    let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
    for (const q of A) { const d = q[0] * nx + q[1] * nz; amin = Math.min(amin, d); amax = Math.max(amax, d); }
    for (const q of B) { const d = q[0] * nx + q[1] * nz; bmin = Math.min(bmin, d); bmax = Math.max(bmax, d); }
    if (amax < bmin || bmax < amin) return false;
  }
  return true;
}

export function buildCity() {
  const rng = makeRng(486);
  const B = new Builder();
  const W = B.frame(0, 0, 0, 0);
  const foot = []; // occupied rectangles {x,z,hw,hd,rot}

  // ---------------- walls, towers, gates ----------------
  const n = WALL_PTS.length;
  for (let i = 0; i < n; i++) {
    let [ax, az] = WALL_PTS[i], [bx, bz] = WALL_PTS[(i + 1) % n];
    let dx = bx - ax, dz = bz - az; let L = Math.hypot(dx, dz); const ux = dx / L, uz = dz / L;
    if (GATE_IDX[i] !== undefined) { ax += ux * GATE_HALF; az += uz * GATE_HALF; }
    if (GATE_IDX[(i + 1) % n] !== undefined) { bx -= ux * GATE_HALF; bz -= uz * GATE_HALF; }
    dx = bx - ax; dz = bz - az; L = Math.hypot(dx, dz);
    const th = Math.atan2(-dz, dx);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const { wallH: H, wallT: T } = CITY;
    W.box('wallStone', mx, H / 2 - 1, mz, L + 0.6, H + 2, T, { y: th });
    W.box('plinth', mx, 0.2, mz, L + 0.8, 1.6, T + 1.4, { y: th });
    // outer and inner parapets with merlons (outer = away from centre)
    const nx = -uz, nz = ux; const out = (mx * nx + mz * nz) > 0 ? 1 : -1;
    for (const side of [out, -out]) {
      const ox = nx * side * (T / 2 - 0.25), oz = nz * side * (T / 2 - 0.25);
      W.box('wallStone', mx + ox, H + 0.45, mz + oz, L + 0.6, 0.9, 0.5, { y: th });
      if (side === out) {
        const m = Math.floor(L / 2.2);
        for (let k = 0; k < m; k++) {
          const t = (k + 0.5) / m - 0.5;
          W.box('wallStone', mx + ox + ux * t * L, H + 1.35, mz + oz + uz * t * L, 1.1, 0.9, 0.5, { y: th });
        }
      }
    }
    addCollider(mx, mz, L / 2 + 0.3, T / 2 + 0.6, -th, 'wall');
  }
  // towers every 4th vertex (not at gates)
  for (let i = 2; i < n; i += 4) {
    if (GATE_IDX[i] !== undefined) continue;
    const [x, z] = WALL_PTS[i];
    W.cyl('wallStone', x, 7.5, z, 4.2, 4.6, 17, 20);
    W.cyl('wallStone', x, 16.4, z, 4.8, 4.6, 1.2, 20);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; W.box('wallStone', x + Math.cos(a) * 4.5, 17.5, z + Math.sin(a) * 4.5, 1.2, 1.0, 0.6, { y: -a + Math.PI / 2 }); }
    if (i % 8 === 2) W.cyl('roof', x, 20.2, z, 0.2, 5.2, 6.4, 20);
    for (let k = 0; k < 3; k++) { const a = Math.atan2(z, x); W.box('glass', x + Math.cos(a) * 4.45, 8 + k * 3.2, z + Math.sin(a) * 4.45, 0.3, 1.2, 0.3, { y: -a }); }
    addCollider(x, z, 4.6, 4.6, 0, 'tower');
  }
  // gatehouses
  for (const g of GATES) {
    const a = g.a; const tx = -Math.sin(a), tz = Math.cos(a); // tangent along wall
    const rot = Math.atan2(Math.cos(a), Math.sin(a)); // frame +z points outward... adjust below
    const f = B.frame(g.x, 0, g.z, -a + Math.PI / 2); // local +z = outward (radial)
    for (const s of [-1, 1]) {
      f.box('wallStone', s * 7.2, 8.5, 0, 5.4, 19, 9);
      f.box('wallStone', s * 7.2, 18.4, 0, 6.0, 0.8, 9.6);
      for (let k = 0; k < 3; k++) f.box('wallStone', s * 7.2 + (k - 1) * 2, 19.3, 4.5, 1.1, 1.0, 0.6);
      f.collider(s * 7.2, 0, 5.4, 9, 'gate');
      pyramidRoof(f, 'roof', s * 7.2, 18.8, 0, 5.4, 4.2, 0.5);
    }
    f.box('wallStone', 0, 13.2, 0, 9.2, 8.4, 9);
    f.box('wallStone', 0, 9.3, 4.2, 9.4, 0.6, 1.0);
    for (let k = 0; k < 7; k++) f.box('iron', -3.6 + k * 1.2, 10.6, 3.6, 0.12, 2.0, 0.12); // raised portcullis
    f.box('iron', 0, 9.7, 3.6, 8.0, 0.14, 0.14);
    // passage floor and closed gate leaves (Skyrim-style location door)
    f.box('cobble', 0, 0.06, 0, 9.0, 0.12, 9.2);
    for (const s of [-1, 1]) {
      f.box('door', s * 2.2, 4.4, 1.2, 4.3, 8.6, 0.35);
      for (const yy of [1.4, 4.4, 7.4]) f.box('iron', s * 2.2, yy, 1.42, 4.3, 0.22, 0.08);
      for (let k = 0; k < 4; k++) f.box('iron', s * (0.6 + k * 1.05), 4.4, 1.42, 0.08, 8.4, 0.06);
    }
    f.box('iron', 0, 4.4, 1.48, 0.14, 1.1, 0.14);
    f.collider(0, 1.2, 9.2, 1.2, 'gatedoor');
    const out = f.world(0, 0, 6.2), inn = f.world(0, 0, -5.2);
    const outArr = f.world(0, 0, 8.4), innArr = f.world(0, 0, -7.6);
    const radial = [Math.cos(a), Math.sin(a)];
    DOORS.push({ x: out.x, z: out.z, rot: f.rot, label: 'Ранвик', verb: 'Войти', target: 'loc:city', space: 'exterior', arrive: { x: innArr.x, z: innArr.z, dx: -radial[0], dz: -radial[1] }, gate: g.id });
    DOORS.push({ x: inn.x, z: inn.z, rot: f.rot + Math.PI, label: 'Окрестности Ранвика', verb: 'Выйти', target: 'loc:exterior', space: 'city', arrive: { x: outArr.x, z: outArr.z, dx: radial[0], dz: radial[1] }, gate: g.id });
    // banners on the outer face (three banners in the south, per the treaty)
    SIGNS.push({ ...f.world(0, 14.8, 4.62), rot: f.rot, kind: 'gate', gate: g.id });
    LIGHTS.push(f.world(-4.8, 4.0, 5.0), f.world(4.8, 4.0, 5.0));
    g.frameRot = f.rot;
  }

  // ---------------- streets & plazas ----------------
  STREETS.forEach((s, si) => {
    const y = 0.05 + si * 0.003;
    let acc = 0;
    for (let i = 0; i < s.pts.length - 1; i++) {
      const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1];
      const L = Math.hypot(bx - ax, bz - az); const nx = -(bz - az) / L * s.w / 2, nz = (bx - ax) / L * s.w / 2;
      const v = [[ax - nx, y, az - nz], [ax + nx, y, az + nz], [bx + nx, y, bz + nz], [bx - nx, y, bz - nz]];
      W.mesh('cobble', v, [0, 1, 2, 0, 2, 3], [[0, acc], [s.w, acc], [s.w, acc + L], [0, acc + L]]);
      acc += L;
      foot.push({ x: (ax + bx) / 2, z: (az + bz) / 2, hw: L / 2 + 1, hd: s.w / 2 + 0.8, rot: -Math.atan2(-(bz - az), bx - ax), street: true });
    }
  });
  PLAZAS.forEach((p, i) => {
    const y = 0.09 + i * 0.002;
    W.mesh(p.tex, p.pts.map(([x, z]) => [x, y, z]), [0, 2, 1, 0, 3, 2], p.pts.map(([x, z]) => [x, z]));
    const xs = p.pts.map((q) => q[0]), zs = p.pts.map((q) => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    foot.push({ x: cx, z: cz, hw: (Math.max(...xs) - Math.min(...xs)) / 2 + 1, hd: (Math.max(...zs) - Math.min(...zs)) / 2 + 1, rot: 0, plaza: true });
  });

  // ---------------- landmarks ----------------
  for (const L of LANDMARKS) {
    landmark(B, L, rng);
    const extra = L.kind === 'temple' ? 6 : L.kind === 'townhall' ? 6 : L.kind === 'auction' ? 9 : L.kind === 'forge' || L.kind === 'workshop' ? 5 : 1;
    // footprint grows toward the door side
    const c = Math.cos(L.rot), s = Math.sin(L.rot);
    const off = extra / 2;
    foot.push({ x: L.x + s * off, z: L.z + c * off, hw: L.w / 2 + 1.5, hd: L.d / 2 + 1.5 + off, rot: -L.rot, landmark: true });
  }
  // fountain on the market square
  fountain(W, 0, 6);
  foot.push({ x: 0, z: 6, hw: 5, hd: 5, rot: 0 });

  // ---------------- named houses then fillers ----------------
  for (const [label, x, z, rot] of NAMED_HOUSES) {
    const w = 8 + rng() * 2, d = 8 + rng() * 2;
    const r = { x, z, hw: w / 2 + 0.6, hd: d / 2 + 0.6, rot: -rot };
    house(B, { x, z, w, d, rot, floors: 2 + (rng() < 0.4 ? 1 : 0), rng, label });
    foot.push(r);
  }
  const canPlace = (r, gap = 1.2) => {
    const g = { ...r, hw: r.hw + gap, hd: r.hd + gap };
    for (const q of foot) if (overlap(g, q)) return false;
    for (const [cx, cz] of corners(r)) if (!insideCity(cx, cz, 9)) return false;
    return true;
  };
  // along streets
  let placed = 0;
  for (const s of STREETS) {
    for (let i = 0; i < s.pts.length - 1; i++) {
      const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1];
      const L = Math.hypot(bx - ax, bz - az); const ux = (bx - ax) / L, uz = (bz - az) / L;
      for (const side of [1, -1]) {
        const nx = -uz * side, nz = ux * side;
        let t = 2 + rng() * 2;
        while (t < L - 4) {
          const w = 7 + rng() * 4.5, d = 8 + rng() * 3.5;
          const cx = ax + ux * (t + w / 2), cz = az + uz * (t + w / 2);
          const off = s.w / 2 + 1.6 + d / 2;
          const x = cx + nx * off, z = cz + nz * off;
          const rot = Math.atan2(-nx, -nz);
          const r = { x, z, hw: w / 2, hd: d / 2, rot: -rot };
          if (canPlace(r, 0.25)) {
            house(B, { x, z, w, d, rot, floors: 2 + (rng() < 0.45 ? 1 : 0), rng });
            foot.push(r); placed++;
            t += w + 0.3 + rng() * 1.2;
          } else t += 2.5;
        }
      }
    }
  }
  // fill block interiors with alleys
  for (let k = 0; k < 2600 && placed < 260; k++) {
    const x = (rng() * 2 - 1) * CITY.rx, z = (rng() * 2 - 1) * CITY.rz;
    if (!insideCity(x, z, 14)) continue;
    // orient to nearest street
    let best = Infinity, ang = 0;
    for (const s of STREETS) for (let i = 0; i < s.pts.length - 1; i++) {
      const r = segDist(x, z, s.pts[i][0], s.pts[i][1], s.pts[i + 1][0], s.pts[i + 1][1]);
      if (r.d < best) { best = r.d; ang = Math.atan2(s.pts[i + 1][1] - s.pts[i][1], s.pts[i + 1][0] - s.pts[i][0]); }
    }
    const w = 7 + rng() * 4, d = 7.5 + rng() * 3.5;
    const rot = -ang + (rng() < 0.5 ? 0 : Math.PI);
    const r = { x, z, hw: w / 2, hd: d / 2, rot: -rot };
    if (canPlace(r, 2.0)) { house(B, { x, z, w, d, rot, floors: 2 + (rng() < 0.35 ? 1 : 0), rng }); foot.push(r); placed++; }
  }

  const group = B.build('city');
  return { group, foot, placed };
}

function fountain(W, x, z) {
  W.cyl('stone', x, 0.45, z, 4.2, 4.4, 0.9, 32);
  W.cyl('water', x, 0.82, z, 3.8, 3.8, 0.06, 32);
  W.cyl('stone', x, 1.6, z, 0.5, 0.7, 2.4, 16);
  W.cyl('stone', x, 2.9, z, 1.6, 0.6, 0.35, 24);
  W.cyl('water', x, 3.06, z, 1.4, 1.4, 0.04, 24);
  W.cyl('stone', x, 3.6, z, 0.25, 0.35, 1.1, 12);
  W.cyl('gold', x, 4.3, z, 0.35, 0.2, 0.4, 12);
  addCollider(x, z, 4.4, 4.4, 0, 'fountain');
}

export { DOORS, LIGHTS, SIGNS, COLLIDERS };
