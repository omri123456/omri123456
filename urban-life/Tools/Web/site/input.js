// Touch, mouse and keyboard, merged into one frame of input. Button bits match Engine/Program.cs.
export const SPRINT = 1, JUMP = 2, CROUCH = 4, USE = 8, VIEW = 16, SHOULDER = 32;
const $ = id => document.getElementById(id);

export function createInput(canvas, settings) {
  const held = new Set(), stick = { x: 0, y: 0 }, look = { x: 0, y: 0 };
  let zoom = 0, pressed = 0, sprint = false, enabled = false;
  const state = { get sprint() { return sprint; }, set sprint(v) { sprint = v; }, set enabled(v) { enabled = v; if (!v) { held.clear(); release(); if (document.pointerLockElement) document.exitPointerLock(); } }, press: b => { pressed |= b; } };

  // ---- thumbstick: appears where the thumb lands
  const area = $('move'), ring = $('ring'), knob = $('knob'); let stickId = null, ox = 0, oy = 0;
  function release() { stickId = null; stick.x = stick.y = 0; ring.style.translate = knob.style.translate = ''; }
  area.addEventListener('pointerdown', e => {
    if (stickId !== null) return;
    stickId = e.pointerId; area.setPointerCapture(e.pointerId); ring.style.translate = '';
    const r = ring.getBoundingClientRect(); ox = e.clientX; oy = e.clientY;
    ring.style.translate = `${ox - r.left - r.width / 2}px ${oy - r.top - r.height / 2}px`;
  });
  area.addEventListener('pointermove', e => {
    if (e.pointerId !== stickId) return;
    let x = (e.clientX - ox) / 58, y = (e.clientY - oy) / 58; const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; }
    knob.style.translate = `${x * 48}px ${y * 48}px`;
    const dead = Math.hypot(x, y) < .12; stick.x = dead ? 0 : x; stick.y = dead ? 0 : -y;
  });
  for (const t of ['pointerup', 'pointercancel']) area.addEventListener(t, e => { if (e.pointerId === stickId) release(); });

  // ---- look: drag, pinch to zoom, or a captured mouse
  const pad = $('look'), fingers = new Map();
  const turn = (dx, dy, k) => { look.x += dx * k * settings.sens; look.y += dy * k * settings.sens * (settings.invert ? -1 : 1); };
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  pad.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* dragging still works */ } }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { pad.setPointerCapture(e.pointerId); } catch { /* locked */ }
  });
  pad.addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId); if (!f || document.pointerLockElement) return;
    const before = fingers.size === 2 ? spread() : 0, dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size === 2) zoom += (before - spread()) / innerHeight * 9; else turn(dx, dy, 150 / Math.min(innerHeight, innerWidth * 1.2));
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(t, e => fingers.delete(e.pointerId));
  document.addEventListener('mousemove', e => { if (document.pointerLockElement && enabled) turn(e.movementX, e.movementY, .1); });
  addEventListener('wheel', e => { if (enabled) zoom += e.deltaY * .002; }, { passive: true });

  // ---- buttons
  const button = (id, bit) => {
    const b = $(id);
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('down'); if (bit === SPRINT) sprint = !sprint; else pressed |= bit; });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => b.classList.remove('down'));
    b.addEventListener('contextmenu', e => e.preventDefault());
  };
  button('jump', JUMP); button('sprint', SPRINT); button('crouch', CROUCH); button('use', USE); button('view1', VIEW); button('shoulder', SHOULDER);
  document.addEventListener('gesturestart', e => e.preventDefault());

  // ---- keyboard
  const taps = { Space: JUMP, KeyC: CROUCH, KeyE: USE, KeyV: VIEW, KeyQ: SHOULDER };
  addEventListener('keydown', e => {
    if (!enabled) return;
    if (taps[e.code] || /^(Arrow|Key[WASD]$)/.test(e.code)) e.preventDefault();
    if (!e.repeat && taps[e.code]) pressed |= taps[e.code];
    held.add(e.code);
  });
  addEventListener('keyup', e => held.delete(e.code));
  addEventListener('blur', () => { held.clear(); release(); });

  state.read = () => {
    const on = (...k) => k.some(x => held.has(x)) ? 1 : 0;
    const f = { x: stick.x + on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), y: stick.y + on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), lookX: look.x, lookY: look.y, zoom, buttons: pressed | (sprint || on('ShiftLeft', 'ShiftRight') ? SPRINT : 0) };
    look.x = look.y = zoom = pressed = 0;
    return f;
  };
  return state;
}
