// Small 3D portraits of the Elite Pass bundles for the bundle cards. They are drawn once with a temporary
// renderer and cached as images. If WebGL is not available the cards simply keep their colour gradient.
import * as THREE from 'three';
import { createCharacter } from './character.js';

const cache = new Map();

export function renderBundleThumbs(skinIds, w = 190, h = 250) {
  const missing = skinIds.filter((id) => !cache.has(id));
  if (missing.length) {
    let renderer = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(1); renderer.setSize(w, h); renderer.setClearColor(0x000000, 0);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x556677, 1.4));
      const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-2.5, 4, 4); scene.add(key);
      const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 30);
      cam.position.set(0, 1.15, 4.1); cam.lookAt(0, 1.05, 0);
      for (const id of missing) {
        const ch = createCharacter({ skinId: id, weaponId: 'ar5_garuda', detail: 1 });
        ch.setShadows(false);
        ch.root.rotation.y = -0.45;
        ch.update(1.5, 3); // skip the "bundle put on" intro jump so the pose is calm
        scene.add(ch.root);
        renderer.render(scene, cam);
        cache.set(id, renderer.domElement.toDataURL('image/png'));
        scene.remove(ch.root); ch.dispose();
      }
    } catch (err) { console.warn('[pass] bundle thumbnails unavailable', err); } finally {
      if (renderer) { renderer.dispose(); renderer.forceContextLoss?.(); }
    }
  }
  return cache;
}
