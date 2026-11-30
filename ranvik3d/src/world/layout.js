// Ranvik layout in metres. x = east, z = south (north is -z).
// Follows the encyclopedia: Ranvik is the seat of Ranvald; the Heim lies to the
// west (border with Kaldor, fifth bridge to the south-west); Rikod's eastern
// fortress stands east of the city; the Hand road leaves north through Audis and
// Branwood; the Melvin road leaves south; Falken lies to the north-east.
import { makeNoise } from '../core/noise.js';

export const CITY = { rx: 150, rz: 118, wallH: 11, wallT: 3.2 };

const wn = makeNoise(31);
export function wallRadiusAt(a) {
  // slightly irregular oval with flattened sides
  const e = 1 + 0.035 * wn(Math.cos(a) * 1.3, Math.sin(a) * 1.3);
  const cx = Math.cos(a), sz = Math.sin(a);
  const sq = Math.pow(Math.pow(Math.abs(cx), 3) + Math.pow(Math.abs(sz), 3), -1 / 3); // superellipse
  return { x: cx * sq * CITY.rx * e, z: sz * sq * CITY.rz * e };
}
export const WALL_PTS = (() => {
  const pts = [];
  const N = 48;
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; const p = wallRadiusAt(a); pts.push([p.x, p.z]); }
  return pts;
})();

export function insideCity(x, z, margin = 0) {
  const a = Math.atan2(z, x);
  const p = wallRadiusAt(a);
  return Math.hypot(x, z) < Math.hypot(p.x, p.z) - margin;
}

export const GATES = [
  { id: 'S', name: 'Южные ворота', a: Math.PI / 2 },
  { id: 'N', name: 'Северные ворота', a: -Math.PI / 2 },
  { id: 'E', name: 'Восточные ворота', a: 0 },
  { id: 'W', name: 'Западные ворота', a: Math.PI },
].map((g) => { const p = wallRadiusAt(g.a); return { ...g, x: p.x, z: p.z }; });

// Streets inside the walls: polyline + width. Cobblestone ribbons.
export const STREETS = [
  { name: 'Главная улица', w: 9, pts: [[0, -124], [0, -80], [0, -45], [0, 0], [0, 45], [0, 124]] },
  { name: 'Торговый тракт', w: 8, pts: [[-156, 0], [-110, 0], [-60, 2], [0, 4], [60, 2], [110, 0], [156, 0]] },
  { name: 'Ратушная улица', w: 6, pts: [[-108, -42], [-60, -44], [0, -45], [60, -44], [104, -40]] },
  { name: 'Южная улица', w: 6, pts: [[-112, 46], [-60, 47], [0, 48], [60, 47], [112, 44]] },
  { name: 'Храмовая улица', w: 5, pts: [[60, -44], [62, -66], [58, -92]] },
  { name: 'Театральная улица', w: 5, pts: [[-60, -44], [-60, -64], [-52, -94]] },
  { name: 'Западный проезд', w: 5, pts: [[-104, -40], [-108, 0], [-104, 46], [-94, 82]] },
  { name: 'Восточный проезд', w: 5, pts: [[104, -40], [108, 0], [104, 44], [90, 80]] },
  { name: 'Медная улица', w: 5, pts: [[60, 47], [66, 72], [58, 98]] },
  { name: 'Складская улица', w: 5, pts: [[-60, 47], [-66, 72], [-56, 98]] },
];

// Paved squares (polygons)
export const PLAZAS = [
  { name: 'Городской рынок', tex: 'cobble_square', pts: [[-34, -20], [34, -20], [38, 30], [-38, 30]] },
  { name: 'Ратушная площадь', tex: 'cobble_pattern', pts: [[-26, -76], [26, -76], [28, -50], [-28, -50]] },
  { name: 'У южных ворот', tex: 'cobble', pts: [[-12, 96], [12, 96], [14, 122], [-14, 122]] },
];

