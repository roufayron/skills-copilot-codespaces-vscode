// Opening scene (Skyrim-style): the hero rides into Ranvik on the back of Hemmo's cart,
// looking back along the road. At the gate the cell changes, the hero climbs down inside the
// walls and Hemmo has a word before the game is handed over to the player.
import * as THREE from 'three';
import { mat } from '../world/materials.js';
import { groundY } from '../world/terrain.js';
import { clothMaterial } from '../char/clothes.js';
import { makeHorse } from '../world/horses.js';

const SPEED = 3.2;              // m/s, an easy walk
const SEAT = new THREE.Vector3(0.3, 1.06 + 0.8, -0.35); // hero's eyes, cart-local (front is +z)
const YAW_LIMIT = 2.9, PITCH_MIN = -0.7, PITCH_MAX = 0.45;

// What Hemmo says on the way: [seconds from start, line, journal key]
const LINES = [
  [2.6, 'Проснулся? Держись за борт, тут колея. До Ранвика рукой подать.'],
  [11.7, 'Одиннадцать лет тебя не было, говоришь? Войну ты пропустил, и слава богам. Многие с неё не вернулись.'],
  [22.8, 'Теперь у нас две власти. На севере королева Элиса, на юге смотритель Рикод. Королевство вроде одно, а на дорогах берут пошлины, как с чужих.', 'two'],
  [35.8, 'Над воротами увидишь три знамени: Вальтрон, южная администрация и герб Ранвальда. На севере их только два.', 'flags'],
  [47.5, 'В бумагах город теперь зовут Эрлиэном. Местные плюются: для нас он как был Ранвик, так и остался.', 'names'],
  [57.9, 'Приехали почти. Телегу оставлю у конюшен: с повозкой за стены без пропуска не пустят. До ворот дойдёшь пешком.'],
];

export function buildCart() {
  const g = new THREE.Group();
  const wood = mat('wood'), timber = mat('timber');
  const box = (m, x, y, z, w, h, d) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  box(wood, 0, 1.0, 0, 1.6, 0.12, 2.8);                       // bed
  for (const s of [-1, 1]) box(wood, s * 0.8, 1.3, 0, 0.08, 0.5, 2.8); // sides
  box(wood, 0, 1.2, 1.4, 1.6, 0.3, 0.08);                      // front board, low so the horse shows over it
  for (const s of [-1, 1]) { const sh = box(timber, s * 0.52, 1.0, 2.75, 0.09, 0.09, 2.9); sh.rotation.x = 0.06; } // shafts
  const horse = makeHorse('Idle', { offset: Math.random() * 3, coat: 'bay' });
  horse.root.position.set(0, 0, 3.0); g.add(horse.root);
  g.userData.horse = horse;
  box(timber, 0, 1.55, 1.25, 1.5, 0.08, 0.32);                 // driver's bench
  // load: crates and sacks at the front of the bed
  const crate = mat('wood');
  box(crate, -0.5, 1.28, 0.95, 0.5, 0.44, 0.55).rotation.y = 0.12;  // low load, so the horse shows over it
  box(crate, 0.52, 1.24, 0.35, 0.45, 0.36, 0.45).rotation.y = -0.2;
  const sackM = clothMaterial({ type: 'linen', color: '#a8966e', wear: 0.5, scale: 2.5 });
  for (const [x, z, r] of [[-0.4, 0.15, 0.3], [0.1, 0.2, -0.4], [-0.4, -0.75, 1.2]]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), sackM); s.scale.set(1.15, 0.62, 0.85); s.position.set(x, 1.24, z); s.rotation.y = r; s.castShadow = true; g.add(s);
  }
  const wheels = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(s * 0.95, 0.65, 0.3);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.06, 8, 28), timber); rim.rotation.y = Math.PI / 2; rim.castShadow = true; w.add(rim);
    for (let k = 0; k < 6; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.16, 0.05), timber); sp.rotation.x = (k / 6) * Math.PI; w.add(sp); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.2, 12), timber); hub.rotation.z = Math.PI / 2; w.add(hub);
    g.add(w); wheels.push(w);
  }
  g.userData.wheels = wheels;
  return g;
}

