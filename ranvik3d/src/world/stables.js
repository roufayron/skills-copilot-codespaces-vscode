// Ranvik stables outside the south gate: a timber stable with stalls, a hay barn, a paddock,
// troughs and a parked cart. Built in a frame whose local +z faces the south road.
import * as THREE from 'three';
import { Builder, gableRoof } from './builder.js';
import { LIGHTS } from './buildings.js';
import { STABLES } from './layout.js';
import { groundY } from './terrain.js';
import { makeHorse } from './horses.js';

export function buildStables(scene) {
  const B = new Builder();
  const S = STABLES;
  const y0 = groundY(S.x, S.z) - 0.15;
  const f = B.frame(S.x, y0, S.z, S.rot);

  // ---------- main stable: 18 x 7 m, open front with stalls ----------
  const W = 18, D = 7, H = 3.4, bz = -1.5;           // building centre at local z = bz
  const back = bz - D / 2, front = bz + D / 2;
  f.box('stone', 0, 0.2, bz, W + 0.4, 0.4, D + 0.4);   // stone footing
  f.box('floorWood', 0, 0.42, bz, W - 0.4, 0.05, D - 0.4);
  f.box('wood', 0, H / 2 + 0.4, back + 0.1, W, H, 0.22);                // back wall
  for (const s of [-1, 1]) f.box('wood', s * (W / 2 - 0.1), H / 2 + 0.4, bz, 0.22, H, D); // end walls
  for (let k = 0; k <= 6; k++) {                                         // front posts
    const x = -W / 2 + 0.15 + k * ((W - 0.3) / 6);
    f.box('timber', x, H / 2 + 0.4, front - 0.12, 0.26, H, 0.26);
  }
  f.box('timber', 0, H + 0.3, front - 0.12, W, 0.3, 0.3);                // front beam
  for (let k = 0; k < 6; k++) {                                          // stalls with half doors
    const x0 = -W / 2 + 0.15 + k * ((W - 0.3) / 6), x1 = x0 + (W - 0.3) / 6, cx = (x0 + x1) / 2;
    if (k > 0) f.box('wood', x0, 1.3, bz + 0.2, 0.12, 1.8, D - 1.0);    // dividers
    f.box('door', cx - 0.62, 1.05, front - 0.12, 1.15, 1.25, 0.08);     // half door, two leaves
    f.box('door', cx + 0.62, 1.05, front - 0.12, 1.15, 1.25, 0.08);
    f.box('iron', cx, 1.55, front - 0.05, 0.08, 0.06, 0.12);
    f.box('wood', cx, 0.9, back + 0.55, 1.2, 0.5, 0.55);                // feed box at the back
    // straw on the floor
    f.box('plasterOchre', cx, 0.47, bz - 0.4, x1 - x0 - 0.3, 0.06, D - 1.6);
  }
  gableRoof(f, 'roof', 0, H + 0.4, bz, W, D, 32 * Math.PI / 180, 0.8, 0.22, 'wood', true);
  f.collider(0, back + 0.1, W, 0.4, 'stable');
  for (const s of [-1, 1]) f.collider(s * (W / 2 - 0.1), bz, 0.4, D, 'stable');
  f.collider(0, front - 0.12, W, 0.4, 'stable');

  // ---------- hay barn: an open lean-to with bales ----------
  const hx = -W / 2 - 5;
  for (const [x, z] of [[hx - 3, bz - 3], [hx + 3, bz - 3], [hx - 3, bz + 3], [hx + 3, bz + 3]]) f.box('timber', x, 1.9, z, 0.24, 3.8, 0.24);
  gableRoof(f, 'roofDark', hx, 3.8, bz, 7, 7, 22 * Math.PI / 180, 0.6, 0.2, 'timber', false);
  const bales = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) bales.push([hx - 1.8 + i * 1.25, 0.32, bz - 2.2 + j * 1.4]);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) bales.push([hx - 1.2 + i * 1.25, 0.96, bz - 1.5 + j * 1.4]);
  bales.push([hx - 0.6, 1.6, bz - 0.8], [hx - 0.6, 1.6, bz + 0.6]);
  f.collider(hx, bz, 5, 6, 'hay');

  // ---------- paddock (local +x side) ----------
  const px0 = W / 2 + 1.5, px1 = W / 2 + 15, pz0 = -7, pz1 = 5;
  const gy = (x, z) => { const w = f.world(x, 0, z); return groundY(w.x, w.z) - y0; };
  const post = (x, z) => { const h = gy(x, z); f.box('timber', x, h + 0.65, z, 0.16, 1.6, 0.16); };
  const rail = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0);
    const h0 = gy(x0, z0), h1 = gy(x1, z1), tilt = Math.atan2(h1 - h0, len);
    for (const h of [0.6, 1.2]) f.box('wood', (x0 + x1) / 2, (h0 + h1) / 2 + h, (z0 + z1) / 2, 0.07, 0.12, len, { y: a, x: -tilt });
  };
  const edges = [[px0, pz0, px1, pz0], [px1, pz0, px1, pz1], [px1, pz1, px0 + 4, pz1], [px0, pz1 - 3, px0, pz0]];
  for (const [x0, z0, x1, z1] of edges) {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2.6));
    for (let i = 0; i <= n; i++) post(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n);
    for (let i = 0; i < n; i++) rail(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, x0 + (x1 - x0) * (i + 1) / n, z0 + (z1 - z0) * (i + 1) / n);
    const c = [(x0 + x1) / 2, (z0 + z1) / 2]; const len = Math.hypot(x1 - x0, z1 - z0), horiz = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    f.collider(c[0], c[1], horiz ? len : 0.3, horiz ? 0.3 : len, 'fence');
  }
  // troughs
  for (let [x, z, r] of [[px0 + 4, pz0 + 1.2, 0], [px1 - 1.2, -1, Math.PI / 2], [3, front + 2.2, 0]]) {
    const tf = B.frame(...(() => { const w = f.world(x, 0, z); return [w.x, groundY(w.x, w.z), w.z]; })(), S.rot);
    const g0 = f; x = 0; z = 0;
    const fbox = (...a) => tf.box(...a);
    fbox('wood', x, 0.35, z, 2.2, 0.06, 0.7, { y: r });
    for (const s of [-1, 1]) tf.box('wood', x + (r ? s * 0.32 : 0), 0.55, z + (r ? 0 : s * 0.32), r ? 0.06 : 2.2, 0.45, r ? 2.2 : 0.06);
    for (const s of [-1, 1]) tf.box('wood', x + (r ? 0 : s * 1.08), 0.55, z + (r ? s * 1.08 : 0), r ? 0.7 : 0.06, 0.45, r ? 0.06 : 0.7);
    tf.box('water', x, 0.66, z, r ? 0.58 : 2.08, 0.02, r ? 2.08 : 0.58);
  }
  // hitching rail in front of the stable
  for (const x of [-6, -2, 2, 6]) f.box('timber', x, 0.6, front + 1.0, 0.18, 1.2, 0.18);
  f.box('timber', 0, 1.1, front + 1.0, 12.4, 0.14, 0.14);
  f.collider(0, front + 1.0, 12.4, 0.3, 'rail');
  // lanterns on the front beam
  for (const x of [-6, 0, 6]) { LIGHTS.push(f.world(x, H + 0.05, front + 0.2)); f.box('iron', x, H - 0.1, front + 0.15, 0.22, 0.32, 0.22); }

  const group = B.build('stables');
  // hay bales: a straw material with a little variation
  const strawM = new THREE.MeshStandardMaterial({ color: 0xc9a95e, roughness: 0.95 });
  const baleG = new THREE.BoxGeometry(1.15, 0.6, 1.3);
  const bm = new THREE.InstancedMesh(baleG, strawM, bales.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  bales.forEach(([x, y, z], i) => {
    const w = f.world(x, y, z);
    q.setFromEuler(e.set(0, S.rot + (Math.sin(i * 7.3) * 0.08), 0));
    m.compose(w, q, new THREE.Vector3(1, 1, 1)); bm.setMatrixAt(i, m);
    bm.setColorAt(i, new THREE.Color().setHSL(0.12, 0.45, 0.48 + Math.sin(i * 3.1) * 0.05));
  });
  bm.castShadow = bm.receiveShadow = true; group.add(bm);
  // horses: four in the stalls looking over the half doors, two in the paddock
  const place = (lx, ly, lz, yaw, clip, coat, off) => {
    const h = makeHorse(clip, { offset: off, coat });
    const w = f.world(lx, ly, lz); h.root.position.copy(w); h.root.rotation.y = S.rot + yaw; scene.add(h.root);
  };
  const stallX = (k) => -W / 2 + 0.15 + (k + 0.5) * ((W - 0.3) / 6);
  [[0, 'grey', 'Idle'], [2, 'chestnut', 'Idle'], [3, 'bay', 'Idle'], [5, 'grey', 'Idle']].forEach(([k, tint, clip], i) => place(stallX(k), 0.45, front - 1.05, 0, clip, tint, i * 1.7));
  const pgy = (x, z) => { const w = f.world(x, 0, z); return groundY(w.x, w.z) - y0; };
  place(px0 + 6, pgy(px0 + 6, -2), -2, 2.2, 'Idle_Eating', 'chestnut', 0.6);
  place(px0 + 10, pgy(px0 + 10, 1.5), 1.5, -0.9, 'Idle_Eating', 'bay', 4.1);
  scene.add(group);
  return group;
}

// Where Hemmo parks: in front of the stable, nose towards the city (north).
export const CART_PARK = { x: STABLES.x - 9.5, z: STABLES.z - 1.5, heading: Math.PI };
