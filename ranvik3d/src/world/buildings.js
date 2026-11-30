import { gableRoof, pyramidRoof } from './builder.js';
import { insideCity } from './layout.js';

export const DOORS = []; // {x,z,y,rot,label,target}
export const LIGHTS = []; // warm lamp positions {x,y,z}
export const SIGNS = []; // hanging signs {x,y,z,rot,kind}

const PLASTERS = ['plaster', 'plasterOchre', 'plasterRose', 'plasterWhite', 'plaster', 'plasterOchre'];

// window with frame, sill and shutters on a wall plane at local z = zf (facing +z)
function windowOn(f, lx, ly, zf, w = 1.0, h = 1.35, shutters = true, lit = false) {
  f.box('glass', lx, ly, zf + 0.02, w, h, 0.04);
  if (lit) f.box('windowLit', lx, ly, zf + 0.035, w * 0.9, h * 0.9, 0.02);
  const t = 0.12;
  f.box('timber', lx, ly + h / 2 + t / 2, zf + 0.06, w + 2 * t, t, 0.14);
  f.box('timber', lx - w / 2 - t / 2, ly, zf + 0.06, t, h, 0.14);
  f.box('timber', lx + w / 2 + t / 2, ly, zf + 0.06, t, h, 0.14);
  f.box('timber', lx, ly, zf + 0.06, 0.06, h, 0.06); // mullion
  f.box('stone', lx, ly - h / 2 - 0.08, zf + 0.12, w + 0.4, 0.16, 0.3); // sill
  if (shutters) {
    f.box('door', lx - w / 2 - t - w * 0.27, ly, zf + 0.07, w * 0.52, h * 1.02, 0.06);
    f.box('door', lx + w / 2 + t + w * 0.27, ly, zf + 0.07, w * 0.52, h * 1.02, 0.06);
  }
}

function doorOn(f, lx, zf, w = 1.4, h = 2.5, arch = 'stone') {
  f.box('door', lx, h / 2 + 0.25, zf + 0.04, w, h, 0.08);
  f.box('iron', lx + w * 0.3, h * 0.5 + 0.25, zf + 0.1, 0.08, 0.08, 0.06); // handle
  for (const yy of [0.55, 1.9]) f.box('iron', lx, yy + 0.25, zf + 0.09, w * 0.95, 0.06, 0.03);
  f.box(arch, lx - w / 2 - 0.18, h / 2 + 0.25, zf + 0.12, 0.36, h + 0.1, 0.3);
  f.box(arch, lx + w / 2 + 0.18, h / 2 + 0.25, zf + 0.12, 0.36, h + 0.1, 0.3);
  f.box(arch, lx, h + 0.45, zf + 0.12, w + 0.72, 0.4, 0.3);
  f.box('stone', lx, 0.12, zf + 0.45, w + 0.8, 0.24, 0.9); // step
}

function registerDoor(f, lx, zf, label, target) {
  const p = f.world(lx, 0, zf + 1.1);
  DOORS.push({ x: p.x, z: p.z, rot: f.rot, label, target, space: insideCity(p.x, p.z, -2) ? 'city' : 'exterior' });
}

