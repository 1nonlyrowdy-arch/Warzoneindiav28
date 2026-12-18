// Procedural low-poly weapon models (original designs). Reused by the lobby now and by the in-game view later.
// Local axes: +Z = barrel direction, +Y = up. Origin is near the receiver.
import * as THREE from 'three';
import { WEAPONS } from '/shared/weapons.js';
import { RARITY_COLORS } from '/shared/config.js';
import { glbWeapon } from './weaponGlb.js';

const cache = { mats: new Map() };

function mat(color, opts = {}) {
  const key = `${color}|${opts.metalness ?? 0.6}|${opts.roughness ?? 0.5}|${opts.emissive ?? ''}`;
  let m = cache.mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      metalness: opts.metalness ?? 0.6,
      roughness: opts.roughness ?? 0.5,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissive ? 0.9 : 0,
      flatShading: true,
    });
    cache.mats.set(key, m);
  }
  return m;
}

const METAL = () => mat(0x2c3136, { metalness: 0.8, roughness: 0.4 });
const DARK = () => mat(0x15181b, { metalness: 0.5, roughness: 0.6 });
const POLY = () => mat(0x202326, { metalness: 0.2, roughness: 0.8 });
const WOOD = () => mat(0x6b4a2b, { metalness: 0.05, roughness: 0.85 });
const STEEL = () => mat(0xb9c1c8, { metalness: 0.95, roughness: 0.25 });

function box(w, h, d, x, y, z, m, parent) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// Cylinder whose axis runs along Z, from z0 to z1.
function tube(r, z0, z1, x, y, m, parent, seg = 8) {
  const len = z1 - z0;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z0 + len / 2);
  parent.add(mesh);
  return mesh;
}

function accentMat(rarity) {
  const c = RARITY_COLORS[rarity] ?? RARITY_COLORS.common;
  return mat(new THREE.Color(c), { metalness: 0.3, roughness: 0.4, emissive: new THREE.Color(c).multiplyScalar(0.6) });
}

function buildRifle(g, acc, variant) {
  const long = variant === 'heavy';
  box(0.06, 0.09, 0.30, 0, 0, 0, METAL(), g); // receiver
  box(0.058, 0.07, 0.28, 0, -0.005, 0.28, DARK(), g); // handguard
  tube(0.012, 0.40, 0.58 + (long ? 0.06 : 0), 0, 0.005, STEEL(), g); // barrel
  tube(0.019, 0.58 + (long ? 0.06 : 0), 0.64 + (long ? 0.06 : 0), 0, 0.005, DARK(), g, 8); // muzzle brake
  box(0.05, 0.1, 0.22, 0, -0.012, -0.26, POLY(), g); // stock
  box(0.045, 0.12, 0.05, 0, -0.1, -0.06, POLY(), g).rotation.x = -0.25; // pistol grip
  const mag = box(0.04, 0.15, 0.07, 0, -0.11, 0.07, DARK(), g); // magazine
  mag.rotation.x = 0.18;
  box(0.032, 0.026, 0.14, 0, 0.058, 0.0, METAL(), g); // top rail
  box(0.012, 0.04, 0.012, 0, 0.065, 0.5, METAL(), g); // front sight
  box(0.063, 0.012, 0.2, 0, 0.046, 0.05, acc, g); // rarity stripe
  return { gripR: new THREE.Vector3(0, -0.1, -0.06), gripL: new THREE.Vector3(0, -0.05, 0.3), twoHanded: true, muzzle: new THREE.Vector3(0, 0.005, 0.66) };
}

function buildSmg(g, acc) {
  box(0.058, 0.085, 0.24, 0, 0, 0, METAL(), g);
  box(0.054, 0.065, 0.14, 0, -0.005, 0.19, DARK(), g);
  tube(0.011, 0.26, 0.36, 0, 0.005, STEEL(), g);
  tube(0.017, 0.36, 0.41, 0, 0.005, DARK(), g);
  box(0.035, 0.07, 0.2, 0, 0.0, -0.2, POLY(), g); // folded stock
  box(0.042, 0.11, 0.05, 0, -0.095, -0.05, POLY(), g).rotation.x = -0.2;
  box(0.038, 0.19, 0.055, 0, -0.14, 0.06, DARK(), g); // long mag
  box(0.03, 0.022, 0.1, 0, 0.054, 0.0, METAL(), g);
  box(0.06, 0.01, 0.14, 0, 0.043, 0.05, acc, g);
  return { gripR: new THREE.Vector3(0, -0.095, -0.05), gripL: new THREE.Vector3(0, -0.045, 0.2), twoHanded: true, muzzle: new THREE.Vector3(0, 0.005, 0.42) };
}

