import * as THREE from 'three';
import { createRenderer, setupSky } from './core/renderer.js';
import { manager } from './core/assets.js';
import { buildTerrain, groundY } from './world/terrain.js';
import { buildCity, DOORS } from './world/city.js';
import { buildNature, buildRiver } from './world/nature.js';
import { buildExtras, placePier, buildOuterTerrain } from './world/extras.js';
import { buildProps } from './world/props.js';
import { buildTavern, TAVERN_OFFSET } from './world/interior.js';
import { insideCity, PLAYER_START, GATES, LANDMARKS } from './world/layout.js';
import { initCharacters, createCharacter } from './char/character.js';
import { openCreator, heroRecipe, heroDefault } from './game/creator.js';
import { spawnNpcs, buildNear } from './actors/npcs.js';
import { Player, rebuildColliders, surfaceY } from './game/player.js';
import { initInput, input } from './game/input.js';
import { createUI, fimWord } from './game/ui.js';
import { NPCS, JOURNAL, BACKGROUNDS, PLACES } from './game/content.js';
import { Sound } from './game/sound.js';
import { createIntro, buildCart } from './game/intro.js';
import { buildStables, CART_PARK } from './world/stables.js';
import { loadHorses, updateHorses } from './world/horses.js';
import { buildSuburb, updateSuburb } from './world/suburb.js';
import { addCollider } from './world/builder.js';