// Generic two- or three-storey town house. Door faces local +z.
export function house(B, o) {
  const { x, z, w, d, rot = 0, floors = 2, rng } = o;
  const f = B.frame(x, o.y || 0, z, rot);
  const gH = 3.3, uH = 2.9, jet = 0.35;
  const plaster = o.plaster || PLASTERS[Math.floor(rng() * PLASTERS.length)];
  const stoneUpper = o.stoneUpper ?? rng() < 0.22;
  // plinth + ground floor
  f.box('plinth', 0, 0.25, 0, w + 0.3, 0.9, d + 0.3);
  f.box('stone', 0, gH / 2 + 0.2, 0, w, gH, d);
  let y = gH + 0.2;
  const topW = w + (stoneUpper ? 0 : 2 * 0), topD = d + (stoneUpper ? 0 : 2 * jet);
  for (let i = 1; i < floors; i++) {
    const fd = stoneUpper ? d : d + 2 * jet;
    f.box(stoneUpper ? 'stone' : plaster, 0, y + uH / 2, 0, w, uH, fd);
    if (!stoneUpper) {
      // timber frame on front/back
      for (const s of [1, -1]) {
        const zf = s * (fd / 2) + s * 0.04;
        f.box('timber', 0, y + 0.1, zf, w + 0.1, 0.2, 0.12);
        f.box('timber', 0, y + uH - 0.1, zf, w + 0.1, 0.2, 0.12);
        const n = Math.max(2, Math.round(w / 2.4));
        for (let k = 0; k <= n; k++) f.box('timber', -w / 2 + (k * w) / n, y + uH / 2, zf, 0.2, uH, 0.12);
        // braces at ends
        f.box('timber', -w / 2 + 0.9, y + uH / 2, zf, 0.16, uH * 1.05, 0.1, { z: 0.6 });
        f.box('timber', w / 2 - 0.9, y + uH / 2, zf, 0.16, uH * 1.05, 0.1, { z: -0.6 });
      }
      // side posts
      for (const sx of [1, -1]) for (const sz of [1, -1]) f.box('timber', sx * (w / 2 + 0.03), y + uH / 2, sz * (fd / 2 - 0.1), 0.14, uH, 0.2);
      // joist ends under the jetty
      for (let k = 0; k < Math.floor(w / 0.9); k++) for (const s of [1, -1]) f.box('timber', -w / 2 + 0.45 + k * 0.9, y - 0.08, s * (d / 2 + jet / 2), 0.16, 0.16, jet + 0.1);
    }
    // windows front/back
    const nW = Math.max(1, Math.floor((w - 1) / 2.6));
    for (const s of [1, -1]) for (let k = 0; k < nW; k++) {
      const lx = -w / 2 + (w / nW) * (k + 0.5);
      const zf = s * (fd / 2);
      const ff = s > 0 ? f : B.frame(...frameFlip(f, 0));
      windowOn(ff, s > 0 ? lx : -lx, y + uH * 0.52, fd / 2, 0.95, 1.3, rng() < 0.7, rng() < 0.12);
    }
    y += uH;
  }
  // ground floor: door + windows
  const doorX = o.doorX ?? (w > 7 ? -w / 4 : 0);
  doorOn(f, doorX, d / 2);
  const gw = Math.floor((w - 2) / 2.8);
  for (let k = 0; k < gw; k++) {
    const lx = -w / 2 + (w / gw) * (k + 0.5);
    if (Math.abs(lx - doorX) < 1.8) continue;
    windowOn(f, lx, 1.85, d / 2, 1.0, 1.25, false);
  }
  // back windows on ground floor
  const fb = B.frame(...frameFlip(f, 0));
  for (let k = 0; k < Math.max(1, gw - 1); k++) windowOn(fb, -w / 2 + (w / Math.max(1, gw - 1)) * (k + 0.5), 1.85, d / 2, 0.9, 1.1, false);
  // roof
  const roofKey = o.roof || (rng() < 0.78 ? 'roof' : 'roofDark');
  const ridgeX = o.ridgeX ?? (w >= d * 0.85);
  const rd = stoneUpper ? d : d + 2 * jet;
  const rise = gableRoof(f, roofKey, 0, y, 0, w, rd, (o.pitch ?? (38 + rng() * 10)) * Math.PI / 180, 0.55, 0.22, stoneUpper ? 'stone' : plaster, ridgeX);
  // chimney
  if (rng() < 0.75) {
    const cx = (rng() - 0.5) * w * 0.6, cz = (rng() - 0.5) * rd * 0.3;
    f.box('brick', cx, y + rise * 0.7, cz, 0.8, rise * 1.1 + 1.2, 0.8);
    f.box('stone', cx, y + rise * 0.7 + rise * 0.55 + 0.65, cz, 1.0, 0.18, 1.0);
  }
  f.collider(0, 0, w + 0.4, d + 0.4, 'house');
  if (o.label) registerDoor(f, doorX, d / 2, o.label, o.target || 'locked');
  else registerDoor(f, doorX, d / 2, 'Дом горожан', 'locked');
  return f;
}

// returns args for a frame rotated 180° around the same centre
function frameFlip(f) { return [f.x, f.y, f.z, f.rot + Math.PI]; }

function arcade(f, w, zf, h, n, key = 'stone') {
  for (let k = 0; k <= n; k++) {
    const lx = -w / 2 + (w / n) * k;
    f.box(key, lx, h / 2, zf, 0.7, h, 0.7);
    f.box(key, lx, 0.15, zf, 1.0, 0.3, 1.0);
    f.box(key, lx, h - 0.2, zf, 0.95, 0.35, 0.95);
  }
  f.box(key, 0, h + 0.35, zf, w + 0.7, 0.7, 0.8);
}