function buildPistol(g, acc) {
  box(0.032, 0.045, 0.19, 0, 0.03, 0.02, METAL(), g); // slide
  box(0.034, 0.03, 0.16, 0, -0.005, 0.0, DARK(), g); // frame
  const grip = box(0.036, 0.11, 0.05, 0, -0.07, -0.05, POLY(), g);
  grip.rotation.x = -0.2;
  tube(0.007, 0.115, 0.15, 0, 0.032, STEEL(), g, 6);
  box(0.034, 0.008, 0.1, 0, 0.056, 0.02, acc, g);
  box(0.008, 0.015, 0.01, 0, 0.062, 0.1, METAL(), g);
  return { gripR: new THREE.Vector3(0, -0.06, -0.05), gripL: new THREE.Vector3(-0.012, -0.075, -0.03), twoHanded: true, muzzle: new THREE.Vector3(0, 0.032, 0.16) };
}

function buildSniper(g, acc, variant) {
  box(0.058, 0.085, 0.34, 0, 0, 0, METAL(), g);
  box(0.052, 0.06, 0.26, 0, -0.01, 0.3, variant === 'bolt' ? WOOD() : DARK(), g);
  tube(0.013, 0.43, 0.95, 0, 0.005, STEEL(), g);
  tube(0.02, 0.95, 1.02, 0, 0.005, DARK(), g);
  box(0.05, 0.11, 0.3, 0, -0.01, -0.3, variant === 'bolt' ? WOOD() : POLY(), g); // stock
  box(0.04, 0.12, 0.05, 0, -0.1, -0.08, POLY(), g).rotation.x = -0.25;
  box(0.036, 0.09, 0.07, 0, -0.085, 0.1, DARK(), g);
  // scope
  tube(0.03, -0.08, 0.2, 0, 0.1, DARK(), g, 10);
  tube(0.038, 0.17, 0.25, 0, 0.1, METAL(), g, 10);
  tube(0.036, -0.1, -0.06, 0, 0.1, METAL(), g, 10);
  box(0.02, 0.04, 0.03, 0, 0.065, 0.0, METAL(), g);
  box(0.02, 0.04, 0.03, 0, 0.065, 0.15, METAL(), g);
  // bolt handle
  box(0.05, 0.012, 0.012, 0.03, 0.03, -0.06, STEEL(), g);
  box(0.062, 0.012, 0.24, 0, 0.049, 0.05, acc, g);
  return { gripR: new THREE.Vector3(0, -0.1, -0.08), gripL: new THREE.Vector3(0, -0.05, 0.35), twoHanded: true, muzzle: new THREE.Vector3(0, 0.005, 1.03) };
}

function buildShotgun(g, acc, variant) {
  box(0.06, 0.085, 0.3, 0, 0, 0, METAL(), g);
  tube(0.017, 0.15, 0.78, 0, 0.012, STEEL(), g); // barrel
  tube(0.014, 0.15, 0.6, 0, -0.03, DARK(), g); // magazine tube
  box(0.05, 0.05, 0.16, 0, -0.03, 0.4, variant === 'pump' ? WOOD() : POLY(), g); // forend
  box(0.05, 0.1, 0.26, 0, -0.012, -0.27, variant === 'pump' ? WOOD() : POLY(), g);
  box(0.04, 0.11, 0.05, 0, -0.095, -0.06, POLY(), g).rotation.x = -0.25;
  box(0.012, 0.03, 0.012, 0, 0.04, 0.76, METAL(), g);
  box(0.062, 0.012, 0.18, 0, 0.046, 0.02, acc, g);
  return { gripR: new THREE.Vector3(0, -0.1, -0.06), gripL: new THREE.Vector3(0, -0.03, 0.4), twoHanded: true, muzzle: new THREE.Vector3(0, 0.012, 0.79) };
}

