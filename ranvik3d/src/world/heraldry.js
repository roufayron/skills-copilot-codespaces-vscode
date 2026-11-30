import * as THREE from 'three';
import { WIND } from './nature.js';

// Coats of arms drawn from the encyclopedia's descriptions (canvas, original artwork).
const W = 256, H = 512;

function field(g, bg, border) {
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // woven cloth texture
  for (let y = 0; y < H; y += 2) { g.fillStyle = `rgba(0,0,0,${0.04 + (y % 4 ? 0.02 : 0)})`; g.fillRect(0, y, W, 1); }
  g.strokeStyle = border; g.lineWidth = 12; g.strokeRect(10, 10, W - 20, H - 70);
  // swallow-tail bottom
  g.fillStyle = bg; g.beginPath(); g.moveTo(10, H - 60); g.lineTo(W / 2, H - 10); g.lineTo(W - 10, H - 60); g.fill();
  g.strokeStyle = border; g.lineWidth = 8; g.beginPath(); g.moveTo(10, H - 62); g.lineTo(W / 2, H - 14); g.lineTo(W - 10, H - 62); g.stroke();
}
function star(g, cx, cy, n, r1, r2, fill) {
  g.fillStyle = fill; g.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n; const r = i % 2 ? r2 : r1; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  g.closePath(); g.fill();
}
function laurel(g, cx, cy, r, col, side) {
  g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, r, Math.PI * (side < 0 ? 0.6 : -0.6) + Math.PI / 2, Math.PI / 2 + side * 0.1, side < 0); g.stroke();
  g.fillStyle = col;
  for (let k = 0; k < 9; k++) {
    const a = Math.PI / 2 + side * (0.15 + k * 0.28);
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    g.save(); g.translate(x, y); g.rotate(a + side * 0.9); g.beginPath(); g.ellipse(0, 0, 11, 4.5, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
}
function sword(g, cx, cy, ang, col) {
  g.save(); g.translate(cx, cy); g.rotate(ang); g.fillStyle = col;
  g.fillRect(-5, -120, 10, 170); g.beginPath(); g.moveTo(-5, -120); g.lineTo(0, -136); g.lineTo(5, -120); g.fill();
  g.fillRect(-28, 48, 56, 9); g.fillRect(-4, 57, 8, 30); g.beginPath(); g.arc(0, 92, 8, 0, Math.PI * 2); g.fill();
  g.restore();
}
function lion(g, cx, cy, col, claw) {
  // stylised rampant lion silhouette
  g.save(); g.translate(cx, cy); g.fillStyle = col;
  g.beginPath();
  g.moveTo(-10, 90); g.bezierCurveTo(-30, 60, -38, 20, -22, -10); // back
  g.bezierCurveTo(-30, -40, -20, -70, 4, -78); // mane back
  g.bezierCurveTo(26, -84, 40, -64, 34, -50); // head top
  g.lineTo(46, -44); g.lineTo(36, -36); g.bezierCurveTo(30, -30, 22, -30, 18, -24); // muzzle
  g.bezierCurveTo(30, -18, 48, -30, 58, -46); g.lineTo(64, -40); g.bezierCurveTo(50, -16, 30, -4, 14, 0); // raised paw
  g.bezierCurveTo(28, 10, 44, 6, 54, -2); g.lineTo(58, 6); g.bezierCurveTo(40, 22, 22, 24, 10, 22); // second paw
  g.bezierCurveTo(14, 44, 22, 60, 34, 74); g.lineTo(42, 92); g.lineTo(24, 90); g.bezierCurveTo(10, 74, 2, 66, -2, 58); // hind leg
  g.bezierCurveTo(-4, 74, -2, 86, 6, 96); g.lineTo(-14, 98); g.closePath(); g.fill();
  // tail
  g.strokeStyle = col; g.lineWidth = 6; g.beginPath(); g.moveTo(-24, 40); g.bezierCurveTo(-60, 30, -60, -10, -44, -20); g.stroke();
  g.beginPath(); g.arc(-44, -24, 7, 0, Math.PI * 2); g.fill();
  g.fillStyle = claw; for (const [x, y] of [[60, -44], [56, 2], [40, 92], [-12, 98]]) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
function olive(g, cx, cy, ang, col) {
  g.save(); g.translate(cx, cy); g.rotate(ang); g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -46); g.lineTo(0, 46); g.stroke();
  g.fillStyle = col; for (let k = 0; k < 6; k++) for (const s of [-1, 1]) { g.save(); g.translate(0, -36 + k * 14); g.rotate(s * 0.9); g.beginPath(); g.ellipse(s * 8, 0, 9, 3.5, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  g.restore();
}

export function coat(kind) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const gold = '#d6ad52', silver = '#e7e9ec';
  if (kind === 'valtron') {
    field(g, '#9a1218', gold);
    laurel(g, W / 2, 205, 92, gold, -1); laurel(g, W / 2, 205, 92, gold, 1);
    star(g, W / 2, 205, 10, 72, 30, silver);
  } else if (kind === 'south') {
    field(g, '#111014', gold);
    sword(g, W / 2, 210, -0.62, gold); sword(g, W / 2, 210, 0.62, gold);
    g.fillStyle = gold; g.beginPath(); g.arc(W / 2, 175, 26, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.save(); g.translate(W / 2, 175); g.rotate(a); g.fillRect(-3, -44, 6, 14); g.restore(); }
    for (let k = 0; k < 5; k++) { const x = 52 + k * 38, y = 370; g.fillStyle = silver; g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x + 10, y); g.lineTo(x, y + 14); g.lineTo(x - 10, y); g.fill(); }
  } else if (kind === 'ranvald') {
    field(g, '#3c1446', gold);
    olive(g, W / 2 - 24, 92, -0.7, gold); olive(g, W / 2 + 24, 92, 0.7, gold);
    lion(g, W / 2 - 6, 250, silver, gold);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const clothMats = new Map();
function clothMat(kind) {
  if (!clothMats.has(kind)) {
    const m = new THREE.MeshStandardMaterial({ map: coat(kind), side: THREE.DoubleSide, roughness: 0.85, alphaTest: 0.5 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = WIND;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        float hang = 1.0 - uv.y; // 0 at top
        transformed.z += sin(uTime * 2.2 + position.x * 2.0 + position.y * 1.3) * 0.12 * hang + hang * hang * 0.08;`);
    };
    clothMats.set(kind, m);
  }
  return clothMats.get(kind);
}

// A hanging banner (vertical) at world position, facing rot. size in metres.
export function banner(kind, x, y, z, rot, w = 1.6, h = 3.2) {
  const geo = new THREE.PlaneGeometry(w, h, 6, 12);
  geo.translate(0, -h / 2, 0);
  const m = new THREE.Mesh(geo, clothMat(kind));
  m.position.set(x, y, z); m.rotation.y = rot; m.castShadow = true;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, w + 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.7 }));
  pole.rotation.z = Math.PI / 2; pole.position.y = 0.03; m.add(pole);
  return m;
}

// Signs: painted boards hanging on iron brackets
function signTexture(kind) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#4a3220'; g.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y += 3) { g.fillStyle = `rgba(0,0,0,${0.08 + 0.08 * Math.sin(y * 0.7)})`; g.fillRect(0, y, 512, 1); }
  g.strokeStyle = '#b8894a'; g.lineWidth = 10; g.strokeRect(10, 10, 492, 236);
  g.fillStyle = '#e8c27a'; g.textAlign = 'center'; g.font = '600 54px "Cormorant SC", Georgia, serif';
  const label = { tavern: 'Медная кружка', guild: 'Торговая гильдия', auction: 'Зал торгов', forge: 'Кузница', workshop: 'Медных дел мастер', inn: 'Южный тракт' }[kind] || '';
  if (kind === 'tavern') {
    // copper mug
    g.fillStyle = '#c47a3a'; g.fillRect(200, 58, 90, 110); g.fillStyle = '#e3a060'; g.fillRect(208, 66, 18, 94);
    g.strokeStyle = '#c47a3a'; g.lineWidth = 16; g.beginPath(); g.arc(296, 112, 30, -Math.PI / 2, Math.PI / 2); g.stroke();
    g.fillStyle = '#f2ead8'; g.beginPath(); g.ellipse(245, 58, 52, 16, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e8c27a'; g.font = '600 40px "Cormorant SC", Georgia, serif'; g.fillText(label, 256, 222);
  } else { g.fillText(label, 256, 148); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function hangingSign(kind, x, y, z, rot) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = rot;
  const iron = new THREE.MeshStandardMaterial({ color: 0x222224, metalness: 0.8, roughness: 0.5 });
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.4), iron); arm.position.set(0, 0.1, 0.7); grp.add(arm);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.65, 0.05), [iron, iron, iron, iron, new THREE.MeshStandardMaterial({ map: signTexture(kind), roughness: 0.8 }), new THREE.MeshStandardMaterial({ map: signTexture(kind), roughness: 0.8 })]);
  board.position.set(0, -0.35, 1.0); board.rotation.y = Math.PI / 2; board.castShadow = true; grp.add(board);
  return grp;
}

export function wallSign(kind, x, y, z, rot) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshStandardMaterial({ map: signTexture(kind), roughness: 0.8 }));
  m.position.set(x, y, z); m.rotation.y = rot; return m;
}