export function landmark(B, L, rng) {
  const f = B.frame(L.x, 0, L.z, L.rot);
  const { w, d } = L;
  switch (L.kind) {
    case 'townhall': {
      const h1 = 4.2, h = 12.5;
      f.box('plinth', 0, 0.4, 0, w + 0.6, 1.2, d + 0.6);
      f.box('stone', 0, h / 2 + 0.6, 0, w, h, d);
      f.box('stone', 0, h + 0.85, 0, w + 0.6, 0.5, d + 0.6); // cornice
      f.box('stone', 0, h1 + 0.8, d / 2 + 0.2, w + 0.2, 0.4, 0.6);
      arcade(f, w - 6, d / 2 + 2.4, h1, 6);
      f.box('stone', 0, h1 + 0.05, d / 2 + 1.4, w - 5.6, 0.3, 3.0); // arcade roof slab
      f.box('cobble_pattern', 0, 0.08, d / 2 + 1.4, w - 6, 0.12, 3.0);
      for (const fl of [1, 2]) for (let k = 0; k < 7; k++) windowOn(f, -w / 2 + 2.3 + k * ((w - 4.6) / 6), 0.6 + h1 + (fl - 1) * 4.0 + 2.1, d / 2, 1.2, 2.0, false);
      const fb = B.frame(...frameFlip(f));
      for (let k = 0; k < 7; k++) windowOn(fb, -w / 2 + 2.3 + k * ((w - 4.6) / 6), 7.5, d / 2, 1.2, 2.0, false);
      // balcony for the three banners
      f.box('stone', 0, 9.2, d / 2 + 0.9, 9, 0.35, 1.8);
      for (let k = 0; k <= 8; k++) f.box('stone', -4.3 + k * 1.075, 9.85, d / 2 + 1.7, 0.18, 0.9, 0.18);
      f.box('stone', 0, 10.35, d / 2 + 1.7, 9, 0.14, 0.24);
      doorOn(f, 0, d / 2, 2.6, 3.6);
      gableRoof(f, 'roofDark', 0, h + 1.1, 0, w, d, 34 * Math.PI / 180, 0.7, 0.25, 'stone', true);
      // clock tower at the back centre
      const tz = -d / 2 + 2;
      f.box('stone', 0, 14, tz, 7, 28, 7);
      f.box('stone', 0, 28.3, tz, 7.8, 0.6, 7.8);
      for (const [sx, sz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        f.box('stone', sx * 3.6, 24.5, tz + sz * 3.6, sx ? 0.3 : 3.2, 3.2, sz ? 0.3 : 3.2);
        f.cyl('gold', sx * 3.75, 24.5, tz + sz * 3.75, 1.2, 1.2, 0.08, 24, false, { x: sz ? Math.PI / 2 : 0, z: sx ? Math.PI / 2 : 0 });
      }
      f.box('stone', 0, 30.2, tz, 6, 3.4, 6);
      for (const s of [-1, 1]) { f.box('iron', s * 1.4, 30.2, tz + 3.02, 1.2, 2.2, 0.05); f.box('iron', 3.02, 30.2, tz + s * 1.4, 0.05, 2.2, 1.2); }
      pyramidRoof(f, 'roofDark', 0, 31.9, tz, 6.4, 7.5, 0.5);
      f.box('gold', 0, 40, tz, 0.12, 1.8, 0.12);
      f.collider(0, 0, w + 1, d + 6, 'townhall');
      registerDoor(f, 0, d / 2 + 3.2, 'Ратуша', 'locked:Ратуша закрыта: тейн принимает жителей на площади.');
      SIGNS.push({ ...f.world(0, 9.6, d / 2 + 1.75), rot: L.rot, kind: 'banners' });
      break;
    }
    case 'temple': {
      const h = 13;
      f.box('plinth', 0, 0.4, 0, w + 0.8, 1.2, d + 0.8);
      f.box('stone', 0, h / 2 + 0.6, 0, w, h, d);
      for (const s of [-1, 1]) for (let k = 0; k < 5; k++) {
        const lz = -d / 2 + 4 + k * ((d - 8) / 4);
        f.box('stone', s * (w / 2 + 0.6), h / 2, lz, 1.2, h, 1.6); // buttresses
        f.box('glass', s * (w / 2 + 0.02), 7.5, lz + ((d - 8) / 8), 0.04, 5.0, 1.4);
      }
      gableRoof(f, 'roofDark', 0, h + 0.6, 0, w, d, 48 * Math.PI / 180, 0.6, 0.25, 'stone', false);
      // front tower
      const tz = d / 2 + 2.5;
      f.box('stone', 0, 12, tz, 8, 24, 6);
      f.box('stone', 0, 24.3, tz, 8.6, 0.6, 6.6);
      f.box('stone', 0, 27, tz, 6.4, 5, 5);
      for (const s of [-1, 1]) f.box('iron', s * 1.6, 27, tz + 2.52, 1.4, 3.2, 0.05);
      pyramidRoof(f, 'roofDark', 0, 29.5, tz, 6.0, 10, 0.4);
      // sword of Jurgen on the spire
      f.box('iron', 0, 41, tz, 0.2, 3.2, 0.08); f.box('iron', 0, 40.1, tz, 1.2, 0.18, 0.1);
      // rose window
      f.cyl('glass', 0, 17, tz + 3.02, 1.8, 1.8, 0.1, 24, false, { x: Math.PI / 2 });
      f.cyl('stone', 0, 17, tz + 3.0, 2.2, 2.2, 0.2, 24, false, { x: Math.PI / 2 });
      doorOn(f, 0, tz + 3, 2.4, 4.2);
      f.collider(0, 0, w + 2.4, d + 1, 'temple');
      f.collider(0, tz, 8, 6, 'temple');
      registerDoor(f, 0, tz + 3, 'Храм Юргена', 'locked:Двери храма заперты до вечерней службы.');
      break;
    }
    case 'theatre': {
      const h = 10;
      f.box('plinth', 0, 0.4, 0, w + 0.6, 1.2, d + 0.6);
      f.box('stone', 0, h / 2 + 0.6, -2, w, h, d - 4);
      f.cyl('stone', 0, h / 2 + 0.6, d / 2 - 6, w / 2, w / 2, h, 32, false);
      f.cyl('stone', 0, h + 0.9, d / 2 - 6, w / 2 + 0.5, w / 2 + 0.5, 0.6, 32, false);
      f.cyl('roofDark', 0, h + 3.2, d / 2 - 6, 2, w / 2 + 0.3, 4.4, 32, false);
      gableRoof(f, 'roofDark', 0, h + 0.6, -6, w, d - 12, 30 * Math.PI / 180, 0.6, 0.25, 'stone', true);
      for (let k = 0; k < 8; k++) {
        const a = -Math.PI / 2 + ((k + 0.5) / 8) * Math.PI * 0.9 - Math.PI * 0.45;
        const px = Math.sin(a + Math.PI / 2) * (w / 2 + 0.5), pz = d / 2 - 6 + Math.cos(a + Math.PI / 2) * (w / 2 + 0.5);
        f.cyl('stone', px, 4.6, pz, 0.45, 0.5, 8, 12);
      }
      doorOn(f, 0, d / 2 - 6 + w / 2, 3.0, 3.8);
      f.collider(0, -2, w, d - 4, 'theatre'); f.collider(0, d / 2 - 6, w * 0.9, w * 0.9, 'theatre');
      registerDoor(f, 0, d / 2 - 6 + w / 2, 'Театр', 'locked:Представление начнётся вечером. Пока двери закрыты.');
      break;
    }
    case 'guild':
    case 'auction': {
      const gH = 4.6, uH = 3.3;
      f.box('plinth', 0, 0.3, 0, w + 0.5, 1.0, d + 0.5);
      f.box('stone', 0, gH / 2 + 0.3, -1, w, gH, d - 2);
      arcade(f, w - 1, d / 2 - 0.6, gH, 6);
      f.box('stone', 0, gH + 0.4 + uH, 0, w, 2 * uH, d);
      for (const fl of [0, 1]) for (let k = 0; k < 6; k++) windowOn(f, -w / 2 + 2 + k * ((w - 4) / 5), gH + 0.4 + fl * uH + uH * 0.55, d / 2, 1.1, 1.7, L.kind === 'guild');
      gableRoof(f, L.kind === 'guild' ? 'roof' : 'roofDark', 0, gH + 0.4 + 2 * uH, 0, w, d, 36 * Math.PI / 180, 0.7, 0.25, 'stone', true);
      doorOn(f, 0, d / 2 - 2, 2.6, 3.4);
      if (L.kind === 'auction') {
        // wooden auction stage in front
        f.box('wood', 0, 0.55, d / 2 + 4, 9, 1.1, 5);
        for (const s of [-1, 1]) f.box('wood', s * 4.4, 1.6, d / 2 + 4, 0.15, 1.0, 5);
        f.box('wood', 0, 1.6, d / 2 + 6.4, 9, 0.12, 0.12);
        for (let k = 0; k < 3; k++) f.box('wood', 0, 0.18 + k * 0.36, d / 2 + 7.0 + k * 0.0 - k * 0.35, 3, 0.36, 0.5);
        f.collider(0, d / 2 + 4, 9, 5, 'stage');
      }
      f.collider(0, 0, w, d, L.kind);
      registerDoor(f, 0, d / 2 - 2, L.label, L.kind === 'guild' ? 'locked:Гильдия принимает только по записи. Глава гильдии сейчас на рынке.' : 'locked:Торги сегодня не проводятся.');
      SIGNS.push({ ...f.world(0, gH + 0.4, d / 2 + 0.5), rot: L.rot, kind: L.kind });
      break;
    }
    case 'tavern': {
      const fo = house(B, { x: L.x, z: L.z, w, d, rot: L.rot, floors: 2, rng, plaster: 'plasterOchre', roof: 'roof', ridgeX: true, doorX: -2, label: '«Медная кружка»', target: 'tavern', stoneUpper: false });
      SIGNS.push({ ...fo.world(-2, 4.2, d / 2 + 1.35), rot: L.rot, kind: 'tavern' });
      LIGHTS.push(fo.world(-3.6, 3.0, d / 2 + 0.5), fo.world(-0.4, 3.0, d / 2 + 0.5));
      return;
    }
    case 'barracks': {
      f.box('plinth', 0, 0.3, 0, w + 0.4, 1, d + 0.4);
      f.box('wallStone', 0, 3.6, 0, w, 7, d);
      for (let k = 0; k < Math.floor(w / 1.6); k++) f.box('wallStone', -w / 2 + 0.6 + k * 1.6, 7.5, d / 2 - 0.4, 0.9, 1.0, 0.8);
      for (let k = 0; k < 5; k++) windowOn(f, -w / 2 + 2.5 + k * ((w - 5) / 4), 4.6, d / 2, 0.6, 1.2, false);
      f.box('roofDark', 0, 7.1, 0, w - 0.4, 0.3, d - 0.4);
      doorOn(f, 0, d / 2, 1.8, 2.8, 'wallStone');
      f.collider(0, 0, w, d, 'barracks');
      registerDoor(f, 0, d / 2, 'Дом стражи', 'locked:Посторонним вход в казармы запрещён.');
      SIGNS.push({ ...f.world(0, 6.2, d / 2 + 0.3), rot: L.rot, kind: 'ranvald' });
      break;
    }
    case 'forge':
    case 'workshop': {
      house(B, { x: L.x, z: L.z, w, d, rot: L.rot, floors: 1, rng, roof: 'roofDark', stoneUpper: true, label: L.label, target: 'locked:Мастер занят у горна. Внутрь не приглашают.' });
      // open lean-to with hearth in front
      const zf = d / 2 + 2.2;
      for (const s of [-1, 1]) f.box('timber', s * (w / 2 - 0.5), 1.6, zf + 1.6, 0.25, 3.2, 0.25);
      f.box('roofDark', 0, 3.35, zf + 0.4, w - 0.4, 0.15, 4.0, { x: -0.2 });
      f.box('stone', -w / 4, 0.55, zf, 2.2, 1.1, 1.6);
      f.box('embers', -w / 4, 1.12, zf, 1.4, 0.06, 1.0);
      f.box('iron', w / 6, 0.7, zf + 0.6, 0.9, 0.35, 0.4); f.box('stone', w / 6, 0.3, zf + 0.6, 0.5, 0.6, 0.5); // anvil
      LIGHTS.push({ ...f.world(-w / 4, 1.6, zf), fire: true });
      f.collider(-w / 4, zf, 2.2, 1.6, 'hearth');
      SIGNS.push({ ...f.world(w / 2 - 1, 3.0, d / 2 + 0.3), rot: L.rot, kind: L.kind });
      break;
    }
    case 'warehouse': {
      f.box('plinth', 0, 0.3, 0, w + 0.4, 1, d + 0.4);
      f.box('stone', 0, 1.6, 0, w, 3.2, d);
      f.box('wood', 0, 5.0, 0, w, 3.6, d);
      for (let k = 0; k <= Math.floor(w / 2); k++) f.box('timber', -w / 2 + k * 2, 5, d / 2 + 0.04, 0.22, 3.6, 0.1);
      f.box('door', 0, 2.2, d / 2 + 0.05, 4.2, 3.8, 0.1);
      f.box('timber', 0, 4.25, d / 2 + 0.12, 4.8, 0.3, 0.2);
      gableRoof(f, 'roofDark', 0, 6.8, 0, w, d, 30 * Math.PI / 180, 0.6, 0.22, 'wood', true);
      f.collider(0, 0, w, d, 'warehouse');
      registerDoor(f, 0, d / 2, 'Склад', 'locked:Склад заперт. Ключ у Хеммо.');
      break;
    }
    case 'manor': {
      house(B, { x: L.x, z: L.z, w, d, rot: L.rot, floors: 3, rng, stoneUpper: true, roof: 'roofDark', ridgeX: true, label: L.label, target: 'locked:Хозяина нет дома.' });
      return;
    }
  }
}
