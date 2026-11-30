import * as THREE from 'three';
import { createCharacter, updateFace } from '../char/character.js';
import { recipeFromDef, TOUCHES } from '../char/presets.js';
import { NPCS, EXTRAS, GUARDS } from '../game/content.js';
import { groundY } from '../world/terrain.js';
import { BRIDGE } from '../world/layout.js';

const tmpV = new THREE.Vector3();
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export class Npc {
  constructor(def, world) {
    this.def = def; this.id = def.id; this.name = def.name; this.role = def.role || '';
    this.recipe = recipeFromDef(def, TOUCHES[def.id] || {});
    this.group = new THREE.Group();
    this.h = null; // built lazily when the player comes near
    this.interior = def.interior || null;
    this.space = def.interior || (def.pier || def.outside ? 'exterior' : 'city');
    this.home = def.pier ? pierPos(def.pos) : { x: def.pos?.[0] ?? def.route[0][0], z: def.pos?.[1] ?? def.route[0][1] };
    this.pos = new THREE.Vector3(this.home.x, 0, this.home.z);
    this.rot = def.rot || 0; this.homeRot = this.rot;
    this.route = def.route ? def.route.map(([x, z]) => ({ x, z })) : null;
    this.world = world;
    this.ri = 0; this.wait = 1 + Math.random() * 4; this.state = 'idle';
    this.speed = def.anim === 'walk' ? 1.55 : 1.25;
    this.talking = false; this.lastBark = -1e9; this.baseAnim = def.anim === 'working' ? 'working' : 'idle';
    this.cur = null;
  }
  get built() { return !!this.h; }
  build() {
    if (this.h) return;
    const ch = createCharacter(this.recipe);
    this.ch = ch;
    const actions = {}; for (const [k, c] of Object.entries(ch.clips)) actions[k] = ch.mixer.clipAction(c);
    this.h = { mixer: ch.mixer, actions, neck: ch.sk.byName.Neck, head: ch.sk.byName.Head };
    this.group.add(ch.root);
    this.play(this.baseAnim, 0);
    ch.mixer.update(Math.random() * 3);
    // detail meshes (eyes, fur, lashes) only near the camera
    this.detail = []; ch.root.traverse((o) => { if (o !== ch.root && o !== ch.mesh && (o.isMesh || o.isSkinnedMesh) && (o.material?.customProgramCacheKey?.() === 'ranvik-fur' || o.parent?.isBone)) this.detail.push(o); });

  }
  play(name, fade = 0.3) {
    if (!this.h) return;
    const a = this.h.actions[name] || this.h.actions.idle;
    if (!a || this.cur === a) return;
    a.reset().fadeIn(fade).play();
    if (this.cur) this.cur.fadeOut(fade);
    this.cur = a;
  }
  update(dt, player, t) {
    const pp = this.interior ? player.pos.clone().sub(this.world.interiorOffset(this.interior)) : player.pos;
    const dx = pp.x - this.pos.x, dz = pp.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    this.dist = dist;
    const sameSpace = player.space === this.space;
    this.group.visible = sameSpace && dist < 170 && !!this.h;
    if (!this.group.visible) return;
    const close = dist < 22; if (close !== this.detailOn) { this.detailOn = close; for (const o of this.detail) o.visible = close; }
    if (dist < 25) updateFace(this.ch, t);
    const near = dist < 2.6;
    let targetRot = this.rot, moving = false;
    if (this.talking || (near && sameSpace)) {
      targetRot = Math.atan2(dx, dz);
    } else if (this.route) {
      if (this.wait > 0) { this.wait -= dt; }
      else {
        const wp = this.route[this.ri];
        const ex = wp.x - this.pos.x, ez = wp.z - this.pos.z, d = Math.hypot(ex, ez);
        if (d < 0.4) { this.ri = (this.ri + 1) % this.route.length; this.wait = 2 + Math.random() * 6; }
        else { targetRot = Math.atan2(ex, ez); const s = Math.min(d, this.speed * dt); this.pos.x += (ex / d) * s; this.pos.z += (ez / d) * s; moving = true; }
      }
    } else if (!near) targetRot = this.homeRot;
    this.rot += angDiff(this.rot, targetRot) * Math.min(1, dt * 6);
    this.play(moving ? 'walk' : this.talking ? 'idle' : this.baseAnim);
    this.pos.y = this.world.floorY(this.interior, this.pos.x, this.pos.z);
    this.group.position.copy(this.pos);
    if (this.interior) this.group.position.add(this.world.interiorOffset(this.interior));
    this.group.rotation.y = this.rot;
    if (dist < 60) this.h.mixer.update(dt); else if (Math.random() < 0.05) this.h.mixer.update(dt * 20);
    // head look-at
    if (dist < 6 && this.h.neck) {
      const want = THREE.MathUtils.clamp(angDiff(this.rot, Math.atan2(dx, dz)), -1.0, 1.0);
      this.look = THREE.MathUtils.lerp(this.look || 0, want, Math.min(1, dt * 5));
    } else this.look = THREE.MathUtils.lerp(this.look || 0, 0, Math.min(1, dt * 3));
    if (this.h.neck && Math.abs(this.look) > 0.001) this.h.neck.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), this.look * 0.7);
  }
}

function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
function pierPos([x, z]) { return { x: BRIDGE.x + 34 + x, z: BRIDGE.z + 30 + z }; }

// Build characters near the player: everything within `radius` now (behind a loading screen),
// otherwise the nearest one per call.
export function buildNear(npcs, player, radius = 0, maxDist = 95) {
  const cand = npcs.filter((n) => !n.built && n.space === player.space).map((n) => {
    const pp = n.interior ? player.pos.clone().sub(n.world.interiorOffset(n.interior)) : player.pos;
    return [n, Math.hypot(pp.x - n.home.x, pp.z - n.home.z)];
  }).sort((a, b) => a[1] - b[1]);
  if (radius) { for (const [n, d] of cand) if (d < radius) n.build(); return; }
  if (cand.length && cand[0][1] < maxDist) cand[0][0].build();
}

export function spawnNpcs(scene, interiorGroups, world) {
  const list = [];
  for (const def of [...NPCS, ...EXTRAS, ...GUARDS]) {
    const n = new Npc(def, world);
    scene.add(n.group);
    list.push(n);
  }
  return list;
}
