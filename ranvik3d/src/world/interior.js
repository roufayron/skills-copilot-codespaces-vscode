import * as THREE from 'three';
import { Builder, gableRoof } from './builder.js';
import { gltf } from '../core/assets.js';
import { mat } from './materials.js';

export const TAVERN_OFFSET = new THREE.Vector3(0, -300, 0);

export async function buildTavern(scene) {
  const g = new THREE.Group(); g.name = 'tavern'; g.position.copy(TAVERN_OFFSET); g.visible = false;
  const B = new Builder();
  const f = B.frame(0, 0, 0, 0);
  const W = 18, D = 14, H = 4.3;
  const colliders = [];
  const col = (x, z, w, d) => colliders.push({ x, z, hw: w / 2, hd: d / 2 });

  // floor, walls, ceiling
  f.box('floorWood', 0, -0.1, 0, W, 0.2, D);
  for (const [x, z, w, d] of [[0, -D / 2 - 0.25, W + 1, 0.5], [0, D / 2 + 0.25, W + 1, 0.5], [-W / 2 - 0.25, 0, 0.5, D], [W / 2 + 0.25, 0, 0.5, D]]) {
    f.box('stoneDark', x, 0.65, z, w, 1.3, d);
    f.box('plasterOchre', x, 1.3 + (H - 1.3) / 2, z, w, H - 1.3, d);
  }
  f.box('wood', 0, H + 0.1, 0, W, 0.2, D);
  for (let k = -3; k <= 3; k++) f.box('timber', k * 2.6, H - 0.15, 0, 0.3, 0.3, D);
  for (const z of [-D / 2 + 0.1, D / 2 - 0.1]) f.box('timber', 0, H - 0.15, z, W, 0.3, 0.2);
  for (const [x, z] of [[-W / 2 + 0.1, -D / 2 + 0.1], [W / 2 - 0.1, -D / 2 + 0.1], [-W / 2 + 0.1, D / 2 - 0.1], [W / 2 - 0.1, D / 2 - 0.1], [-3, 0], [4, 1.6]]) f.box('timber', x, H / 2, z, 0.35, H, 0.35);
  col(-3, 0, 0.5, 0.5); col(4, 1.6, 0.5, 0.5);
  // windows on the south wall (daylight)
  for (const x of [-6.5, 1.5, 6]) { f.box('windowLit', x, 2.2, D / 2 - 0.02, 1.2, 1.4, 0.05); f.box('timber', x, 2.2, D / 2 - 0.06, 0.08, 1.4, 0.05); f.box('timber', x, 1.45, D / 2 - 0.1, 1.5, 0.12, 0.25); }
  // entrance door
  f.box('door', -4, 1.25, D / 2 - 0.03, 1.4, 2.5, 0.08);
  f.box('timber', -4, 2.6, D / 2 - 0.08, 1.8, 0.25, 0.2);

  // bar counter with copper mugs
  f.box('wood', 3, 0.55, -3.0, 7.2, 1.1, 0.9); f.box('timber', 3, 1.12, -3.0, 7.4, 0.08, 1.05);
  col(3, -3.0, 7.4, 1.0); col(6.9, -4.6, 0.4, 3);
  f.box('wood', 6.9, 0.55, -4.6, 0.6, 1.1, 2.6);
  for (let k = 0; k < 6; k++) { f.cyl('copper', 0.4 + k * 0.9, 1.26, -2.85, 0.07, 0.065, 0.2, 10); }
  // shelves behind
  f.box('timber', 3, 2.0, -D / 2 + 0.25, 7, 0.08, 0.4); f.box('timber', 3, 2.8, -D / 2 + 0.25, 7, 0.08, 0.4);
  // hearth on the west wall
  f.box('stoneDark', -W / 2 + 0.8, 1.1, -1, 1.6, 2.2, 3.6);
  f.box('stoneDark', -W / 2 + 0.6, 3.1, -1, 1.2, 2.4, 2.2);
  f.box('stone', -W / 2 + 1.0, 2.25, -1, 1.9, 0.2, 3.9);
  f.box('embers', -W / 2 + 1.2, 0.25, -1, 0.9, 0.12, 1.6);
  for (let k = 0; k < 4; k++) f.box('timber', -W / 2 + 1.2, 0.36, -1.5 + k * 0.35, 0.9, 0.12, 0.14, { y: 0.5 * (k % 2 ? 1 : -1) });
  col(-W / 2 + 0.8, -1, 1.8, 3.8);
  // stairs on the east wall
  for (let k = 0; k < 10; k++) f.box('wood', W / 2 - 1.1, 0.2 + k * 0.38, 4.5 - k * 0.55, 1.8, 0.12, 0.5);
  f.box('timber', W / 2 - 2.05, 2.1, 2.2, 0.1, 0.1, 6.2, { x: 0.6 });
  col(W / 2 - 1.1, 2, 2.0, 6);
  f.box('door', W / 2 - 0.05, H - 1.0 + 0.6, -1.3, 0.08, 2.0, 1.1);

  const built = B.build('tavern-built');
  built.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(built);

  // furniture (glTF)
  const place = async (name, x, z, ry = 0, s = 1, y = 0) => {
    const m = (await gltf(name)).scene.clone();
    m.position.set(x, y, z); m.rotation.y = ry; m.scale.setScalar(s);
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(m); return m;
  };
  const tables = [[-4.5, -2.6, 'round_wooden_table_01'], [-0.5, 2.6, 'WoodenTable_01'], [-5.5, 3.4, 'round_wooden_table_01'], [3.5, 3.2, 'WoodenTable_03']];
  for (const [x, z, n] of tables) {
    await place(n, x, z, Math.random() * 0.4);
    col(x, z, 1.3, 1.3);
    for (const a of [0, 1.6, 3.2, 4.7]) await place('wooden_stool_01', x + Math.sin(a) * 1.0, z + Math.cos(a) * 1.0, a + Math.PI);
    await place('wooden_candlestick', x + 0.15, z, 0, 0.9, 0.78);
  }
  await place('wine_barrel_01', 0.2, -5.9, 0, 1.0); await place('wine_barrel_01', 1.3, -5.9, 0.4, 1.0); await place('wine_barrel_01', 0.75, -5.9, 0, 1.0, 0.95);
  col(0.8, -5.9, 2.4, 1);
  await place('jug_01', 2.0, -6.7, 0, 1.2, 2.06); await place('brass_goblets', 3.6, -6.7, 0, 1.1, 2.06); await place('jug_01', 5.0, -6.7, 0.5, 1.2, 2.86);
  await place('wooden_bowl_01', 4.6, -3.0, 0, 1.0, 1.16);
  await place('wooden_barrels_01', 7.4, 5.8, -1.2, 1.0); col(7.4, 5.8, 2, 2);
  await place('wicker_basket_01', -7.8, 4.8, 0, 1.0);
  await place('Lantern_01', 3, -2.9, 0, 1.1, 1.16);

  // lights: hearth (shadowed, flickering), bar lamp, ambient
  const fire = new THREE.PointLight(0xff8a3a, 16, 16, 1.6); fire.position.set(-W / 2 + 2.2, 1.1, -1); fire.castShadow = true; fire.shadow.mapSize.set(512, 512); fire.shadow.bias = -0.002; g.add(fire);
  const bar = new THREE.PointLight(0xffb060, 14, 12, 1.6); bar.position.set(3, 2.4, -2.6); g.add(bar);
  const mid = new THREE.PointLight(0xffc080, 10, 14, 1.6); mid.position.set(-1.5, 3.3, 2.5); g.add(mid);
  const amb = new THREE.HemisphereLight(0x8a7a6a, 0x3a2a1a, 0.55); g.add(amb);
  const win = new THREE.RectAreaLight ? null : null;
  const flames = flameSprites(g, [[-W / 2 + 1.2, 0.55, -1]], 1.0);
  for (const [x, z] of tables) flameSprites(g, [[x + 0.15, 1.1, z]], 0.12);

  scene.add(g);
  return {
    group: g, floorY: 0, colliders,
    exitLocal: new THREE.Vector3(-4, 0, D / 2 - 1.2), entryLocal: new THREE.Vector3(-4, 0, D / 2 - 1.6),
    resolve(p, r) {
      // walls
      p.x = Math.max(-W / 2 + r + 0.05, Math.min(W / 2 - r - 0.05, p.x));
      p.z = Math.max(-D / 2 + r + 0.05, Math.min(D / 2 - r - 0.05, p.z));
      for (const c of colliders) {
        const lx = p.x - c.x, lz = p.z - c.z;
        const qx = Math.max(-c.hw, Math.min(c.hw, lx)), qz = Math.max(-c.hd, Math.min(c.hd, lz));
        const ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
        if (d < r) {
          if (d < 1e-5) { const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz); if (px < pz) p.x = c.x + Math.sign(lx || 1) * (c.hw + r); else p.z = c.z + Math.sign(lz || 1) * (c.hd + r); }
          else { p.x += (ex / d) * (r - d); p.z += (ez / d) * (r - d); }
        }
      }
    },
    update(t) {
      const fl = 0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.3 + 1) + 0.05 * Math.sin(t * 31);
      fire.intensity = 16 * fl; bar.intensity = 14 * (0.95 + 0.05 * Math.sin(t * 9));
      flames.forEach((s, i) => { s.scale.y = s.userData.h * (0.85 + 0.2 * Math.sin(t * 15 + i)); });
    },
  };
}

let flameTex = null;
function flameSprites(g, pts, size) {
  if (!flameTex) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 92, 2, 32, 80, 60);
    gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.25, 'rgba(255,190,80,0.95)'); gr.addColorStop(0.6, 'rgba(255,90,20,0.5)'); gr.addColorStop(1, 'rgba(255,60,0,0)');
    x.fillStyle = gr; x.beginPath(); x.moveTo(32, 4); x.quadraticCurveTo(62, 70, 32, 124); x.quadraticCurveTo(2, 70, 32, 4); x.fill();
    flameTex = new THREE.CanvasTexture(c); flameTex.colorSpace = THREE.SRGBColorSpace;
  }
  const out = [];
  for (const [x, y, z] of pts) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffffff }));
    s.material.color.setScalar(2.2);
    s.position.set(x, y, z); s.scale.set(size * 0.55, size, 1); s.userData.h = size; g.add(s); out.push(s);
  }
  return out;
}
