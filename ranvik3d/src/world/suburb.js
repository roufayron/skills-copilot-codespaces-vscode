// The south suburb of Ranvik: what a traveller from Melvin sees before the gate. Ranvik is the largest city of
// Serafim after Hand, so the approach is dressed: a paved gate forecourt with the war memorial, a paved road with
// lamps and banners, a roadside market, the coaching inn «Южный тракт», cottages with gardens, a shrine,
// a windmill on the hill, a blossoming orchard and fields of wheat and lavender.
import * as THREE from 'three';
import { Builder, addCollider } from './builder.js';
import { house, LIGHTS } from './buildings.js';
import { banner, hangingSign } from './heraldry.js';
import { groundY } from './terrain.js';
import { gltf } from '../core/assets.js';
import { makeRng } from '../core/noise.js';
import { broadleafVariant, treeMaterials } from './trees.js';
import { windify } from './nature.js';
import { insideCity } from './layout.js';

const gy = (x, z) => groundY(x, z);
const roadX = (z) => -6 * (z - 118) / 82; // the Melvin road leaves the gate heading a little west
let sails = null;

// ---------- small procedural textures ----------
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function stalkTex(stem, heads, n = 34, headLen = 0.22) {
  return canvasTex(128, 256, (g, w, h) => {
    const r = makeRng(n * 7 + heads.length);
    for (let i = 0; i < n; i++) {
      const x = 8 + r() * (w - 16), top = 20 + r() * 70, lean = (r() - 0.5) * 18;
      g.strokeStyle = stem[i % stem.length]; g.lineWidth = 2 + r() * 1.5;
      g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + lean * 0.3, (h + top) / 2, x + lean, top); g.stroke();
      g.fillStyle = heads[i % heads.length];
      const L = h * headLen * (0.6 + r() * 0.5);
      for (let k = 0; k < 7; k++) { g.beginPath(); g.ellipse(x + lean + (k % 2 ? 2.5 : -2.5), top + k * L / 7, 3.4, L / 8, 0, 0, 7); g.fill(); }
    }
  }, false);
}
function flowerTex() {
  return canvasTex(128, 128, (g, w, h) => {
    const r = makeRng(5), cols = ['#c8302a', '#f1c232', '#f4f0e6', '#6a5acd', '#e07ab0', '#ff8c2a'];
    for (let i = 0; i < 40; i++) { const x = r() * w; g.strokeStyle = '#3f6b2a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, h); g.lineTo(x + (r() - 0.5) * 10, 40 + r() * 50); g.stroke(); }
    for (let i = 0; i < 26; i++) {
      const x = 10 + r() * (w - 20), y = 30 + r() * 60, c = cols[Math.floor(r() * cols.length)];
      g.fillStyle = c; for (let p = 0; p < 5; p++) { const a = p * 1.256; g.beginPath(); g.arc(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 3.6, 0, 7); g.fill(); }
      g.fillStyle = '#f7d14a'; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill();
    }
  }, false);
}
function noiseTex(base, spread, seed) {
  return canvasTex(128, 128, (g, w, h) => {
    const r = makeRng(seed); g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = (r() - 0.5) * spread; g.fillStyle = v > 0 ? `rgba(255,255,220,${v})` : `rgba(0,0,0,${-v})`; g.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 5); }
  });
}
const crossCard = (w, h) => {
  const a = new THREE.PlaneGeometry(w, h); a.translate(0, h / 2, 0);
  const parts = [0, 1, 2].map((k) => a.clone().rotateY(k * Math.PI / 3));
  const g = new THREE.BufferGeometry();
  const pos = [], uv = [], idx = []; let o = 0;
  for (const p of parts) { pos.push(...p.attributes.position.array); uv.push(...p.attributes.uv.array); idx.push(...Array.from(p.index.array, (i) => i + o)); o += p.attributes.position.count; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  // normals point up so the cards light like a field, not like flat planes
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  return g;
};

// ---------- instancing ----------
function scatter(group, geo, mat, list, shadow = false) {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere();
  group.add(im); return im;
}
const M4 = (x, y, z, ry = 0, s = 1, sy = s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, sy, s));
async function glbInstances(group, name, list) {
  if (!list.length) return;
  const g = await gltf(name); g.scene.updateMatrixWorld(true);
  const tmp = new THREE.Matrix4();
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const im = new THREE.InstancedMesh(o.geometry, o.material, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, tmp.multiplyMatrices(m, o.matrixWorld)));
    im.castShadow = im.receiveShadow = true; group.add(im);
  });
}

