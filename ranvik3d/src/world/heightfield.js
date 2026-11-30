import { makeNoise, fbm, smooth, polyDist, clamp } from '../core/noise.js';
import { CITY, ROADS, RIVER, FORTRESS, wallRadiusAt } from './layout.js';

const n1 = makeNoise(11), n2 = makeNoise(23), n3 = makeNoise(57);
export const WATER_Y = -2.4;
export const WORLD = { size: 1800, seg: 360 };

function cityNorm(x, z) {
  // 1 at wall line, <1 inside
  const a = Math.atan2(z, x); const p = wallRadiusAt(a);
  return Math.hypot(x, z) / Math.hypot(p.x, p.z);
}

function natural(x, z) {
  const dCity = cityNorm(x, z);
  let h = 3.2 * fbm(n1, x / 260, z / 260, 4) + 1.1 * fbm(n2, x / 55, z / 55, 3);
  // rolling hills grow away from the city
  const far = smooth(1.12, 2.6, dCity);
  h += far * (22 * fbm(n3, x / 380, z / 380, 4) + 9 + 10 * Math.abs(fbm(n1, x / 150, z / 150, 3)));
  // eastern mountains (copper and stone of Ranvald)
  const east = smooth(300, 760, x + 0.25 * z);
  const ridge = 1 - Math.abs(fbm(n2, x / 300, z / 300, 5));
  h += east * (40 + 150 * ridge * ridge);
  // northern high ground toward Branwood
  h += smooth(380, 900, -z) * 25 * (0.6 + 0.4 * fbm(n1, x / 200, z / 200, 3));
  // fortress ridge
  const df = Math.hypot(x - FORTRESS.x, z - FORTRESS.z);
  h = Math.max(h, FORTRESS.h * Math.exp(-Math.pow(df / 210, 2)) + 2);
  if (df < FORTRESS.r + 10) h = h + (FORTRESS.h + 2 - h) * (1 - smooth(FORTRESS.r - 4, FORTRESS.r + 10, df));
  return h;
}

// Approximate smooth height used for flattening roads
function roadBase(x, z) {
  const dCity = cityNorm(x, z);
  const far = smooth(1.12, 2.6, dCity);
  let h = 3.2 * fbm(n1, x / 260, z / 260, 3) + far * (22 * fbm(n3, x / 380, z / 380, 3) + 9 + 10 * Math.abs(fbm(n1, x / 150, z / 150, 2)));
  const east = smooth(300, 760, x + 0.25 * z);
  h += east * 55;
  const df = Math.hypot(x - FORTRESS.x, z - FORTRESS.z);
  h = Math.max(h, FORTRESS.h * Math.exp(-Math.pow(df / 210, 2)) + 2);
  return h;
}

const cache = new Map();
export function heightAt(x, z) {
  // city plateau
  const dCity = cityNorm(x, z);
  let h = natural(x, z);
  const cityW = 1 - smooth(1.02, 1.32, dCity);
  h = h * (1 - cityW) + 0.0 * cityW;
  // roads
  for (const r of ROADS) {
    const { d } = polyDist(x, z, r.pts);
    if (d < r.w * 0.5 + 14) {
      const w = 1 - smooth(r.w * 0.5, r.w * 0.5 + 14, d);
      const rb = dCity < 1.32 ? h : roadBase(x, z);
      h = h + (rb - h) * w * 0.85;
    }
  }
  // river valley
  const rv = polyDist(x, z, RIVER.pts).d;
  if (rv < RIVER.w * 0.5 + 60) {
    const bank = smooth(RIVER.w * 0.5 - 6, RIVER.w * 0.5 + 60, rv);
    const bed = WATER_Y - 2.8 + 2.2 * smooth(0, RIVER.w * 0.5, rv);
    h = bed + (h - bed) * bank;
  }
  return h;
}

// Masks for terrain painting: road (0..1), city dirt (0..1), river bank (0..1)
export function masksAt(x, z) {
  let road = 0;
  for (const r of ROADS) {
    const { d } = polyDist(x, z, r.pts);
    road = Math.max(road, 1 - smooth(r.w * 0.5 - 0.8, r.w * 0.5 + 1.8, d + 1.2 * n1(x / 3, z / 3)));
  }
  const dCity = cityNorm(x, z);
  const city = 1 - smooth(0.97, 1.03, dCity + 0.02 * n2(x / 20, z / 20));
  const rv = polyDist(x, z, RIVER.pts).d;
  const bank = 1 - smooth(RIVER.w * 0.5 - 2, RIVER.w * 0.5 + 10 + 4 * n3(x / 30, z / 30), rv);
  return { road, city, bank };
}

export { clamp };
