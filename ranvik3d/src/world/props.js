import * as THREE from 'three';
import { gltf } from '../core/assets.js';
import { Builder, addCollider } from './builder.js';
import { LIGHTS, SIGNS, DOORS } from './buildings.js';
import { banner, hangingSign, wallSign } from './heraldry.js';
import { makeRng } from '../core/noise.js';
import { groundY } from './terrain.js';
import { insideCity } from './layout.js';

const CLOTH = ['#8c2a24', '#2f5a7a', '#c9a23a', '#3f6b3a', '#7a3f6e', '#d8cbb0', '#a0522d'];
function clothMat(col, stripes) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, 128, 128);
  if (stripes) { g.fillStyle = '#efe6d2'; for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 14, 128); }
  for (let y = 0; y < 128; y += 2) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y, 128, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, side: THREE.DoubleSide });
}

// Instancing helper for glTF props
async function propSet(name) {
  const g = await gltf(name);
  const parts = []; g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => { if (o.isMesh) parts.push({ geo: o.geometry, mat: o.material, mtx: o.matrixWorld.clone() }); });
  const box = new THREE.Box3().setFromObject(g.scene);
  return { parts, box };
}
function instance(scene, set, list) {
  const tmp = new THREE.Matrix4();
  for (const p of set.parts) {
    const im = new THREE.InstancedMesh(p.geo, p.mat, list.length);
    list.forEach((m, i) => { tmp.multiplyMatrices(m, p.mtx); im.setMatrixAt(i, tmp); });
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
  }
}
const M = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));

