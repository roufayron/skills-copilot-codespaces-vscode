// Character creation, Skyrim racemenu style: tabs of sliders on the left, a live model on the right.
import * as THREE from 'three';
import { createCharacter, EYE_COLORS } from '../char/character.js';
import { HD } from '../char/human.js';
import { randomFace, elfFace } from '../char/presets.js';
import { FIGURE_SLIDERS, FIGURE_PRESETS, PRESET_LABELS } from '../char/sculpt.js';
import { makeRng } from '../core/noise.js';

const SKIN = ['#f3d7c0', '#ecc8ab', '#e2b897', '#d7a988', '#c9967a', '#b9835f', '#a06e4e', '#82563a'];
const HAIR = ['#120e0b', '#2a1c12', '#3e2a1a', '#5a3c22', '#7a5530', '#9a7448', '#c2a070', '#e0cc9a', '#a8582a', '#7a2e18', '#8a8680', '#d8d4cc'];
const EYES = Object.values(EYE_COLORS);
const PAINT = ['#1a1416', '#203a6a', '#6a1a1a', '#e8e0d0', '#2a4a2a'];
const M = (type, color, extra = {}) => ({ type, color, ...extra });
const STILLC = new URLSearchParams(location.search).has('still');

export const KITS = {
  traveler: { name: 'Странник', make: (f) => [
    { piece: 'shirt', mat: M('linen', '#b8a888'), sleeve: 1 }, { piece: 'trousers', mat: M('wool', '#4a3e30') },
    { piece: 'boots', mat: M('leather', '#3a2618'), top: 0.55 }, { piece: 'belt', mat: M('leather', '#2a1a10') },
    { piece: 'skirt', mat: M('wool', '#5a4632', { trim: '#7a6448' }), len: f ? 0.5 : 0.36, top: 0.05, flare: 0.1 },
    { piece: 'cloak', mat: M('wool', '#4a3a2c', { trim: '#5a4836' }), len: 1.05 }] },
  sellsword: { name: 'Наёмник', make: () => [
    { piece: 'shirt', mat: M('padded', '#5a4c3a'), sleeve: 1 }, { piece: 'trousers', mat: M('leather', '#2e2218') },
    { piece: 'cuirass', mat: M('leather', '#4a3222', { wear: 0.5 }), offset: 0.014 }, { piece: 'pauldrons', mat: M('leather', '#3a2618') },
    { piece: 'vambraces', mat: M('leather', '#2a1c12') }, { piece: 'gloves', mat: M('leather', '#22160e') },
    { piece: 'boots', mat: M('leather', '#2a1c12'), top: 0.6 }, { piece: 'belt', mat: M('leather', '#1a120c') }] },
  hunter: { name: 'Охотник', make: () => [
    { piece: 'shirt', mat: M('leather', '#6a4e34'), sleeve: 0.5 }, { piece: 'trousers', mat: M('leather', '#3e2e20') },
    { piece: 'vambraces', mat: M('leather', '#2a1e14') }, { piece: 'boots', mat: M('fur', '#6a5a48'), top: 0.5 },
    { piece: 'belt', mat: M('leather', '#22160e') }, { piece: 'cloak', mat: M('fur', '#5a4a3a'), len: 0.75, arc: 0.4 }] },
  burgher: { name: 'Горожанин', make: (f) => f ? [
    { piece: 'shirt', mat: M('wool', '#3d4a6a', { trim: '#b8a070' }), sleeve: 1 }, { piece: 'skirt', mat: M('wool', '#2e3850', { trim: '#b8a070' }), len: 0.98, top: 0.08, flare: 0.1 },
    { piece: 'belt', mat: M('leather', '#4a3020'), y: 0.1, buckle: false }, { piece: 'boots', mat: M('leather', '#3a2618'), top: 0.2 }] : [
    { piece: 'shirt', mat: M('wool', '#5a3a28', { trim: '#d0b070' }), sleeve: 1 }, { piece: 'trousers', mat: M('wool', '#3a3a30') },
    { piece: 'skirt', mat: M('wool', '#5a3a28', { trim: '#d0b070' }), len: 0.38, top: 0.05, flare: 0.1 },
    { piece: 'belt', mat: M('leather', '#2a1a10') }, { piece: 'boots', mat: M('leather', '#3a2618'), top: 0.5 }] },
  noble: { name: 'Знатный', make: (f) => [
    { piece: 'shirt', mat: M('velvet', '#4a1a3a', { trim: '#c9a24a' }), sleeve: 1 },
    ...(f ? [{ piece: 'skirt', mat: M('velvet', '#3a1430', { trim: '#c9a24a' }), len: 1.0, top: 0.08, flare: 0.12 }]
      : [{ piece: 'trousers', mat: M('wool', '#1e1a22') }, { piece: 'skirt', mat: M('velvet', '#4a1a3a', { trim: '#c9a24a' }), len: 0.42, top: 0.05, flare: 0.1 }]),
    { piece: 'boots', mat: M('leather', '#1a120c'), top: f ? 0.2 : 0.75 }, { piece: 'belt', mat: M('leather', '#1a120c') },
    { piece: 'gloves', mat: M('leather', '#1a120c') }, { piece: 'cloak', mat: M('wool', '#2a2230', { trim: '#c9a24a' }), len: 1.1 }] },
};