// ---------- ground-hugging paving ----------
function inPoly(x, z, P) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
function pavePoly(W, key, P, step = 1.2, lift = 0.05) {
  const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const V = [], UV = [], T = [], id = new Map();
  const vtx = (i, j) => { const k = i * 10000 + j; if (!id.has(k)) { const x = x0 + i * step, z = z0 + j * step; id.set(k, V.length); V.push([x, gy(x, z) + lift, z]); UV.push([x, z]); } return id.get(k); };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const cx = x0 + (i + 0.5) * step, cz = z0 + (j + 0.5) * step;
    if (!inPoly(cx, cz, P)) continue;
    const a = vtx(i, j), b = vtx(i + 1, j), c = vtx(i + 1, j + 1), d = vtx(i, j + 1);
    T.push(a, d, b, b, d, c);
  }
  W.mesh(key, V, T, UV);
}
// a paved ribbon along z (the road), with kerbs
function paveRoad(W, key, z0, z1, width) {
  const V = [], UV = [], T = []; const step = 1.5, nl = 4;
  const rows = Math.ceil((z1 - z0) / step);
  for (let j = 0; j <= rows; j++) {
    const z = z0 + j * step, cx = roadX(z);
    for (let i = 0; i <= nl; i++) { const x = cx - width / 2 + width * i / nl; V.push([x, gy(x, z) + 0.06, z]); UV.push([x - cx, z]); }
    if (j < rows) for (let i = 0; i < nl; i++) { const a = j * (nl + 1) + i, b = a + 1, c = a + nl + 2, d = a + nl + 1; T.push(a, d, b, b, d, c); }
  }
  W.mesh(key, V, T, UV);
  for (let j = 0; j < rows; j++) {
    const za = z0 + j * step, zb = za + step;
    for (const s of [-1, 1]) {
      const xa = roadX(za) + s * (width / 2 + 0.15), xb = roadX(zb) + s * (width / 2 + 0.15);
      const ya = gy(xa, za), yb = gy(xb, zb);
      W.box('stone', (xa + xb) / 2, (ya + yb) / 2 + 0.1, (za + zb) / 2, 0.32, 0.28, step + 0.02, { y: Math.atan2(xb - xa, zb - za), x: -Math.atan2(yb - ya, step) });
    }
  }
}

// a frame standing on the ground: y = the highest corner, with a stone footing down to the lowest
function footed(B, x, z, w, d, rot, extra = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const ys = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, b]) => { const lx = a * w / 2, lz = b * d / 2; return gy(x + lx * c + lz * s, z - lx * s + lz * c); });
  const top = Math.max(...ys), low = Math.min(...ys);
  const f = B.frame(x, top, z, rot);
  if (top - low > 0.15) f.box('plinth', 0, (low - top) / 2 - 0.1 + extra, 0, w + 0.5, top - low + 0.4, d + 0.5);
  return f;
}

