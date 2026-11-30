// Retarget the Quaternius (Mixamo-named) animation set onto MakeHuman skeletons.
// Source deltas are sampled once in world space: D = Q_anim * inverse(Q_rest).
// For each target: W = D * A, where A turns the target rest bone direction onto the source one;
// local = inverse(W_parent) * W (target bones have identity rest rotations).
import * as THREE from 'three';

const MAP = {
  Hips: 'Hips', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head',
};
for (const s of ['Left', 'Right']) {
  for (const b of ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase']) MAP[s + b] = s + b;
  for (let i = 1; i <= 3; i++) {
    MAP[`${s}HandThumb${i}`] = `${s}HandThumb${i}`;
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) MAP[`${s}Hand${f}${i}`] = `${s}HandIndex${i}`;
  }
}
const CHILD = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', Head: 'HeadTop_End' };
for (const s of ['Left', 'Right']) {
  Object.assign(CHILD, {
    [s + 'Shoulder']: s + 'Arm', [s + 'Arm']: s + 'ForeArm', [s + 'ForeArm']: s + 'Hand', [s + 'Hand']: s + 'HandIndex1',
    [s + 'UpLeg']: s + 'Leg', [s + 'Leg']: s + 'Foot', [s + 'Foot']: s + 'ToeBase', [s + 'ToeBase']: s + 'Toe_End',
  });
  for (const f of ['Thumb', 'Index']) for (let i = 1; i <= 3; i++) CHILD[`${s}Hand${f}${i}`] = `${s}Hand${f}${i + 1}`;
}

let SRC = null;

export function prepareSource(obj, wanted) {
  const wrap = new THREE.Group(); wrap.rotation.y = +(globalThis.__srcYaw ?? 0); wrap.add(obj);
  const mesh = obj.getObjectByProperty('isSkinnedMesh', true) || (() => { let m; obj.traverse((n) => { if (n.isSkinnedMesh) m = n; }); return m; })();
  const init = mesh.skeleton.bones.map((b) => [b.position.clone(), b.quaternion.clone(), b.scale.clone()]);
  const restore = () => mesh.skeleton.bones.forEach((b, i) => { b.position.copy(init[i][0]); b.quaternion.copy(init[i][1]); b.scale.copy(init[i][2]); });
  wrap.updateMatrixWorld(true);
  const bone = (n) => obj.getObjectByName(n);
  const names = [...new Set(Object.values(MAP))].filter((n) => bone(n));
  const rest = {}, dir = {};
  const p = new THREE.Vector3(), c = new THREE.Vector3();
  for (const n of names) {
    const b = bone(n);
    rest[n] = b.getWorldQuaternion(new THREE.Quaternion());
    const ch = bone(CHILD[n]);
    b.getWorldPosition(p);
    if (ch) dir[n] = ch.getWorldPosition(new THREE.Vector3()).sub(p).normalize();
  }
  const hipsRest = bone('Hips').getWorldPosition(new THREE.Vector3());
  let footY = Infinity; for (const f of ['LeftFoot', 'RightFoot']) footY = Math.min(footY, bone(f).getWorldPosition(p).y);
  const hipsH = hipsRest.y - footY;

  const mixer = new THREE.AnimationMixer(obj);
  const clips = {};
  for (const [key, clip] of Object.entries(wanted)) {
    const fps = 30, n = Math.max(2, Math.round(clip.duration * fps) + 1);
    const times = new Float32Array(n), deltas = {}, hy = new Float32Array(n);
    for (const nm of names) deltas[nm] = new Float32Array(n * 4);
    mixer.stopAllAction();
    const act = mixer.clipAction(clip); act.reset().play();
    const q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const t = Math.min(clip.duration, i / fps); times[i] = t;
      mixer.setTime(t); wrap.updateMatrixWorld(true);
      for (const nm of names) {
        bone(nm).getWorldQuaternion(q).multiply(rest[nm].clone().invert());
        q.toArray(deltas[nm], i * 4);
      }
      hy[i] = (bone('Hips').getWorldPosition(p).y - hipsRest.y) / hipsH;
    }
    act.stop();
    clips[key] = { times, deltas, hy, duration: clip.duration };
  }
  restore();
  if (globalThis.__dbgRetarget) for (const nm of ['Hips', 'Spine', 'LeftUpLeg', 'LeftArm', 'Head']) { const d = clips.idle.deltas[nm]; const q = new THREE.Quaternion().fromArray(d, 0); console.log('dbg', nm, 'angle', (2 * Math.acos(Math.min(1, Math.abs(q.w))) * 57.3).toFixed(1), 'rest', rest[nm].toArray().map((x) => x.toFixed(2)).join(','), 'dir', dir[nm] && dir[nm].toArray().map((x) => x.toFixed(2)).join(',')); }
  SRC = { dir, clips, names };
  return SRC;
}

