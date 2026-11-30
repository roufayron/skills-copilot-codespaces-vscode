// Horses: the bay, chestnut and grey of civ-clone/models-realistic-cc0 (CC0), each rigged with the same mount_* skeleton.
// Their own clip is an 8 s graze; standing and trotting come from the Cavalry's horse (horse-anims.glb, rider stripped),
// retargeted per coat as a delta from the source rest pose.
import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { gltf } from '../core/assets.js';

export const COATS = ['bay', 'chestnut', 'grey'];
const SRC = {};             // coat -> { scene, clips: { graze, stand, move } }
export const HORSES = [];   // { root, mixer, play }

function bones(root) { const b = {}; root.traverse((o) => { if (o.isBone || o.name.startsWith('mount_')) b[o.name] = o; }); return b; }

function retarget(clip, src, dst) {
  const rs = bones(src), rd = bones(dst);
  src.updateMatrixWorld(true); dst.updateMatrixWorld(true);
  const k = rd.mount_hips.getWorldPosition(new THREE.Vector3()).y / Math.max(1e-3, rs.mount_hips.getWorldPosition(new THREE.Vector3()).y);
  const tracks = [], q = new THREE.Quaternion();
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.'), bn = t.name.slice(0, dot), prop = t.name.slice(dot + 1);
    if (!rd[bn] || !rs[bn]) continue;
    const v = t.values.slice();
    if (prop === 'quaternion') {
      const qs = rs[bn].quaternion.clone().invert(), qd = rd[bn].quaternion;
      for (let i = 0; i < v.length; i += 4) { q.fromArray(v, i).premultiply(qs).premultiply(qd).toArray(v, i); }
      tracks.push(new THREE.QuaternionKeyframeTrack(t.name, t.times, v));
    } else if (prop === 'position') {
      const ps = rs[bn].position, pd = rd[bn].position;
      for (let i = 0; i < v.length; i += 3) { v[i] = pd.x + (v[i] - ps.x) * k; v[i + 1] = pd.y + (v[i + 1] - ps.y) * k; v[i + 2] = pd.z + (v[i + 2] - ps.z) * k; }
      tracks.push(new THREE.VectorKeyframeTrack(t.name, t.times, v));
    }
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

export async function loadHorses() {
  if (SRC.bay) return SRC;
  const [anim, ...coats] = await Promise.all(['horse-anims', 'horse-bay', 'horse-chestnut', 'horse-grey']  // literal names: tools/pack.py keeps only referenced files
   .map((n) => gltf(n)));
  const A = Object.fromEntries(anim.animations.map((c) => [c.name, c]));
  COATS.forEach((c, i) => {
    const g = coats[i];
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (o.material) o.material.roughness = 0.8; } });
    SRC[c] = { scene: g.scene, clips: { graze: g.animations[0], stand: retarget(A.idle, anim.scene, g.scene), move: retarget(A.move, anim.scene, g.scene) } };
  });
  return SRC;
}

const NAMES = { Idle: 'stand', Idle_Eating: 'graze', Walk: 'move', stand: 'stand', graze: 'graze', move: 'move' };

export function makeHorse(clip = 'Idle', { speed = 1, offset = 0, coat = 'bay' } = {}) {
  const S = SRC[coat] || SRC.bay;
  const root = new THREE.Group();
  const m = skClone(S.scene); root.add(m);
  const mixer = new THREE.AnimationMixer(m);
  const play = (name, fade = 0.3) => {
    const a = mixer.clipAction(S.clips[NAMES[name] || 'stand']);
    if (root.userData.cur === a) return a;
    a.reset().fadeIn(fade).play(); if (root.userData.cur) root.userData.cur.fadeOut(fade);
    root.userData.cur = a; return a;
  };
  const a = play(clip, 0); a.timeScale = speed; mixer.setTime(offset);
  const h = { root, mixer, play };
  HORSES.push(h);
  return h;
}

export function updateHorses(dt, camPos) {
  for (const h of HORSES) {
    if (!h.root.visible || !h.root.parent) continue;
    h.root.getWorldPosition(_p);
    if (_p.distanceTo(camPos) < 70) h.mixer.update(dt);
  }
}
const _p = new THREE.Vector3();
