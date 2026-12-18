// Animated GLB fighter layer. Keeps the procedural character as a safe fallback.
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
  if (character.__animatedModel) return character.__animatedModel;

  const model = gltf.scene.clone(true);
  model.name = `animated-${gender}-fighter`;
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = false;
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) { mat.side = THREE.DoubleSide; mat.needsUpdate = true; }
    }
  });

  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  model.scale.setScalar(1.82 / Math.max(size.y, 0.001));
  model.updateMatrixWorld(true);
  const scaledBounds = new THREE.Box3().setFromObject(model);
  model.position.y -= scaledBounds.min.y;
  root.add(model);

  // Attach a copy of the currently selected gun to the animated right hand.
  // This keeps the visible GLB soldier armed even though the procedural rig is hidden.
  const rightHand = model.getObjectByName('Right_Hand');
  let visibleWeapon = null;
  if (rightHand && character.weapon?.group) {
    visibleWeapon = character.weapon.group.clone(true);
    visibleWeapon.name = 'animated-hand-weapon';
    visibleWeapon.position.set(0, -0.045, 0.10);
    visibleWeapon.rotation.set(0, 0, 0);
    visibleWeapon.scale.setScalar(0.72);
    rightHand.add(visibleWeapon);
  }

  // Keep fallback props/effects but hide the procedural body. Its weapon is duplicated above.
  for (const child of [...root.children]) {
    if (child !== model) child.visible = false;
  }

  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map();
  for (const clip of gltf.animations || []) actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
  let active = null;
  const play = (name, once = false) => {
    const next = actions.get(String(name).toLowerCase()) || actions.get('idle');
    if (!next || active === next) return;
    next.reset();
    next.enabled = true;
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.fadeIn(0.16).play();
    if (active) active.fadeOut(0.16);
    active = next;
  };
  const choose = (state) => play(state === 'run' ? 'run' : state === 'walk' ? 'walk' : state === 'jump' ? 'jump' : 'idle');
  choose('idle');

  const oldUpdate = character.update.bind(character);
  const oldSetState = character.setState.bind(character);
  character.setState = (state) => { oldSetState(state); choose(state); };
  character.playAction = (name, once = true) => play(name, once);
  character.setGloo = (k) => { if (k > 0.35) play('shoot', true); };
  mixer.addEventListener('finished', () => { active = null; choose(character.__lastMoveState || 'idle'); });
  character.update = (dt, now) => {
    oldUpdate(dt, now);
    mixer.update(Math.min(Math.max(dt || 0, 0), 0.05));
  };
  const originalSetState = character.setState;
  character.setState = (state) => {
    character.__lastMoveState = state;
    oldSetState(state);
  };
  character.__animatedModel = model;
  character.__animationMixer = mixer;
  character.__animatedWeapon = visibleWeapon;
  const oldDispose = character.dispose.bind(character);
  character.dispose = () => {
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
    root.remove(model);
    model.traverse((obj) => {
      if (obj.geometry && obj !== visibleWeapon) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) mat.dispose();
      }
    });
    oldDispose();
  };
  return { model, mixer, actions };
}