const params = new URLSearchParams(location.search);
function lockPointer() { try { const r = document.getElementById('c').requestPointerLock?.(); r?.catch?.(() => {}); } catch (e) { /* pointer lock unavailable */ } }
const ui = createUI();
const SAVE_KEY = 'ranvik3d.v1';
let save = null; try { save = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { save = null; }

const choice = await new Promise((res) => {
  if (params.has('auto')) return res({ a: params.get('auto'), q: params.get('q') || 'medium' });
  ui.title(!!save, (a, q) => res({ a, q }));
});
if (choice.a === 'new') save = null;
ui.loading('Ранвик', 'Южный Вальтрон · владение Ранвальд');

const { renderer, scene, camera, composer, quality } = createRenderer(document.getElementById('c'), choice.q);
Object.assign(window, { renderer, scene, camera, THREE });
manager.onProgress = (_u, l, t) => ui.progress(Math.min(0.95, l / Math.max(t, 1)));
const step = async (p) => { ui.progress(p); await new Promise((r) => setTimeout(r, 0)); };

// ---------------- world ----------------
const sky = await setupSky(renderer, scene, 'hdri/sky.hdr');
const sun = new THREE.DirectionalLight(0xfff0d8, 3.0);
sun.castShadow = true; sun.shadow.mapSize.set(quality.shadow, quality.shadow);
const SH = 90; Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 700 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.5;
scene.add(sun, sun.target);
const fogColor = sky.horizon.clone().multiplyScalar(0.92);
scene.fog = new THREE.FogExp2(fogColor, 0.0011);
await step(0.15);

const terrain = buildTerrain(); scene.add(terrain);
const outer = buildOuterTerrain(terrain.material); scene.add(outer);
await step(0.3);
const city = buildCity(); scene.add(city.group);
buildExtras(scene); buildRiver(scene); await placePier(scene);
await loadHorses();
buildStables(scene);
await buildSuburb(scene);
const parkedCart = buildCart();
parkedCart.userData.horse.play('Idle_Eating', 0);
parkedCart.position.set(CART_PARK.x, groundY(CART_PARK.x, CART_PARK.z), CART_PARK.z); parkedCart.rotation.y = CART_PARK.heading;
scene.add(parkedCart); addCollider(CART_PARK.x, CART_PARK.z, 1.0, 1.9, -CART_PARK.heading, 'cart');
await step(0.45);
const before = new Set(scene.children);
const props = await buildProps(scene);
const cityProps = scene.children.filter((c) => !before.has(c));
await step(0.6);
const before2 = new Set(scene.children);
const nature = await buildNature(scene);
const natureObjs = scene.children.filter((c) => !before2.has(c));
await step(0.75);
const tavern = await buildTavern(scene);
await initCharacters();
const npcWorld = { floorY: (interior, x, z) => (interior ? 0 : groundY(x, z)), interiorOffset: () => TAVERN_OFFSET };
const npcs = spawnNpcs(scene, {}, npcWorld);
const npcGroups = new Set(npcs.map((n) => n.group));
rebuildColliders();
await new Promise((r) => { if (manager.itemsLoaded >= manager.itemsTotal) r(); else { manager.onLoad = r; setTimeout(r, 20000); } });
await step(1);

// ---------------- player & state ----------------
const player = new Player(camera);
const S = save || { F: {}, fim: 0, J: [], bg: null, loc: 'exterior', pos: { x: PLAYER_START.x, z: PLAYER_START.z, yaw: 0 }, seen: [] };
S.seen = S.seen || [];
if (params.get('start')) { const [l, x, z, y] = params.get('start').split(','); S.loc = l; S.pos = { x: +x, z: +z, yaw: +y }; }
const sound = new Sound();
player.onStep = (run) => sound.step(run, player.space);
player.onBounds = () => ui.bounds();
Object.assign(window, { player, S, npcs, groundY });

initInput(renderer.domElement, ui);
ui.touch = matchMedia('(pointer: coarse)').matches;

// ---------------- locations (Skyrim-style cells) ----------------
const outdoorSet = scene.children.filter((c) => c !== tavern.group && !npcGroups.has(c));
function setLocation(loc) {
  player.space = loc;
  const inTav = loc === 'tavern';
  for (const o of outdoorSet) o.visible = !inTav;
  tavern.group.visible = inTav;
  // inside the walls the meadow grass, bushes and rocks beyond them are not drawn; trees stay as the skyline
  for (const o of natureObjs) o.visible = !inTav && (loc === 'exterior' || o.userData.kind === 'tree');
  for (const o of cityProps) o.visible = !inTav && (loc === 'city' || !!o.userData.always);
  player.interior = inTav ? interiorWrap : null;
  scene.fog = inTav ? null : scene.fog || new THREE.FogExp2(fogColor, 0.0011);
  scene.background = inTav ? new THREE.Color(0x050403) : sky.hdr;
  scene.environmentIntensity = inTav ? 0.08 : 0.85;
  renderer.toneMappingExposure = inTav ? 1.15 : 0.92;
  sun.visible = !inTav;
  sound.setAmbience(loc);
}
const interiorWrap = {
  floorY: TAVERN_OFFSET.y,
  resolve(np, r) { np.x -= TAVERN_OFFSET.x; np.z -= TAVERN_OFFSET.z; tavern.resolve(np, r); np.x += TAVERN_OFFSET.x; np.z += TAVERN_OFFSET.z; },
};

async function travel(loc, x, z, yaw, title, sub) {
  ui.mode = 'loading'; player.enabled = false; ui.prompt(null);
  await ui.fade(true);
  ui.loading(title, sub);
  setLocation(loc);
  if (loc === 'tavern') player.place(x, z, yaw, TAVERN_OFFSET.y); else player.place(x, z, yaw);
  buildNear(npcs, player, 60);
  npcs.forEach((n) => n.update(0.016, player, 0));
  composer.render(); // warm up the new cell behind the loading screen
  await new Promise((r) => setTimeout(r, 900));
  ui.hideScreen(); await ui.fade(false);
  ui.mode = 'play'; player.enabled = true;
  saveGame();
}

// ---------------- journal, money, flags ----------------
function unlock(k) {
  if (!JOURNAL[k] || S.F['j_' + k]) return;
  S.F['j_' + k] = 1; S.J.push(k); ui.note('Дневник: ' + JOURNAL[k][0]); sound.chime();
}
function addFim(n) { S.fim += n; ui.purse(S.fim); if (n > 0) ui.note(`+${n} ${fimWord(n)}`); }

// ---------------- dialogue engine ----------------
let talk = null;
let talkDone = null;
function openDialog(npc, key = 'dlg') {
  talk = { npc, node: 'a', dlg: npc.def[key] || npc.def.dlg }; npc.talking = true; player.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  showNode();
}
function showNode() {
  const d = talk.dlg, n = d[talk.node];
  if (n.j) unlock(n.j);
  if (n.g && !S.F[n.g[1]]) { S.F[n.g[1]] = 1; addFim(n.g[0]); }
  const cs = n.c.filter((c) => (!c[3] || S.F[c[3]]) && !(c[5] && S.F[c[5]]));
  talk.cs = cs;
  ui.dialog(talk.npc.name, talk.npc.role, n.t, cs.map((c) => ({ label: c[0] + (c[4] ? ` (${c[4]} ${fimWord(c[4])})` : ''), off: c[4] && S.fim < c[4] })), pick);
  sound.voice();
}
function pick(i) {
  if (i < 0) return endDialog();
  const c = talk.cs[i]; if (!c || (c[4] && S.fim < c[4])) return;
  if (c[4]) { S.fim -= c[4]; ui.purse(S.fim); sound.coin(); }
  if (c[2]) { S.F[c[2]] = 1; if (JOURNAL[c[2]]) unlock(c[2]); }
  if (c[1]) { talk.node = c[1]; showNode(); } else endDialog();
}
function endDialog() {
  if (!talk) return;
  talk.npc.talking = false; talk = null; ui.closeDialog(); player.enabled = true; saveGame();
  if (talkDone) { const f = talkDone; talkDone = null; f(); }
  if (!ui.touch) lockPointer();
}

// ---------------- interaction targets ----------------
function currentTarget() {
  const f = player.forward();
  let best = null, bs = 1e9;
  for (const n of npcs) {
    if (n.space !== player.space || !n.group.visible) continue;
    const p = n.group.position, dx = p.x - player.pos.x, dz = p.z - player.pos.z, d = Math.hypot(dx, dz);
    if (d > 3.0) continue;
    const dot = (dx * f.x + dz * f.z) / (d || 1); if (dot < 0.55) continue;
    const s = d - dot; if (s < bs) { bs = s; best = { type: 'npc', npc: n, who: n.name, act: n.def.dlg ? 'Говорить' : 'Обратиться' }; }
  }
  if (player.space === 'tavern') {
    const lx = player.pos.x - TAVERN_OFFSET.x - tavern.exitLocal.x, lz = player.pos.z - TAVERN_OFFSET.z - tavern.exitLocal.z;
    if (Math.hypot(lx, lz) < 1.8 && !best) return { type: 'exit', who: 'Ранвик', act: 'Выйти' };
    return best;
  }
  if (best) return best;
  for (const d of DOORS) {
    if ((d.space || 'city') !== player.space) continue;
    const dx = d.x - player.pos.x, dz = d.z - player.pos.z, dist = Math.hypot(dx, dz);
    if (dist > (d.gate ? 4.2 : 2.3)) continue;
    const dot = (dx * f.x + dz * f.z) / (dist || 1); if (dot < 0.2 && dist > 1.0) continue;
    if (dist < bs + 2) { bs = dist; best = { type: 'door', door: d, who: d.label, act: d.verb || (d.target === 'tavern' ? 'Войти' : 'Открыть') }; }
  }
  return best;
}

function interact(t) {
  if (!t) return;
  if (t.type === 'npc') {
    if (t.npc.def.gateGuard && !S.F.gatePass) stopAtGate(t.npc);
    else if (t.npc.def.dlg) openDialog(t.npc);
    else { const b = t.npc.def.barks; ui.subtitle(t.npc.name, b[Math.floor(Math.random() * b.length)]); }
  } else if (t.type === 'exit') {
    const d = DOORS.find((x) => x.target === 'tavern');
    const s = Math.sin(d.rot), c = Math.cos(d.rot);
    travel('city', d.x + s * 0.8, d.z + c * 0.8, Math.atan2(-s, -c) + Math.PI, 'Ранвик', 'Южная улица');
  } else if (t.type === 'door') {
    const d = t.door;
    if (d.target === 'tavern') { sound.door(); travel('tavern', TAVERN_OFFSET.x + tavern.entryLocal.x, TAVERN_OFFSET.z + tavern.entryLocal.z, 0, '«Медная кружка»', 'Ранвик · таверна'); if (!S.F.seen_tavern) { S.F.seen_tavern = 1; setTimeout(() => ui.discover('«Медная кружка»', 'Таверна'), 1500); } }
    else if (d.target?.startsWith('loc:')) {
      if (d.gate === 'S' && d.target === 'loc:city' && !S.F.gatePass) { const g = nearestGateGuard(); if (g) { stopAtGate(g); return; } }
      const loc = d.target.slice(4), a = d.arrive; sound.gate();
      travel(loc, a.x, a.z, Math.atan2(-a.dx, -a.dz), loc === 'city' ? 'Ранвик' : 'Окрестности Ранвика', loc === 'city' ? GATES.find((g) => g.id === d.gate).name : 'Ранвальд');
      if (loc === 'city' && !S.F.seen_city) { S.F.seen_city = 1; setTimeout(() => ui.discover('Ранвик', 'Владение Ранвальд'), 2200); }
    } else {
      const msg = d.target?.startsWith('locked:') ? d.target.slice(7) : 'Заперто.';
      ui.note(msg); sound.locked();
    }
  }
}

// ---------------- compass markers ----------------
const tavDoor = DOORS.find((d) => d.target === 'tavern');
function compassMarks() {
  const marks = [];
  const add = (x, z, label, cls, maxD = 1e9) => { const dx = x - player.pos.x, dz = z - player.pos.z, d = Math.hypot(dx, dz); if (d > maxD) return; marks.push({ bearing: Math.atan2(dx, -dz), label, cls, alpha: d < 30 ? 0.55 : 1 }); };
  if (player.space === 'exterior') {
    add(0, 0, 'Ранвик'); add(-354, 247, 'Пятый мост', null, 500); add(570, -42, 'Восточная крепость', null, 700);
  } else if (player.space === 'city') {
    if (!S.F.seen_tavern) add(tavDoor.x, tavDoor.z, '«Медная кружка»');
    for (const L of LANDMARKS) if (['hall', 'temple', 'auction', 'guild'].includes(L.id)) add(L.x, L.z, L.label, null, 160);
    for (const g of GATES) add(g.x, g.z, g.name, null, 60);
    if (S.F.j_pedigree) { /* the trail leads to Hand: no marker in this demo */ }
    else if (S.F.j_book) { const a = npcs.find((n) => n.id === 'ansel'); add(a.pos.x, a.pos.z, 'Ансель Тойс', 'npc'); }
  }
  for (const n of npcs) if (n.space === player.space && n.dist < 18 && n.def.dlg) add(n.group.position.x, n.group.position.z, n.name, 'npc');
  return marks;
}
function placeName() {
  if (player.space === 'tavern') return '«Медная кружка»';
  if (player.space === 'city') {
    const x = player.pos.x, z = player.pos.z;
    if (Math.abs(x) < 38 && z > -22 && z < 32) return 'Городской рынок';
    if (Math.abs(x) < 30 && z < -46 && z > -78) return 'Ратушная площадь';
    if (z < -78 && x > 40) return 'Храмовая улица';
    if (z < -78 && x < -40) return 'Театральная улица';
    if (z > 40 && x > 40) return 'Медная улица';
    if (z > 40 && x < -40) return 'Складская улица';
    if (z > 40) return 'Южная улица';
    return 'Ранвик';
  }
  for (const p of PLACES) if (p.id !== 'ranvik' && p.id !== 'market' && p.id !== 'hallsq' && Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < p.r) return p.name;
  return 'Окрестности Ранвика';
}
function discoveries() {
  if (player.space !== 'exterior') return;
  for (const p of PLACES) {
    if (['ranvik', 'market', 'hallsq'].includes(p.id) || S.seen.includes(p.id)) continue;
    if (Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < p.r) { S.seen.push(p.id); ui.discover(p.name); sound.chime(); }
  }
}

// ---------------- barks ----------------
let barkCD = 0;
// ---------------- the south gate watch ----------------
let gateArmed = true;
function nearestGateGuard() {
  let best = null, bd = 1e9;
  for (const n of npcs) if (n.def.gateGuard && n.space === player.space && n.built) { const d = n.dist ?? 1e9; if (d < bd) { bd = d; best = n; } }
  return best;
}
function stopAtGate(g) { ui.prompt(null); openDialog(g, 'stop'); }
function gateWatch() {
  if (S.F.gatePass || player.space !== 'exterior') return;
  const g = nearestGateGuard(); if (!g) return;
  if (g.dist < 3.6 && gateArmed) { gateArmed = false; stopAtGate(g); }
  else if (g.dist > 7) gateArmed = true;
}

function barks(dt) {
  barkCD -= dt; if (barkCD > 0 || talk) return;
  for (const n of npcs) {
    if (n.space !== player.space || !n.group.visible || n.dist > 6 || n.dist < 1.2) continue;
    if (performance.now() - n.lastBark < 40000 || Math.random() > 0.02) continue;
    const b = n.def.barks; if (!b?.length) continue;
    n.lastBark = performance.now(); barkCD = 7;
    ui.subtitle(n.name, b[Math.floor(Math.random() * b.length)]); sound.voice(0.5);
    break;
  }
}

// ---------------- save ----------------
function saveGame() {
  try {
    const loc = player.space;
    const pos = loc === 'tavern' ? { x: tavDoor.x + Math.sin(tavDoor.rot) * 0.8, z: tavDoor.z + Math.cos(tavDoor.rot) * 0.8, yaw: player.yaw } : { x: player.pos.x, z: player.pos.z, yaw: player.yaw };
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...S, loc: loc === 'tavern' ? 'city' : loc, pos }));
  } catch (e) { /* storage unavailable */ }
}
addEventListener('pagehide', saveGame);
setInterval(() => { if (ui.mode === 'play') saveGame(); }, 6000);

