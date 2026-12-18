// Floor loot (one InstancedMesh) and loot crates dropped by eliminated players/bots.
import * as THREE from 'three';
import { WEAPONS, ITEMS, ATTACHMENTS } from '/shared/weapons.js';
import { RARITY_COLORS } from '/shared/config.js';
import { describeEntry } from '/shared/game.js';
import { nameSprite } from './avatars.js';

const CAP = 1600;
const KIND_COLOR = { ammo: '#f0c040', attach: '#b07cff', heal: '#5be07a', armor: '#5aa6ff', helmet: '#5aa6ff', backpack: '#c49a5a', grenade: '#9aa86a' };

export function colorOf(it) {
  if (it.kind === 'weapon') return RARITY_COLORS[WEAPONS[it.ref]?.rarity] ?? '#ffffff';
  if (it.kind === 'ammo') return KIND_COLOR.ammo;
  if (it.kind === 'attach') return KIND_COLOR.attach;
  const def = ITEMS[it.ref];
  return KIND_COLOR[def?.kind] ?? '#ffffff';
}

export function itemName(it) { return describeEntry({ kind: it.kind, id: it.ref ?? it.id }); }

export function createLoot(scene) {
  const group = new THREE.Group(); scene.add(group);
  const geo = new THREE.BoxGeometry(0.5, 0.16, 0.22);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.2, emissive: 0x222222 });
  const im = new THREE.InstancedMesh(geo, mat, CAP); im.count = 0; im.frustumCulled = false; group.add(im);
  const items = []; const slotOf = new Map();
  const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const p = new THREE.Vector3(); const s = new THREE.Vector3(1, 1, 1); const c = new THREE.Color(); const up = new THREE.Vector3(0, 1, 0);

  function add(row) {
    const [id, kind, ref, count, x, y, z, mag] = row;
    if (slotOf.has(id) || items.length >= CAP) return;
    const it = { id, kind, ref, count, x, y, z, mag };
    slotOf.set(id, items.length); items.push(it);
    im.setColorAt(items.length - 1, c.set(colorOf(it)));
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.count = items.length;
  }
  function del(id) {
    const i = slotOf.get(id); if (i == null) return;
    const last = items.length - 1;
    if (i !== last) { items[i] = items[last]; slotOf.set(items[i].id, i); im.setColorAt(i, c.set(colorOf(items[i]))); }
    items.pop(); slotOf.delete(id); im.count = items.length;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
  function setCount(id, n) { const i = slotOf.get(id); if (i != null) items[i].count = n; }
  function reset(list) { for (const it of [...items]) del(it.id); list.forEach(add); }

  // ---- crates ----
  const crates = new Map();
  const boxGeo = new THREE.BoxGeometry(0.9, 0.6, 0.6);
  const beamGeo = new THREE.CylinderGeometry(0.12, 0.12, 30, 6, 1, true); beamGeo.translate(0, 15, 0);
  function addCrate(row) {
    const [id, x, y, z, name, n] = row;
    if (crates.has(id)) return;
    const g = new THREE.Group(); g.position.set(x, y, z);
    const box = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0xc8742a, roughness: 0.6, emissive: 0x552200, emissiveIntensity: 0.8 })); box.position.y = 0.3;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.65), new THREE.MeshStandardMaterial({ color: 0x3a2a1a })); lid.position.y = 0.62;
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.35, depthWrite: false, fog: false }));
    const tag = nameSprite(`${name}'s LOOT BOX`, '#ffcf6b'); tag.position.y = 1.4;
    g.add(box, lid, beam, tag); group.add(g);
    crates.set(id, { id, x, y, z, name, n, g, tag });
  }
  function delCrate(id) { const o = crates.get(id); if (!o) return; group.remove(o.g); o.g.traverse((m) => { m.material?.dispose?.(); }); o.tag.userData.dispose?.(); crates.delete(id); }
  function crateCount(id, n) { const o = crates.get(id); if (o) o.n = n; }

  function nearest(x, y, z) {
    let best = null; let bd = 3.0;
    for (const it of items) { const d = Math.hypot(it.x - x, it.z - z) + Math.abs(it.y - y) * 0.3; if (d < bd) { bd = d; best = it; } }
    let bc = null; let cd = 4.2;
    for (const o of crates.values()) { const d = Math.hypot(o.x - x, o.z - z); if (d < cd) { cd = d; bc = o; } }
    return { item: best, crate: bc };
  }

  function near(x, y, z, r = 4.2) {
    const out = [];
    for (const o of crates.values()) { const d = Math.hypot(o.x - x, o.z - z); if (d < r + 0.6) out.push({ kind: 'crate', id: o.id, name: `${o.name}'s box`, count: o.n, color: '#ffb347', d: d - 5 }); }
    for (const it of items) { const d = Math.hypot(it.x - x, it.z - z) + Math.abs(it.y - y) * 0.3; if (d < r) out.push({ kind: 'item', id: it.id, name: itemName(it), count: it.count, color: colorOf(it), d }); }
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, 4);
  }
  let time = 0;
  function update(dt, cam) {
    time += dt;
    const cx = cam.x; const cz = cam.z;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      const far = (it.x - cx) ** 2 + (it.z - cz) ** 2 > 140 * 140;
      q.setFromAxisAngle(up, time * 1.2 + it.id);
      p.set(it.x, it.y + 0.2 + Math.sin(time * 2 + it.id) * 0.05, it.z); const sc = far ? 0.001 : 1; s.set(sc, sc, sc);
      m4.compose(p, q, s); im.setMatrixAt(i, m4);
    }
    im.instanceMatrix.needsUpdate = true;
    for (const o of crates.values()) { const d = Math.hypot(o.x - cx, o.z - cz); o.tag.visible = d < 45; }
  }
  function clear() { reset([]); for (const id of [...crates.keys()]) delCrate(id); }
  return { add, del, setCount, reset, addCrate, delCrate, crateCount, crates, nearest, near, update, clear, items };
}
