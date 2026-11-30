// One call to assemble a full Ranvik character from a recipe (body + face + hair + outfit).
import * as THREE from 'three';
import { HD, loadHumanData, defaultRecipe, targetWeights, applyTargets, buildBody, buildSkeleton, eyeGeometry, sparseDelta, proxyGeometry, smoothNormals } from './human.js';
import { skinMaterial, eyeMaterial, corneaMaterial } from './materials.js';
import { buildHair, hairMaterial, furMaterial } from './hair.js';
import { buildOutfit, bodyIndexWithout } from './clothes.js';
import { prepareSource, clipsFor, relaxedIdle } from './retarget.js';
import { sculptBody, refineBody, smoothShoulderWeights, correctShoulders, narrowShoulders, FIGURE_PRESETS } from './sculpt.js';
import { fbx } from '../core/assets.js';

const GROUPS = ['body', 'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue'];
let SHARED = null;
function shared() {
  if (!SHARED) SHARED = {
    teeth: new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.35 }),
    tongue: new THREE.MeshStandardMaterial({ color: 0xa85a58, roughness: 0.5 }),
    lash: new THREE.MeshStandardMaterial({ color: 0x24180f, roughness: 0.8, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false }),
    cornea: corneaMaterial(),
  };
  return SHARED;
}