// ---------------- hero: creation and third-person view ----------------
let intro = null;
let pendingCreator = false, creator = null, hero = null, thirdPerson = params.has('tp'), heroAnim = null;
function buildHero() {
  if (hero) { scene.remove(hero.root); hero = null; }
  if (!S.hero && thirdPerson) S.hero = heroDefault();
  if (!S.hero) return;
  hero = createCharacter(heroRecipe(S.hero), { hiRes: true });
  hero.root.visible = false; scene.add(hero.root);
  hero.actions = {}; for (const [k, c] of Object.entries(hero.clips)) hero.actions[k] = hero.mixer.clipAction(c);
  heroAnim = null;
}
async function runCreator() {
  const prev = ui.mode; ui.mode = 'creator'; ui.hud(false); player.enabled = false; document.exitPointerLock?.();
  creator = openCreator({ renderer, envScene: scene, ui, start: S.hero });
  if (params.get('ctab') && STILL) setTimeout(() => { window.__creatorShot = true; }, 2500);
  S.hero = await creator.done; creator = null;
  buildHero(); saveGame();
  ui.mode = prev === 'creator' ? 'play' : prev; ui.hud(true);
}
function updateHero(dt) {
  if (!hero) return;
  hero.root.visible = thirdPerson;
  if (!thirdPerson) return;
  hero.root.position.copy(player.pos); hero.root.rotation.y = player.yaw + Math.PI;
  const sp = Math.hypot(player.vel.x, player.vel.z);
  const want = sp > 4.6 ? 'run' : sp > 0.4 ? 'walk' : 'idle';
  const a = hero.actions[want];
  if (heroAnim !== a) { a.reset().fadeIn(0.2).play(); if (heroAnim) heroAnim.fadeOut(0.2); heroAnim = a; }
  a.timeScale = want === 'walk' ? sp / 1.5 : want === 'run' ? sp / 5 : 1;
  hero.mixer.update(dt);
  const tgt = player.pos.clone().add(new THREE.Vector3(0, 1.62, 0));
  const cp = Math.cos(player.pitch);
  const dir = new THREE.Vector3(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp);
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  camera.position.copy(tgt).addScaledVector(dir, -2.6).addScaledVector(right, 0.42);
  if (!player.interior) camera.position.y = Math.max(camera.position.y, groundY(camera.position.x, camera.position.z) + 0.3);
  camera.lookAt(tgt.clone().addScaledVector(dir, 4).addScaledVector(right, 0.42));
}
addEventListener('keydown', (e) => {
  if (ui.mode !== 'play') return;
  if (e.code === 'KeyV' || e.code === 'KeyF') { if (!S.hero) { S.hero = heroDefault(); buildHero(); } thirdPerson = !thirdPerson; }
  if (e.code === 'KeyK') runCreator();
});

