import * as THREE from 'three';
import { pbr } from '../core/assets.js';

// Material library. tile = metres per texture repeat (used by the UV projector).
const DEF = {
  stone: { tex: 'medieval_blocks_05', tile: 2.6, color: 0xf2ebe0 },
  stoneDark: { tex: 'old_stone_wall', tile: 3.0, color: 0xd8d2c8 },
  wallStone: { tex: 'castle_wall_slates', tile: 3.4, color: 0xe6e0d6 },
  plinth: { tex: 'defense_wall', tile: 2.2, color: 0xc9c3b8 },
  plaster: { tex: 'beige_wall_001', tile: 3.0, color: 0xfff6e6 },
  plasterOchre: { tex: 'clay_plaster', tile: 3.0, color: 0xffe3b0 },
  plasterRose: { tex: 'beige_wall_001', tile: 3.0, color: 0xf5d6c6 },
  plasterWhite: { tex: 'beige_wall_001', tile: 3.0, color: 0xffffff },
  timber: { tex: 'dark_wooden_planks', tile: 1.6, color: 0x8a6a50 },
  wood: { tex: 'brown_planks_05', tile: 1.8, color: 0xc8a882 },
  door: { tex: 'dark_wooden_planks', tile: 1.2, color: 0xb08060 },
  roof: { tex: 'clay_roof_tiles_02', tile: 2.2, color: 0xffffff },
  roofDark: { tex: 'roof_tiles_14', tile: 2.0, color: 0xd8d0c8 },
  brick: { tex: 'castle_brick_07', tile: 1.6, color: 0xe0d0c8 },
  cobble: { tex: 'cobblestone_floor_08', tile: 2.6, color: 0xe8e4dc },
  cobble_square: { tex: 'cobblestone_square', tile: 3.2, color: 0xf0ece4 },
  cobble_pattern: { tex: 'patterned_cobblestone', tile: 4.0, color: 0xf4f0e8 },
  floorWood: { tex: 'brown_planks_05', tile: 2.0, color: 0xa88866 },
  glass: { plain: true, color: 0x1d2328, roughness: 0.12, metalness: 0.3 },
  iron: { plain: true, color: 0x2a2a2c, roughness: 0.5, metalness: 0.8 },
  gold: { plain: true, color: 0xc9a04a, roughness: 0.35, metalness: 1.0 },
  copper: { plain: true, color: 0xb87333, roughness: 0.32, metalness: 1.0 },
  embers: { plain: true, color: 0x220800, emissive: 0xff5a10, emissiveIntensity: 3.0, roughness: 1 },
  windowLit: { plain: true, color: 0x3a2a18, emissive: 0xffa040, emissiveIntensity: 0.0, roughness: 0.3 },
  water: { plain: true, color: 0x24363a, roughness: 0.06, metalness: 0.0 },
};

const cache = new Map();
export function mat(key) {
  if (cache.has(key)) return cache.get(key);
  const d = DEF[key];
  if (!d) throw new Error('no material ' + key);
  let m;
  if (d.plain) {
    m = new THREE.MeshStandardMaterial({ color: d.color, roughness: d.roughness ?? 0.8, metalness: d.metalness ?? 0, emissive: d.emissive ?? 0, emissiveIntensity: d.emissiveIntensity ?? 1 });
  } else {
    const t = pbr(d.tex);
    m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, roughnessMap: t.arm, metalnessMap: t.arm, aoMap: t.arm, color: d.color, roughness: 1, metalness: 1, aoMapIntensity: 0.9 });
    m.normalScale.set(1, 1);
  }
  m.name = key;
  cache.set(key, m);
  return m;
}
export function tileOf(key) { return DEF[key]?.tile ?? 1; }