export async function buildSuburb(scene) {
  const rng = makeRng(4242);
  const B = new Builder();
  const W = B.frame(0, 0, 0, 0);
  const group = new THREE.Group(); group.name = 'suburb';
  const props = { wine_barrel_01: [], wooden_crate_01: [], wooden_crate_02: [], wicker_basket_01: [], wooden_bucket_01: [], round_wooden_table_01: [], wooden_stool_01: [], Lantern_01: [] };
  const flowers = [], hedgeM = [];

  // ---------- gate forecourt and the paved road ----------
  const forecourt = [[-19, 122.4], [19, 122.4], [17, 128], [9, 137], [-12, 137], [-19, 129]];
  pavePoly(W, 'cobble_pattern', forecourt, 1.0, 0.05);
  // kerb round the forecourt (not across the road mouth)
  for (let i = 0; i < forecourt.length; i++) {
    const [ax, az] = forecourt[i], [bx, bz] = forecourt[(i + 1) % forecourt.length];
    if (az < 123 && bz < 123) continue; if (Math.abs(az - 137) < 0.1 && Math.abs(bz - 137) < 0.1) continue;
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.2);
    for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * (k + 0.5) / n, z = az + (bz - az) * (k + 0.5) / n; W.box('stone', x, gy(x, z) + 0.12, z, 0.34, 0.3, Math.hypot(bx - ax, bz - az) / n + 0.02, { y: Math.atan2(bx - ax, bz - az) }); }
  }
  paveRoad(W, 'cobble', 136.5, 206, 6.2);

  // ---------- the war memorial on the forecourt ----------
  {
    const mx = -12.5, mz = 129.5, y = gy(mx, mz) + 0.05, f = B.frame(mx, y, mz, 0);
    f.box('stone', 0, 0.2, 0, 5.2, 0.4, 5.2); f.box('stone', 0, 0.55, 0, 4.0, 0.3, 4.0); f.box('plinth', 0, 1.25, 0, 2.8, 1.1, 2.8);
    f.box('stone', 0, 1.9, 0, 3.1, 0.22, 3.1);
    f.cyl('stoneDark', 0, 5.6, 0, 0.32, 0.78, 7.2, 4, false, { y: Math.PI / 4 });
    f.cyl('gold', 0, 9.55, 0, 0.0, 0.42, 0.7, 4, false, { y: Math.PI / 4 });
    f.box('copper', 0, 1.3, 1.42, 1.6, 0.7, 0.05); // bronze plaque
    for (const s of [-1, 1]) { // bronze braziers
      f.cyl('iron', s * 1.9, 0.9, 1.9, 0.06, 0.1, 1.1, 8); f.cyl('copper', s * 1.9, 1.55, 1.9, 0.42, 0.22, 0.3, 14); f.cyl('embers', s * 1.9, 1.68, 1.9, 0.34, 0.34, 0.06, 14);
      LIGHTS.push({ ...f.world(s * 1.9, 2.0, 1.9), fire: true });
    }
    addCollider(mx, mz, 2.7, 2.7, 0, 'memorial');
    // ring of flowers and a low clipped hedge
    for (let k = 0; k < 44; k++) { const a = k / 44 * Math.PI * 2, r = 3.4 + (k % 2) * 0.35; const x = mx + Math.cos(a) * r, z = mz + Math.sin(a) * r; flowers.push(M4(x, gy(x, z), z, a, 0.9 + rng() * 0.3)); }
    for (let k = 0; k < 20; k++) { const a = (k + 0.5) / 20 * Math.PI * 2; if (Math.abs(a - Math.PI / 2) < 0.35) continue; const x = mx + Math.cos(a) * 4.3, z = mz + Math.sin(a) * 4.3; hedgeM.push([x, z, a, 1.45]); }
  }
  // benches facing the memorial and flower troughs along the forecourt
  for (const [x, z, r] of [[-17, 133.5, 0.8], [-7.5, 134.5, -0.6]]) { const f = B.frame(x, gy(x, z), z, r); f.box('wood', 0, 0.46, 0, 1.9, 0.08, 0.5); f.box('wood', 0, 0.8, -0.24, 1.9, 0.4, 0.06); for (const s of [-1, 1]) f.box('stone', s * 0.8, 0.22, 0, 0.18, 0.44, 0.48); }
  for (const [x, z] of [[11, 125], [15.5, 125], [-11, 124.6]]) {
    const f = B.frame(x, gy(x, z), z, 0); f.box('stone', 0, 0.3, 0, 2.6, 0.6, 0.9); f.box('floorWood', 0, 0.58, 0, 2.3, 0.04, 0.6);
    for (let k = 0; k < 5; k++) flowers.push(M4(x - 1.0 + k * 0.5, gy(x, z) + 0.58, z, rng() * 6, 0.8));
    addCollider(x, z, 1.3, 0.45, 0, 'planter');
  }

  // ---------- great banners on the wall either side of the gate ----------
  for (const [x, kind] of [[-20, 'ranvald'], [20, 'ranvald'], [-40, 'south'], [40, 'valtron']]) {
    // outer face of the wall at x: walk south from the wall line until outside the city
    let z = 100; while (z < 130 && insideCity(x, z)) z += 0.1;   // wall centre line
    group.add(banner(kind, x, gy(x, z + 2) + 10.4, z + 1.8, 0, 2.4, 6.2));
  }

  // ---------- lamps and banner poles along the road ----------
  for (let z = 142, k = 0; z < 204; z += 12, k++) {
    for (const s of [-1, 1]) {
      const x = roadX(z) + s * 4.1, y = gy(x, z);
      if ((k + (s > 0 ? 1 : 0)) % 2 === 0) { // lamp post
        const f = B.frame(x, y, z, s > 0 ? -Math.PI / 2 : Math.PI / 2);
        f.box('stone', 0, 0.2, 0, 0.5, 0.4, 0.5); f.cyl('iron', 0, 1.9, 0, 0.06, 0.09, 3.3, 8);
        f.box('iron', 0, 3.45, 0.32, 0.06, 0.06, 0.75); f.box('iron', 0, 3.2, 0.12, 0.04, 0.5, 0.04, { x: 0.8 });
        const p = f.world(0, 3.05, 0.62); props.Lantern_01.push(M4(p.x, p.y, p.z, 0, 1.2)); LIGHTS.push({ ...p, fire: true });
        addCollider(x, z, 0.3, 0.3, 0, 'lamp');
      } else { // banner pole
        const f = B.frame(x, y, z, 0);
        f.cyl('timber', 0, 3.2, 0, 0.08, 0.11, 6.4, 8); f.cyl('gold', 0, 6.5, 0, 0.0, 0.14, 0.3, 8);
        f.box('timber', 0, 5.93, 0.62, 0.07, 0.07, 1.3);
        group.add(banner(k % 4 < 2 ? 'ranvald' : 'south', x, 5.9 + y, z + 0.66, s > 0 ? -Math.PI / 2 : Math.PI / 2, 1.0, 2.6));
        addCollider(x, z, 0.25, 0.25, 0, 'pole');
      }
    }
  }

  // ---------- roadside market on a small square west of the road ----------
  const mk = { x: -17, z: 147 };
  pavePoly(W, 'cobble_square', [[-25, 140], [-6, 139.5], [-6.5, 153.5], [-25, 154]], 1.0, 0.04);
  const awnings = ['#8c2a24', '#2f5a7a', '#c9a23a', '#3f6b3a', '#7a3f6e', '#a0522d'];
  [[-22, 141.6, 0.15], [-14, 141.4, -0.1], [-23.2, 151.2, Math.PI - 0.1], [-14.5, 151.8, Math.PI + 0.12], [-24.6, 146.5, Math.PI / 2]].forEach(([x, z, r], i) => {
    const y = gy(x, z) + 0.04, f = B.frame(x, y, z, r), w = 3.6, d = 2.0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.box('timber', sx * (w / 2 - 0.1), 1.3 + (sz < 0 ? 0.35 : 0), sz * (d / 2 - 0.1), 0.12, 2.6 + (sz < 0 ? 0.7 : 0), 0.12);
    f.box('wood', 0, 0.95, 0.2, w, 0.1, d - 0.6); f.box('wood', 0, 0.5, 0.55, w - 0.2, 0.9, 0.08);
    const col = awnings[i % awnings.length], striped = i % 2 === 0;
    const cm = new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (g) => { g.fillStyle = col; g.fillRect(0, 0, 128, 128); if (striped) { g.fillStyle = '#efe6d2'; for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 14, 128); } }), roughness: 0.9, side: THREE.DoubleSide });
    const aw = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.04, d + 0.7), cm);
    aw.position.copy(f.world(0, 2.95, -0.1)); aw.rotation.order = 'YXZ'; aw.rotation.set(0.3, r, 0); aw.castShadow = true; group.add(aw);
    for (let k = 0; k < 3; k++) { const q = f.world(-1.1 + k * 1.1, 1.0, 0.25); (k % 2 ? props.wicker_basket_01 : props.wooden_bucket_01).push(M4(q.x, q.y, q.z, rng() * 6, 0.9)); }
    const q = f.world(1.6, 0, -1.3); props.wooden_crate_01.push(M4(q.x, gy(q.x, q.z), q.z, r + rng(), 0.9));
    const q2 = f.world(-1.7, 0, -1.2); props.wine_barrel_01.push(M4(q2.x, gy(q2.x, q2.z), q2.z, rng() * 6, 0.85));
    const c = f.world(0, 0, 0); addCollider(c.x, c.z, w / 2 + 0.2, d / 2 + 0.2, -r, 'stall');
  });
  { // well in the middle of the square
    const f = B.frame(mk.x, gy(mk.x, mk.z) + 0.04, mk.z, 0.3);
    f.cyl('stone', 0, 0.45, 0, 1.0, 1.05, 0.9, 16); f.cyl('water', 0, 0.8, 0, 0.82, 0.82, 0.04, 16);
    for (const s of [-1, 1]) f.box('timber', s * 0.9, 1.5, 0, 0.16, 2.2, 0.16);
    f.box('timber', 0, 2.25, 0, 2.1, 0.14, 0.14); f.cyl('wood', 0, 2.0, 0, 0.12, 0.12, 1.4, 8, false, { z: Math.PI / 2 });
    f.box('roofDark', 0, 2.75, -0.45, 2.6, 0.08, 1.2, { x: 0.55 }); f.box('roofDark', 0, 2.75, 0.45, 2.6, 0.08, 1.2, { x: -0.55 });
    addCollider(mk.x, mk.z, 1.1, 1.1, 0, 'well');
    const b = f.world(0.5, 0.95, 0.5); props.wooden_bucket_01.push(M4(b.x, b.y, b.z, 0.4, 0.9));
  }

  // ---------- the coaching inn «Южный тракт» with its beer garden ----------
  {
    const x = -32, z = 168, rot = Math.PI / 2;
    const f = footed(B, x, z, 15, 11, rot);
    house(B, { x, y: f.y, z, w: 15, d: 11, rot, floors: 3, rng, plaster: 'plasterOchre', roof: 'roof', label: 'Постоялый двор «Южный тракт»', doorX: 0, stoneUpper: false, pitch: 44 });
    const sign = f.world(3.2, 4.2, 5.7); group.add(hangingSign('inn', sign.x, sign.y, sign.z, rot));
    // stable yard wall and gate behind, beer garden in front
    for (let k = 0; k < 4; k++) for (let j = 0; j < 2; j++) {
      const tx = -21.5 + j * 4.2, tz = 161 + k * 4.2, ty = gy(tx, tz);
      props.round_wooden_table_01.push(M4(tx, ty, tz, rng() * 6, 1));
      for (let s = 0; s < 3; s++) { const a = s * 2.1 + rng(); props.wooden_stool_01.push(M4(tx + Math.cos(a) * 0.95, ty, tz + Math.sin(a) * 0.95, rng() * 6, 1)); }
      addCollider(tx, tz, 0.55, 0.55, 0, 'table');
    }
    // pergola with vines over the garden
    const pf = B.frame(-19.4, gy(-19.4, 167.3), 167.3, 0);
    for (const sx of [-4.4, 0, 4.4]) for (const sz of [-8, 0, 8]) if (sx !== 0) pf.box('timber', sx, 1.4, sz, 0.18, 2.8, 0.18);
    for (const sz of [-8, -4, 0, 4, 8]) pf.box('timber', 0, 2.85, sz, 9.4, 0.14, 0.14);
    for (const sx of [-4.4, 4.4]) pf.box('timber', sx, 2.95, 0, 0.16, 0.16, 17);
    for (let k = 0; k < 70; k++) hedgeM.push([-19.4 + (rng() - 0.5) * 9.2, 167.3 + (rng() - 0.5) * 17, rng() * 6, 0.9 + rng() * 0.5, 3.0]);
    for (const sx of [-4.4, 4.4]) for (const sz of [-8, 8]) for (let k = 0; k < 5; k++) hedgeM.push([-19.4 + sx + (rng() - 0.5) * 0.3, 167.3 + sz, rng() * 6, 0.55, 0.3 + k * 0.55]);
    for (const [bx, bz] of [[-24.6, 158], [-24.6, 176], [-24.6, 160]]) props.wine_barrel_01.push(M4(bx, gy(bx, bz), bz, rng() * 6, 0.9));
    for (let k = 0; k < 14; k++) { const fz = 161.5 + k * 0.95; flowers.push(M4(-25.6, gy(-25.6, fz), fz, rng() * 6, 0.9)); }
  }

  // ---------- cottages with gardens ----------
  const cottages = [
    [-27, 190, Math.PI / 2, 8, 7, 2], [-29, 203, Math.PI / 2 + 0.15, 7.5, 7, 1], [-40, 197, Math.PI / 2 + 0.1, 8, 7.5, 2],
    [21, 184, -Math.PI / 2, 8.5, 7, 2], [24, 198, -Math.PI / 2 - 0.12, 7.5, 7, 1], [36, 189, -Math.PI / 2 + 0.2, 7, 7, 1],
  ];
  // haystacks: a rounded rick with a little top knot
  const hayGeo = new THREE.LatheGeometry([[0, 0], [1.55, 0], [1.7, 0.5], [1.65, 1.1], [1.4, 1.75], [0.95, 2.3], [0.45, 2.65], [0.12, 2.8], [0.1, 3.0], [0, 3.05]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  const hayTex = noiseTex('#b39350', 0.28, 21); hayTex.repeat.set(3, 2);
  const hayMat = new THREE.MeshStandardMaterial({ map: hayTex, color: 0xe0c890, roughness: 1 });
  for (const [x, z, rot, w, d, floors] of cottages) {
    const f = footed(B, x, z, w, d, rot);
    house(B, { x, y: f.y, z, w, d, rot, floors, rng, stoneUpper: floors === 1 ? true : undefined, label: 'Дом в предместье' });
    // front garden: picket fence, flower beds, a gate gap at the door
    const gf = B.frame(x, 0, z, rot);
    const fz = d / 2 + 3.2;
    for (let k = -Math.ceil(w / 2) - 1; k <= Math.ceil(w / 2) + 1; k++) {
      if (Math.abs(k) < 1) continue;
      const p = gf.world(k * 0.95, 0, fz), yy = gy(p.x, p.z);
      const pk = B.frame(p.x, yy, p.z, rot); pk.box('wood', 0, 0.5, 0, 0.08, 1.0, 0.05);
      if (k < Math.ceil(w / 2) + 1 && k !== -1) pk.box('wood', 0.47, 0.7, 0, 0.95, 0.07, 0.04);
      const fl = gf.world(k * 0.95, 0, fz - 0.8); flowers.push(M4(fl.x, gy(fl.x, fl.z), fl.z, rng() * 6, 0.9 + rng() * 0.3));
    }
    for (const s of [-1, 1]) { // side fences
      for (let k = 0; k < 4; k++) { const p = gf.world(s * (Math.ceil(w / 2) + 1) * 0.95, 0, d / 2 + 0.4 + k * 0.95); const pk = B.frame(p.x, gy(p.x, p.z), p.z, rot + Math.PI / 2); pk.box('wood', 0, 0.5, 0, 0.08, 1.0, 0.05); pk.box('wood', 0.47, 0.7, 0, 0.95, 0.07, 0.04); }
    }
    const wb = gf.world(-w / 2 + 1.2, 0, d / 2 + 1.5); props.wooden_bucket_01.push(M4(wb.x, gy(wb.x, wb.z), wb.z, rng() * 6, 0.9));
    // haystack and woodpile behind
    const hs = gf.world(w / 2 - 1, 0, -d / 2 - 3); const hy = gy(hs.x, hs.z);
    const hay = new THREE.Mesh(hayGeo, hayMat);
    hay.position.set(hs.x, hy - 0.1, hs.z); hay.rotation.y = rng() * 6; hay.scale.setScalar(0.85 + rng() * 0.3); hay.castShadow = hay.receiveShadow = true; group.add(hay); addCollider(hs.x, hs.z, 1.3, 1.3, 0, 'hay');
    const wp = B.frame(...(() => { const p = gf.world(-w / 2 - 0.6, 0, -d / 4); return [p.x, gy(p.x, p.z), p.z]; })(), rot + Math.PI / 2);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6 - r; c++) wp.cyl('timber', -1.2 + c * 0.42 + r * 0.21, 0.18 + r * 0.34, 0, 0.17, 0.17, 1.0, 7, false, { x: Math.PI / 2 });
  }

  // ---------- roadside shrine and signpost ----------
  {
    const x = 6.2, z = 194, rot = -Math.PI / 2, f = B.frame(x, gy(x, z), z, rot);
    f.box('stone', 0, 0.3, 0, 2.2, 0.6, 1.6); f.box('stone', 0, 1.5, -0.35, 1.8, 1.9, 0.6);
    for (const s of [-1, 1]) f.box('stone', s * 0.78, 1.5, 0.15, 0.24, 1.9, 0.5);
    f.box('roofDark', 0, 2.7, -0.1, 2.3, 0.1, 1.3, { x: 0.12 }); f.box('stone', 0, 2.55, 0.1, 2.0, 0.2, 0.8);
    f.cyl('gold', 0, 1.65, 0.0, 0.32, 0.32, 0.05, 20, false, { x: Math.PI / 2 }); // the sun of Jurgen
    for (const cx of [-0.45, -0.25, 0.3, 0.5]) { f.cyl('plasterWhite', cx, 0.72, 0.4, 0.035, 0.035, 0.2 + rng() * 0.12, 6); f.box('embers', cx, 0.88, 0.4, 0.02, 0.05, 0.02); }
    for (let k = 0; k < 8; k++) { const p = f.world(-1.1 + k * 0.32, 0, 1.15); flowers.push(M4(p.x, gy(p.x, p.z), p.z, rng() * 6, 0.85)); }
    addCollider(x, z, 0.9, 1.2, 0, 'shrine');
    // signpost at the market corner
    const sx = -7.6, sz = 157.5, sp = B.frame(sx, gy(sx, sz), sz, 0);
    sp.cyl('timber', 0, 1.5, 0, 0.09, 0.11, 3.0, 8); addCollider(sx, sz, 0.2, 0.2, 0, 'sign');
    const board = (text, y, rot, flip) => {
      const t = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#6a4a2c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#3a2614'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4); g.fillStyle = '#f0dcae'; g.font = '600 34px "Cormorant SC", Georgia, serif'; g.textAlign = 'center'; g.fillText(text, w / 2, 44); }, false);
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.36, 0.05), [0, 0, 0, 0, 1, 1].map((k) => (k ? new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }) : mat0)));
      m.position.set(sx, gy(sx, sz) + y, sz); m.rotation.y = rot; m.translateX(flip * 0.72); m.castShadow = true; group.add(m);
    };
    const mat0 = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.9 });
    board('Ранвик', 2.6, Math.PI / 2 + 0.1, -1); board('Мелвин', 2.15, Math.PI / 2 - 0.15, 1); board('Тальвер', 1.7, -0.3, 1);
  }

  // ---------- windmill on the hill ----------
  {
    const x = -62, z = 220, f = footed(B, x, z, 6.4, 6.4, Math.PI);
    f.cyl('plinth', 0, 0.5, 0, 3.5, 3.6, 1.0, 20);
    f.cyl('plasterWhite', 0, 5.4, 0, 2.6, 3.3, 9.0, 20);
    for (const yy of [3.2, 6.6]) for (const a of [0.4, 2.5, 4.4]) { const lx = Math.sin(a) * (3.2 - yy * 0.075), lz = Math.cos(a) * (3.2 - yy * 0.075); f.box('glass', lx, yy, lz, 0.6, 0.9, 0.6); f.box('timber', lx, yy, lz, 0.75, 1.05, 0.5); }
    f.box('door', 0, 1.6, 3.15, 1.3, 2.2, 0.4); f.box('stone', 0, 0.2, 3.7, 2.0, 0.4, 1.2);
    f.cyl('timber', 0, 9.95, 0, 2.95, 2.75, 0.3, 20);
    f.cyl('roofDark', 0, 11.7, 0, 0.15, 3.1, 3.4, 20);
    f.box('timber', 0, 10.4, 2.2, 0.6, 0.6, 2.6); // windshaft housing pointing north (local +z)
    addCollider(x, z, 3.5, 3.5, 0, 'mill');
    // sails: their own group so they can turn
    const hub = f.world(0, 10.5, 3.55);
    sails = new THREE.Group(); sails.position.copy(hub); sails.rotation.y = Math.PI; sails.rotation.x = -0.12;
    const timberM = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.85 });
    const sailM = new THREE.MeshStandardMaterial({ map: noiseTex('#e8dcc0', 0.18, 9), roughness: 0.95, side: THREE.DoubleSide });
    const rotor = new THREE.Group(); sails.add(rotor);
    rotor.add(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.6, 12).rotateX(Math.PI / 2), timberM));
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group(); arm.rotation.z = k * Math.PI / 2 + 0.3; rotor.add(arm);
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 9.2, 0.22), timberM); spar.position.y = 4.6; arm.add(spar);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 7.0), sailM); sail.position.set(1.0, 5.4, 0.08); arm.add(sail);
      for (let j = 0; j <= 7; j++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.06), timberM); bar.position.set(0.95, 1.9 + j, 0.14); arm.add(bar); }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 7.1, 0.07), timberM); rail.position.set(1.9, 5.4, 0.14); arm.add(rail);
    }
    sails.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    sails.userData.rotor = rotor;
    group.add(sails);
    // a few sacks of flour by the door
    for (let k = 0; k < 3; k++) { const p = f.world(-1.4 + k * 0.7, 0, 4.3); props.wooden_crate_02.push(M4(p.x, gy(p.x, p.z), p.z, rng() * 6, 0.8)); }
  }

  // ---------- fields ----------
  const wheatM = new THREE.MeshStandardMaterial({ map: stalkTex(['#9a8a48', '#a89650', '#8c7e3c'], ['#e3c46a', '#d9b65a', '#ecd282']), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
  const lavM = new THREE.MeshStandardMaterial({ map: stalkTex(['#5f7a4a', '#6a8452'], ['#8a6cc8', '#7a5cb8', '#9b7fd6'], 40, 0.3), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
  const flowerM = new THREE.MeshStandardMaterial({ map: flowerTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
  windify(wheatM, 0.35); windify(lavM, 0.18); windify(flowerM, 0.15);
  const field = (x0, z0, x1, z1, rowGap, gap, h, out, ang = 0) => {
    const c = Math.cos(ang), s = Math.sin(ang), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let u = x0; u <= x1; u += rowGap) for (let v = z0; v <= z1; v += gap) {
      const lx = u - cx + (rng() - 0.5) * 0.12, lz = v - cz + (rng() - 0.5) * gap * 0.6;
      const x = cx + lx * c + lz * s, z = cz - lx * s + lz * c;
      out.push(M4(x, gy(x, z) - 0.05, z, rng() * 6, h * (0.85 + rng() * 0.3), h * (0.8 + rng() * 0.35)));
    }
  };
  const wheat = [], lav = [];
  field(-88, 158, -50, 184, 0.55, 0.5, 1.0, wheat, 0.05);
  field(46, 176, 80, 206, 0.55, 0.5, 1.0, wheat, -0.08);
  field(-80, 127, -44, 149, 1.3, 0.55, 0.75, lav, 0.0);
  scatter(group, crossCard(0.7, 1.0), wheatM, wheat);
  scatter(group, crossCard(0.75, 0.8), lavM, lav);
  // dry-stone field walls
  const stoneWall = (pts) => { for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2); for (let k = 0; k < n; k++) { const xa = ax + (bx - ax) * k / n, za = az + (bz - az) * k / n, xb = ax + (bx - ax) * (k + 1) / n, zb = az + (bz - az) * (k + 1) / n; const ya = gy(xa, za), yb = gy(xb, zb), L = Math.hypot(xb - xa, zb - za); W.box('stoneDark', (xa + xb) / 2, (ya + yb) / 2 + 0.35, (za + zb) / 2, 0.6, 0.9, L + 0.05, { y: Math.atan2(xb - xa, zb - za), x: -Math.atan2(yb - ya, L) }); } } };
  stoneWall([[-90, 156], [-48, 156], [-48, 186], [-90, 186]]);
  stoneWall([[44, 174], [82, 174], [82, 208]]);
  stoneWall([[-82, 125.5], [-42, 125.5], [-42, 151]]);
  for (const [x0, z0, x1, z1] of [[-90, 156, -48, 156], [-48, 156, -48, 186], [-90, 186, -48, 186], [44, 174, 82, 174], [82, 174, 82, 208], [-82, 125.5, -42, 125.5], [-42, 125.5, -42, 151]]) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; addCollider(cx, cz, Math.abs(x1 - x0) / 2 + 0.3, Math.abs(z1 - z0) / 2 + 0.3, 0, 'fieldwall');
  }

  // ---------- blossoming orchard east of the paddock ----------
  {
    const TM = treeMaterials(windify);
    // apple and cherry blossom: the leaf atlas repainted as petals (alpha kept), a few green leaves left
    const petals = (pink) => {
      const m = TM.leaf.clone(); m.color = new THREE.Color(0xffffff);
      const tex = new THREE.CanvasTexture(document.createElement('canvas')); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      m.map = tex;
      const go = () => {
        const im = TM.leaf.map.image;
        if (!im || !im.width || im.complete === false) { setTimeout(go, 250); return; }
        const c = tex.image; c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height), a = d.data, r = makeRng(17);
        for (let k = 0; k < a.length; k += 4) {
          if (a[k + 3] < 8) continue;
          const l = (a[k] * 0.3 + a[k + 1] * 0.59 + a[k + 2] * 0.11) / 255;
          if (((k >> 2) % 97) < 9) continue; // the odd green leaf
          const w = Math.min(1, Math.max(0, (l - 0.35) / 0.5)), sh = 0.55 + 0.6 * l;
          a[k] = Math.min(255, (pink[0] + (255 - pink[0]) * w) * sh); a[k + 1] = Math.min(255, (pink[1] + (250 - pink[1]) * w) * sh); a[k + 2] = Math.min(255, (pink[2] + (250 - pink[2]) * w) * sh);
        }
        void r; g.putImageData(d, 0, 0); tex.needsUpdate = true;
      };
      go();
      windify(m, 0.08); return m;
    };
    const blossom = petals([236, 120, 160]), white = petals([250, 214, 224]);
    const V = [0, 1, 2].map((i) => broadleafVariant(900 + i, 0.5));
    const lists = V.map(() => []);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) {
      const x = 46 + i * 6 + (rng() - 0.5) * 0.8, z = 131 + j * 5.6 + (i % 2) * 2.8;
      lists[(i + j) % 3].push(M4(x, gy(x, z) - 0.1, z, rng() * 6, 0.9 + rng() * 0.25));
      addCollider(x, z, 0.3, 0.3, 0, 'tree');
    }
    V.forEach((v, i) => { if (!lists[i].length) return; scatter(group, v.trunk, TM.bark, lists[i], true); scatter(group, v.leaves, i === 1 ? white : blossom, lists[i], true); });
    stoneWall([[42, 128], [82, 128], [82, 172], [42, 172], [42, 150]]);
    for (const [x0, z0, x1, z1] of [[42, 128, 82, 128], [82, 128, 82, 172], [42, 172, 82, 172], [42, 150, 42, 172]]) { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; addCollider(cx, cz, Math.abs(x1 - x0) / 2 + 0.3, Math.abs(z1 - z0) / 2 + 0.3, 0, 'fieldwall'); }
    for (let k = 0; k < 10; k++) { const x = 48 + rng() * 30, z = 133 + rng() * 34; props.wicker_basket_01.push(M4(x, gy(x, z), z, rng() * 6, 0.9)); }
  }

  // ---------- ornamental trees: limes by the inn, the market and between the cottages ----------
  {
    const TM = treeMaterials(windify);
    const V = [0, 1, 2].map((i) => broadleafVariant(700 + i, 0.85));
    const lists = V.map(() => []);
    [[-28, 145], [-8.5, 155], [-27, 156.5], [-12, 180], [-36, 179], [-20, 199], [-33, 214], [13, 172], [31, 178], [16, 205], [32, 207], [-50, 205], [12, 132], [-24, 128]]
      .forEach(([x, z], i) => { lists[i % 3].push(M4(x, gy(x, z) - 0.1, z, rng() * 6, 0.85 + rng() * 0.3)); addCollider(x, z, 0.35, 0.35, 0, 'tree'); });
    V.forEach((v, i) => { scatter(group, v.trunk, TM.bark, lists[i], true); scatter(group, v.leaves, TM.leaf, lists[i], true); });
  }

  // ---------- hedges (clipped box shrubs) and flowers ----------
  const hedgeGeo = new THREE.IcosahedronGeometry(0.5, 2);
  const hedgeMat = new THREE.MeshStandardMaterial({ map: noiseTex('#3d5a2a', 0.35, 3), roughness: 0.95 });
  const hl = hedgeM.map(([x, z, a, s, y]) => M4(x, (y !== undefined ? gy(x, z) + y : gy(x, z) + 0.25), z, a, s, y !== undefined ? s * 0.35 : s * 0.7));
  scatter(group, hedgeGeo, hedgeMat, hl, true);
  scatter(group, crossCard(0.55, 0.5), flowerM, flowers);
  // wildflower strips along the road
  const wild = [];
  for (let z = 140; z < 204; z += 0.7) for (const s of [-1, 1]) { if (rng() < 0.35) continue; const x = roadX(z) + s * (4.6 + rng() * 1.6); wild.push(M4(x, gy(x, z), z, rng() * 6, 0.7 + rng() * 0.4)); }
  scatter(group, crossCard(0.55, 0.5), flowerM, wild);

  for (const [name, list] of Object.entries(props)) await glbInstances(group, name, list);
  group.add(B.build('suburb-built'));
  scene.add(group);
  return group;
}

export function updateSuburb(dt) {
  if (sails) sails.userData.rotor.rotation.z -= dt * 0.55;
}