// ---------------- opening scene: the cart ride ----------------
const CART = { x: CART_PARK.x, z: CART_PARK.z, r: CART_PARK.heading }; // Hemmo's cart at the stables
const cartLocal = (lx, lz) => ({ x: CART.x + lx * Math.cos(CART.r) + lz * Math.sin(CART.r), z: CART.z - lx * Math.sin(CART.r) + lz * Math.cos(CART.r) });
async function startIntro() {
  ui.mode = 'cutscene'; ui.hud(false); ui.prompt(null); player.enabled = false;
  setLocation('exterior');
  const skipBtn = document.createElement('button'); skipBtn.id = 'skipIntro'; skipBtn.textContent = (ui.touch ? '' : 'Пробел — ') + 'Пропустить ▸';
  document.getElementById('ui').appendChild(skipBtn);
  intro = createIntro({ scene, camera, ui, input, sound, unlock, enterCity: introEnterCity, dismount: introDismount, park: CART_PARK, parked: parkedCart, driver: seatDriver });
  skipBtn.onclick = () => intro.skip();
  if (params.get('introT')) intro.skipTo(+params.get('introT'));
  if (params.get('introYaw')) intro.look(+params.get('introYaw'), +(params.get('introPitch') || -0.2));
  if (params.has('introCity')) intro.skip();
  const wait = intro.finished; await wait;
  intro = null; skipBtn.remove();
  S.F.introDone = 1; unlock('start'); saveGame();
  ui.mode = 'play'; ui.hud(true); player.enabled = true;
  setTimeout(() => ui.discover('Конюшни Ранвика', 'Окрестности Ранвика'), 600);
  setTimeout(() => ui.subtitle('', 'Южные ворота прямо у конюшни. У ворот стоит стража.', 5000), 4200);
  if (!ui.touch && !params.has('auto')) lockPointer();
}
// Hemmo on the driver's bench: his character in a seated pose, reins in hand.
function seatDriver(cart) {
  const n = npcs.find((x) => x.id === 'hemmo'); if (!n) return;
  const ch = createCharacter(n.recipe, { animate: false });
  const b = ch.sk.byName, X = new THREE.Vector3(1, 0, 0);
  const W = {};
  const setWorld = (name, q) => { const bone = b[name]; const pq = W[bone.parent.name] || new THREE.Quaternion(); bone.quaternion.copy(pq.clone().invert().multiply(q)); W[name] = q; };
  const lean = new THREE.Quaternion().setFromAxisAngle(X, 0.14);
  setWorld('Spine', lean.clone());
  for (const s of ['Left', 'Right']) {
    const sx = s === 'Left' ? 1 : -1;
    b[s + 'UpLeg'].quaternion.setFromAxisAngle(X, -1.45);
    b[s + 'Leg'].quaternion.setFromAxisAngle(X, 1.35);
    W.Spine1 = W.Spine2 = W.Neck = lean; W[s + 'Shoulder'] = lean;
    const arm = new THREE.Quaternion().setFromUnitVectors(ch.sk.restDir[s + 'Arm'], new THREE.Vector3(sx * 0.2, -0.8, 0.55).normalize());
    setWorld(s + 'Arm', arm);
    const fa = new THREE.Quaternion().setFromUnitVectors(ch.sk.restDir[s + 'ForeArm'], new THREE.Vector3(-sx * 0.25, -0.15, 1).normalize());
    setWorld(s + 'ForeArm', fa);
  }
  const H = ch.sk.heads.Hips;
  ch.root.position.set(-0.35 - H.x, 1.63 - H.y, 1.2 - H.z);
  cart.add(ch.root);
  ch.root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
}

