// Renders each procedural weapon model once into a small transparent PNG (data URL) for use as UI icons.
import * as THREE from 'three';
import { buildWeaponModel } from './weaponModels.js';
import { onWeaponGlbsReady } from './weaponGlb.js';

const cache = new Map();
let renderer = null;
let scene = null;
let camera = null;
let failed = false;
onWeaponGlbsReady(() => cache.clear()); // icons made from block guns before the GLB guns loaded are redrawn

function init() {
  if (renderer || failed) return;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(256, 128, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 2.2);
    d.position.set(-4, 6, 3);
    scene.add(d);
    camera = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, 0.1, 50);
  } catch (e) {
    failed = true;
    console.warn('[icons] WebGL not available for weapon icons', e);
  }
}

export function weaponIcon(weaponId) {
  if (cache.has(weaponId)) return cache.get(weaponId);
  init();
  if (failed) return '';
  const model = buildWeaponModel(weaponId);
  const g = model.group;
  scene.add(g);
  g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  // View from -X so the barrel (+Z) points right. Fit with margin, keeping the 2:1 canvas ratio.
  const pad = 1.18;
  let halfW = (size.z * pad) / 2;
  let halfH = (size.y * pad) / 2;
  if (halfW / halfH < 2) halfW = halfH * 2; else halfH = halfW / 2;
  camera.left = -halfW; camera.right = halfW; camera.top = halfH; camera.bottom = -halfH;
  camera.position.set(center.x - 10, center.y, center.z);
  camera.up.set(0, 1, 0);
  camera.lookAt(center);
  camera.updateProjectionMatrix();

  // melee blades are thin from the side; tilt them a bit so they read better
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(g);
  g.traverse((o) => o.geometry?.dispose());
  cache.set(weaponId, url);
  return url;
}
