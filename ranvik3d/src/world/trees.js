import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tex } from '../core/assets.js';
import { makeRng } from '../core/noise.js';

// Procedural trees in the classic game style: textured trunks + alpha-tested foliage cards
// whose normals point away from the crown centre (soft, volumetric shading).

function needleTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = 'rgb(46,64,36)'; g.fillRect(0, 0, 512, 256); // colour under transparent texels (no dark fringe)
  const img = g.getImageData(0, 0, 512, 256); for (let i = 3; i < img.data.length; i += 4) img.data[i] = 0; g.putImageData(img, 0, 0);
  const r = makeRng(9);
  const sprig = (x0, y0, len, ang, w) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    g.strokeStyle = 'rgba(70,52,34,1)'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    const n = Math.floor(len / 2.2);
    for (let k = 0; k < n; k++) {
      const t = k / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      const nl = (1 - t * 0.6) * (10 + r() * 6);
      for (const s of [-1, 1]) {
        const a = ang + s * (0.9 + r() * 0.3);
        const hue = 95 + r() * 30, li = 16 + r() * 16 + t * 6;
        g.strokeStyle = `hsl(${hue},${35 + r() * 20}%,${li}%)`; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * nl, y + Math.sin(a) * nl); g.stroke();
      }
    }
  };
  sprig(4, 128, 500, 0, 4);
  for (let k = 0; k < 14; k++) {
    const x = 30 + k * 32, s = k % 2 ? -1 : 1;
    sprig(x, 128, (1 - k / 16) * 110 + 20, s * (0.6 + r() * 0.3), 2);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function card(w, h, alongX = false) {
  const g = new THREE.PlaneGeometry(w, h);
  if (alongX) g.translate(w / 2, 0, 0);
  return g;
}

function setSphereNormals(geo, center, bias = 0.35) {
  const p = geo.attributes.position, n = geo.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i) - center.x, p.getY(i) - center.y + bias * 2, p.getZ(i) - center.z).normalize();
    n.setXYZ(i, v.x, v.y + bias, v.z);
  }
  n.needsUpdate = true; geo.normalizeNormals();
}

function trunkGeo(h, r0, r1, seg = 8, rng) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 4, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 1.3 + rng() * 0.2) * 0.06); }
  g.translate(0, h / 2, 0);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * h / 2);
  return g;
}

export function broadleafVariant(seed, scale = 1) {
  const rng = makeRng(seed);
  const H = (4.2 + rng() * 1.8) * scale;
  const trunk = [trunkGeo(H, 0.32 * scale, 0.17 * scale, 9, rng)];
  const leaves = [];
  const crownC = new THREE.Vector3(0, H + 1.6 * scale, 0);
  const tips = [new THREE.Vector3(0, H + 2.2 * scale, 0)];
  const nb = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rng() * 0.5, up = 0.5 + rng() * 0.4, L = (2.0 + rng() * 1.4) * scale;
    const y0 = H * (0.62 + rng() * 0.3);
    const dir = new THREE.Vector3(Math.cos(a) * (1 - up), up, Math.sin(a) * (1 - up)).normalize();
    const b = new THREE.CylinderGeometry(0.05 * scale, 0.12 * scale, L, 6, 1, true);
    b.translate(0, L / 2, 0);
    b.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    b.translate(0, y0, 0);
    trunk.push(b);
    tips.push(new THREE.Vector3(0, y0, 0).addScaledVector(dir, L));
  }
  const e = new THREE.Euler(), q = new THREE.Quaternion();
  for (const tip of tips) {
    const R = (1.5 + rng() * 0.7) * scale;
    for (let k = 0; k < 18; k++) {
      const g = card(1.15 * scale, 2.3 * scale);
      e.set(rng() * Math.PI, rng() * Math.PI * 2, rng() * Math.PI); q.setFromEuler(e); g.applyQuaternion(q);
      const off = new THREE.Vector3(rng() - 0.5, (rng() - 0.4) * 0.8, rng() - 0.5).normalize().multiplyScalar(R * Math.sqrt(rng()));
      g.translate(tip.x + off.x, tip.y + off.y, tip.z + off.z);
      leaves.push(g);
    }
  }
  const lg = mergeGeometries(leaves); setSphereNormals(lg, crownC, 0.25);
  return { trunk: mergeGeometries(trunk), leaves: lg, height: H + 3 * scale };
}

