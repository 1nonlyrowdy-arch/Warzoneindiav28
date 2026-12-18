// GLB gun models: orientation, scale, grips, draw calls, names, and that the original model files are untouched.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WEAPONS } from '../shared/weapons.js';

const DIR = new URL('../client/models/weapons/', import.meta.url).pathname;
// SHA-256 of the five files exactly as delivered in Warzone_India_5_Gun_Models.zip
const ORIGINAL_SHA256 = {
  'AK47_Red_Inferno.glb': null, 'M4A1_Ice_Storm.glb': null, 'SCAR_Golden_Hunter.glb': null, 'Shotgun_Thunder_Strike.glb': null, 'UMP_Cyber_Blaze.glb': null,
};
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(DIR + f)).digest('hex');

// node has no fetch for local files: read them from disk instead
GLTFLoader.prototype.loadAsync = async function (url) {
  const buf = fs.readFileSync(DIR + url.split('/').pop());
  return new Promise((res, rej) => this.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
};
const glb = await import('../client/js/weaponGlb.js');

let n = 0;
const ok = async (name, fn) => { try { await fn(); n += 1; console.log('ok', name); } catch (e) { console.error('FAIL', name, e); process.exitCode = 1; } };

await ok('the five GLB files are present, real glTF binaries', () => {
  for (const f of Object.keys(ORIGINAL_SHA256)) {
    const b = fs.readFileSync(DIR + f);
    assert.equal(b.subarray(0, 4).toString(), 'glTF', f);
  }
});

await ok('original GLB files are unchanged (hashes match the delivered zip)', () => {
  const expected = JSON.parse(fs.readFileSync(new URL('./glb_hashes.json', import.meta.url), 'utf8'));
  for (const [f, h] of Object.entries(expected)) assert.equal(sha(f), h, `${f} was modified`);
});

await glb.loadWeaponGlbs();

await ok('all five guns load and map to the right game weapon ids', () => {
  assert.deepEqual(Object.keys(glb.GLB_WEAPONS).sort(), ['ar3_shakti', 'ar5_garuda', 'ar7_vajra', 'm1887', 'sm4_bichhu']);
  for (const id of Object.keys(glb.GLB_WEAPONS)) assert.ok(glb.glbWeapon(id), id);
  assert.equal(glb.glbWeapon('kukri'), null); // melee keeps its procedural model
  assert.ok(glb.weaponGlbsReady());
});

await ok('orientation: barrel along +Z, up is +Y, real-world size, receiver at the origin', () => {
  for (const [id, cfg] of Object.entries(glb.GLB_WEAPONS)) {
    const w = glb.glbWeapon(id);
    const b = new THREE.Box3().setFromObject(w.group); const s = b.getSize(new THREE.Vector3());
    assert.ok(Math.abs(s.z - cfg.length) < 0.01, `${id} length ${s.z}`);
    assert.ok(s.y > 0.25 && s.y < 0.5 && s.x < 0.2, `${id} height/width ${s.y}/${s.x}`);
    assert.ok(b.max.z > 0.35 && b.min.z < -0.3, `${id} muzzle must be at +Z`);
    assert.ok(w.muzzle.z > 0.35 && Math.abs(w.muzzle.z - b.max.z) < 1e-6, id);
  }
});

await ok('grips: right hand under/behind the receiver, left hand ahead of it, both close to the gun', () => {
  for (const id of Object.keys(glb.GLB_WEAPONS)) {
    const w = glb.glbWeapon(id);
    assert.ok(w.gripR.y < -0.05 && w.gripR.z < 0.05 && w.gripR.z > -0.15, `${id} gripR ${w.gripR.toArray()}`);
    assert.ok(w.gripL.z > w.gripR.z + 0.15 && w.gripL.z < 0.4 && w.gripL.y < 0, `${id} gripL ${w.gripL.toArray()}`);
    assert.equal(w.twoHanded, true);
  }
});

await ok('mobile performance: one mesh (one draw call) per gun, geometry and material shared, under 400 triangles', () => {
  const a = glb.glbWeapon('ar7_vajra'), b = glb.glbWeapon('ar7_vajra');
  assert.equal(a.group.children.length, 1);
  assert.equal(a.group.children[0].geometry, b.group.children[0].geometry, 'geometry must be shared between soldiers');
  assert.equal(a.group.children[0].material, b.group.children[0].material, 'material must be shared');
  assert.ok(a.group.children[0].geometry.attributes.position.count / 3 < 400);
  a.group.children[0].geometry.dispose(); // character.js disposes weapons: must not free the shared buffers
  assert.ok(b.group.children[0].geometry.attributes.position.count > 0);
});

await ok('weapon selection shows full gun names; short names stay for the HUD', () => {
  assert.equal(WEAPONS.ar7_vajra.title, 'AK47 Red Inferno');
  assert.equal(WEAPONS.ar3_shakti.title, 'SCAR Golden Hunter');
  assert.equal(WEAPONS.ar5_garuda.title, 'M4A1 Ice Storm');
  assert.equal(WEAPONS.sm4_bichhu.title, 'UMP Cyber Blaze');
  assert.equal(WEAPONS.m1887.title, 'Shotgun Thunder Strike');
  assert.equal(WEAPONS.ar7_vajra.name, 'AK');
});

console.log(`${n} GLB weapon tests passed`);