async function introEnterCity() {
  document.getElementById('skipIntro')?.remove();
  await ui.fade(true);
  const st = cartLocal(0.2, -2.7);
  player.place(st.x, st.z, 0);
  buildNear(npcs, player, 60);
  npcs.forEach((n) => n.update(0.016, player, 0));
  await new Promise((r) => setTimeout(r, 400));
}
async function introDismount() {
  const hemmo = npcs.find((n) => n.id === 'hemmo');
  const st = cartLocal(0.2, -2.7);
  const hp = hemmo ? hemmo.pos : new THREE.Vector3(st.x + 1, 0, st.z);
  const yaw = Math.atan2(-(hp.x - st.x), -(hp.z - st.z));
  // start: sitting on the tail of the cart, looking back; end: standing, facing Hemmo
  const seat = cartLocal(0.3, -1.15); const gy = groundY(seat.x, seat.z);
  const p0 = new THREE.Vector3(seat.x, gy + 1.88, seat.z), p1 = new THREE.Vector3(st.x, groundY(st.x, st.z) + 1.68, st.z);
  const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, CART.r, 0, 'YXZ'));
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.06, yaw, 0, 'YXZ'));
  camera.position.copy(p0); camera.quaternion.copy(q0);
  ui.fade(false);
  await new Promise((r) => setTimeout(r, 500));
  const T = 1.6, t0 = performance.now();
  await new Promise((res) => {
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 1000 / T), e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(p0, p1, e); camera.position.y += Math.sin(Math.PI * e) * 0.12 - (e < 0.55 ? Math.sin(Math.PI * e / 0.55) * 0.18 : 0);
      camera.quaternion.slerpQuaternions(q0, q1, e);
      if (k < 1) requestAnimationFrame(step); else res();
    };
    step();
  });
  player.place(st.x, st.z, yaw); player.pitch = -0.06;
  if (!hemmo) return;
  ui.mode = 'play';
  await new Promise((r) => { talkDone = r; openDialog(hemmo, 'intro'); });
}