// Build AnimationClips for one character skeleton (from buildSkeleton).
export function clipsFor(sk) {
  const out = {};
  const bones = sk.bones; // parents come before children
  const A = {};
  for (const b of bones) {
    const s = MAP[b.name]; const ds = SRC.dir[s]; const dt = sk.restDir[b.name];
    // the source head joints lean forward by design: keep our upright head and neck
    A[b.name] = ds && dt && b.name !== 'Head' && b.name !== 'Neck' ? new THREE.Quaternion().setFromUnitVectors(dt, ds) : new THREE.Quaternion();
  }
  const hipsH = sk.heads.Hips.y - Math.min(sk.heads.LeftFoot.y, sk.heads.RightFoot.y);
  const W = {}; for (const b of bones) W[b.name] = new THREE.Quaternion();
  const inv = new THREE.Quaternion(), d = new THREE.Quaternion();
  for (const [key, c] of Object.entries(SRC.clips)) {
    const n = c.times.length;
    const vals = {}; for (const b of bones) vals[b.name] = new Float32Array(n * 4);
    const hp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      for (const b of bones) {
        const s = MAP[b.name];
        const parent = b.parent && b.parent.isBone ? W[b.parent.name] : null;
        if (s && c.deltas[s]) { d.fromArray(c.deltas[s], i * 4); W[b.name].copy(d).multiply(A[b.name]); }
        else W[b.name].copy(parent || new THREE.Quaternion());
        const local = parent ? inv.copy(parent).invert().multiply(W[b.name]) : W[b.name].clone();
        // keep quaternion sign continuous for clean interpolation
        if (i > 0) { const o = (i - 1) * 4, v = vals[b.name]; if (v[o] * local.x + v[o + 1] * local.y + v[o + 2] * local.z + v[o + 3] * local.w < 0) { local.x *= -1; local.y *= -1; local.z *= -1; local.w *= -1; } }
        local.toArray(vals[b.name], i * 4);
      }
      const h = sk.bones[0].userData.rest || sk.heads.Hips;
      hp[3 * i] = h.x; hp[3 * i + 1] = h.y + c.hy[i] * hipsH; hp[3 * i + 2] = h.z;
    }
    const tracks = bones.filter((b) => MAP[b.name] || b.name === 'Hips').map((b) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', c.times, vals[b.name]));
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', c.times, hp));
    out[key] = new THREE.AnimationClip(key, c.duration, tracks);
  }
  return out;
}

