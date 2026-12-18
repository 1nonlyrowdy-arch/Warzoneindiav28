// Pure geometry helpers shared by the server (authoritative) and the client (prediction).
// Boxes are axis aligned: { x0, x1, y0, y1, z0, z1 }.
// Gloo walls are oriented boxes: { x, y, z, yaw, hw, hh, hd } (y = bottom, half width/height/depth).

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Ray vs AABB. Returns hit distance or Infinity. Direction must be normalised. */
export function rayAABB(ox, oy, oz, dx, dy, dz, b, maxT = Infinity) {
  let tmin = 0;
  let tmax = maxT;
  // x slab
  if (Math.abs(dx) < 1e-9) { if (ox < b.x0 || ox > b.x1) return Infinity; } else {
    let t1 = (b.x0 - ox) / dx; let t2 = (b.x1 - ox) / dx;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  if (Math.abs(dy) < 1e-9) { if (oy < b.y0 || oy > b.y1) return Infinity; } else {
    let t1 = (b.y0 - oy) / dy; let t2 = (b.y1 - oy) / dy;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  if (Math.abs(dz) < 1e-9) { if (oz < b.z0 || oz > b.z1) return Infinity; } else {
    let t1 = (b.z0 - oz) / dz; let t2 = (b.z1 - oz) / dz;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

/** Ray vs oriented wall (yaw rotation about Y). */
export function rayOBB(ox, oy, oz, dx, dy, dz, w, maxT = Infinity) {
  const c = Math.cos(w.yaw);
  const s = Math.sin(w.yaw);
  const px = ox - w.x; const pz = oz - w.z;
  // world -> local (rotate by -yaw)
  const lx = px * c - pz * s;
  const lz = px * s + pz * c;
  const ldx = dx * c - dz * s;
  const ldz = dx * s + dz * c;
  return rayAABB(lx, oy - w.y, lz, ldx, dy, ldz, { x0: -w.hw, x1: w.hw, y0: 0, y1: w.hh * 2, z0: -w.hd, z1: w.hd }, maxT);
}

export function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, maxT = Infinity) {
  const mx = ox - cx; const my = oy - cy; const mz = oz - cz;
  const b = mx * dx + my * dy + mz * dz;
  const c = mx * mx + my * my + mz * mz - r * r;
  if (c > 0 && b > 0) return Infinity;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  let t = -b - Math.sqrt(disc);
  if (t < 0) t = 0;
  return t <= maxT ? t : Infinity;
}

/** Ray vs vertical cylinder (axis = Y) between y0..y1. */
export function rayCylinderV(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1, maxT = Infinity) {
  const a = dx * dx + dz * dz;
  const mx = ox - cx; const mz = oz - cz;
  let t;
  if (a < 1e-9) {
    if (mx * mx + mz * mz > r * r) return Infinity;
    // straight up/down
    const ta = (y0 - oy) / dy; const tb = (y1 - oy) / dy;
    t = Math.min(ta, tb);
    if (t < 0) t = 0;
  } else {
    const b = mx * dx + mz * dz;
    const c = mx * mx + mz * mz - r * r;
    if (c > 0 && b > 0) return Infinity;
    const disc = b * b - a * c;
    if (disc < 0) return Infinity;
    t = (-b - Math.sqrt(disc)) / a;
    if (t < 0) t = 0;
  }
  const y = oy + dy * t;
  if (y < y0 || y > y1) return Infinity;
  return t <= maxT ? t : Infinity;
}

/**
 * Push a circle (radius r, feet at pos.y, height h) out of boxes in the XZ plane. Mutates pos.
 * Boxes lower than a step (0.45 m) above the feet are walkable. Returns true if moved.
 */
export function pushOutBoxes(pos, r, h, boxes) {
  let moved = false;
  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    if (pos.y + h <= b.y0 + 0.05 || pos.y + 0.45 >= b.y1) continue;
    const nx = clamp(pos.x, b.x0, b.x1);
    const nz = clamp(pos.z, b.z0, b.z1);
    const dx = pos.x - nx; const dz = pos.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      const push = r - d;
      pos.x += (dx / d) * push;
      pos.z += (dz / d) * push;
    } else {
      // centre inside the box: leave through the nearest face
      const pl = pos.x - b.x0 + r; const pr = b.x1 - pos.x + r;
      const pb = pos.z - b.z0 + r; const pf = b.z1 - pos.z + r;
      const m = Math.min(pl, pr, pb, pf);
      if (m === pl) pos.x = b.x0 - r; else if (m === pr) pos.x = b.x1 + r;
      else if (m === pb) pos.z = b.z0 - r; else pos.z = b.z1 + r;
    }
    moved = true;
  }
  return moved;
}

/** Same as pushOutBoxes for oriented gloo walls. */
export function pushOutWalls(pos, r, h, walls) {
  let moved = false;
  for (let i = 0; i < walls.length; i += 1) {
    const w = walls[i];
    if (pos.y + h <= w.y + 0.05 || pos.y + 0.45 >= w.y + w.hh * 2) continue;
    const c = Math.cos(w.yaw); const s = Math.sin(w.yaw);
    const px = pos.x - w.x; const pz = pos.z - w.z;
    const lx = px * c - pz * s;
    const lz = px * s + pz * c;
    const nx = clamp(lx, -w.hw, w.hw);
    const nz = clamp(lz, -w.hd, w.hd);
    const dx = lx - nx; const dz = lz - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    let ox = lx; let oz = lz;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      ox += (dx / d) * (r - d);
      oz += (dz / d) * (r - d);
    } else if (w.hd - Math.abs(lz) < w.hw - Math.abs(lx)) {
      oz = (lz >= 0 ? w.hd + r : -w.hd - r);
    } else {
      ox = (lx >= 0 ? w.hw + r : -w.hw - r);
    }
    // local -> world (rotate by +yaw)
    pos.x = w.x + ox * c + oz * s;
    pos.z = w.z - ox * s + oz * c;
    moved = true;
  }
  return moved;
}

export const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const dist3D = (ax, ay, az, bx, by, bz) => Math.hypot(ax - bx, ay - by, az - bz);

export function normalize3(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

/** Rotate a direction by random cone spread (degrees). rnd() must return 0..1. */
export function spreadDir(d, spreadDeg, rnd) {
  if (spreadDeg <= 0) return d;
  const ang = Math.sqrt(rnd()) * (spreadDeg * Math.PI) / 180;
  const roll = rnd() * Math.PI * 2;
  // build orthonormal basis around d
  const up = Math.abs(d.y) > 0.95 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  let rx = d.y * up.z - d.z * up.y; let ry = d.z * up.x - d.x * up.z; let rz = d.x * up.y - d.y * up.x;
  const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
  const ux = ry * d.z - rz * d.y; const uy = rz * d.x - rx * d.z; const uz = rx * d.y - ry * d.x;
  const sa = Math.sin(ang); const ca = Math.cos(ang);
  const cr = Math.cos(roll) * sa; const sr = Math.sin(roll) * sa;
  return normalize3({ x: d.x * ca + rx * cr + ux * sr, y: d.y * ca + ry * cr + uy * sr, z: d.z * ca + rz * cr + uz * sr });
}