// ---------------- start ----------------
buildHero();
setLocation(S.loc || 'exterior');
player.place(S.pos.x, S.pos.z, S.pos.yaw, S.loc === 'tavern' ? TAVERN_OFFSET.y : null); if (params.get('pitch')) player.pitch = +params.get('pitch');
buildNear(npcs, player, 60);
ui.purse(S.fim);
ui.hideScreen();
const newGame = !S.bg;
if (!S.bg) {
  const bg = params.get('bg') || await new Promise((res) => ui.chooseBackground(res));
  const B = BACKGROUNDS.find((b) => b.id === bg) || BACKGROUNDS[0];
  S.bg = B.id; S.F['bg_' + B.id] = 1; S.fim = B.fim; ui.purse(S.fim); ui.hideScreen();
  const begin = () => {
    if (!params.has('start') && !params.has('nointro')) { startIntro(); return; }
    setTimeout(() => { unlock('start'); ui.subtitle('', 'Южные ворота Ранвика. Над ними три знамени.', 5000); }, 800);
    if (!params.has('start')) setTimeout(() => ui.discover('Окрестности Ранвика', 'Ранвальд'), 1800);
  };
  if (!params.has('nocreator')) pendingCreator = begin; else setTimeout(begin, 0);
}
ui.mode = 'play'; ui.hud(true);
// saves from before the opening scene existed see it once (it can be skipped)
if (!newGame && !S.F.introDone && !params.has('start') && !params.has('nointro')) setTimeout(() => startIntro(), 0);
ui.onCloseJournal = () => { ui.journal(false); };
ui.onCloseMap = () => { ui.map(false); };
ui.onLockChange = () => {};
if (!ui.touch && !params.has('auto')) lockPointer();
sound.start();