// ---------------- photographic skins (MakeHuman system assets, public domain)
let SKINS = null;
const texCache = new Map();
function loadTex(url, srgb = true) {
  if (!texCache.has(url)) { const t = new THREE.TextureLoader().load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; texCache.set(url, t); }
  return texCache.get(url);
}
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
export function skinFor(recipe, hi) {
  const look = recipe.look || {};
  const tone = new THREE.Color(look.skin || '#d7a988');
  const a = recipe.age < 36 ? 'young' : recipe.age < 56 ? 'mid' : 'old';
  const sx = recipe.sex >= 0.5 ? 'male' : 'female';
  const dark = lum(tone) < 0.14 || (recipe.race && recipe.race.african > 0.5);
  const pre = `${a}_${dark ? 'dark' : 'light'}_${sx}`;
  const keys = Object.keys(SKINS).filter((k) => k.startsWith(pre) && !['old_light_male2', 'old_light_female2'].includes(k)).sort();
  const key = look.skinTex && SKINS[look.skinTex] ? look.skinTex : keys[(recipe.seed || 0) % keys.length];
  const ref = new THREE.Color(...SKINS[key].ref);
  // keep the photo's own colour, follow the chosen tone mostly in brightness
  const lr = lum(tone) / Math.max(lum(ref), 1e-3);
  const k = new THREE.Color(tone.r / ref.r, tone.g / ref.g, tone.b / ref.b);
  const K = new THREE.Color(lr + (k.r - lr) * 0.2, lr + (k.g - lr) * 0.2, lr + (k.b - lr) * 0.2);
  K.r = THREE.MathUtils.clamp(K.r, 0.45, 1.7); K.g = THREE.MathUtils.clamp(K.g, 0.45, 1.7); K.b = THREE.MathUtils.clamp(K.b, 0.45, 1.7);
  return { tex: loadTex(`./assets/char/skin/${key}_${hi ? '2k' : '1k'}.webp`), K, key };
}
const EYE_TEX = { brown: '#4a2e1a', brownlight: '#7a5a2a', green: '#4a7a3a', bluegreen: '#3a7a7a', blue: '#4a6a9a', deepblue: '#2a4a8a', lightblue: '#7a9ab8', grey: '#7a8288', ice: '#a8c0cc' };
export const EYE_COLORS = EYE_TEX;
function eyeTexFor(hex) {
  const c = new THREE.Color(hex || '#4a2e1a'); let best = 'brown', bd = 1e9;
  for (const [k, h] of Object.entries(EYE_TEX)) { const d = new THREE.Color(h); const dd = (d.r - c.r) ** 2 + (d.g - c.g) ** 2 + (d.b - c.b) ** 2; if (dd < bd) { bd = dd; best = k; } }
  return best === 'brown' ? loadTex('./assets/char/eye.webp') : loadTex(`./assets/char/eyes/${best}.webp`);
}
const BROWS_M = ['eyebrow001', 'eyebrow003', 'eyebrow009', 'eyebrow012', 'eyebrow010', 'eyebrow004'];
const BROWS_F = ['eyebrow002', 'eyebrow006', 'eyebrow005', 'eyebrow011', 'eyebrow007', 'eyebrow008'];
function browMaterial(texName, color, lash) {
  const key = texName + color + lash;
  if (texCache.has(key)) return texCache.get(key);
  const m = new THREE.MeshStandardMaterial({ map: loadTex(`./assets/char/brows/${texName}.webp`), transparent: true, depthWrite: false, alphaTest: 0.02, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  const u = { uCol: { value: new THREE.Color(color) } };
  m.customProgramCacheKey = () => 'ranvik-brow';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uCol;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = uCol * (0.55 + 1.4 * sampledDiffuseColor.r);');
  };
  texCache.set(key, m);
  return m;
}
function addTargets(pos, names) {
  const out = pos.slice(); const I = HD.A.dIdx, D = HD.A.dVal;
  for (const n of names) { const t = HD.T.get(n); if (!t) continue; const c = t.c, d = 3 * t.o; for (let k = 0; k < c; k++) { const i = 3 * I[t.o + k]; out[i] += D[d + k] * t.s; out[i + 1] += D[d + c + k] * t.s; out[i + 2] += D[d + 2 * c + k] * t.s; } }
  return out;
}

export function figureOf(recipe) {
  const base = FIGURE_PRESETS[recipe.figurePreset || 'none'] || {};
  return { ...base, ...(recipe.figure || {}) };
}

export async function initCharacters() {
  await loadHumanData();
  SKINS = await (await fetch('./assets/char/skin/skins.json')).json();
  const src = await fbx('char/human.fbx');
  const want = {};
  for (const c of src.animations) {
    const n = c.name.toLowerCase();
    for (const k of ['idle', 'walk', 'run', 'working', 'punch', 'death', 'jump']) if (n.includes(k)) want[k] = c;
  }
  prepareSource(src, want);
}

export function createCharacter(recipeIn, opts = {}) {
  const recipe = Object.assign(defaultRecipe(), recipeIn);
  const look = recipe.look || {};
  const pos = applyTargets(new Float32Array(HD.nv * 3), targetWeights(recipe));
  let sk = buildSkeleton(pos);
  if (recipe.sex < 0.5) { narrowShoulders(pos, sk, 0.016 * (recipe.figure?.shoulderNarrow ?? 1)); sk = buildSkeleton(pos); }
  refineBody(pos, sk, recipe.sex < 0.5);
  sculptBody(pos, sk, figureOf(recipe), recipe.sex < 0.5);
  const geo = buildBody(pos, GROUPS);
  smoothShoulderWeights(geo, pos, sk);
  const idleClip = relaxedIdle(sk, recipe.seed || 0, { armOut: 0.05 + recipe.weight * 0.07 + recipe.muscle * 0.05 + (recipe.sex < 0.5 ? 0.035 : 0.03) });
  correctShoulders(pos, geo, sk, idleClip);
  smoothNormals(geo);
  const S = shared();
  const covered0 = (recipe.outfit || []).some((o) => o.piece === 'helmet' || o.piece === 'hood' || o.piece === 'cap');
  const sf = skinFor(recipe, opts.hiRes);
  const skin = skinMaterial({ ...look, seed: recipe.seed, browThick: -1, vulva: recipe.sex < 0.5 ? 1 : 0, ...(covered0 ? { hairStyle: 'bald', scalpStubble: 0.75 } : {}) }, sf.tex, sf.K);
  const outfit = buildOutfit(pos, sk, recipe.outfit || []);
  // under clothes the body takes the same smoothed shape the garments were built on
  if (outfit.pos !== pos) {
    const P = geo.attributes.position.array, remap = HD.A.remap, q = outfit.pos;
    for (let r = 0; r < HD.nr; r++) { const o = 3 * remap[r]; P[3 * r] = q[o]; P[3 * r + 1] = q[o + 1]; P[3 * r + 2] = q[o + 2]; }
    geo.attributes.position.needsUpdate = true; smoothNormals(geo);
  }
  // drop body faces hidden under clothing
  if (outfit.hidden.size) {
    const keep = bodyIndexWithout(geo, outfit.hidden);
    const old = geo.index.array; const rest = [];
    for (let i = 1; i < geo.groups.length; i++) { const g = geo.groups[i]; rest.push([g.start, g.count, g.materialIndex]); }
    const idx = keep.slice(); geo.clearGroups(); geo.addGroup(0, keep.length, 0);
    for (const [st, c, m] of rest) { geo.addGroup(idx.length, c, m); for (let k = 0; k < c; k++) idx.push(old[st + k]); }
    geo.setIndex(idx);
  }
  const mats = [skin, S.teeth, S.teeth, S.tongue];
  const mesh = new THREE.SkinnedMesh(geo, mats);
  mesh.add(sk.bones[0]);
  mesh.bind(sk.skeleton);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const root = new THREE.Group();
  root.add(mesh);
  const bind = new THREE.Matrix4();
  const addSkinned = (g, m, shadow = true) => { const s = new THREE.SkinnedMesh(g, m); s.bind(sk.skeleton, bind); s.castShadow = shadow; s.receiveShadow = true; s.frustumCulled = false; root.add(s); return s; };
  // eyes ride on the head bone
  const head = sk.byName.Head;
  const eyes = eyeGeometry(pos);
  const eyeMat = eyeMaterial(look, eyeTexFor(look.eyes));
  const eyeMeshes = {};
  for (const s of ['l', 'r']) {
    const e = new THREE.Mesh(eyes[s].geometry, [eyeMat, S.cornea]);
    e.position.copy(eyes[s].center).sub(sk.heads.Head);
    head.add(e); eyeMeshes[s] = e;
  }
  // hair and beard (hidden under helmets and hoods)
  const covered = (recipe.outfit || []).some((o) => o.piece === 'helmet' || o.piece === 'hood' || o.piece === 'cap');
  const hairLook = covered ? { ...look, hairStyle: 'bald' } : look;
  const hg = buildHair(pos, sk, { ...hairLook, seed: recipe.seed });
  if (hg && hg.cards && !covered) addSkinned(hg.cards, hairMaterial(look.hair || '#3b2a1e'));
  if (hg && hg.fur) addSkinned(hg.fur, furMaterial(look.hair || '#3b2a1e', look), false);
  for (const m of outfit.meshes) addSkinned(m.geometry, m.material);
  // brows and lashes: fitted MakeHuman proxies; lashes also follow the blink
  const female = recipe.sex < 0.5;
  const browName = look.brows || (female ? BROWS_F : BROWS_M)[(recipe.seed || 0) % 6];
  const lashName = look.lashes || (female ? 'eyelashes02' : 'eyelashes01');
  const blinkNames = ['expr-eye-left-closure', 'expr-eye-right-closure'];
  const posBlink = addTargets(pos, blinkNames);
  const hairCol = new THREE.Color(look.hair || '#3b2a1e');
  const browCol = '#' + hairCol.clone().multiplyScalar(look.hairStyle === 'bald' ? 1 : 0.9).getHexString();
  const bg = proxyGeometry(pos, browName);
  if (bg) { const bm = addSkinned(bg, browMaterial(browName, browCol, 0), false); bm.renderOrder = 2; }
  const lg = proxyGeometry(pos, lashName), lgB = proxyGeometry(posBlink, lashName);
  let lashMesh = null;
  if (lg) {
    const d = lgB.attributes.position.array.slice(); const p0 = lg.attributes.position.array; for (let i = 0; i < d.length; i++) d[i] -= p0[i];
    lg.morphAttributes.position = [new THREE.BufferAttribute(d, 3)];
    lashMesh = addSkinned(lg, browMaterial(lashName, '#0e0a08', 1), false); lashMesh.renderOrder = 2; lashMesh.morphTargetInfluences = [0]; lashMesh.updateMorphTargets();
  }
  // blinking: a morph on the body for both eyelids
  const blink = sparseDelta('expr-eye-left-closure');
  const blinkR = sparseDelta('expr-eye-right-closure');
  for (let i = 0; i < blink.length; i++) blink[i] += blinkR[i];
  geo.morphAttributes.position = [new THREE.BufferAttribute(blink, 3)];
  mesh.morphTargetInfluences = [0];
  mesh.updateMorphTargets();
  const ch = { root, mesh, sk, pos, recipe, eyes: eyeMeshes, lash: lashMesh, clips: null, mixer: null, height: Math.max(...[sk.heads.Head.y]) + 0.12 };
  if (opts.animate !== false) {
    ch.clips = clipsFor(sk);
    ch.clips.idleOld = ch.clips.idle;
    ch.clips.idle = idleClip;
    ch.mixer = new THREE.AnimationMixer(root);
  }
  return ch;
}

// per-frame face life: blinking
export function updateFace(ch, t) {
  const ph = (t + (ch.recipe.seed || 0) * 1.7) % 4.2;
  const b = ph < 0.14 ? Math.sin((ph / 0.14) * Math.PI) : 0;
  ch.mesh.morphTargetInfluences[0] = b;
  if (ch.lash) ch.lash.morphTargetInfluences[0] = b;
}