const FACE = [
  ['Голова', [['head-scale-horiz|decr|incr', 'Ширина головы'], ['head-scale-vert|decr|incr', 'Высота головы'], ['head-fat|decr|incr', 'Полнота лица'], ['forehead-scale-vert|decr|incr', 'Высота лба'], ['neck-scale-horiz|decr|incr', 'Шея']]],
  ['Брови и глаза', [['eyebrows-trans|down|up', 'Высота бровей'], ['eyebrows-angle|down|up', 'Наклон бровей'], ['l-eye-scale|decr|incr', 'Размер глаз'], ['l-eye-trans|in|out', 'Посадка глаз'], ['l-eye-trans|down|up', 'Высота глаз'], ['l-eye-height2|decr|incr', 'Разрез глаз'], ['l-eye-bag|decr|incr', 'Мешки под глазами']]],
  ['Нос', [['nose-scale-vert|decr|incr', 'Длина носа'], ['nose-scale-horiz|decr|incr', 'Ширина носа'], ['nose-hump|decr|incr', 'Горбинка'], ['nose-trans|backward|forward', 'Выступ носа'], ['nose-point|down|up', 'Кончик носа'], ['nose-nostrils-width|decr|incr', 'Ноздри']]],
  ['Рот и скулы', [['mouth-scale-horiz|decr|incr', 'Ширина рта'], ['mouth-upperlip-volume|decr|incr', 'Верхняя губа'], ['mouth-lowerlip-volume|decr|incr', 'Нижняя губа'], ['mouth-angles|down|up', 'Уголки рта'], ['l-cheek-bones|decr|incr', 'Скулы'], ['l-cheek-volume|decr|incr', 'Щёки']]],
  ['Подбородок и уши', [['chin-prominent|decr|incr', 'Выступ подбородка'], ['chin-width|decr|incr', 'Ширина подбородка'], ['chin-height|decr|incr', 'Высота подбородка'], ['chin-bones|decr|incr', 'Челюсть'], ['chin-cleft|decr|incr', 'Ямочка'], ['l-ear-scale|decr|incr', 'Размер ушей'], ['l-ear-rot|backward|forward', 'Оттопыренность']]],
];

export function heroDefault(seed = 7) {
  const rng = makeRng(seed);
  return {
    seed, kind: 'human', kit: 'traveler', sex: 1, age: 26, muscle: 0.6, weight: 0.45, height: 0.6, breast: 0.5, firmness: 0.55,
    race: { caucasian: 1, african: 0, asian: 0 }, mods: randomFace(rng, 0.35),
    look: { skin: '#d7a988', hair: '#3e2a1a', eyes: '#4a6a7a', hairStyle: 'swept', beard: 'short', stubble: 0.5, browThick: 0.6, browArch: 0.5, browAngle: 0.5, flush: 0.4, wrinkles: 0, dirt: 0.1, hairLength: 1, beardLength: 1, recede: 0 },
  };
}

export function heroRecipe(h) {
  const f = h.sex === 0;
  const r = JSON.parse(JSON.stringify(h));
  if (h.kind === 'elf') { r.race = { caucasian: 0.6, asian: 0.4, african: 0 }; elfFace(r.mods); r.look.beard = 'none'; r.look.stubble = 0; }
  r.look.wrinkles = Math.max(h.look.wrinkles || 0, h.kind === 'elf' ? 0 : Math.max(0, (h.age - 40) / 35));
  r.outfit = KITS[h.kit || 'traveler'].make(f);
  return r;
}