function buildKukri(g, acc) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.02);
  s.lineTo(0.1, -0.022);
  s.quadraticCurveTo(0.27, -0.045, 0.34, 0.035);
  s.quadraticCurveTo(0.2, 0.012, 0.1, 0.022);
  s.lineTo(0, 0.02);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false });
  geo.translate(0, 0, -0.004);
  geo.rotateY(-Math.PI / 2);
  const blade = new THREE.Mesh(geo, STEEL());
  g.add(blade);
  tube(0.015, -0.13, 0.0, 0, 0, WOOD(), g, 8);
  box(0.05, 0.045, 0.012, 0, 0, 0.004, METAL(), g); // guard
  box(0.032, 0.008, 0.012, 0, 0, -0.135, acc, g); // pommel accent
  return { gripR: new THREE.Vector3(0, 0, -0.065), gripL: null, twoHanded: false, muzzle: new THREE.Vector3(0, 0, 0.3) };
}

function buildLathi(g, acc) {
  tube(0.016, -0.35, 0.75, 0, 0, WOOD(), g, 8);
  for (const z of [-0.3, 0.7]) tube(0.019, z, z + 0.03, 0, 0, acc, g, 8);
  tube(0.019, 0.1, 0.13, 0, 0, METAL(), g, 8);
  return { gripR: new THREE.Vector3(0, 0, -0.08), gripL: new THREE.Vector3(0, 0, 0.28), twoHanded: true, muzzle: new THREE.Vector3(0, 0, 0.75) };
}

function buildKnife(g, acc) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.012);
  s.lineTo(0.16, -0.014);
  s.lineTo(0.24, 0.0);
  s.lineTo(0.16, 0.014);
  s.lineTo(0, 0.014);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false });
  geo.translate(0, 0, -0.003);
  geo.rotateY(-Math.PI / 2);
  g.add(new THREE.Mesh(geo, STEEL()));
  tube(0.014, -0.11, 0.0, 0, 0, POLY(), g, 8);
  box(0.04, 0.03, 0.01, 0, 0, 0.003, METAL(), g);
  box(0.03, 0.006, 0.02, 0, 0, -0.1, acc, g);
  return { gripR: new THREE.Vector3(0, 0, -0.055), gripL: null, twoHanded: false, muzzle: new THREE.Vector3(0, 0, 0.24) };
}

const BUILDERS = {
  p9_nag: (g, a) => buildPistol(g, a),
  p45_kaal: (g, a) => { const r = buildPistol(g, a); g.scale.set(1.08, 1.08, 1.12); return r; },
  sm9_cheetah: (g, a) => buildSmg(g, a),
  sm4_bichhu: (g, a) => { const r = buildSmg(g, a); g.scale.set(1, 1, 1.06); return r; },
  ar5_garuda: (g, a) => buildRifle(g, a, 'std'),
  ar7_vajra: (g, a) => buildRifle(g, a, 'heavy'),
  ar3_shakti: (g, a) => buildRifle(g, a, 'std'),
  sr1_eagle_eye: (g, a) => buildSniper(g, a, 'tactical'),
  sr2_bolt: (g, a) => buildSniper(g, a, 'bolt'),
  sg8_toofan: (g, a) => buildShotgun(g, a, 'tactical'),
  sg12_pump: (g, a) => buildShotgun(g, a, 'pump'),
  kukri: buildKukri,
  lathi: buildLathi,
  combat_knife: buildKnife,
};

/**
 * @returns {{ group: THREE.Group, gripR: THREE.Vector3, gripL: THREE.Vector3|null, twoHanded: boolean, muzzle: THREE.Vector3, type: string }}
 */
export function buildWeaponModel(weaponId) {
  const def = WEAPONS[weaponId] ?? WEAPONS.ar5_garuda;
  const glb = glbWeapon(def.id); // the five main guns use the GLB models once they are loaded
  if (glb) return { ...glb, type: def.type };
  const group = new THREE.Group();
  group.name = `weapon_${def.id}`;
  const parts = (BUILDERS[def.id] ?? BUILDERS.ar5_garuda)(group, accentMat(def.rarity));
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  return { group, ...parts, type: def.type };
}