// ---------------- loop ----------------
const timer = new THREE.Timer(); timer.connect(document);
let target = null, frames = 0, compassT = 0;
const STILL = params.has('still');
const CAMAT = params.get('camAt')?.split(',').map(Number); // debug: fixed camera x,y,z,tx,ty,tz
document.getElementById('prompt').addEventListener('click', () => interact(target));
addEventListener('keydown', (e) => {
  if (ui.mode === 'dialog') { ui.dialogKey(e.code); e.preventDefault(); return; }
  if (e.code === 'KeyJ' || (e.code === 'Tab')) { if (ui.mode === 'play') { ui.journal(true, S.J, S.fim); player.enabled = false; document.exitPointerLock?.(); } else if (ui.mode === 'journal') { ui.journal(false); player.enabled = true; } e.preventDefault(); }
  if (e.code === 'KeyM') { if (ui.mode === 'play') { ui.map(true, { x: player.pos.x, z: player.pos.z, yaw: player.yaw }, player.space === 'exterior' ? 'region' : 'city'); player.enabled = false; document.exitPointerLock?.(); } else if (ui.mode === 'map') { ui.map(false); player.enabled = true; } }
  if (e.code === 'Escape' && (ui.mode === 'journal' || ui.mode === 'map')) { ui.journal(false); ui.map(false); player.enabled = true; }
});
ui.onCloseJournal = () => { ui.journal(false); player.enabled = true; };
ui.onCloseMap = () => { ui.map(false); player.enabled = true; };

renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(Math.max(timer.getDelta(), 0), 0.05), t = timer.getElapsed();
  if (creator) { creator.render(); if (STILL && window.__creatorShot) window.__shot = true; return; }
  if (intro && ui.mode === 'cutscene') { intro.update(dt); player.pos.set(camera.position.x, camera.position.y - 1.68, camera.position.z); }
  else if (ui.mode === 'play' || ui.mode === 'dialog') player.update(dt); else { input.lookX = input.lookY = 0; }
  buildNear(npcs, player);
  for (const n of npcs) n.update(dt, player, t);
  player.extraColliders = npcs.filter((n) => n.space === player.space && n.dist < 4).map((n) => ({ x: n.group.position.x, z: n.group.position.z, r: 0.35 }));
  if (player.space === 'tavern') tavern.update(t);
  else {
    nature.update(camera.position, t);
    // shadow frustum follows the player, snapped to texels to avoid shimmer
    const tex = (2 * SH) / quality.shadow;
    const cx = Math.round(player.pos.x / tex) * tex, cz = Math.round(player.pos.z / tex) * tex;
    sun.target.position.set(cx, player.pos.y, cz); sun.position.copy(sun.target.position).addScaledVector(sky.sunDir, 300);
  }
  if (ui.mode === 'play') {
    target = currentTarget(); ui.prompt(target);
    if (input.consume('KeyE') && target) interact(target);
    discoveries(); barks(dt); gateWatch();
  } else { input.consume('KeyE'); ui.prompt(null); }
  compassT -= dt; if (compassT <= 0) { compassT = 0.05; ui.compass(player.yaw, compassMarks()); ui.place(placeName()); }
  sound.update(dt, player);
  if (player.space === 'exterior') { updateHorses(dt, camera.position); updateSuburb(dt); }
  updateHero(dt);
  if (CAMAT) { camera.position.set(CAMAT[0], CAMAT[1], CAMAT[2]); camera.lookAt(CAMAT[3], CAMAT[4], CAMAT[5]); }
  composer.render();
  if (STILL && ++frames === 4) { renderer.setAnimationLoop(null); window.__shot = true; }
});
window.__ready = true;
if (pendingCreator) runCreator().then(pendingCreator);
Object.assign(window, { travel, setLocation, interact, openDialog });
