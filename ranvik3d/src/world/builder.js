import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, tileOf } from './materials.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _n = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

// World colliders (2D oriented boxes) and circles shared with the player and NPCs.
export const COLLIDERS = [];
// Walkable raised surfaces (bridge decks, stages): oriented rectangles with a top height.
export const PLATFORMS = [];
export function addCollider(x, z, hw, hd, rot = 0, tag = '') { COLLIDERS.push({ x, z, hw, hd, rot, c: Math.cos(rot), s: Math.sin(rot), tag }); }

export class Builder {
  constructor() { this.parts = new Map(); this.shadowless = new Set(['glass', 'windowLit', 'embers']); }
  push(key, geo) { if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(geo); }
  frame(x, y, z, rot = 0) { return new Frame(this, x, y, z, rot); }
  build(name = 'built') {
    const g = new THREE.Group(); g.name = name;
    for (const [key, geos] of this.parts) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      geos.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(merged, mat(key));
      mesh.castShadow = !this.shadowless.has(key);
      mesh.receiveShadow = true;
      mesh.name = name + ':' + key;
      g.add(mesh);
    }
    this.parts.clear();
    return g;
  }
}

class Frame {
  constructor(b, x, y, z, rot) {
    this.b = b; this.x = x; this.y = y; this.z = z; this.rot = rot;
    this.mw = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), _s);
  }
  world(lx, ly, lz) { return new THREE.Vector3(lx, ly, lz).applyMatrix4(this.mw); }
  // Axis-aligned (in frame space) box with optional local rotation. Center at (cx,cy,cz).
  box(key, cx, cy, cz, w, h, d, r = null) {
    const geo = new THREE.BoxGeometry(w, h, d);
    _e.set(r?.x || 0, r?.y || 0, r?.z || 0);
    _m.compose(_v.set(cx, cy, cz), _q.setFromEuler(_e), _s);
    geo.applyMatrix4(_m);
    projectUV(geo, tileOf(key), r?.uvRot);
    geo.applyMatrix4(this.mw);
    this.b.push(key, geo);
    return geo;
  }
  cyl(key, cx, cy, cz, rt, rb, h, seg = 12, open = false, r = null) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
    _e.set(r?.x || 0, r?.y || 0, r?.z || 0);
    _m.compose(_v.set(cx, cy, cz), _q.setFromEuler(_e), _s);
    geo.applyMatrix4(_m);
    const t = tileOf(key);
    const uv = geo.attributes.uv; // wrap: u around circumference, v by height
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (2 * Math.PI * Math.max(rt, rb)) / t, uv.getY(i) * h / t);
    geo.applyMatrix4(this.mw);
    this.b.push(key, geo);
    return geo;
  }
  // Arbitrary polygon/triangles in frame space with explicit UVs (metres). verts: [[x,y,z],...], tris: indices
  mesh(key, verts, tris, uvs) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts.flat(), 3));
    const t = tileOf(key);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat().map((v) => v / t), 2));
    geo.setIndex(tris);
    geo.computeVertexNormals();
    geo.applyMatrix4(this.mw);
    this.b.push(key, geo);
    return geo;
  }
  collider(cx, cz, w, d, tag) {
    const p = this.world(cx, 0, cz);
    addCollider(p.x, p.z, w / 2, d / 2, -this.rot, tag);
  }
}

// Planar projection per face by dominant normal, in frame space (metres / tile).
function projectUV(geo, tile, uvRot) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; if (uvRot) { u = z; v = x; } }
    else if (ax >= az) { u = z * Math.sign(n.getX(i) || 1); v = y; }
    else { u = -x * Math.sign(n.getZ(i) || 1); v = y; }
    uv.setXY(i, u / tile, v / tile);
  }
}

// Roof slab with tile UVs running down the slope. Built in frame space; ridge along local x.
export function gableRoof(f, key, cx, baseY, cz, W, D, pitch, over = 0.6, thick = 0.22, gableKey = null, ridgeAlongX = true) {
  // work in a sub-frame rotated so ridge is along x
  const rot = ridgeAlongX ? 0 : Math.PI / 2;
  const [w, d] = ridgeAlongX ? [W, D] : [D, W];
  const half = d / 2 + over;
  const rise = (d / 2) * Math.tan(pitch);
  const slopeLen = half / Math.cos(pitch);
  const c = Math.cos(rot), s = Math.sin(rot);
  const L = (lx, ly, lz) => [cx + lx * c + lz * s, ly, cz - lx * s + lz * c];
  for (const side of [1, -1]) {
    // slab corners (top surface)
    const y0 = baseY - over * Math.tan(pitch);
    const p = [L(-w / 2 - over, y0, side * half), L(w / 2 + over, y0, side * half), L(w / 2 + over, baseY + rise, 0), L(-w / 2 - over, baseY + rise, 0)];
    const uvs = [[0, 0], [w + 2 * over, 0], [w + 2 * over, slopeLen], [0, slopeLen]];
    f.mesh(key, p, [0, 1, 2, 0, 2, 3], uvs);
    // underside (timber) slightly below
    const pu = p.map((q) => [q[0], q[1] - thick, q[2]]);
    f.mesh('timber', pu, [0, 2, 1, 0, 3, 2], uvs);
    // fascia board along the eave
    const e0 = L(-w / 2 - over, y0 - thick / 2, side * half), e1 = L(w / 2 + over, y0 - thick / 2, side * half);
    const len = w + 2 * over;
    f.box('timber', (e0[0] + e1[0]) / 2, y0 - thick / 2, (e0[2] + e1[2]) / 2, ridgeAlongX ? len : thick, thick, ridgeAlongX ? thick : len);
  }
  // ridge cap
  const r0 = L(0, baseY + rise + 0.05, 0);
  f.box(key === 'roof' ? 'roofDark' : key, r0[0], r0[1], r0[2], ridgeAlongX ? w + 2 * over : 0.36, 0.22, ridgeAlongX ? 0.36 : w + 2 * over, { x: 0, y: 0, z: 0 });
  // gable triangles
  if (gableKey) {
    for (const end of [1, -1]) {
      const a = L(end * w / 2, baseY, -d / 2), b = L(end * w / 2, baseY, d / 2), t = L(end * w / 2, baseY + rise, 0);
      const tris = end > 0 ? [0, 1, 2] : [0, 2, 1];
      f.mesh(gableKey, [a, b, t], tris, [[-d / 2, 0], [d / 2, 0], [0, rise]]);
    }
  }
  return rise;
}

// Pyramid roof (towers)
export function pyramidRoof(f, key, cx, baseY, cz, w, h, over = 0.4) {
  const hw = w / 2 + over;
  const apex = [cx, baseY + h, cz];
  const c = [[cx - hw, baseY, cz - hw], [cx + hw, baseY, cz - hw], [cx + hw, baseY, cz + hw], [cx - hw, baseY, cz + hw]];
  const sl = Math.hypot(hw, h);
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    f.mesh(key, [a, b, apex], [0, 2, 1], [[0, 0], [2 * hw, 0], [hw, sl]]);
  }
}