export function coniferVariant(seed, scale = 1) {
  const rng = makeRng(seed);
  const H = (10 + rng() * 5) * scale;
  const trunk = trunkGeo(H, 0.34 * scale, 0.04 * scale, 8, rng);
  const cards = [];
  const levels = 15;
  const e = new THREE.Euler(), q = new THREE.Quaternion();
  for (let l = 0; l < levels; l++) {
    const t = l / (levels - 1);
    const y = H * (0.16 + t * 0.82);
    const L = (3.4 * (1 - t) + 0.5) * scale * (0.9 + rng() * 0.2);
    const n = Math.max(5, Math.round(10 - t * 5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + l * 0.7 + rng() * 0.4;
      const g = card(L, L * 0.95, true);
      const droop = 0.25 + t * 0.1 + rng() * 0.15;
      e.set(-Math.PI / 2 + 0.25, 0, 0); g.applyQuaternion(q.setFromEuler(e)); // lay flat-ish, slight cup
      g.rotateZ(-droop);
      g.rotateY(-a);
      g.translate(0, y, 0);
      cards.push(g);
    }
  }
  // tip
  const tipG = card(1.2 * scale, 2.2 * scale); tipG.translate(0, H + 0.6 * scale, 0); cards.push(tipG);
  const tg = tipG.clone(); tg.rotateY(Math.PI / 2); cards.push(tg);
  const lg = mergeGeometries(cards);
  // conical normals
  const p = lg.attributes.position, nrm = lg.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i), 0.9, p.getZ(i)).normalize(); nrm.setXYZ(i, v.x, v.y, v.z); }
  return { trunk, leaves: lg, height: H };
}

export function bushVariant(seed, scale = 1) {
  const rng = makeRng(seed);
  const cards = [];
  const e = new THREE.Euler(), q = new THREE.Quaternion();
  const C = new THREE.Vector3(0, 0.7 * scale, 0);
  for (let k = 0; k < 16; k++) {
    const g = card(1.3 * scale, 2.2 * scale);
    e.set((rng() - 0.5) * 1.2, rng() * Math.PI * 2, (rng() - 0.5) * 1.2); q.setFromEuler(e); g.applyQuaternion(q);
    g.translate((rng() - 0.5) * 1.4 * scale, (0.7 + rng() * 0.5) * scale, (rng() - 0.5) * 1.4 * scale);
    cards.push(g);
  }
  const lg = mergeGeometries(cards); setSphereNormals(lg, C, 0.4);
  return { trunk: null, leaves: lg, height: 1.8 * scale };
}

let mats = null;
export function treeMaterials(windify) {
  if (mats) return mats;
  const leafTex = new THREE.TextureLoader().load('./assets/tex/leaves.png'); leafTex.colorSpace = THREE.SRGBColorSpace; leafTex.anisotropy = 4;
  const leaf = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, color: 0xd2e0b8 });
  const leafAutumn = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, color: 0xffd090 });
  const needles = new THREE.MeshStandardMaterial({ map: needleTexture(), alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.9, color: 0xe6f0d8 });
  const bark = new THREE.MeshStandardMaterial({ map: tex('bark_diff', { srgb: true }), normalMap: tex('bark_nor_gl'), roughness: 0.95 });
  const firBark = new THREE.MeshStandardMaterial({ map: tex('firbark_diff', { srgb: true }), normalMap: tex('firbark_nor_gl'), roughness: 0.95 });
  windify(leaf, 0.10); windify(leafAutumn, 0.10); windify(needles, 0.05); windify(bark, 0.03, false); windify(firBark, 0.02, false);
  mats = { leaf, leafAutumn, needles, bark, firBark };
  return mats;
}
