import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { setupSky } from './core/renderer.js';
import { loadHumanData, defaultRecipe, targetWeights, applyTargets, buildBody, buildSkeleton, eyeGeometry, HD } from './char/human.js';
import { tex, fbx } from './core/assets.js';
import { buildHair, hairMaterial, furMaterial } from './char/hair.js';
import { skinMaterial, eyeMaterial, corneaMaterial } from './char/materials.js';
import { prepareSource, clipsFor } from './char/retarget.js';

const Q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 200);
const controls = new OrbitControls(camera, canvas);

const sky = await setupSky(renderer, scene, 'hdri/sky.hdr');
scene.background = new THREE.Color(0x2a2622);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.position.set(3, 5, 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -1, near: 0.5, far: 20 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.01;
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(8, 48), new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

import { initCharacters, createCharacter } from './char/character.js';
await initCharacters();
const R = (o) => o;
const OUT = {
  guard: [
    { piece: 'shirt', mat: { type: 'padded', color: '#6a5a44' }, sleeve: 1 },
    { piece: 'trousers', mat: { type: 'wool', color: '#3c342c' } },
    { piece: 'boots', mat: { type: 'leather', color: '#3a2618' }, top: 0.45 },
    { piece: 'gloves', mat: { type: 'leather', color: '#3a2618' } },
    { piece: 'cuirass', mat: { type: 'mail', color: '#9a9a98' }, offset: 0.012 },
    { piece: 'skirt', mat: { type: 'wool', color: '#7a1f1c', trim: '#c9a24a' }, len: 0.42, top: 0.0, flare: 0.08 },
    { piece: 'pauldrons', mat: { type: 'plate', color: '#a8a8a6' } },
    { piece: 'belt', mat: { type: 'leather', color: '#2a1a10' } },
    { piece: 'helmet', mat: { type: 'plate', color: '#9e9e9c' } },
  ],
  maid: [
    { piece: 'shirt', mat: { type: 'linen', color: '#d8cdb8', trim: Q.get('trim') || undefined }, sleeve: 1 },
    { piece: 'skirt', mat: { type: 'wool', color: '#3d4a6a', trim: '#b8a070' }, len: 0.95, top: 0.08, flare: 0.1 },
    { piece: 'belt', mat: { type: 'leather', color: '#4a3020' }, y: 0.1, buckle: false },
    { piece: 'boots', mat: { type: 'leather', color: '#4a3020' }, top: 0.8 },
  ],
  merchant: [
    { piece: 'shirt', mat: { type: 'wool', color: '#5a3a28', trim: '#d0b070' }, sleeve: 1 },
    { piece: 'trousers', mat: { type: 'wool', color: '#3a3a30' } },
    { piece: 'skirt', mat: { type: 'wool', color: '#5a3a28', trim: '#d0b070' }, len: 0.38, top: 0.05, flare: 0.1 },
    { piece: 'belt', mat: { type: 'leather', color: '#2a1a10' } },
    { piece: 'boots', mat: { type: 'leather', color: '#3a2618' }, top: 0.5 },
  ],
  elder: [
    { piece: 'shirt', mat: { type: 'linen', color: '#8a8070' }, sleeve: 1 },
    { piece: 'skirt', mat: { type: 'wool', color: '#4a5a3a', trim: '#8a7a50' }, len: 1.1, top: 0.1, flare: 0.06 },
    { piece: 'boots', mat: { type: 'leather', color: '#3a2a1a' }, top: 0.85 },
    { piece: 'cloak', mat: { type: 'wool', color: '#3a3028', trim: '#6a5030' }, len: 1.0 },
  ],
  warrior: [
    { piece: 'shirt', mat: { type: 'leather', color: '#5a4030' }, sleeve: 0.5 },
    { piece: 'trousers', mat: { type: 'leather', color: '#3a2a1e' } },
    { piece: 'boots', mat: { type: 'fur', color: '#6a5a48' }, top: 0.4 },
    { piece: 'vambraces', mat: { type: 'leather', color: '#2a1e14' } },
    { piece: 'belt', mat: { type: 'leather', color: '#2a1a10' } },
    { piece: 'cloak', mat: { type: 'fur', color: '#5a4a3a' }, len: 0.8 },
  ],
};
const people = [
  R({ sex: 1, age: 30, muscle: 0.7, weight: 0.5, height: 0.6, seed: 3, outfit: OUT.guard, look: { skin: '#d9a688', hair: '#4a3020', stubble: 0.8, eyes: '#4a6a7a', browThick: 0.7, hairStyle: 'swept', beard: 'short' } }),
  R({ sex: 0, age: 27, muscle: 0.45, weight: 0.45, height: 0.45, breast: 0.55, seed: 5, outfit: OUT.maid, look: { skin: '#e8c0a4', hair: '#8a5a30', eyes: '#3a6a3a', browThick: 0.35, flush: 0.6, hairStyle: 'long' } }),
  R({ sex: 1, age: 62, muscle: 0.4, weight: 0.8, height: 0.45, seed: 7, outfit: OUT.merchant, look: { skin: '#c9967a', hair: '#9a948c', stubble: 0.6, wrinkles: 1, eyes: '#5a4030', hairStyle: 'short', recede: 0.8, beard: 'full' } }),
  R({ sex: 0, age: 70, muscle: 0.3, weight: 0.6, height: 0.35, seed: 9, outfit: OUT.elder, look: { skin: '#dcb39a', hair: '#c8c2ba', wrinkles: 1, eyes: '#6a7a8a', flush: 0.5, hairStyle: 'ponytail' } }),
  R({ sex: 1, age: 40, muscle: 0.9, weight: 0.65, height: 0.85, race: { caucasian: 0.7, african: 0, asian: 0.3 }, seed: 11, outfit: OUT.warrior, look: { skin: '#b07c5e', hair: '#1a1410', stubble: 1, wrinkles: 0.4, eyes: '#2a1a10', paint: { color: '#203a6a', type: 1, amount: 0.9 }, scar: { x: 0.035, y: 0.70, angle: 1.2 }, dirt: 0.4, hairStyle: 'warrior', beard: 'long' } }),
];
if (Q.get('figs')) {
  const base = { sex: 0, age: 27, muscle: 0.5, weight: 0.5, height: 0.5, breast: 0.6, seed: 5, outfit: [], look: { skin: '#e8c0a4', hair: '#6a4a2a', hairStyle: 'bald', eyes: '#3a6a3a' } };
  people.length = 0;
  for (const f of Q.get('figs').split(',')) people.push({ ...base, figurePreset: f });
}
const mixers = [];
people.forEach((p, i) => {
  const ch = createCharacter(Q.has('nude') ? { ...p, outfit: [] } : p, { hiRes: true });
  const c = ch.root; c.userData.sk = ch.sk;
  c.position.x = (i - (people.length - 1) / 2) * 0.85; scene.add(c);
  const anim = Q.get('anim');
  if (anim) { ch.mixer.clipAction(ch.clips[anim]).play(); ch.mixer.setTime(+(Q.get('t') || 0) + i * 0.13); mixers.push(ch.mixer); }
});
if (Q.get('side')) { for (const o of scene.children) if (o.isGroup) o.rotation.y = +Q.get('side') === 2 ? Math.PI : Math.PI / 2; }

const view = Q.get('cam') || 'full';
if (view === 'face') { camera.position.set(-0.25, 1.62, 1.1); controls.target.set(-0.85 * 0 + 0, 1.6, 0); camera.position.x = 0; }
else { camera.position.set(0, 1.2, 8.5); controls.target.set(0, 0.95, 0); }
if (Q.get('who')) { const i = +Q.get('who'); const x = (i - (people.length - 1) / 2) * 0.85; controls.target.x = x; camera.position.x = x + (+Q.get('dx') || 0); }
if (Q.get('cy')) controls.target.y = camera.position.y = +Q.get('cy');
if (Q.get('dist')) camera.position.z = +Q.get('dist');
if (Q.get('focus') !== null) {
  scene.children.filter((o) => o.isGroup).forEach((o, i) => { o.visible = i === +Q.get('focus'); });
  scene.updateMatrixWorld(true);
  const grp = scene.children.filter((o) => o.isGroup)[+Q.get('focus')];
  const hp = grp.userData.sk.byName[Q.get('bone') || 'Head'].getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, +(Q.get('fy') || 0.07), 0.05));
  controls.target.copy(hp);
  const yaw = +(Q.get('yaw') || 0) * Math.PI / 180, dd = +(Q.get('dist') || 0.6);
  camera.position.set(hp.x + Math.sin(yaw) * dd, hp.y + 0.01, hp.z + Math.cos(yaw) * dd);
}
controls.update();

addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
let frames = 0;
renderer.setAnimationLoop(() => {
  controls.update();
  if (!Q.get('freeze')) for (const m of mixers) m.update(1 / 60);
  renderer.render(scene, camera);
  if (++frames === 3) window.__ready = true;
});
