// Keyboard, mouse (pointer lock) and touch input.
export const input = {
  keys: new Set(), lookX: 0, lookY: 0, moveX: 0, moveZ: 0, locked: false, touch: false,
  pressed: new Set(),
  consume(k) { const h = this.pressed.has(k); this.pressed.delete(k); return h; },
};

export function initInput(canvas, ui) {
  addEventListener('keydown', (e) => {
    const k = e.code;
    if (!input.keys.has(k)) input.pressed.add(k);
    input.keys.add(k);
    if (['Tab', 'Space'].includes(k)) e.preventDefault();
  });
  addEventListener('keyup', (e) => input.keys.delete(e.code));
  addEventListener('blur', () => input.keys.clear());
  canvas.addEventListener('click', () => { if (!input.touch && ui.canLock()) { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { /* unavailable */ } } });
  document.addEventListener('pointerlockchange', () => { input.locked = document.pointerLockElement === canvas; ui.onLockChange?.(input.locked); });
  addEventListener('mousemove', (e) => { if (input.locked) { input.lookX += e.movementX; input.lookY += e.movementY; } });

  // touch: left half = joystick, right half = look; tap prompt to interact
  const st = { stick: null, look: null, sx: 0, sy: 0, lx: 0, ly: 0 };
  canvas.addEventListener('touchstart', (e) => {
    input.touch = true;
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.45 && !st.stick) { st.stick = t.identifier; st.sx = t.clientX; st.sy = t.clientY; ui.stick?.(st.sx, st.sy, 0, 0, true); }
      else if (!st.look) { st.look = t.identifier; st.lx = t.clientX; st.ly = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === st.stick) {
        let dx = (t.clientX - st.sx) / 55, dy = (t.clientY - st.sy) / 55; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
        input.moveX = dx; input.moveZ = -dy; ui.stick?.(st.sx, st.sy, dx, dy, true);
      } else if (t.identifier === st.look) {
        input.lookX += (t.clientX - st.lx) * 2.2; input.lookY += (t.clientY - st.ly) * 2.2; st.lx = t.clientX; st.ly = t.clientY;
      }
    }
    e.preventDefault();
  }, { passive: false });
  const end = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === st.stick) { st.stick = null; input.moveX = input.moveZ = 0; ui.stick?.(0, 0, 0, 0, false); }
      if (t.identifier === st.look) st.look = null;
    }
  };
  canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
}
