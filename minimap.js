// Minimap + full map: terrain, river, safe zone, next zone, airplane route, teammates, crates.
import { heightAt, riverX, WATER_Y, MAP_HALF, TOWNS, currentMapId } from '/shared/map.js';
import { planeAt, PLANE } from '/shared/game.js';

let baseCache = null;
function baseMap(snow) {
  if (baseCache && baseCache.snow === snow && baseCache.map === currentMapId()) return baseCache.c;
  const N = 200; const c = document.createElement('canvas'); c.width = N; c.height = N; const g = c.getContext('2d'); const img = g.createImageData(N, N);
  for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) {
    const x = (i / N - 0.5) * MAP_HALF * 2; const z = (j / N - 0.5) * MAP_HALF * 2;
    const h = heightAt(x, z); let r; let gg; let b;
    if (h < WATER_Y + 0.2) { r = 50; gg = 110; b = 160; } else if (snow) { const k = Math.min(1, h / 60); r = 225 - k * 25; gg = 232 - k * 20; b = 240 - k * 10; } else { const k = Math.min(1, h / 50); r = 70 + k * 90; gg = 105 + k * 40; b = 60 + k * 60; }
    const o = (j * N + i) * 4; img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  baseCache = { snow, c, map: currentMapId() };
  return c;
}

export function drawMinimap(canvas, { me, snow, zone, plan, matchT, mates, crates, big, bridges }) {
  const g = canvas.getContext('2d'); const W = canvas.width;
  const span = big ? MAP_HALF * 2 : 170; // metres across the canvas
  const k = W / span;
  const cx = big ? 0 : me.x; const cz = big ? 0 : me.z;
  const sx = (x) => W / 2 + (x - cx) * k; const sz = (z) => W / 2 + (z - cz) * k;
  g.save(); g.clearRect(0, 0, W, W);
  if (!big) { g.beginPath(); g.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2); g.clip(); }
  g.fillStyle = '#0d1218'; g.fillRect(0, 0, W, W);
  const bm = baseMap(snow);
  g.imageSmoothingEnabled = true;
  g.drawImage(bm, sx(-MAP_HALF), sz(-MAP_HALF), MAP_HALF * 2 * k, MAP_HALF * 2 * k);
  for (const b of bridges ?? []) { g.fillStyle = '#8a7350'; g.fillRect(sx(b.x0), sz(b.z0), (b.x1 - b.x0) * k, (b.z1 - b.z0) * k); }
  // zone
  if (zone) {
    g.lineWidth = 2; g.strokeStyle = '#4aa8ff'; g.beginPath(); g.arc(sx(zone.cx), sz(zone.cz), zone.r * k, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(80,0,140,.28)'; g.beginPath(); g.rect(0, 0, W, W); g.arc(sx(zone.cx), sz(zone.cz), zone.r * k, 0, Math.PI * 2, true); g.fill('evenodd');
    if (zone.next) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(sx(zone.next.cx), sz(zone.next.cz), zone.next.r * k, 0, Math.PI * 2); g.stroke(); }
  }
  // plane route
  if (plan && matchT < PLANE.DURATION + 2) {
    const a = planeAt(plan, 0); const b = planeAt(plan, PLANE.DURATION); const p = planeAt(plan, Math.max(0, matchT));
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.setLineDash([6, 5]); g.lineWidth = 2; g.beginPath(); g.moveTo(sx(a.x), sz(a.z)); g.lineTo(sx(b.x), sz(b.z)); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ffcf6b'; g.beginPath(); g.arc(sx(p.x), sz(p.z), 5, 0, Math.PI * 2); g.fill();
  }
  // place names
  { const cssW = canvas.clientWidth || (big ? 300 : 98); const px = Math.round((big ? 13 : 9) * (W / cssW));
    g.font = `700 ${px}px Rajdhani, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = Math.max(3, px / 4);
    for (const t of TOWNS) {
      const x = sx(t.x); const y = sz(t.z);
      if (x < -40 || x > W + 40 || y < -10 || y > W + 10) continue;
      g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(t.name, x, y); g.fillStyle = '#ffe9b0'; g.fillText(t.name, x, y);
    } }
  for (const c of crates) { g.fillStyle = '#ff9933'; g.fillRect(sx(c.x) - 3, sz(c.z) - 3, 6, 6); }
  for (const m of mates) { g.fillStyle = m.down ? '#ff6a5a' : '#6ae06a'; g.beginPath(); g.arc(sx(m.x), sz(m.z), 4.5, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1; g.stroke(); }
  // me: arrow
  g.translate(sx(me.x), sz(me.z)); g.rotate(-me.yaw + Math.PI);
  g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -8); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
  g.restore();
  void riverX;
}
