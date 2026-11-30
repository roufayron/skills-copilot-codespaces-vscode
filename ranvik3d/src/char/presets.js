// Recipes for the people of Ranvik: body, face, hair and clothes from each NPC definition.
import { makeRng } from '../core/noise.js';
import { HD } from './human.js';

const FACE_GROUPS = ['nose', 'mouth', 'chin', 'cheek', 'eyes', 'head', 'forehead', 'eyebrows', 'ears', 'neck'];
const SKINS = ['#e9c3a5', '#dcae8c', '#d09c78', '#f0cfb4', '#c48d6a', '#e2b897', '#b57c5c', '#edc8ab'];
const HAIRS = ['#2a1c12', '#3e2a1a', '#5a3c22', '#7a5530', '#9a7448', '#1a1410', '#b08a58', '#6a3a1e', '#a8582a'];
const EYES = ['#4a2e1a', '#4a2e1a', '#7a5a2a', '#4a7a3a', '#3a7a7a', '#4a6a9a', '#7a8288', '#2a4a8a'];
const VALTRON = '#3c1446', GOLD = '#c9a24a';

// random but deterministic face shape
export function randomFace(rng, amount = 0.55) {
  const mods = {};
  const list = HD.meta.modifiers.filter((m) => FACE_GROUPS.includes(m.g) && m.lo && !m.id.startsWith('r-'));
  for (const m of list) {
    if (rng() < 0.55) continue;
    const v = (rng() * 2 - 1) * amount;
    mods[m.id] = +v.toFixed(2);
    if (m.id.startsWith('l-')) mods['r-' + m.id.slice(2)] = mods[m.id];
  }
  for (const m of HD.meta.modifiers.filter((x) => FACE_GROUPS.includes(x.g) && !x.lo)) if (rng() < 0.12) mods[m.id] = +(rng() * 0.5).toFixed(2); // head shapes
  return mods;
}

export function elfFace(mods) {
  return Object.assign(mods, {
    'l-ear-shape|pointed|triangle': -1, 'r-ear-shape|pointed|triangle': -1,
    'l-ear-scale-vert|decr|incr': 0.8, 'r-ear-scale-vert|decr|incr': 0.8,
    'l-ear-rot|backward|forward': -0.4, 'r-ear-rot|backward|forward': -0.4,
    'l-cheek-bones|decr|incr': 0.5, 'r-cheek-bones|decr|incr': 0.5,
    'chin-width|decr|incr': -0.4, 'nose-scale-horiz|decr|incr': -0.3, 'head-scale-horiz|decr|incr': -0.15,
  });
}

const M = (type, color, extra = {}) => ({ type, color, ...extra });

