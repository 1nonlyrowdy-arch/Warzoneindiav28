// Visual effects & dynamic world objects: tracers, muzzle flashes, explosions, smoke, grenades, gloo walls, safe-zone wall.
import * as THREE from 'three';
import { GLOO } from '/shared/game.js';

export function createEffects(scene) {
  const group = new THREE.Group(); scene.add(group);
  const tracers = []; const puffs = []; const nades = new Map(); const walls = new Map();
  const tracerGeo = new THREE.CylinderGeometry(0.015, 0.015, 1, 4); tracerGeo.rotateX(Math.PI / 2); tracerGeo.translate(0, 0, 0.5);
  const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.9 });
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, depthWrite: false });
  const flashGeo = new THREE.SphereGeometry(0.16, 6, 5);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
  const sparkGeo = new THREE.SphereGeometry(0.06, 4, 3);
  const boomMat = new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.85, depthWrite: false });
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0xdfe3e8, transparent: true, opacity: 0.8, depthWrite: false });
  const nadeGeo = new THREE.SphereGeometry(0.11, 8, 6);
  const nadeMat = new THREE.MeshStandardMaterial({ color: 0x3d4a2e });
  const wallGeo = new THREE.BoxGeometry(GLOO.hw * 2, GLOO.hh * 2, GLOO.hd * 2);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.62, roughness: 0.15, metalness: 0.1, emissive: 0x1d6c8e, emissiveIntensity: 0.5 });
  const edgeGeo = new THREE.EdgesGeometry(wallGeo); const edgeMat = new THREE.LineBasicMaterial({ color: 0xe9fbff });

  function spawnTracer(ax, ay, az, bx, by, bz, color) {
    const m = new THREE.Mesh(tracerGeo, color ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }) : tracerMat);
    const dx = bx - ax; const dy = by - ay; const dz = bz - az; const len = Math.hypot(dx, dy, dz) || 1;
    m.position.set(ax, ay, az); m.scale.set(1, 1, len); m.lookAt(bx, by, bz);
    group.add(m); tracers.push({ m, life: 0.09, custom: !!color });
  }
  function spark(x, y, z, n = 3) {
    for (let i = 0; i < n; i += 1) {
      const m = new THREE.Mesh(sparkGeo, sparkMat); m.position.set(x, y, z); group.add(m);
      puffs.push({ m, life: 0.35, vx: (Math.random() - 0.5) * 4, vy: Math.random() * 3, vz: (Math.random() - 0.5) * 4, kind: 'spark', g: 9 });
    }
  }
  function muzzle(x, y, z, big = 1) {
    const m = new THREE.Mesh(flashGeo, flashMat); m.position.set(x, y, z); m.scale.setScalar(big); group.add(m);
    puffs.push({ m, life: 0.05, kind: 'flash' });
  }
  function boom(x, y, z, r, smoke) {
    if (smoke) {
      for (let i = 0; i < 9; i += 1) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r * 0.38, 8, 6), smokeMat.clone());
        m.position.set(x + (Math.random() - 0.5) * r * 0.9, y + 0.8 + Math.random() * r * 0.4, z + (Math.random() - 0.5) * r * 0.9); group.add(m);
        puffs.push({ m, life: 11, max: 11, kind: 'smoke', vx: 0, vy: 0.05, vz: 0 });
      }
      return;
    }
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), boomMat.clone()); m.position.set(x, y + 0.4, z); group.add(m);
    puffs.push({ m, life: 0.45, max: 0.45, kind: 'boom', r });
    spark(x, y + 0.4, z, 14);
  }
  function addNade(id, type, x, y, z, vx, vy, vz) {
    const m = new THREE.Mesh(nadeGeo, nadeMat); m.position.set(x, y, z); group.add(m);
    nades.set(id, { m, vx, vy, vz, type });
  }
  function removeNade(id) { const n = nades.get(id); if (n) { group.remove(n.m); nades.delete(id); } }

  // ---- Free Fire style gloo: translucent preview wall while the GLOO button is armed + a splash when a wall lands
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x5fd8ff, transparent: true, opacity: 0.3, depthWrite: false });
  const ghost = new THREE.Mesh(wallGeo, ghostMat); ghost.visible = false;
  const ghostEdge = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0xbdf3ff })); ghost.add(ghostEdge); group.add(ghost);
  function setGhost(vis, x, y, z, yaw, valid, t) {
    ghost.visible = vis; if (!vis) return;
    ghost.position.set(x, y + GLOO.hh, z); ghost.rotation.y = yaw;
    ghostMat.color.setHex(valid ? 0x5fd8ff : 0xff5a4d); ghostEdge.material.color.setHex(valid ? 0xbdf3ff : 0xffb3ab);
    ghostMat.opacity = 0.22 + 0.12 * Math.sin(t * 6);
  }
  const burstMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff });
  function glooBurst(x, y, z, yaw) {
    for (let i = 0; i < 22; i += 1) {
      const m = new THREE.Mesh(sparkGeo, burstMat); const u = (Math.random() - 0.5) * GLOO.hw * 2;
      m.position.set(x + Math.cos(yaw) * u, y + 0.1 + Math.random() * GLOO.hh * 1.6, z - Math.sin(yaw) * u); group.add(m);
      puffs.push({ m, life: 0.5, vx: (Math.random() - 0.5) * 2.5, vy: 1 + Math.random() * 3.5, vz: (Math.random() - 0.5) * 2.5, kind: 'spark', g: 7 });
    }
  }

  function setWall(w) {
    let o = walls.get(w.id);
    if (!o) {
      const m = new THREE.Mesh(wallGeo, wallMat.clone());
      m.add(new THREE.LineSegments(edgeGeo, edgeMat));
      m.position.set(w.x, w.y + GLOO.hh, w.z); m.rotation.y = w.yaw; m.scale.set(0.2, 0.2, 1); // pops up
      group.add(m);
      o = { m, hp: w.hp, grow: 0, age: w.a ?? 0, y0: w.y, data: { id: w.id, x: w.x, y: w.y, z: w.z, yaw: w.yaw, hw: GLOO.hw, hh: GLOO.hh, hd: GLOO.hd } };
      walls.set(w.id, o);
      if ((w.a ?? 0) < 0.6) glooBurst(w.x, w.y, w.z, w.yaw);
    }
    o.hp = w.hp; o.m.material.opacity = 0.3 + 0.35 * Math.min(1, w.hp / GLOO.hp);
  }
  function wallHp(id, hp) { const o = walls.get(id); if (o) { o.hp = hp; o.m.material.opacity = 0.3 + 0.35 * Math.min(1, hp / GLOO.hp); } }
  function delWall(id) { const o = walls.get(id); if (o) { o.dying = 0.25; } }
  function clearWalls() { for (const o of walls.values()) { group.remove(o.m); o.m.material.dispose(); } walls.clear(); }

  // safe zone wall
  const zoneGeo = new THREE.CylinderGeometry(1, 1, 500, 64, 1, true);
  const zoneMat = new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false });
  const zone = new THREE.Mesh(zoneGeo, zoneMat); zone.position.y = 150; zone.frustumCulled = false; group.add(zone);
  const nextGeo = new THREE.RingGeometry(0.985, 1, 96); nextGeo.rotateX(-Math.PI / 2);
  const next = new THREE.Mesh(nextGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, fog: false, depthWrite: false })); next.position.y = 3; next.frustumCulled = false; group.add(next);

  // floating damage numbers over the body that was hit
  const nums = [];
  function damageNumber(x, y, z, dmg, head, kill, camPos) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    g.font = `800 ${head || kill ? 46 : 40}px Rajdhani, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 7; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.85)';
    const txt = String(dmg);
    g.strokeText(txt, 64, 34); g.fillStyle = kill ? '#ff4a3a' : head ? '#ffd23a' : '#ffffff'; g.fillText(txt, 64, 34);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false });
    const sp = new THREE.Sprite(mat); sp.renderOrder = 30;
    const dist = camPos ? Math.hypot(camPos.x - x, camPos.y - y, camPos.z - z) : 10;
    const k = Math.max(0.6, Math.min(3.2, dist * 0.05)) * (head || kill ? 1.25 : 1);
    sp.scale.set(1.6 * k, 0.8 * k, 1);
    sp.position.set(x + (Math.random() - 0.5) * 0.5, y + (head ? 0.35 : 0), z + (Math.random() - 0.5) * 0.5);
    group.add(sp); nums.push({ sp, tex, mat, life: 0.85, max: 0.85 });
    spark(x, y, z, head || kill ? 5 : 3); // a small burst on the body
  }

  const _v = new THREE.Vector3();
  return {
    damageNumber,
    walls, group, spawnTracer, spark, muzzle, boom, addNade, removeNade, setWall, setGhost, wallHp, delWall, clearWalls,
    wallData() { return [...walls.values()].filter((o) => !o.dying).map((o) => o.data); },
    setZone(z, dangerColor) {
      zone.scale.set(z.r, 1, z.r); zone.position.x = z.cx; zone.position.z = z.cz;
      zoneMat.color.set(dangerColor ? 0xb04aff : 0x4aa8ff);
      if (z.next) { next.visible = true; next.position.x = z.next.cx; next.position.z = z.next.cz; next.scale.set(z.next.r, 1, z.next.r); } else next.visible = false;
    },
    update(dt, groundYFn) {
      for (let i = tracers.length - 1; i >= 0; i -= 1) {
        const t = tracers[i]; t.life -= dt;
        if (t.life <= 0) { group.remove(t.m); if (t.custom) t.m.material.dispose(); tracers.splice(i, 1); }
      }
      for (let i = puffs.length - 1; i >= 0; i -= 1) {
        const p = puffs[i]; p.life -= dt;
        if (p.kind === 'spark') { p.vy -= p.g * dt; p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; }
        else if (p.kind === 'boom') { const k = 1 - p.life / p.max; p.m.scale.setScalar(p.r * (0.3 + k * 0.7)); p.m.material.opacity = 0.85 * (1 - k); }
        else if (p.kind === 'smoke') { p.m.position.y += p.vy * dt; const k = p.life / p.max; p.m.material.opacity = Math.min(0.8, k * 1.6) * 0.8; p.m.scale.setScalar(1 + (1 - k) * 0.3); }
        if (p.life <= 0) { group.remove(p.m); if (p.kind === 'boom' || p.kind === 'smoke') { p.m.geometry.dispose(); p.m.material.dispose(); } puffs.splice(i, 1); }
      }
      for (let i = nums.length - 1; i >= 0; i -= 1) {
        const n = nums[i]; n.life -= dt; const k = 1 - n.life / n.max;
        n.sp.position.y += dt * 1.1; n.mat.opacity = Math.min(1, n.life / (n.max * 0.4));
        if (n.life <= 0) { group.remove(n.sp); n.tex.dispose(); n.mat.dispose(); nums.splice(i, 1); }
        void k;
      }
      for (const n of nades.values()) {
        n.vy -= 18 * dt; n.m.position.x += n.vx * dt; n.m.position.y += n.vy * dt; n.m.position.z += n.vz * dt;
        const gy = groundYFn(n.m.position.x, n.m.position.z, n.m.position.y + 1) + 0.12;
        if (n.m.position.y < gy) { n.m.position.y = gy; n.vy = Math.abs(n.vy) * 0.3; n.vx *= 0.6; n.vz *= 0.6; if (n.vy < 1) n.vy = 0; }
      }
      for (const [id, o] of walls) {
        if (o.dying != null) { o.dying -= dt; o.m.scale.multiplyScalar(0.9); if (o.dying <= 0) { group.remove(o.m); o.m.material.dispose(); walls.delete(id); } continue; }
        if (o.m.scale.x < 1) { const s = Math.min(1, o.m.scale.x + dt * 4); o.m.scale.set(s, s, 1); o.m.scale.y = Math.min(1, o.m.scale.y + dt * 6); }
        // gloo walls melt away GLOO.life seconds after they were placed: the last GLOO.melt seconds they sink and fade
        o.age += dt;
        const meltStart = GLOO.life - GLOO.melt;
        if (o.age > meltStart) {
          const k = Math.min(1, (o.age - meltStart) / GLOO.melt);
          const sy = Math.max(0.04, 1 - k * 0.96);
          o.m.scale.y = sy; o.m.position.y = o.y0 + GLOO.hh * sy; // keep the bottom on the ground while it shrinks
          o.m.material.opacity = (0.3 + 0.35 * Math.min(1, o.hp / GLOO.hp)) * (1 - 0.75 * k);
        }
      }
      void _v;
    },
  };
}