// A relaxed standing idle built directly on the MakeHuman skeleton (arms down, soft elbows and
// fingers, breathing and a slow weight shift). Target bones have identity rest rotations, so world
// rotations are chosen and converted to locals: local = inverse(W_parent) * W.
export function relaxedIdle(sk, seed = 0, opts = {}) {
  const bones = sk.bones, dur = 6, N = 13;
  const times = new Float32Array(N); for (let i = 0; i < N; i++) times[i] = (i / (N - 1)) * dur;
  const vals = {}; for (const b of bones) vals[b.name] = new Float32Array(N * 4);
  const hips = new Float32Array(N * 3);
  const W = {}; const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  const ph = seed * 1.37;
  const armOut = opts.armOut ?? 0.06, elbow = opts.elbow ?? 0.22;
  const palm = {};
  for (const sd of ['Left', 'Right']) {
    const hd = sk.heads[sd + 'Hand'], ix = sk.heads[sd + 'HandIndex1'], pk = sk.heads[sd + 'HandPinky1'], mid = sk.heads[sd + 'HandMiddle1'];
    const nn = new THREE.Vector3().crossVectors(pk.clone().sub(ix), mid.clone().sub(hd)).normalize();
    if (nn.y > 0) nn.negate(); // palms of the MakeHuman rest pose face downwards
    palm[sd] = nn;
  }
  for (let i = 0; i < N; i++) {
    const t = (times[i] / dur) * Math.PI * 2;
    const breath = Math.sin(t * 2 + ph), sway = Math.sin(t + ph), sway2 = Math.sin(t * 3 + ph * 2);
    for (const b of bones) {
      const n = b.name, parent = b.parent && b.parent.isBone ? W[b.parent.name] : null;
      const P = parent || new THREE.Quaternion();
      let w = P.clone();
      const side = n.startsWith('Left') ? 1 : n.startsWith('Right') ? -1 : 0;
      if (n === 'Hips') w = new THREE.Quaternion().setFromEuler(e.set(0.0, sway * 0.025, sway * 0.012));
      else if (n === 'Spine' || n === 'Spine1' || n === 'Spine2') w = P.clone().multiply(q.setFromEuler(e.set(-breath * 0.012 + (n === 'Spine2' ? 0.02 : 0), -sway * 0.012, -sway * 0.006)));
      else if (n === 'Neck') w = P.clone().multiply(q.setFromEuler(e.set(0.02, sway2 * 0.02, 0)));
      else if (n === 'Head') w = P.clone().multiply(q.setFromEuler(e.set(-0.03 + breath * 0.008, Math.sin(t * 0.5 + ph) * 0.06, sway * 0.01)));
      else if (n.endsWith('Shoulder')) w = P.clone().multiply(q.setFromEuler(e.set(0, 0, -side * (0.04 + breath * 0.008))));
      else if (n.endsWith('Arm') && !n.endsWith('ForeArm')) {
        const tgt = v.set(side * (armOut + breath * 0.006), -1, 0.035 + sway * 0.01).normalize();
        w = new THREE.Quaternion().setFromUnitVectors(sk.restDir[n], tgt.clone());
        w.multiply(q.setFromAxisAngle(sk.restDir[n], side * 0.25)); // turn palms towards the thighs
      } else if (n.endsWith('ForeArm')) {
        // bend the elbow forwards inside the arm's frame
        const armW = W[b.parent.name];
        const upDir = sk.restDir[b.parent.name].clone().applyQuaternion(armW);
        const tgt = upDir.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), -(elbow + breath * 0.01)).normalize();
        const cur = sk.restDir[n].clone().applyQuaternion(armW);
        w = new THREE.Quaternion().setFromUnitVectors(cur, tgt).multiply(armW);
      } else if (n.endsWith('Hand')) w = P.clone().multiply(q.setFromEuler(e.set(0.1, 0, side * 0.12)));
      else if (/Hand(Index|Middle|Ring|Pinky)\d/.test(n)) {
        const k = +n.slice(-1), f = n.includes('Index') ? 0.7 : n.includes('Middle') ? 0.85 : n.includes('Ring') ? 0.95 : 1.05;
        const sd = n.startsWith('Left') ? 'Left' : 'Right';
        let rot = new THREE.Quaternion();
        if (k === 1) { // close the spread towards the middle finger
          const md = sk.restDir[sd + 'HandMiddle1'], dd = sk.restDir[n];
          const ax2 = new THREE.Vector3().crossVectors(dd, md); const ang = Math.asin(Math.min(1, ax2.length()));
          if (ang > 1e-3) rot = new THREE.Quaternion().setFromAxisAngle(ax2.normalize(), ang * 0.7);
        }
        const axis = new THREE.Vector3().crossVectors(sk.restDir[n], palm[sd]).normalize();
        const curl = new THREE.Quaternion().setFromAxisAngle(axis, (k === 1 ? 0.28 : k === 2 ? 0.38 : 0.26) * f * (opts.curl ?? 1));
        w = P.clone().multiply(curl.multiply(rot));
      } else if (/HandThumb\d/.test(n)) {
        const sd = n.startsWith('Left') ? 'Left' : 'Right';
        const toIndex = sk.heads[sd + 'HandIndex1'].clone().sub(sk.heads[n]).normalize();
        const axis = new THREE.Vector3().crossVectors(sk.restDir[n], toIndex).normalize();
        const k = +n.slice(-1);
        const curlT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(sk.restDir[n], palm[sd]).normalize(), k === 1 ? 0.2 : 0.18);
        w = P.clone().multiply(curlT.multiply(q.setFromAxisAngle(axis, k === 1 ? 0.55 : 0.1)));
      } else if (n.endsWith('UpLeg')) w = P.clone().multiply(q.setFromEuler(e.set(side > 0 ? 0.0 : -0.04, 0, -side * 0.07 + sway * 0.01)));
      else if (n.endsWith('Leg')) w = P.clone().multiply(q.setFromEuler(e.set(side > 0 ? 0.0 : 0.08, 0, 0)));
      else if (n.endsWith('Foot')) w = P.clone().multiply(q.setFromEuler(e.set(side > 0 ? 0.0 : -0.04, 0, side * 0.06)));
      W[n] = w;
      const local = parent ? parent.clone().invert().multiply(w) : w.clone();
      if (i > 0) { const o = (i - 1) * 4, a = vals[n]; if (a[o] * local.x + a[o + 1] * local.y + a[o + 2] * local.z + a[o + 3] * local.w < 0) local.set(-local.x, -local.y, -local.z, -local.w); }
      local.toArray(vals[n], i * 4);
    }
    const h = sk.heads.Hips; hips[3 * i] = h.x + sway * 0.012; hips[3 * i + 1] = h.y - 0.004 - Math.abs(sway) * 0.004; hips[3 * i + 2] = h.z;
  }
  const tracks = bones.map((b) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, vals[b.name]));
  tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, hips));
  return new THREE.AnimationClip('idle', dur, tracks);
}