// Translate the older colour-based look of an NPC into a full recipe.
export function recipeFromDef(def, extra = {}) {
  const seed = hashStr(def.id);
  const rng = makeRng(seed);
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const L = def.look || {};
  const female = !!def.female;
  const elf = !!(def.elf || L.elf);
  const guard = !!(def.guard || L.armor);
  const oldish = L.beardColor || (L.hair && ['#b0b0b0', '#a0a0a0', '#c0c0c0'].includes(L.hair));
  const age = extra.age ?? (oldish ? 55 + rng() * 15 : 24 + rng() * 26);
  const mods = randomFace(rng, elf ? 0.3 : 0.42);
  if (elf) elfFace(mods);
  const hair = L.hair || pick(HAIRS);
  const look = {
    skin: L.skin ? shade(L.skin, 0.96) : pick(SKINS), hair: L.beardColor || hair, eyes: elf ? pick(['#5a8a6a', '#6a8aa0', '#8a7a4a']) : pick(EYES),
    browThick: female ? 0.25 + rng() * 0.3 : 0.45 + rng() * 0.5, browArch: rng(), browAngle: 0.3 + rng() * 0.4,
    wrinkles: Math.max(0, (age - 38) / 30), flush: 0.3 + rng() * 0.4, stubble: female || elf ? 0 : rng() * 0.8,
    hairStyle: female ? pick(['long', 'shoulder', 'ponytail', 'long']) : elf ? pick(['long', 'shoulder']) : pick(['short', 'swept', 'cropped', 'swept', 'warrior']),
    beard: female || elf ? 'none' : L.beard ? pick(['full', 'long', 'full', 'chin']) : pick(['none', 'none', 'short', 'moustache']),
    recede: !female && age > 45 ? rng() * 0.9 : 0, dirt: 0,
  };
  const recipe = {
    seed, sex: female ? 0 : 1, age, race: elf ? { caucasian: 0.6, asian: 0.4, african: 0 } : { caucasian: 0.85 + rng() * 0.15, african: rng() * 0.08, asian: rng() * 0.07 },
    muscle: guard ? 0.65 + rng() * 0.25 : 0.35 + rng() * 0.35, weight: elf ? 0.3 + rng() * 0.15 : 0.35 + rng() * 0.4,
    height: elf ? 0.7 + rng() * 0.2 : female ? 0.35 + rng() * 0.3 : 0.4 + rng() * 0.4,
    breast: 0.5 + rng() * 0.35, firmness: 0.5, mods, look,
  };
  // ---------------- clothes
  const shirt = L.shirt || pick(['#6b3a2a', '#3d4f6b', '#7a6a4a', '#4f5f3a', '#7d2f2f']);
  const pants = L.pants || '#3a3026';
  const out = [];
  if (guard) {
    const tab = L.tabard || VALTRON;
    out.push(
      { piece: 'shirt', mat: M('padded', '#5a4c3a'), sleeve: 1 },
      { piece: 'trousers', mat: M('wool', '#2a2622') },
      { piece: 'cuirass', mat: M('mail', '#9a9a98'), offset: 0.012 },
      { piece: 'skirt', mat: M('wool', tab, { trim: tab === VALTRON ? GOLD : '#3a3a3a' }), len: 0.42, top: 0.0, flare: 0.08 },
      { piece: 'pauldrons', mat: M('plate', '#a2a2a0', { wear: 0.4 }) },
      { piece: 'gloves', mat: M('leather', '#2e1f14') },
      { piece: 'boots', mat: M('leather', '#2e1f14'), top: 0.5 },
      { piece: 'belt', mat: M('leather', '#22160e') },
      { piece: 'helmet', mat: M('plate', '#9c9c9a', { wear: 0.4 }) },
      { piece: 'cloak', mat: M('wool', tab, { trim: GOLD }), len: 0.95 },
    );
  } else {
    const fabric = rng() < 0.5 ? 'wool' : 'linen';
    if (female) {
      out.push({ piece: 'shirt', mat: M(fabric, shirt, rng() < 0.4 ? { trim: shade(shirt, 1.5) } : {}), sleeve: 1 });
      out.push({ piece: 'skirt', mat: M('wool', L.skirt || shade(shirt, 0.7), { trim: rng() < 0.5 ? GOLD : undefined }), len: 0.98, top: 0.08, flare: 0.1 });
      out.push({ piece: 'belt', mat: M('leather', '#4a3020'), y: 0.1, buckle: false });
    } else {
      const tunic = rng() < 0.6 || L.robe;
      out.push({ piece: 'shirt', mat: M(fabric, shirt, { trim: tunic && rng() < 0.6 ? shade(shirt, 1.6) : undefined }), sleeve: 1 });
      out.push({ piece: 'trousers', mat: M('wool', pants) });
      if (L.robe) out.push({ piece: 'skirt', mat: M('wool', L.robe), len: 1.02, top: 0.08, flare: 0.08 });
      else if (tunic) out.push({ piece: 'skirt', mat: M(fabric, shirt, { trim: shade(shirt, 1.6) }), len: 0.36, top: 0.05, flare: 0.1 });
      out.push({ piece: 'belt', mat: M('leather', '#2a1a10') });
    }
    out.push({ piece: 'boots', mat: M('leather', pick(['#3a2618', '#4a3020', '#2a1e14'])), top: female ? 0.2 : 0.5 });
    if (L.apron) out.push({ piece: 'skirt', mat: M(L.apron === '#5a4030' ? 'leather' : 'linen', L.apron), len: female ? 0.8 : 0.6, top: 0.12, flare: female ? 0.14 : 0.1, arc: 0.42, offset: female ? 0.05 : 0.035 });
    if (L.cloak) out.push({ piece: 'cloak', mat: M('wool', L.cloak, { trim: shade(L.cloak, 1.5) }), len: 1.0 });
    if (L.hat === 'cap' || L.hat === 'bard') out.push({ piece: 'cap', mat: M('wool', L.hatColor || '#5a4636') });
    if (L.hat === 'hood') out.push({ piece: 'hood', mat: M('wool', L.hatColor || '#5a4636') });
  }
  recipe.outfit = out;
  // per-character touches
  Object.assign(recipe.look, extra.look || {});
  if (extra.outfit) recipe.outfit = extra.outfit;
  for (const k of ['muscle', 'weight', 'height', 'age']) if (extra[k] !== undefined) recipe[k] = extra[k];
  return recipe;
}

// Hand-made details for named residents (age, scars, beards...).
export const TOUCHES = {
  gordin: { age: 48, weight: 0.78, look: { beard: 'full', hairStyle: 'short', recede: 0.6, flush: 0.8 } },
  mirta: { age: 26, look: { hairStyle: 'ponytail' } },
  torved: { age: 63, muscle: 0.6, look: { beard: 'long', hairStyle: 'short', recede: 0.7, scar: { x: -0.035, y: 0.705, angle: 1.3 }, wrinkles: 1 } },
  bregor: { age: 36, look: { beard: 'short' } },
  mareta: { age: 34, look: { hairStyle: 'long' } },
  lieren: { age: 30, look: { hairStyle: 'long', wrinkles: 0 } },
  osvin: { age: 44, weight: 0.65, look: { beard: 'full' } },
  ilva: { age: 29, look: { hairStyle: 'shoulder' } },
  tirold: { age: 52, weight: 0.7, look: { beard: 'chin', recede: 0.4 } },
  savrik: { age: 38, look: { beard: 'moustache', hairStyle: 'swept' } },
  edrik: { age: 50, muscle: 0.7, look: { beard: 'full', hairStyle: 'swept', recede: 0.3 } },
  ansel: { age: 31, weight: 0.35, look: { beard: 'none', hairStyle: 'short', stubble: 0.2 } },
  ulren: { age: 40, look: { beard: 'moustache' } },
  lindar: { age: 28, look: { beard: 'short', hairStyle: 'shoulder' } },
  halmer: { age: 68, look: { beard: 'long', hairStyle: 'short', recede: 0.9 } },
  birn: { age: 19, muscle: 0.6, look: { beard: 'none', hairStyle: 'cropped', dirt: 0.5, stubble: 0.1 } },
  taeris: { age: 36, look: { hairStyle: 'ponytail', wrinkles: 0 } },
  brandis: { age: 33, look: { beard: 'short', paint: { color: '#141016', type: 2, amount: 0.6 } } },
  hemmo: { age: 46, look: { beard: 'full', dirt: 0.3 } },
  yorna: { age: 21, look: { hairStyle: 'ponytail' } },
  yarven: { age: 66, look: { beard: 'full', wrinkles: 1, dirt: 0.2 } },
  til: { age: 35, look: { beard: 'short', dirt: 0.2 } },
};

export function hashStr(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 100000; }
export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}
