import { JOURNAL, TIPS, BACKGROUNDS } from './content.js';
import { WALL_PTS, STREETS, PLAZAS, LANDMARKS, ROADS, RIVER, BRIDGE, FORTRESS, GATES } from '../world/layout.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fimWord = (n) => { const a = n % 100, b = n % 10; return a > 10 && a < 15 ? 'фимов' : b === 1 ? 'фим' : b > 1 && b < 5 ? 'фима' : 'фимов'; };

export function createUI() {
  const root = $('#ui');
  root.innerHTML = `
  <div id="compass" class="hidden"></div><div id="placeName" class="txt-shadow hidden"></div>
  <div id="aim" class="hidden"></div>
  <div id="prompt" class="txt-shadow hidden"></div>
  <div id="notes"></div>
  <div id="subtitle" class="txt-shadow"></div>
  <div id="discover" class="txt-shadow"><small></small><strong></strong><i></i></div>
  <div id="purse" class="txt-shadow hidden"></div>
  <div id="bounds" class="txt-shadow hidden">Дальше идти нельзя.</div>
  <div id="pauseHint" class="txt-shadow hidden">J — дневник · M — карта · V — вид от третьего лица · K — внешность · Esc — курсор</div>
  <section id="dialog" class="hidden" role="dialog" aria-live="polite"><div><div class="speaker"></div><div class="role"></div><div class="line"></div></div><ul></ul><button class="dclose" aria-label="Закончить разговор">Уйти ✕</button></section>
  <section id="journal" class="panel hidden" aria-label="Дневник"><header><h2>Дневник</h2><span></span><button class="close">Закрыть · J</button></header><div class="body"></div></section>
  <section id="map" class="panel hidden" aria-label="Карта"><header><h2>Ранвик</h2><span><button class="close" data-tab="city">Город</button> <button class="close" data-tab="region">Окрестности</button></span><button class="close" data-x>Закрыть · M</button></header><div class="body"></div></section>
  <div id="stick" class="hidden"><i></i></div>
  <div id="fade"></div>
  <section id="screen"></section>`;

  const ui = {
    mode: 'menu', // menu | play | dialog | journal | map | loading
    canLock: () => ui.mode === 'play' || ui.mode === 'cutscene',
    show(id, on = true) { $('#' + id).classList.toggle('hidden', !on); },
    hud(on) { for (const id of ['compass', 'aim', 'purse', 'placeName', 'pauseHint']) ui.show(id, on); },

    // ---------- screens ----------
    title(hasSave, onStart) {
      const s = $('#screen'); s.classList.remove('hidden');
      s.innerHTML = `<div class="box"><small>Южный Вальтрон · 486 год</small><h1>Ранвик</h1><div class="sub">Серафим · Две власти</div><div class="rule"></div>
        <p>Одиннадцать лет вы не были дома. Королевство живёт под двумя властями, на троне — молодая королева, о которой вы никогда не слышали. Первым городом на пути из Тальвера станет Ранвик.</p>
        <div class="row">${hasSave ? '<button data-a="continue">Продолжить</button>' : ''}<button data-a="new">Новая игра</button></div>
        <div class="row" style="margin-top:16px"><label style="font:500 16px var(--serif);color:var(--ink-dim)">Графика&nbsp; <select id="q"><option value="high">Высокая</option><option value="medium">Средняя</option><option value="low">Низкая</option></select></label></div>
        <div class="keys">WASD — идти · Shift — бег · Пробел — прыжок · Мышь — обзор · E — действие · J — дневник · M — карта<br>На телефоне: левая половина экрана — движение, правая — обзор.</div><div class="keys" style="font-size:13px;opacity:.7">Текстуры, небо и модели: Poly Haven, ambientCG, Quaternius (CC0). Мир и лор: «Серафим».</div></div>`;
      try { const q = localStorage.getItem('ranvik.q'); if (q) $('#q').value = q; } catch (e) { /* storage unavailable */ }
      s.querySelectorAll('button').forEach((b) => b.onclick = () => { const q = $('#q').value; try { localStorage.setItem('ranvik.q', q); } catch (e) { /* ignore */ } onStart(b.dataset.a, q); });
      s.querySelector('button')?.focus();
    },
    loading(title = 'Загрузка', sub = '') {
      ui.mode = 'loading';
      const s = $('#screen'); s.classList.remove('hidden');
      const tip = TIPS[Math.floor(Math.random() * TIPS.length)];
      s.innerHTML = `<div class="box"><small>${esc(sub)}</small><h1 style="font-size:clamp(38px,7vw,64px)">${esc(title)}</h1><div class="bar"><i></i></div><p class="tip">${esc(tip)}</p></div>`;
    },
    progress(p) { const i = $('#screen .bar i'); if (i) i.style.width = Math.round(p * 100) + '%'; },
    chooseBackground(onPick) {
      const s = $('#screen'); s.classList.remove('hidden');
      s.innerHTML = `<div class="box"><small>Семь лет после гибели родителей</small><h1 style="font-size:clamp(34px,6vw,56px)">Чем вы жили?</h1><div class="rule"></div>
        <p>Родители-торговцы погибли на дороге в Тальвере, когда вам было девятнадцать. С тех пор вы зарабатывали сами. Это прошлое определит, с чем вы вернулись домой.</p>
        <div class="bgs">${BACKGROUNDS.map((b) => `<button data-id="${b.id}">${b.title}<span>${b.text}<br>${b.fim} ${fimWord(b.fim)}</span></button>`).join('')}</div></div>`;
      s.querySelectorAll('button').forEach((b) => b.onclick = () => onPick(b.dataset.id));
      s.querySelector('button').focus();
    },
    hideScreen() { $('#screen').classList.add('hidden'); },
    fade(on) { $('#fade').classList.toggle('on', on); return new Promise((r) => setTimeout(r, 380)); },

    // ---------- HUD ----------
    compass(yaw, marks) {
      const c = $('#compass'); const W = c.clientWidth || 500; const fov = Math.PI * 0.9; // visible arc
      let html = '';
      const card = [['С', 0], ['СВ', Math.PI / 4], ['В', Math.PI / 2], ['ЮВ', 3 * Math.PI / 4], ['Ю', Math.PI], ['ЮЗ', -3 * Math.PI / 4], ['З', -Math.PI / 2], ['СЗ', -Math.PI / 4]];
      const heading = -yaw; // 0 = north (-z)
      const pos = (b) => { let d = b - heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d) < fov / 2 ? W / 2 + (d / (fov / 2)) * (W / 2) : null; };
      for (const [t, b] of card) { const x = pos(b); if (x != null) html += t.length === 1 ? `<span class="tick" style="left:${x}px">${t}</span>` : `<span class="tick" style="left:${x}px;font-size:13px;top:7px;opacity:.7">${t}</span>`; }
      for (let k = 0; k < 24; k++) { const x = pos((k / 24) * Math.PI * 2); if (x != null && k % 3) html += `<span class="tick minor" style="left:${x}px"></span>`; }
      for (const m of marks) { const x = pos(m.bearing); if (x != null) html += `<span class="mark ${m.cls || ''}" title="${esc(m.label)}" style="left:${x}px;opacity:${m.alpha ?? 1}"></span>`; }
      c.innerHTML = html;
    },
    place(name) { $('#placeName').textContent = name || ''; },
    prompt(p) {
      const e = $('#prompt');
      if (!p) { e.classList.add('hidden'); return; }
      e.classList.remove('hidden');
      e.innerHTML = `<div class="who">${esc(p.who)}</div><div class="act"><span class="key">${ui.touch ? '⟡' : 'E'}</span>${esc(p.act)}</div>`;
      e.classList.toggle('tap', !!ui.touch);
    },
    note(t) { const d = el('div', 'txt-shadow', esc(t)); $('#notes').appendChild(d); setTimeout(() => d.remove(), 4300); },
    subtitle(who, t, ms = 3800) {
      const e = $('#subtitle'); e.innerHTML = `<b>${esc(who)}</b>${esc(t)}`; clearTimeout(ui._st); ui._st = setTimeout(() => (e.innerHTML = ''), ms);
    },
    discover(name, kind = 'Обнаружено') {
      const d = $('#discover'); d.querySelector('small').textContent = kind; d.querySelector('strong').textContent = name;
      d.classList.remove('show'); void d.offsetWidth; d.classList.add('show');
    },
    purse(n) { $('#purse').textContent = `${n} ${fimWord(n)}`; },
    bounds() { const b = $('#bounds'); b.classList.remove('hidden'); clearTimeout(ui._bt); ui._bt = setTimeout(() => b.classList.add('hidden'), 1800); },
    stick(x, y, dx, dy, on) { const s = $('#stick'); s.classList.toggle('hidden', !on); if (on) { s.style.left = x + 'px'; s.style.top = y + 'px'; s.querySelector('i').style.transform = `translate(${dx * 33}px,${dy * 33}px)`; } },

    // ---------- dialogue ----------
    dialog(speaker, role, line, choices, onPick) {
      ui.mode = 'dialog';
      const d = $('#dialog'); d.classList.remove('hidden');
      d.querySelector('.speaker').textContent = speaker; d.querySelector('.role').textContent = role || '';
      d.querySelector('.line').textContent = line;
      const ul = d.querySelector('ul'); ul.innerHTML = '';
      choices.forEach((c, i) => {
        const li = el('li', c.off ? 'off' : '', `<span class="n">${i + 1}</span>${esc(c.label)}`);
        li.onclick = () => onPick(i); li.onmouseenter = () => ui._sel(i); ul.appendChild(li);
      });
      d.querySelector('.dclose').onclick = () => onPick(-1);
      d.scrollTop = 0;
      ui._choices = choices; ui._pick = onPick; ui._sel(choices.findIndex((c) => !c.off));
    },
    _sel(i) { ui._si = i; document.querySelectorAll('#dialog li').forEach((li, k) => li.classList.toggle('sel', k === i)); },
    dialogKey(code) {
      if (ui.mode !== 'dialog') return false;
      const n = ui._choices.length;
      if (/^Digit[1-9]$/.test(code)) { const i = +code.slice(5) - 1; if (i < n && !ui._choices[i].off) ui._pick(i); return true; }
      if (code === 'ArrowDown' || code === 'KeyS') { let i = ui._si; do { i = (i + 1) % n; } while (ui._choices[i].off); ui._sel(i); return true; }
      if (code === 'ArrowUp' || code === 'KeyW') { let i = ui._si; do { i = (i - 1 + n) % n; } while (ui._choices[i].off); ui._sel(i); return true; }
      if (code === 'Enter' || code === 'KeyE' || code === 'Space') { if (ui._si >= 0) ui._pick(ui._si); return true; }
      if (code === 'Escape' || code === 'Tab') { ui._pick(-1); return true; }
      return true;
    },
    closeDialog() { $('#dialog').classList.add('hidden'); ui.mode = 'play'; },

    // ---------- journal ----------
    journal(on, keys, fims) {
      ui.show('journal', on); ui.mode = on ? 'journal' : 'play';
      if (!on) return;
      $('#journal header span').textContent = `${fims} ${fimWord(fims)}`;
      $('#journal .body').innerHTML = keys.length ? keys.slice().reverse().map((k) => `<div class="entry"><h3>${esc(JOURNAL[k][0])}</h3><p>${esc(JOURNAL[k][1])}</p></div>`).join('') : '<p>Пока пусто. Записи появляются, когда узнаёшь что-то важное.</p>';
      $('#journal .close').onclick = () => ui.onCloseJournal?.();
    },

    // ---------- map ----------
    map(on, player, tab = 'city') {
      ui.show('map', on); ui.mode = on ? 'map' : 'play';
      if (!on) return;
      $('#map').querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => ui.map(true, player, b.dataset.tab));
      $('#map [data-x]').onclick = () => ui.onCloseMap?.();
      $('#map h2').textContent = tab === 'city' ? 'Ранвик' : 'Окрестности Ранвика';
      $('#map .body').innerHTML = tab === 'city' ? cityMap(player) : regionMap(player);
    },
  };
  return ui;
}