export async function buildProps(scene) {
  const rng = makeRng(808);
  const B = new Builder();
  const W = B.frame(0, 0, 0, 0);
  const lists = { wine_barrel_01: [], wooden_crate_01: [], wooden_crate_02: [], wooden_bucket_01: [], wicker_basket_01: [], Lantern_01: [], wooden_barrels_01: [] };
  const extraMeshes = new THREE.Group(); extraMeshes.name = 'props';
  const outdoor = new THREE.Group(); outdoor.name = 'outdoor-signs'; outdoor.userData.always = true;

  // ---- market stalls around the fountain ----
  const stalls = [];
  const ring = [[-22, -10, 0.3], [-26, 6, Math.PI / 2], [-22, 22, 2.8], [22, -10, -0.3], [26, 6, -Math.PI / 2], [22, 22, -2.8], [-8, -14, 0], [8, -14, 0], [-10, 26, Math.PI], [10, 26, Math.PI]];
  for (const [x, z, r] of ring) {
    const f = B.frame(x, 0, z, r);
    const w = 3.6, d = 2.0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.box('timber', sx * (w / 2 - 0.1), 1.3 + (sz < 0 ? 0.35 : 0), sz * (d / 2 - 0.1), 0.12, 2.6 + (sz < 0 ? 0.7 : 0), 0.12);
    f.box('wood', 0, 0.95, 0.2, w, 0.1, d - 0.6);
    f.box('wood', 0, 0.5, 0.2, w - 0.2, 0.9, 0.08);
    const cm = clothMat(CLOTH[Math.floor(rng() * CLOTH.length)], rng() < 0.5);
    const aw = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.04, d + 0.7), cm);
    const p = f.world(0, 2.95, -0.1); aw.position.copy(p); aw.rotation.order = 'YXZ'; aw.rotation.set(0.3, r, 0);
    aw.castShadow = true; aw.receiveShadow = true; extraMeshes.add(aw);
    // goods on the counter
    for (let k = 0; k < 3; k++) {
      const q = f.world(-1.1 + k * 1.1, 1.0, 0.25);
      (rng() < 0.5 ? lists.wicker_basket_01 : lists.wooden_bucket_01).push(M(q.x, q.y, q.z, rng() * 6, 0.9));
    }
    const q = f.world(1.6, 0, -1.3); lists.wooden_crate_01.push(M(q.x, 0, q.z, r + rng(), 0.9));
    const q2 = f.world(-1.7, 0, -1.2); lists.wine_barrel_01.push(M(q2.x, 0, q2.z, rng() * 6, 0.85));
    const c = f.world(0, 0, 0); addCollider(c.x, c.z, w / 2 + 0.2, d / 2 + 0.2, -r, 'stall');
    stalls.push({ x: c.x, z: c.z, r });
  }
  // fabric rolls for Mareta's stall
  const fab = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const rm = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 12), clothMat(CLOTH[k % CLOTH.length], k % 2));
    rm.rotation.z = Math.PI / 2; rm.position.set(-22 + Math.cos(0.3) * (-1.0 + k * 0.4), 1.18, -10 + 0.25 + Math.sin(0.3) * (k * 0.1)); rm.castShadow = true; fab.add(rm);
  }
  extraMeshes.add(fab);

  // ---- carts ----
  for (const [x, z, r] of [[8, 112, 0.2], [-120, 6, 1.4], [-78, 72, 2.2], [130, -6, -1.5]]) {
    const f = B.frame(x, 0, z, r);
    f.box('wood', 0, 1.0, 0, 1.6, 0.12, 2.8);
    for (const s of [-1, 1]) { f.box('wood', s * 0.8, 1.3, 0, 0.08, 0.5, 2.8); f.cyl('timber', s * 0.95, 0.65, 0.3, 0.65, 0.65, 0.12, 14, false, { z: Math.PI / 2 }); }
    f.box('wood', 0, 1.3, 1.4, 1.6, 0.5, 0.08); f.box('timber', 0, 0.85, 2.6, 0.12, 0.12, 2.4);
    const c = f.world(0, 0, 0); addCollider(c.x, c.z, 1.0, 1.8, -r, 'cart');
    const q = f.world(0, 1.06, -0.5); lists.wooden_crate_02.push(M(q.x, q.y, q.z, r, 0.8));
  }

  // ---- benches and barrels near doors ----
  DOORS.forEach((d, i) => {
    if (d.label === 'Дом горожан' && rng() < 0.55) return;
    const s = Math.sin(d.rot), c = Math.cos(d.rot);
    const side = rng() < 0.5 ? 1 : -1;
    const x = d.x + c * side * 2.4 - s * 0.6, z = d.z - s * side * 2.4 - c * 0.6;
    const pick = rng();
    if (pick < 0.35) lists.wine_barrel_01.push(M(x, 0, z, rng() * 6, 0.9));
    else if (pick < 0.55) lists.wooden_crate_01.push(M(x, 0, z, d.rot, 0.85));
    else if (pick < 0.7) lists.wooden_bucket_01.push(M(x, 0, z, rng() * 6, 0.9));
  });
  // tavern front: barrels and benches
  const tav = DOORS.find((d) => d.target === 'tavern');
  if (tav) {
    const s = Math.sin(tav.rot), c = Math.cos(tav.rot);
    for (const k of [-4.5, -3.6, 3.2]) lists.wine_barrel_01.push(M(tav.x + c * k, 0, tav.z - s * k, tav.rot + Math.PI / 2, 0.9));
    const bf = B.frame(tav.x + c * 6 + s * 0.2, 0, tav.z - s * 6 + c * 0.2, tav.rot);
    bf.box('wood', 0, 0.45, 0, 2.2, 0.08, 0.45); for (const sx of [-1, 1]) bf.box('wood', sx * 0.9, 0.22, 0, 0.1, 0.44, 0.4);
  }
  // warehouse yard and pier crates
  for (let k = 0; k < 10; k++) lists.wooden_crate_01.push(M(-96 + (k % 5) * 1.3, 0, 78 + Math.floor(k / 5) * 1.3, rng() * 0.3, 1));
  lists.wooden_barrels_01.push(M(-84, 0, 80, 0.4, 1));
  // lanterns
  for (const L of LIGHTS) if (!L.fire) lists.Lantern_01.push(M(L.x, L.y, L.z, 0, 1.2));

  const outLan = lists.Lantern_01.filter((m) => { const p = new THREE.Vector3().setFromMatrixPosition(m); return !insideCity(p.x, p.z, -2); });
  lists.Lantern_01 = lists.Lantern_01.filter((m) => !outLan.includes(m));
  for (const [name, list] of Object.entries(lists)) if (list.length) instance(scene, await propSet(name), list);
  if (outLan.length) instance(outdoor, await propSet('Lantern_01'), outLan);

  // ---- banners and signs ----
  for (const s of SIGNS) {
    if (s.kind === 'banners') {
      const k = ['valtron', 'south', 'ranvald'];
      [-3, 0, 3].forEach((dx, i) => {
        const x = s.x + Math.cos(s.rot) * dx, z = s.z - Math.sin(s.rot) * dx;
        extraMeshes.add(banner(k[i], x, s.y, z, s.rot, 1.7, 4.4));
      });
    } else if (s.kind === 'gate') {
      ['valtron', 'south', 'ranvald'].forEach((k, i) => {
        const dx = (i - 1) * 2.6;
        outdoor.add(banner(k, s.x + Math.cos(s.rot) * dx, s.y, s.z - Math.sin(s.rot) * dx, s.rot, 2.0, 5.0));
        const ix = s.x - Math.sin(s.rot) * 9.3, iz = s.z - Math.cos(s.rot) * 9.3; // inner face too
        extraMeshes.add(banner(k, ix - Math.cos(s.rot) * dx, s.y, iz + Math.sin(s.rot) * dx, s.rot + Math.PI, 2.0, 5.0));
      });
    } else if (s.kind === 'ranvald') extraMeshes.add(banner('ranvald', s.x, s.y, s.z, s.rot, 1.8, 3.6));
    else if (s.kind === 'south') outdoor.add(banner('south', s.x, s.y, s.z, s.rot, 3.0, 7.0));
    else if (s.kind === 'flag-south') outdoor.add(banner('south', s.x, s.y, s.z, s.rot, 2.4, 4.0));
    else if (s.kind === 'guild' || s.kind === 'auction') extraMeshes.add(wallSign(s.kind, s.x, s.y + 0.9, s.z + 0.0, s.rot));
    else extraMeshes.add(hangingSign(s.kind, s.x, s.y, s.z, s.rot));
  }

  scene.add(B.build('props-built'));
  scene.add(extraMeshes);
  scene.add(outdoor);
  return { stalls };
}
