import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { fbx } from '../core/assets.js';
import { makeRng } from '../core/noise.js';

let TEMPLATE = null, CLIPS = {}, SCALE = 1;
const HEIGHT = 1.76;

export async function loadHumans() {
  const obj = await fbx('char/human.fbx');
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  SCALE = HEIGHT / (box.max.y - box.min.y);
  for (const c of obj.animations) {
    const n = c.name.toLowerCase();
    for (const key of ['idle', 'walk', 'run', 'working', 'punch', 'jump', 'death']) if (n.includes(key)) CLIPS[key] = c;
  }
  // in-place locomotion: strip root translation on the hips so NPCs move with code
  for (const c of Object.values(CLIPS)) c.tracks = c.tracks.filter((t) => !/Hips\.position/.test(t.name) || (t.values = keepY(t.values), true));
  TEMPLATE = obj;
  return Object.keys(CLIPS);
}
function keepY(v) { const out = v.slice(); for (let i = 0; i < out.length; i += 3) { out[i] = v[0]; out[i + 2] = v[2]; } return out; }

// ---- clothing texture (UV bands: skin, eyes, hair, shirt, trousers) ----
const SKINS = ['#f1c6a0', '#e2b089', '#d39c74', '#f6d2b4', '#c58c64', '#e8bc96'];
function fabric(g, x, y, w, h, col, pattern, rng) {
  g.fillStyle = col; g.fillRect(x, y, w, h);
  for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${rng() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + rng() * 0.05})`; g.fillRect(x + rng() * w, y + rng() * h, 1 + rng() * 2, 1); }
  if (pattern === 'stripe') { g.fillStyle = 'rgba(255,240,210,0.22)'; for (let i = x; i < x + w; i += 10) g.fillRect(i, y, 3, h); }
  if (pattern === 'check') { g.fillStyle = 'rgba(0,0,0,0.18)'; for (let i = x; i < x + w; i += 12) g.fillRect(i, y, 4, h); for (let j = y; j < y + h; j += 12) g.fillRect(x, j, w, 4); }
}
function outfitTexture(o) {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const rng = makeRng(o.seed || 1);
  const b = [0, 0.1875, 0.34, 0.53, 0.72, 1].map((v) => Math.round(v * S));
  fabric(g, 0, b[0], S, b[1] - b[0], o.skin, null, rng);
  g.fillStyle = '#231a14'; g.fillRect(0, b[1], S, b[2] - b[1]);
  fabric(g, 0, b[2], S, b[3] - b[2], o.hair, null, rng);
  fabric(g, 0, b[3], S, b[4] - b[3], o.shirt, o.pattern, rng);
  fabric(g, 0, b[4], S, b[5] - b[4], o.pants, null, rng);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter;
  return t;
}

const mcache = new Map();
function plainMat(color, rough = 0.85, metal = 0) {
  const k = color + ':' + rough + ':' + metal;
  if (!mcache.has(k)) mcache.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  return mcache.get(k);
}
function clothMat(color) {
  const k = 'cl' + color;
  if (!mcache.has(k)) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const rng = makeRng(color.length);
    fabric(g, 0, 0, 64, 64, color, null, rng);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    mcache.set(k, new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, side: THREE.DoubleSide }));
  }
  return mcache.get(k);
}

// Attach a mesh to a bone using a desired world transform in the bind pose.
function attach(root, boneName, mesh, worldPos, worldRot = new THREE.Euler()) {
  const bone = root.getObjectByName(boneName); if (!bone) return;
  root.updateMatrixWorld(true);
  const want = new THREE.Matrix4().compose(worldPos, new THREE.Quaternion().setFromEuler(worldRot), new THREE.Vector3(1, 1, 1));
  const local = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(want);
  local.decompose(mesh.position, mesh.quaternion, mesh.scale);
  mesh.castShadow = true;
  bone.add(mesh);
}

export function makeHuman(o) {
  const root = skClone(TEMPLATE);
  root.scale.setScalar(SCALE);
  root.rotation.y = Math.PI / 2; // the source model faces -X; turn it to face +Z like the rest of the world
  const tex = outfitTexture(o);
  root.traverse((n) => {
    if (n.isMesh) {
      n.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 });
      n.castShadow = true; n.receiveShadow = true; n.frustumCulled = false;
    }
  });
  const g = new THREE.Group(); g.add(root);
  root.updateMatrixWorld(true);
  const headBone = root.getObjectByName('Head');
  const hp = new THREE.Vector3(); headBone.getWorldPosition(hp); // head base (≈1.55 m)
  const hipBone = root.getObjectByName('Hips'); const hip = new THREE.Vector3(); hipBone.getWorldPosition(hip);
  const sp2 = new THREE.Vector3(); root.getObjectByName('Spine2').getWorldPosition(sp2);
  const top = hp.y + 0.24;
  const H = (dx, y, dz) => new THREE.Vector3(hp.x + dx, y, hp.z + dz);
  const Sx = (dx, y, dz) => new THREE.Vector3(sp2.x + dx, y, sp2.z + dz);
  const Hx = (dx, y, dz) => new THREE.Vector3(hip.x + dx, y, hip.z + dz);

  if (o.skirt) {
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.33, hip.y + 0.02, 14, 1, true), clothMat(o.skirt));
    attach(root, 'Hips', sk, Hx(0, (hip.y + 0.02) / 2 + 0.0, 0));
  }
  if (o.robe) {
    const rb = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, hip.y + 0.25, 14, 1, true), clothMat(o.robe));
    attach(root, 'Hips', rb, Hx(0, (hip.y + 0.25) / 2 - 0.02, 0));
  }
  if (o.apron) {
    const ap = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.62), clothMat(o.apron));
    attach(root, 'Spine', ap, Hx(0, hip.y - 0.12, 0.16));
  }
  if (o.cloak) {
    const ck = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.05), clothMat(o.cloak));
    attach(root, 'Spine2', ck, Sx(0, sp2.y - 0.4, -0.15), new THREE.Euler(0.08, 0, 0));
  }
  if (o.longHair) {
    const lh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.08), plainMat(o.hair, 0.9));
    attach(root, 'Head', lh, H(0, hp.y + 0.02, -0.1));
  }
  if (o.beard) {
    const bd = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), plainMat(o.beardColor || o.hair, 0.95));
    bd.scale.set(1.15, 0.9, 0.7);
    attach(root, 'Head', bd, H(0, hp.y + 0.02, 0.085));
  }
  if (o.hat === 'hood' || o.hat === 'cap') {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 8, 0, Math.PI * 2, 0, Math.PI * (o.hat === 'hood' ? 0.62 : 0.5)), clothMat(o.hatColor || '#5a4636'));
    attach(root, 'Head', h, H(0, top - 0.06, -0.01));
  } else if (o.hat === 'helmet') {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), plainMat('#8a8c90', 0.35, 0.9));
    attach(root, 'Head', h, H(0, top - 0.04, -0.01));
    const ns = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.02), plainMat('#8a8c90', 0.35, 0.9));
    attach(root, 'Head', ns, H(0, top - 0.09, 0.16));
  } else if (o.hat === 'bard') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 18), clothMat(o.hatColor));
    attach(root, 'Head', brim, H(0, top - 0.07, 0));
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 14), clothMat(o.hatColor));
    attach(root, 'Head', crown, H(0, top - 0.01, 0));
    const fe = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.28), plainMat('#e8e0d0'));
    attach(root, 'Head', fe, H(0.1, top + 0.08, -0.05), new THREE.Euler(0, 0, -0.5));
  }
  if (o.elf) for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.11, 6), plainMat(o.skin, 0.7));
    attach(root, 'Head', ear, H(s * 0.1, hp.y + 0.12, -0.01), new THREE.Euler(0, 0, -s * 1.15));
  }
  if (o.armor) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.5, 12, 1, true), plainMat('#6e6f72', 0.4, 0.85));
    attach(root, 'Spine1', t, Sx(0, sp2.y - 0.08, 0));
  }
  if (o.belt) {
    const bt = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 6, 18), plainMat('#3a2616', 0.7));
    attach(root, 'Hips', bt, Hx(0, hip.y + 0.04, 0), new THREE.Euler(Math.PI / 2, 0, 0));
  }
  if (o.prop === 'lute') {
    const lute = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), plainMat('#7a4a22', 0.5));
    lute.scale.set(1, 0.5, 1.3);
    attach(root, 'Spine1', lute, Sx(0.08, hip.y + 0.2, 0.2));
  }
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const [k, c] of Object.entries(CLIPS)) actions[k] = mixer.clipAction(c);
  return { group: g, root, mixer, actions, head: headBone, neck: root.getObjectByName('Neck') };
}

export function randomOutfit(seed, female) {
  const r = makeRng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const shirt = pick(['#6b3a2a', '#3d4f6b', '#7a6a4a', '#4f5f3a', '#7d2f2f', '#5a4a6a', '#8a7a5a', '#2f4a4a']);
  return {
    seed, skin: pick(SKINS), hair: pick(['#2a1c12', '#4a3020', '#6b4a2a', '#8a6a3a', '#1a1410', '#a08a6a']),
    shirt, pants: pick(['#3a3026', '#2a2a30', '#4a3a2a', '#3a4030']), pattern: r() < 0.25 ? 'stripe' : null,
    skirt: female ? pick(['#5a2f3a', '#3a4a6a', '#6a5a3a', '#4a2a2a', '#2f4a3a']) : null,
    longHair: female, beard: !female && r() < 0.4, belt: !female, cloak: r() < 0.2 ? pick(['#3a2f26', '#2a3a2f']) : null,
    hat: r() < 0.25 ? 'cap' : null, hatColor: pick(['#5a4636', '#3a3a3a', '#6a2a2a']),
  };
}