// Landmark buildings. rot: facing direction of the main door (radians, 0 = door faces +z/south).
export const LANDMARKS = [
  { id: 'hall', label: 'Ратуша', kind: 'townhall', x: 0, z: -92, w: 32, d: 20, rot: 0 },
  { id: 'temple', label: 'Храм Юргена', kind: 'temple', x: 66, z: -108, w: 18, d: 30, rot: 0 },
  { id: 'theatre', label: 'Театр', kind: 'theatre', x: -62, z: -112, w: 26, d: 22, rot: 0 },
  { id: 'guild', label: 'Торговая гильдия', kind: 'guild', x: -64, z: -18, w: 26, d: 18, rot: 0 },
  { id: 'auction', label: 'Зал торгов', kind: 'auction', x: 64, z: -18, w: 24, d: 18, rot: 0 },
  { id: 'tavern', label: '«Медная кружка»', kind: 'tavern', x: -20, z: 78, w: 18, d: 14, rot: Math.PI / 2, door: true },
  { id: 'guard', label: 'Дом стражи', kind: 'barracks', x: 22, z: 84, w: 20, d: 13, rot: -Math.PI / 2 },
  { id: 'forge', label: 'Кузница', kind: 'forge', x: -36, z: 60, w: 13, d: 10, rot: Math.PI },
  { id: 'warehouse', label: 'Склад', kind: 'warehouse', x: -88, z: 64, w: 20, d: 14, rot: Math.PI / 2 },
  { id: 'copper', label: 'Медная мастерская', kind: 'workshop', x: 84, z: 62, w: 16, d: 12, rot: -Math.PI / 2 },
  { id: 'edrik', label: 'Дом тейна Эдрика Гаста', kind: 'manor', x: -46, z: -64, w: 16, d: 14, rot: Math.PI / 2 },
  { id: 'gildhouse', label: 'Дом Тирольда Мейса', kind: 'manor', x: 40, z: -64, w: 14, d: 13, rot: -Math.PI / 2 },
];

// Named private houses (door labels), placed next to the streets their owners use.
export const NAMED_HOUSES = [
  ['Дом Мареты', -44, 34, Math.PI], ['Дом Лиэрен Аэль', -26, 36, Math.PI], ['Дом Анселя Тойса', 26, -36, 0],
  ['Дом Ульрена', 80, -54, 0], ['Дом Ильвы', 44, 36, Math.PI], ['Дом Освина', 26, 36, Math.PI],
  ['Дом Йорны', 40, 58, 0], ['Дом Линдара', -84, -54, 0], ['Дом Хальмера', 84, -88, Math.PI / 2],
  ['Дом Саврика Блая', 84, -18, -Math.PI / 2], ['Дом Хеммо', -82, 26, Math.PI], ['Дом Бирна', 74, 84, -Math.PI / 2],
  ['Дом Таэриса', 92, 30, Math.PI], ['Дом Ярвена', -118, 30, Math.PI / 2], ['Дом Тиля', -118, -18, Math.PI / 2],
];

// Roads outside the walls (dirt). Width in metres.
export const ROADS = [
  { name: 'Северный тракт на Ханд', w: 7, pts: [[0, -118], [6, -200], [14, -320], [-10, -520], [-30, -790]] },
  { name: 'Южная дорога на Мелвин', w: 7, pts: [[0, 118], [-6, 200], [-34, 340], [-80, 560], [-120, 790]] },
  { name: 'Дорога к восточной крепости', w: 6, pts: [[150, 0], [240, -6], [360, -16], [470, -30], [548, -40]] },
  { name: 'Дорога к пятому мосту', w: 6, pts: [[-150, 0], [-210, 40], [-262, 120], [-300, 200], [-336, 236], [-372, 258], [-440, 300], [-560, 360]] },
  { name: 'Тропа на Фалькен', w: 4, pts: [[8, -240], [120, -330], [250, -430], [380, -600], [470, -780]] },
];

// The Heim: border river between Kaldor (west) and Ranvald (east).
export const RIVER = { w: 30, pts: [[-520, -800], [-430, -420], [-372, -120], [-352, 120], [-354, 248], [-320, 460], [-276, 800]] };
export const BRIDGE = { x: -354, z: 247, len: 46, w: 7 };

// Rikod's eastern fortress on a ridge east of the city.
export const FORTRESS = { x: 570, z: -42, r: 42, h: 44 };

// Stables outside the south gate (local +z of the frame faces the south road)
export const STABLES = { x: 24, z: 143, rot: -Math.PI / 2 };

// South suburb (src/world/suburb.js): no wild trees inside SUBURB.box, no meadow grass on the paved and built rects
export const SUBURB = {
  box: [-95, 118, 86, 214],
  noGrass: [[-20, 119, 20, 138], [-26, 139, -5, 155], [-39, 157, -14, 178], [-36, 183, -18, 211], [-50, 189, -31, 205],
    [10, 176, 32, 206], [27, 181, 44, 197], [-89, 157, -49, 185], [45, 175, 81, 207], [-81, 126, -43, 150], [-68, 213, -56, 227], [3, 191, 9, 197]],
};

export const PLAYER_START = { x: 2, z: 168, yaw: 0 }; // on the road south of the south gate, facing north
