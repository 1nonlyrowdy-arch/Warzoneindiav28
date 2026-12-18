// Optional animated GLB character layer. Procedural character remains as a fallback.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = '/models/characters/';
const templates = new Map();
const loader = new GLTFLoader();

function templateFor(gender) {
  if (!templates.has(gender)) {
    const file = gender === 'female' ? 'female_fighter.glb' : 'male_fighter.glb';
    templates.set(gender, loader.loadAsync(BASE + file).catch((err) => {
      templates.delete(gender);
      console.warn('[characters] GLB load failed; using procedural fallback:', err);
      return null;
    }));
  }
  return templates.get(gender);
}

export async function attachAnimatedCharacter(character, gender = 'male') {
  const gltf = await templateFor(gender);
  if (!gltf || !character?.root) return null;

  const root = character.root;
  const model = gltf.scene.clone(true);
  model.name = `animated-${gender}-fighter`;
  model.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = false;
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) { mat.side = THREE.DoubleSide; mat.needsUpdate = true; }
      }
    }
  });

  // Normalize varying source dimensions to the game's ~1.9-unit soldier height.
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const height = Math.max(size.y, 0.001);
  model.scale.setScalar(1.82 / height);
  model.updateMatrixWorld(true);
  const scaledBounds = new THREE.Box3().setFromObject(model);
  model.position.y -= scaledBounds.min.y;

  // Keep the procedural rig hidden underneath as a reliable fallback for weapons/FX.
  for (const child of [...root.children]) child.visible = false;
  root.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map();
  for (const clip of gltf.animations || []) {
    const key = clip.name.toLowerCase();
    actions.set(key, mixer.clipAction(clip));
  }
  const choose = (state) => {
    const key = state === 'run' ? 'run' : state === 'walk' ? 'walk' : state === 'jump' ? 'jump' : 'idle';
    const next = actions.get(key) || actions.get('idle');
    if (!next || character.__glbAction === next) return;
    next.reset().fadeIn(0.18).play();
    if (character.__glbAction) character.__glbAction.fadeOut(0.18);
    character.__glbAction = next;
  };
  choose('idle');

  const oldUpdate = character.update.bind(character);
  const oldSetState = character.setState.bind(character);
  character.setState = (state) => { oldSetState(state); choose(state); };
  character.update = (dt, now) => {
    oldUpdate(dt, now);
    mixer.update(Math.min(Math.max(dt || 0, 0), 0.05));
  };
  character.__animatedModel = model;
  character.__animationMixer = mixer;
  const oldDispose = character.dispose.bind(character);
  character.dispose = () => {
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
    root.remove(model);
    model.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) mat.dispose();
      }
    });
    oldDispose();
  };
  return { model, mixer, actions };
}