export function openCreator({ renderer, envScene, ui, start }) {
  const H = JSON.parse(JSON.stringify(start || heroDefault()));
  // ---------------- 3D studio
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x15110d);
  scene.environment = envScene.environment; scene.environmentIntensity = 0.55;
  const cam = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 0.05, 50);
  const key = new THREE.DirectionalLight(0xffe8cc, 2.4); key.position.set(1.5, 2.6, 2.2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 2.2, bottom: -0.2, near: 0.5, far: 8 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01;
  const rim = new THREE.DirectionalLight(0x9ab4ff, 1.4); rim.position.set(-2, 2.2, -2.5);
  const fill = new THREE.HemisphereLight(0x6a5a4a, 0x1a140f, 0.6);
  scene.add(key, rim, fill);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), new THREE.MeshStandardMaterial({ color: 0x2a221b, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  let ch = null, yaw = 0.35, focus = 'body', camT = new THREE.Vector3(0, 0.9, 0), camD = 4.9, curT = camT.clone(), curD = camD;
  function rebuild() {
    if (ch) { scene.remove(ch.root); ch.root.traverse((o) => { if (o.geometry && o.geometry !== ch.mesh.geometry) o.geometry.dispose(); }); }
    ch = createCharacter(heroRecipe(H), { hiRes: true });
    scene.add(ch.root);
    ch.mixer.clipAction(ch.clips.idle).play();
    setFocus(focus);
  }
  function setFocus(f) {
    focus = f;
    const hy = ch ? ch.sk.heads.Head.y : 1.55;
    if (f === 'face') { camT.set(0, hy + 0.08, 0.02); camD = 0.85; } else if (f === 'hair') { camT.set(0, hy + 0.06, 0); camD = 1.2; } else { camT.set(0, hy * 0.55, 0); camD = 4.9; }
  }
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(rebuild, 140); };

  // ---------------- UI
  const root = document.createElement('div'); root.id = 'creator';
  const tabs = [
    ['Раса', 'body', () => [
      choice('Народ', [['human', 'Человек Серафима'], ['elf', 'Эльф Талвера']], () => H.kind, (v) => { H.kind = v; if (v === 'elf') { H.look.hairStyle = 'long'; H.height = Math.max(H.height, 0.7); } }),
      choice('Пол', [[1, 'Мужчина'], [0, 'Женщина']], () => H.sex, (v) => { H.sex = v; if (v === 0) { H.look.beard = 'none'; H.look.stubble = 0; H.look.hairStyle = 'long'; H.look.browThick = 0.3; } else { H.look.hairStyle = 'swept'; H.look.browThick = 0.6; } }),
      range('Возраст', 25, 80, 1, () => H.age, (v) => { H.age = v; }),
      button('Случайная внешность', () => randomize()),
    ]],
    ['Тело', 'body', () => [
      range('Рост', 0, 1, 0.01, () => H.height, (v) => { H.height = v; }),
      range('Вес', 0, 1, 0.01, () => H.weight, (v) => { H.weight = v; }),
      range('Сложение', 0, 1, 0.01, () => H.muscle, (v) => { H.muscle = v; }),
      ...(H.sex === 0 ? [range('Грудь', 0, 1, 0.01, () => H.breast, (v) => { H.breast = v; })] : []),
    ]],
    ['Фигура', 'body', () => H.sex === 0 ? [
      choice('Тип фигуры', Object.entries(PRESET_LABELS), () => H.figurePreset || 'none', (v) => { H.figurePreset = v; H.figure = {}; }),
      heading('Тонкая настройка'),
      ...FIGURE_SLIDERS.map(([k, label, mn, mx]) => range(label, mn, mx, 0.02, () => (H.figure && H.figure[k] !== undefined ? H.figure[k] : (FIGURE_PRESETS[H.figurePreset || 'none'][k] || 0)), (v) => { H.figure = H.figure || {}; H.figure[k] = v; })),
    ] : [heading('Для мужской фигуры используйте вкладку «Тело»')]],
    ['Лицо', 'face', () => [
      button('Случайное лицо', () => { H.mods = randomFace(makeRng((Math.random() * 1e9) | 0), 0.55); }),
      ...FACE.flatMap(([title, list]) => [heading(title), ...list.filter(([id]) => HD.mods.has(id)).map(([id, label]) => range(label, -1, 1, 0.02, () => H.mods[id] || 0, (v) => { H.mods[id] = v; if (id.startsWith('l-')) H.mods['r-' + id.slice(2)] = v; }))]),
    ]],
    ['Волосы', 'hair', () => [
      choice('Причёска', [['bald', 'Бритая'], ['cropped', 'Ёжик'], ['short', 'Короткая'], ['swept', 'Назад'], ['warrior', 'Гребень'], ['shoulder', 'До плеч'], ['long', 'Длинная'], ['ponytail', 'Хвост']], () => H.look.hairStyle, (v) => { H.look.hairStyle = v; }),
      range('Длина', 0.6, 1.4, 0.02, () => H.look.hairLength ?? 1, (v) => { H.look.hairLength = v; }),
      palette('Цвет волос', HAIR, () => H.look.hair, (v) => { H.look.hair = v; }),
      range('Залысины', 0, 1, 0.02, () => H.look.recede || 0, (v) => { H.look.recede = v; }),
      ...(H.sex === 1 && H.kind !== 'elf' ? [
        choice('Борода', [['none', 'Нет'], ['short', 'Короткая'], ['moustache', 'Усы'], ['chin', 'Эспаньолка'], ['full', 'Окладистая'], ['long', 'Длинная']], () => H.look.beard, (v) => { H.look.beard = v; }),
        range('Длина бороды', 0.6, 1.6, 0.02, () => H.look.beardLength ?? 1, (v) => { H.look.beardLength = v; }),
        range('Щетина', 0, 1, 0.02, () => H.look.stubble || 0, (v) => { H.look.stubble = v; }),
      ] : []),
      choice('Брови', Array.from({ length: 12 }, (_, i) => ['eyebrow' + String(i + 1).padStart(3, '0'), String(i + 1)]), () => H.look.brows || '', (v) => { H.look.brows = v; }),
      choice('Ресницы', [['eyelashes01', 'Редкие'], ['eyelashes02', 'Густые'], ['eyelashes03', 'Длинные']], () => H.look.lashes || '', (v) => { H.look.lashes = v; }),
    ]],
    ['Кожа', 'face', () => [
      palette('Тон кожи', SKIN, () => H.look.skin, (v) => { H.look.skin = v; }),
      palette('Глаза', EYES, () => H.look.eyes, (v) => { H.look.eyes = v; }),
      range('Румянец', 0, 1, 0.02, () => H.look.flush ?? 0.4, (v) => { H.look.flush = v; }),
      range('Морщины', 0, 1, 0.02, () => H.look.wrinkles || 0, (v) => { H.look.wrinkles = v; }),
      range('Грязь', 0, 1, 0.02, () => H.look.dirt || 0, (v) => { H.look.dirt = v; }),
      choice('Раскраска', [[0, 'Нет'], [1, 'Полоса'], [2, 'Когти'], [3, 'Черта'], [4, 'Глазницы']], () => (H.look.paint ? H.look.paint.type : 0), (v) => { H.look.paint = v ? { type: v, color: H.look.paint?.color || PAINT[0], amount: 0.85 } : null; }),
      ...(H.look.paint ? [palette('Цвет раскраски', PAINT, () => H.look.paint.color, (v) => { H.look.paint.color = v; })] : []),
      choice('Шрам', [[0, 'Нет'], [1, 'Бровь'], [2, 'Щека'], [3, 'Губа']], () => H.look.scarType || 0, (v) => { H.look.scarType = v; H.look.scar = [null, { x: 0.03, y: 0.745, angle: 1.4 }, { x: -0.04, y: 0.695, angle: 1.1 }, { x: 0.012, y: 0.667, angle: 1.5 }][v]; }),
    ]],
    ['Снаряжение', 'body', () => [
      choice('Одежда', Object.entries(KITS).map(([k, v]) => [k, v.name]), () => H.kit, (v) => { H.kit = v; }),
    ]],
  ];
  let tab = 0;
  function randomize() {
    const rng = makeRng((Math.random() * 1e9) | 0); const pick = (a) => a[Math.floor(rng() * a.length)];
    H.mods = randomFace(rng, 0.55); H.height = rng(); H.weight = 0.25 + rng() * 0.5; H.muscle = 0.3 + rng() * 0.6;
    H.look.skin = pick(SKIN.slice(0, 6)); H.look.hair = pick(HAIR); H.look.eyes = pick(EYES);
    H.look.hairStyle = H.sex ? pick(['cropped', 'short', 'swept', 'warrior', 'shoulder']) : pick(['long', 'shoulder', 'ponytail']);
    if (H.sex && H.kind !== 'elf') { H.look.beard = pick(['none', 'short', 'full', 'long', 'chin', 'moustache']); H.look.stubble = rng(); }
    H.look.brows = 'eyebrow' + String(1 + Math.floor(rng() * 12)).padStart(3, '0'); H.seed = (rng() * 1e5) | 0;
  }
  function heading(t) { return `<h4>${t}</h4>`; }
  const handlers = [];
  function range(label, min, max, step, get, set) {
    const id = handlers.length; handlers.push({ set: (v) => set(+v), get });
    return `<label class="row"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${get()}" data-h="${id}"></label>`;
  }
  function choice(label, opts, get, set) {
    const id = handlers.length; handlers.push({ set: (v) => set(isNaN(+v) || v === '' ? v : +v), get, redraw: true });
    return `<div class="row"><span>${label}</span><div class="opts">${opts.map(([v, t]) => `<button class="${String(get()) === String(v) ? 'on' : ''}" data-h="${id}" data-v="${v}">${t}</button>`).join('')}</div></div>`;
  }
  function palette(label, cols, get, set) {
    const id = handlers.length; handlers.push({ set, get, redraw: true });
    return `<div class="row"><span>${label}</span><div class="pal">${cols.map((c) => `<button class="${get() === c ? 'on' : ''}" style="background:${c}" data-h="${id}" data-v="${c}" aria-label="${c}"></button>`).join('')}</div></div>`;
  }
  function button(label, fn) { const id = handlers.length; handlers.push({ set: fn, redraw: true, action: true }); return `<button class="act" data-h="${id}">${label}</button>`; }
  function draw() {
    handlers.length = 0;
    const [title, f, build] = tabs[tab];
    const body = build().join('');
    root.innerHTML = `<div class="side"><small>Создание персонажа</small><h2>Кто вернулся в Ранвик?</h2>
      <nav>${tabs.map(([t], i) => `<button class="${i === tab ? 'on' : ''}" data-tab="${i}">${t}</button>`).join('')}</nav>
      <div class="sl">${body}</div>
      <div class="foot"><input id="heroName" maxlength="24" placeholder="Имя героя" value="${(H.name || '').replace(/"/g, '')}"><button class="go">Готово</button></div></div>
      <div class="hint">Перетаскивайте, чтобы повернуть · колесо — приблизить</div>`;
    setFocus(f);
    root.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { tab = +b.dataset.tab; draw(); });
    root.querySelectorAll('input[type=range]').forEach((el) => el.oninput = () => { handlers[+el.dataset.h].set(el.value); later(); });
    root.querySelectorAll('button[data-h]').forEach((el) => el.onclick = () => { const h = handlers[+el.dataset.h]; if (h.action) h.set(); else h.set(el.dataset.v); draw(); later(); });
    root.querySelector('#heroName').oninput = (e) => { H.name = e.target.value; };
  }
  document.getElementById('ui').appendChild(root);
  draw(); rebuild();

  // orbit by dragging
  let drag = null;
  const cv = renderer.domElement;
  const down = (e) => { drag = e.clientX; }, move = (e) => { if (drag != null) { yaw += (e.clientX - drag) * 0.01; drag = e.clientX; } }, up = () => { drag = null; };
  const wheel = (e) => { camD = Math.max(0.6, Math.min(4.5, camD * (1 + Math.sign(e.deltaY) * 0.1))); };
  cv.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); cv.addEventListener('wheel', wheel, { passive: true });
  const clock = new THREE.Clock();
  const api = {
    render() {
      const dt = Math.min(clock.getDelta(), 0.05);
      const k = STILLC ? 1 : Math.min(1, dt * 5);
      curT.lerp(camT, k); curD += (camD - curD) * k;
      // the model stands in the right two thirds of the screen
      const side = innerWidth > 800 ? -0.2 * curD : 0;
      cam.position.set(curT.x + Math.sin(yaw) * curD + Math.cos(yaw) * side, curT.y + 0.04, curT.z + Math.cos(yaw) * curD - Math.sin(yaw) * side);
      cam.lookAt(curT.x + Math.cos(yaw) * side, curT.y, curT.z - Math.sin(yaw) * side);
      cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix();
      if (ch) { ch.mixer.update(dt); }
      renderer.render(scene, cam);
    },
    done: null,
  };
  api.done = new Promise((res) => {
    root.addEventListener('click', (e) => {
      if (!e.target.classList.contains('go')) return;
      cv.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); cv.removeEventListener('wheel', wheel);
      root.remove();
      res(H);
    });
  });
  if (new URLSearchParams(location.search).get('ctab')) { tab = +new URLSearchParams(location.search).get('ctab'); draw(); }
  return api;
}
