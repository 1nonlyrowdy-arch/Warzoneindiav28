// Touch (joystick + look pad + fire drag) and keyboard/mouse input.
export function createControls(hud, { sens = 1, onAction }) {
  const c = { move: { x: 0, y: 0 }, sprint: false, fire: false, look: { dx: 0, dy: 0 }, sens, enabled: true, keys: new Set() };

  // ---- joystick ----
  const joy = hud.joy; const knob = hud.knob;
  let jid = null; let jcx = 0; let jcy = 0; const R = 56;
  joy.addEventListener('pointerdown', (e) => {
    if (!c.enabled) return;
    jid = e.pointerId; joy.setPointerCapture(jid);
    const r = joy.getBoundingClientRect(); jcx = r.left + r.width / 2; jcy = r.top + r.height / 2;
    moveJoy(e); e.preventDefault();
  });
  const moveJoy = (e) => {
    let dx = e.clientX - jcx; let dy = e.clientY - jcy;
    const d = Math.hypot(dx, dy); const k = d > R ? R / d : 1; dx *= k; dy *= k;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.min(1, d / R);
    const dead = 0.12;
    if (m < dead) { c.move.x = 0; c.move.y = 0; c.sprint = false; return; }
    const nx = dx / (d || 1); const ny = dy / (d || 1);
    c.move.x = nx * m; c.move.y = -ny * m; c.sprint = m > 0.92;
  };
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) moveJoy(e); });
  const endJoy = (e) => { if (e.pointerId !== jid) return; jid = null; knob.style.transform = ''; c.move.x = 0; c.move.y = 0; c.sprint = false; };
  joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);

  // ---- look pad (anywhere not covered by a button) ----
  const pad = hud.lookPad; const looks = new Map();
  pad.addEventListener('pointerdown', (e) => {
    if (!c.enabled) return;
    pad.setPointerCapture(e.pointerId);
    looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'mouse' && e.button === 0) { c.fire = true; onAction('fire', true); }
    e.preventDefault();
  });
  pad.addEventListener('pointermove', (e) => {
    const p = looks.get(e.pointerId); if (!p) return;
    c.look.dx += e.clientX - p.x; c.look.dy += e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  });
  const endLook = (e) => { looks.delete(e.pointerId); if (e.pointerType === 'mouse' && c.fire) { c.fire = false; onAction('fire', false); } };
  pad.addEventListener('pointerup', endLook); pad.addEventListener('pointercancel', endLook);

  // ---- drag-to-look while holding FIRE (aim and shoot with one thumb) ----
  const fb = hud.fireBtn; let fid = null; let fx = 0; let fy = 0;
  fb.addEventListener('pointerdown', (e) => { fid = e.pointerId; fx = e.clientX; fy = e.clientY; });
  fb.addEventListener('pointermove', (e) => { if (e.pointerId !== fid) return; c.look.dx += e.clientX - fx; c.look.dy += e.clientY - fy; fx = e.clientX; fy = e.clientY; });
  const endF = (e) => { if (e.pointerId === fid) fid = null; };
  fb.addEventListener('pointerup', endF); fb.addEventListener('pointercancel', endF);

  // ---- keyboard ----
  const KEYS = { Space: 'jump', KeyR: 'reload', KeyQ: 'gloo', KeyE: 'skill', KeyG: 'nade', KeyH: 'heal', KeyB: 'bag', KeyC: 'crouch', KeyZ: 'prone', KeyT: 'emote', KeyF: 'interact', Digit1: ['switch', 0], Digit2: ['switch', 1], Digit3: ['switch', 2], Escape: 'menu', Tab: 'bag', KeyM: 'map' };
  const onKey = (e) => {
    if (!c.enabled) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft'].includes(e.code)) { if (e.type === 'keydown') c.keys.add(e.code); else c.keys.delete(e.code); e.preventDefault(); return; }
    if (e.type !== 'keydown' || e.repeat) return;
    const k = KEYS[e.code]; if (!k) return;
    e.preventDefault();
    if (Array.isArray(k)) onAction(k[0], k[1]); else onAction(k);
  };
  window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey);
  const onCtx = (e) => e.preventDefault();
  window.addEventListener('contextmenu', onCtx);

  c.update = () => {
    if (c.keys.size) {
      const x = (c.keys.has('KeyD') ? 1 : 0) - (c.keys.has('KeyA') ? 1 : 0); const y = (c.keys.has('KeyW') ? 1 : 0) - (c.keys.has('KeyS') ? 1 : 0);
      const l = Math.hypot(x, y) || 1; if (jid == null) { c.move.x = x / l; c.move.y = y / l; c.sprint = c.keys.has('ShiftLeft'); }
    } else if (jid == null) { c.move.x = 0; c.move.y = 0; c.sprint = false; }
  };
  c.takeLook = () => { const l = { dx: c.look.dx, dy: c.look.dy }; c.look.dx = 0; c.look.dy = 0; return l; };
  c.reset = () => { c.move.x = 0; c.move.y = 0; c.sprint = false; c.look.dx = 0; c.look.dy = 0; c.keys.clear(); };
  c.destroy = () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('contextmenu', onCtx); };
  return c;
}
