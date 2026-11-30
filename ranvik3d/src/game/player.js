import * as THREE from 'three';
import { input } from './input.js';
import { COLLIDERS, PLATFORMS } from '../world/builder.js';
import { groundY } from '../world/terrain.js';
import { WATER_Y } from '../world/heightfield.js';

const R = 0.38, EYE = 1.68, WALK = 3.1, RUN = 6.2, GRAV = 22, JUMP = 6.4;

// spatial hash for colliders
const CELL = 16;
let grid = null;
function buildGrid() {
  grid = new Map();
  for (const c of COLLIDERS) {
    const ext = Math.hypot(c.hw, c.hd) + R;
    for (let i = Math.floor((c.x - ext) / CELL); i <= Math.floor((c.x + ext) / CELL); i++)
      for (let j = Math.floor((c.z - ext) / CELL); j <= Math.floor((c.z + ext) / CELL); j++) {
        const k = i + ',' + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c);
      }
  }
}
export function rebuildColliders() { buildGrid(); }

export function nearColliders(x, z) { if (!grid) buildGrid(); return grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []; }

// push a circle (x,z,r) out of all oriented boxes; returns corrected position
export function resolveCircle(p, r = R, extra = []) {
  for (let it = 0; it < 3; it++) {
    for (const c of nearColliders(p.x, p.z)) pushOut(p, c, r);
    for (const e of extra) {
      const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz), m = r + e.r;
      if (d < m && d > 1e-4) { p.x = e.x + (dx / d) * m; p.z = e.z + (dz / d) * m; }
    }
  }
  return p;
}
function pushOut(p, c, r) {
  const dx = p.x - c.x, dz = p.z - c.z;
  const lx = dx * c.c + dz * c.s, lz = -dx * c.s + dz * c.c;
  const qx = Math.max(-c.hw, Math.min(c.hw, lx)), qz = Math.max(-c.hd, Math.min(c.hd, lz));
  let ex = lx - qx, ez = lz - qz; let d = Math.hypot(ex, ez);
  if (d >= r) return;
  let nx, nz;
  if (d < 1e-5) { // centre inside the box: push along the shallowest axis
    const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz);
    if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; d = -px; } else { nx = 0; nz = Math.sign(lz) || 1; d = -pz; }
  } else { nx = ex / d; nz = ez / d; }
  const push = r - d;
  const wx = nx * c.c - nz * c.s, wz = nx * c.s + nz * c.c;
  p.x += wx * push; p.z += wz * push;
}

export function surfaceY(x, z) {
  let y = groundY(x, z);
  for (const pl of PLATFORMS) {
    const dx = x - pl.x, dz = z - pl.z;
    const lx = dx * pl.c + dz * pl.s, lz = -dx * pl.s + dz * pl.c;
    if (Math.abs(lx) <= pl.hw && Math.abs(lz) <= pl.hd) {
      let py = pl.y;
      if (pl.ramp) { const t = (lx + pl.hw) / (2 * pl.hw); const edge = Math.min(t, 1 - t) * 2 * pl.hw; if (edge < 6) py = THREE.MathUtils.lerp(t < 0.5 ? pl.y0 : pl.y1, pl.y, edge / 6); }
      y = Math.max(y, py);
    }
  }
  return y;
}

export class Player {
  constructor(camera) {
    this.cam = camera; camera.rotation.order = 'YXZ';
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.onGround = true; this.bob = 0; this.step = 0;
    this.interior = null; this.enabled = true; this.sens = 0.0022;
    this.onStep = null; this.onBounds = null; this.extraColliders = [];
  }
  place(x, z, yaw = 0, y = null) { this.pos.set(x, y ?? surfaceY(x, z), z); this.yaw = yaw; this.pitch = 0; this.vel.set(0, 0, 0); }
  update(dt) {
    if (this.enabled) {
      this.yaw -= input.lookX * this.sens; this.pitch -= input.lookY * this.sens;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
    }
    input.lookX = input.lookY = 0;
    let mx = 0, mz = 0;
    if (this.enabled) {
      const k = input.keys;
      mz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + input.moveZ;
      mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.moveX;
    }
    const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    const run = (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || Math.hypot(input.moveX, input.moveZ) > 0.92);
    const sp = run ? RUN : WALK;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const tx = (mx * cy - mz * sy) * sp, tz = (-mx * sy - mz * cy) * sp;
    const acc = this.onGround ? 14 : 3;
    this.vel.x += (tx - this.vel.x) * Math.min(1, acc * dt);
    this.vel.z += (tz - this.vel.z) * Math.min(1, acc * dt);
    if (this.enabled && this.onGround && input.consume('Space')) { this.vel.y = JUMP; this.onGround = false; }
    this.vel.y -= GRAV * dt;

    const old = this.pos.clone();
    const np = { x: this.pos.x + this.vel.x * dt, z: this.pos.z + this.vel.z * dt };
    if (this.interior) this.interior.resolve(np, R);
    else {
      resolveCircle(np, R, this.extraColliders);
      // deep water and world edge
      const gy = surfaceY(np.x, np.z);
      if (gy < WATER_Y - 1.1) { np.x = old.x; np.z = old.z; }
      const LIM = 820;
      if (Math.abs(np.x) > LIM || Math.abs(np.z) > LIM) { np.x = Math.max(-LIM, Math.min(LIM, np.x)); np.z = Math.max(-LIM, Math.min(LIM, np.z)); this.onBounds?.(); }
    }
    this.pos.x = np.x; this.pos.z = np.z;
    const floor = this.interior ? this.interior.floorY : surfaceY(this.pos.x, this.pos.z);
    this.pos.y += this.vel.y * dt;
    if (this.pos.y <= floor + 0.02 || (this.onGround && this.pos.y - floor < 0.45 && this.vel.y <= 0)) { this.pos.y = floor; this.vel.y = 0; this.onGround = true; }
    else this.onGround = false;

    const hs = Math.hypot(this.pos.x - old.x, this.pos.z - old.z) / Math.max(dt, 1e-4);
    if (this.onGround && hs > 0.5) {
      this.bob += dt * (run ? 13 : 8.5);
      this.step += hs * dt;
      if (this.step > (run ? 2.0 : 1.55)) { this.step = 0; this.onStep?.(run); }
    } else this.bob *= 0.9;
    const bobY = Math.sin(this.bob) * (run ? 0.05 : 0.032), bobX = Math.cos(this.bob * 0.5) * 0.02;
    this.cam.position.set(this.pos.x + Math.cos(this.yaw) * bobX, this.pos.y + EYE + bobY, this.pos.z - Math.sin(this.yaw) * bobX);
    this.cam.rotation.set(this.pitch, this.yaw, 0);
  }
  forward() { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
}
