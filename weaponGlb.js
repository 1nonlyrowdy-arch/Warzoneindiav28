// GLB gun models (client/models/weapons/*.glb) for the five main guns.
//
// The glTF files are loaded once with GLTFLoader and turned into ONE merged mesh per gun (vertex colours + a shared
// material), so every soldier's gun costs a single draw call - important for 50 players on a phone. Clones share the
// geometry, so memory stays tiny. If a file fails to load, the old procedural block gun is used instead (see
// weaponModels.js), so the game never breaks.
//
// The GLB files use +X = gun length (muzzle at +X) and +Z = up. The game uses +Z = barrel and +Y = up, so every vertex is
// rotated (x,y,z) -> (y,z,x), scaled to a real-world length and moved so the origin is the receiver, exactly like the old
// block guns. Hand grip points (gripR / gripL) and the muzzle are measured from the named parts of each GLB.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BASE = new URL('../models/weapons/', import.meta.url).href;

// length: gun length in metres in the game. origin/right/left: regex on the (sanitised) GLB part names.
//   origin = part whose centre becomes (0,0,0), right = part the right hand holds (grip), left = part the left hand holds.
export const GLB_WEAPONS = Object.freeze({
  ar7_vajra: { file: 'AK47_Red_Inferno.glb', length: 1.02, origin: /^receiver$/, right: /^wood_pistol_grip$/, left: /^wood_handguard$/ },
  ar3_shakti: { file: 'SCAR_Golden_Hunter.glb', length: 1.02, origin: /^receiver$/, right: /^pistol_grip$/, left: /^handguard$/ },
  ar5_garuda: { file: 'M4A1_Ice_Storm.glb', length: 0.98, origin: /^upper_receiver$/, right: /^pistol_grip$/, left: /^quad_handguard$/ },
  sm4_bichhu: { file: 'UMP_Cyber_Blaze.glb', length: 0.8, origin: /^polymer_receiver$/, right: /^angled_grip$/, left: /^suppressor_shroud$/ },
  m1887: { file: 'Shotgun_Thunder_Strike.glb', length: 1.04, origin: /^receiver$/, right: /^pistol_grip$/, left: /^pump_action_fore-end$/ },
});

const templates = new Map();
const listeners = new Set();
let promise = null;
let ready = false;
let material = null;

// (x, y, z) -> (y, z, x): a pure rotation (determinant +1), so triangle winding is kept.
const TO_GAME = new THREE.Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1);

function sharedMaterial() {
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.5, flatShading: true });
  return material;
}

function buildTemplate(cfg, gltf) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  if (!meshes.length) throw new Error('no meshes');

  const raw = new THREE.Box3().setFromObject(root);
  const scale = cfg.length / (raw.max.x - raw.min.x);
  const originMesh = meshes.find((o) => cfg.origin.test(o.name)) ?? meshes[0];
  const c = new THREE.Box3().setFromObject(originMesh).getCenter(new THREE.Vector3());
  const toGame = new THREE.Matrix4().makeScale(scale, scale, scale)
    .multiply(TO_GAME)
    .multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));

  const geos = [];
  const boxes = new Map();
  for (const o of meshes) {
    let g = o.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toGame, o.matrixWorld));
    const col = o.material.color; // already in the renderer's working (linear) colour space
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) { colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeBoundingBox();
    boxes.set(o.name, g.boundingBox.clone());
    geos.push(g);
  }
  const geo = mergeGeometries(geos, false);
  if (!geo) throw new Error('merge failed');
  geos.forEach((g) => g.dispose());
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  geo.dispose = () => {}; // shared by every soldier: character.js / weaponIcons.js dispose their weapon, this must survive

  const find = (re) => { for (const [name, b] of boxes) if (re.test(name)) return b; return null; };
  const rb = find(cfg.right), lb = find(cfg.left);
  const size = (b) => b.getSize(new THREE.Vector3());
  const ctr = (b) => b.getCenter(new THREE.Vector3());
  const gripR = rb ? ctr(rb) : new THREE.Vector3(0, -0.1, -0.05);
  const gripL = lb ? ctr(lb).setY(lb.min.y + 0.25 * size(lb).y) : new THREE.Vector3(0, -0.05, 0.3); // hand wraps the underside
  gripR.x = 0; gripL.x = 0; // the gun is centred on its own axis
  const muzzle = new THREE.Vector3(0, 0.005, geo.boundingBox.max.z);
  return { geo, gripR, gripL, muzzle };
}

/** Load all five GLB guns (once). Resolves when finished; a failed file just keeps its block gun. */
export function loadWeaponGlbs() {
  promise ??= (async () => {
    const loader = new GLTFLoader();
    await Promise.all(Object.entries(GLB_WEAPONS).map(async ([id, cfg]) => {
      try {
        templates.set(id, buildTemplate(cfg, await loader.loadAsync(BASE + cfg.file)));
      } catch (err) {
        console.warn(`[weapons] ${cfg.file} could not be loaded, using the block model`, err);
      }
    }));
    ready = true;
    for (const cb of listeners) { try { cb(); } catch (err) { console.error(err); } }
    listeners.clear();
  })();
  return promise;
}

export const weaponGlbsReady = () => ready;
/** Call cb once when the GLB guns finished loading (use it to swap block guns already on screen). Returns an unsubscribe fn. */
export function onWeaponGlbsReady(cb) {
  if (ready) return () => {};
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** { group, gripR, gripL, twoHanded, muzzle } for a GLB gun, or null (not loaded / not a GLB gun). */
export function glbWeapon(id) {
  const t = templates.get(id);
  if (!t) return null;
  const mesh = new THREE.Mesh(t.geo, sharedMaterial());
  mesh.castShadow = true;
  mesh.matrixAutoUpdate = false; mesh.updateMatrix(); // static inside the gun group
  const group = new THREE.Group();
  group.name = `weapon_${id}`;
  group.add(mesh);
  return { group, gripR: t.gripR.clone(), gripL: t.gripL.clone(), twoHanded: true, muzzle: t.muzzle.clone() };
}