const P = (pts) => pts.map(([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`).join(' ');
function arrow(p, s = 1) {
  const a = -p.yaw * 180 / Math.PI;
  return `<g transform="translate(${p.x.toFixed(1)},${p.z.toFixed(1)}) rotate(${a}) scale(${s})"><path d="M0,-6 L4,5 L0,2.5 L-4,5 Z" fill="#9a1218" stroke="#2b2116" stroke-width=".8"/></g>`;
}
function cityMap(p) {
  const ink = '#4a3420';
  let s = `<svg viewBox="-170 -140 340 280" xmlns="http://www.w3.org/2000/svg" font-family="Cormorant SC, Georgia, serif">`;
  s += `<polygon points="${P(WALL_PTS)}" fill="rgba(120,90,50,.08)" stroke="${ink}" stroke-width="3.2"/>`;
  for (const st of STREETS) s += `<polyline points="${P(st.pts)}" fill="none" stroke="rgba(90,65,35,.35)" stroke-width="${st.w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  for (const pl of PLAZAS) s += `<polygon points="${P(pl.pts)}" fill="rgba(90,65,35,.18)"/>`;
  for (const L of LANDMARKS) {
    s += `<g transform="translate(${L.x},${L.z}) rotate(${-L.rot * 180 / Math.PI})"><rect x="${-L.w / 2}" y="${-L.d / 2}" width="${L.w}" height="${L.d}" fill="rgba(74,52,32,.55)" stroke="${ink}" stroke-width=".6"/></g>`;
    s += `<text x="${L.x}" y="${L.z + L.d / 2 + 7}" font-size="6.5" text-anchor="middle" fill="${ink}">${esc(L.label)}</text>`;
  }
  s += `<circle cx="0" cy="6" r="4.4" fill="none" stroke="${ink}"/><text x="0" y="-1" font-size="6" text-anchor="middle" fill="${ink}">Рынок</text>`;
  for (const g of GATES) s += `<text x="${g.x * 1.08}" y="${g.z * 1.1 + 2}" font-size="7" text-anchor="middle" fill="${ink}">${esc(g.name)}</text>`;
  if (Math.abs(p.x) < 170 && Math.abs(p.z) < 140) s += arrow(p, 1.3);
  return s + '</svg>';
}
function regionMap(p) {
  const ink = '#4a3420';
  let s = `<svg viewBox="-620 -520 1300 900" xmlns="http://www.w3.org/2000/svg" font-family="Cormorant SC, Georgia, serif">`;
  s += `<polyline points="${P(RIVER.pts)}" fill="none" stroke="rgba(60,90,110,.6)" stroke-width="${RIVER.w}"/>`;
  s += `<text x="${RIVER.pts[2][0] - 40}" y="${RIVER.pts[2][1]}" font-size="22" fill="#2f4a5a" font-style="italic">Хейм</text>`;
  for (const r of ROADS) s += `<polyline points="${P(r.pts)}" fill="none" stroke="rgba(90,65,35,.55)" stroke-width="5" stroke-dasharray="${r.w < 5 ? '10 8' : 'none'}"/>`;
  s += `<polygon points="${P(WALL_PTS)}" fill="rgba(74,52,32,.45)" stroke="${ink}" stroke-width="5"/><text x="0" y="8" font-size="30" text-anchor="middle" fill="#f1e7d2">Ранвик</text>`;
  s += `<rect x="${FORTRESS.x - 32}" y="${FORTRESS.z - 32}" width="64" height="64" fill="rgba(20,15,10,.6)" stroke="${ink}" stroke-width="3"/><text x="${FORTRESS.x}" y="${FORTRESS.z + 58}" font-size="22" text-anchor="middle" fill="${ink}">Восточная крепость</text>`;
  s += `<rect x="${BRIDGE.x - 6}" y="${BRIDGE.z - 14}" width="12" height="28" fill="${ink}"/><text x="${BRIDGE.x + 22}" y="${BRIDGE.z + 30}" font-size="18" fill="${ink}">Пятый мост</text>`;
  s += `<text x="264" y="-470" font-size="22" text-anchor="middle" fill="${ink}">Фалькен</text><circle cx="264" cy="-452" r="10" fill="${ink}"/>`;
  s += `<text x="-24" y="-480" font-size="20" fill="${ink}">↑ Ханд, Бранвуд, Аудис</text><text x="-130" y="350" font-size="20" fill="${ink}">↓ Мелвин</text><text x="-600" y="330" font-size="20" fill="${ink}">← Кальдор, Карвен, Кальд</text>`;
  s += `<text x="420" y="160" font-size="22" fill="${ink}" font-style="italic">Восточные горы</text>`;
  s += arrow(p, 4);
  return s + '</svg>';
}
