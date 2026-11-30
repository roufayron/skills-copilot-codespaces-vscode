import * as THREE from 'three';
import { Builder, addCollider, pyramidRoof, gableRoof, PLATFORMS } from './builder.js';
import { house, SIGNS, LIGHTS } from './buildings.js';
import { BRIDGE, FORTRESS, ROADS } from './layout.js';
import { heightAt, WATER_Y } from './heightfield.js';
import { groundY } from './terrain.js';
import { gltf } from '../core/assets.js';
import { makeRng } from '../core/noise.js';

export function buildExtras(scene) {
  const rng = makeRng(1212);
  const B = new Builder();

  // ---- the fifth bridge over the Heim (stone, three arches) ----
  const road = ROADS.find((r) => r.name.includes('мосту'));
  const a = road.pts[4], b = road.pts[5];
  const dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const bf = B.frame(BRIDGE.x, 0, BRIDGE.z, -dir);
  const L = BRIDGE.len, W = BRIDGE.w;
  const e0 = bf.world(-L / 2, 0, 0), e1 = bf.world(L / 2, 0, 0);
  const deckY = Math.max(groundY(e0.x, e0.z), groundY(e1.x, e1.z), WATER_Y + 3.6) + 0.2;
  PLATFORMS.push({ x: BRIDGE.x, z: BRIDGE.z, hw: L / 2 + 1, hd: W / 2, c: Math.cos(dir), s: Math.sin(dir), y: deckY + 0.45, ramp: true, y0: groundY(e0.x, e0.z), y1: groundY(e1.x, e1.z) });
  bf.box('stone', 0, deckY, 0, L, 0.8, W);
  bf.box('cobble', 0, deckY + 0.42, 0, L, 0.05, W - 0.9);
  for (const s of [-1, 1]) {
    bf.box('stone', 0, deckY + 0.95, s * (W / 2 - 0.25), L, 1.1, 0.5);
    addColliderFrame(bf, 0, s * (W / 2 - 0.25), L, 0.6);
  }
  for (const px of [-L / 2 + 2, -8, 8, L / 2 - 2]) bf.box('stone', px, (deckY + WATER_Y - 3) / 2, 0, 3.0, deckY - WATER_Y + 3, W + 0.6);
  for (const [cx, span] of [[-L / 4 - 1.5, 13], [0, 13], [L / 4 + 1.5, 13]]) {
    // arch spandrels (approximation): a curved underside via a flattened cylinder
    bf.cyl('stone', cx, deckY - 2.6, 0, span / 2, span / 2, W + 0.2, 20, false, { x: Math.PI / 2 });
  }
  // water-level cutwaters
  for (const px of [-8, 8]) bf.box('stone', px, WATER_Y + 0.5, 0, 4.2, 2.4, W + 1.6, { y: 0 });
  LIGHTS.push(bf.world(-L / 2 + 1, deckY + 3, W / 2), bf.world(L / 2 - 1, deckY + 3, -W / 2));
  for (const s of [-1, 1]) bf.box('iron', s * (L / 2 - 1), deckY + 2, s * W / 2, 0.12, 3.4, 0.12);
  BRIDGE.deckY = deckY; BRIDGE.rot = dir;

  // ---- Rikod's eastern fortress ----
  const F = FORTRESS; const fy = groundY(F.x, F.z) - 0.5;
  const ff = B.frame(F.x, fy, F.z, 0);
  const side = 64, wallH = 13;
  for (const [cx, cz, w, d] of [[0, -side / 2, side, 3.4], [0, side / 2, side, 3.4], [-side / 2, 0, 3.4, side], [side / 2, 0, 3.4, side]]) {
    if (cx === -side / 2) { // west side has the gate
      ff.box('wallStone', cx, wallH / 2, -side / 4 - 3, d, wallH + 2, side / 2 - 6);
      ff.box('wallStone', cx, wallH / 2, side / 4 + 3, d, wallH + 2, side / 2 - 6);
      ff.box('wallStone', cx, wallH - 2, 0, d + 1, 5, 12);
      ff.box('door', cx - 1.8, 3.4, 0, 0.3, 6.8, 7.4);
    } else ff.box('wallStone', cx, wallH / 2, cz, w, wallH + 2, d);
    for (let k = 0; k < 14; k++) {
      const t = (k + 0.5) / 14 - 0.5;
      ff.box('wallStone', cx + (w > d ? t * w : 0), wallH + 1.3, cz + (w > d ? 0 : t * d), w > d ? 1.4 : d + 0.2, 1, w > d ? d + 0.2 : 1.4);
    }
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ff.cyl('wallStone', sx * side / 2, 9.5, sz * side / 2, 5, 5.6, 21, 18);
    ff.cyl('roofDark', sx * side / 2, 23.5, sz * side / 2, 0.2, 6.2, 7.5, 18);
  }
  ff.box('wallStone', 8, 15, 4, 22, 30, 20);
  gableRoof(ff, 'roofDark', 8, 30, 4, 22, 20, 40 * Math.PI / 180, 0.6, 0.25, 'wallStone', true);
  ff.box('wallStone', 15, 22, -4, 7, 44, 7); pyramidRoof(ff, 'roofDark', 15, 44, -4, 7, 8);
  SIGNS.push({ ...ff.world(-side / 2 - 2, wallH - 1.5, 0), rot: -Math.PI / 2, kind: 'south' });
  SIGNS.push({ ...ff.world(15, 49, -4), rot: 0, kind: 'flag-south' });
  addCollider(F.x, F.z, side / 2 + 2, side / 2 + 2, 0, 'fortress');

  // ---- Falken: a few houses on the north-eastern trail ----
  for (const [x, z, r] of [[262, -440, 0.6], [276, -456, 0.4], [248, -462, 2.2], [290, -432, -0.6], [236, -430, 3.5], [270, -478, 1.2]]) {
    const y = groundY(x, z) - 0.4;
    house(B, { x, y, z, w: 7 + rng() * 2, d: 7 + rng() * 2, rot: r, floors: 1 + (rng() < 0.4 ? 1 : 0), rng, stoneUpper: true, label: 'Дом в Фалькене' });
  }

  const group = B.build('extras');
  scene.add(group);
  return group;
}

function addColliderFrame(f, cx, cz, w, d) {
  const p = f.world(cx, 0, cz); addCollider(p.x, p.z, w / 2, d / 2, -f.rot, 'bridge');
}

export async function placePier(scene) {
  const g = await gltf('modular_wooden_pier');
  const pier = g.scene.clone();
  const box = new THREE.Box3().setFromObject(pier);
  const x = BRIDGE.x + 34, z = BRIDGE.z + 30;
  pier.position.set(x, WATER_Y + 0.9 - box.min.y * 0.0, z);
  pier.rotation.y = -BRIDGE.rot + Math.PI / 2;
  pier.scale.setScalar(1.6);
  pier.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(pier);
  return { x, z };
}

// Distant terrain ring that continues the land past the playable area.
export function buildOuterTerrain(terrainMat) {
  const size = 6400, seg = 128;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const inner = Math.max(Math.abs(x), Math.abs(z)) < 870;
    p.setY(i, inner ? heightAt(x, z) - 8 : heightAt(x, z));
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, terrainMat);
  m.receiveShadow = false;
  m.name = 'outer-terrain';
  return m;
}