export function createIntro(ctx) {
  const { scene, camera, ui, input, sound } = ctx;
  // route: the south road from Melvin up to the south gate
  const park = ctx.park;
  const pts = [[-34, 330], [-22, 270], [-6, 205], [-4.3, 180], [-2.6, 165], [4, 157], [park.x, park.z + 9], [park.x, park.z]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const length = curve.getLength();
  const cart = buildCart(); scene.add(cart);
  cart.userData.horse.play('Walk', 0).timeScale = 0.8;
  if (ctx.driver) { ctx.driver(cart); }
  if (ctx.parked) ctx.parked.visible = false;
  let s = 0, yaw = 0.15, pitch = -0.26, said = 0, done = false, phase = 'ride', shake = 0;
  const tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
  let resolve; const finished = new Promise((r) => (resolve = r));

  function poseCart() {
    const u = Math.min(1, s / length);
    curve.getPointAt(u, tmp); curve.getTangentAt(u, fwd);
    const front = tmp.clone().addScaledVector(fwd, 1.3), back = tmp.clone().addScaledVector(fwd, -1.3);
    const yF = groundY(front.x, front.z), yB = groundY(back.x, back.z);
    const heading = Math.atan2(fwd.x, fwd.z);
    const bump = Math.sin(s * 3.1) * 0.012 + Math.sin(s * 7.3) * 0.006;
    cart.position.set(tmp.x, (yF + yB) / 2 + bump, tmp.z);
    cart.rotation.set(-Math.atan2(yF - yB, 2.6), heading, Math.sin(s * 2.3) * 0.012, 'YXZ');
    for (const w of cart.userData.wheels) w.rotation.x = s / 0.65;
  }

  function placeCamera() {
    cart.updateMatrixWorld(true);
    camera.position.copy(SEAT).applyMatrix4(cart.matrixWorld);
    camera.position.y += Math.sin(s * 3.1 + 1) * 0.01;
    // hero sits on the tail facing back along the road (camera looks down local -z); free look within limits
    cart.getWorldQuaternion(q);
    e.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(e));
  }

  const api = {
    get active() { return !done; },
    finished,
    look(y, p) { yaw = y; pitch = p; },
    skipTo(t) { s = Math.min(length, t * SPEED); while (said < LINES.length && LINES[said][0] < t) { if (LINES[said][2]) ctx.unlock(LINES[said][2]); said++; } },
    update(dt) {
      if (done || phase !== 'ride') return;
      const sens = input.touch ? 0.0042 : 0.0022;
      yaw = THREE.MathUtils.clamp(yaw - input.lookX * sens, -YAW_LIMIT, YAW_LIMIT);
      pitch = THREE.MathUtils.clamp(pitch - input.lookY * sens, PITCH_MIN, PITCH_MAX);
      input.lookX = input.lookY = 0;
      s += SPEED * dt;
      const t = s / SPEED;
      if (said < LINES.length && t >= LINES[said][0]) {
        const [, text, j] = LINES[said++];
        ui.subtitle('Хеммо Рад', text, 7600); sound.voice?.();
        if (j) ctx.unlock(j);
      }
      poseCart(); placeCamera();
      if (s >= length || input.consume('Space') || input.consume('Escape') || api._skip) arrive();
    },
  };

  async function arrive() {
    if (phase !== 'ride') return; phase = 'arrive';
    ui.subtitle('', '', 1);
    await ctx.enterCity();          // fade out at the stables
    scene.remove(cart);
    if (ctx.parked) ctx.parked.visible = true;
    await ctx.dismount();           // climb down + talk to Hemmo
    done = true; resolve();
  }
  api.skip = () => { api._skip = true; };
  poseCart(); placeCamera();
  return api;
}
