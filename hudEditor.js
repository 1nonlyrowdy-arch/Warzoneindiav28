// Lobby HUD layout editor: shows the real in-match HUD on a dummy screen so every button can be moved/resized.
import { el } from '../ui.js';
import { createHud } from './hud.js';
import { state } from '../state.js';

export function openHudEditor(settings, onSaved) {
  const root = el('div', { id: 'game', style: { background: 'linear-gradient(#26364d,#0e141c)', zIndex: '95' } });
  document.body.append(root);
  const hud = createHud(root, { onAction: () => {}, character: state.profile?.character ?? 'fauji' });
  hud.setMode('ground');
  hud.setScaleOpacity(settings.hudScale ?? 1, settings.hudOpacity ?? 1);
  hud.setYou({ hp: 100, shield: 40, reloading: 0, inv: { guns: [{ id: 'm1887', mag: 2, att: {} }, null], melee: 'kukri', active: 0, ammo: { '12g': 24 }, items: { medkit: 2, bandage: 5, frag_grenade: 2 }, armor: { lvl: 2, hp: 60 }, helmet: 1, backpack: 1, atts: [] }, skill: { on: 0, cd: 0, cool: 45 } }, { id: 'm1887', mag: 2 });
  hud.setStats({ p: 32, tm: 32, hu: 1 }, 3);
  hud.setZone('01:20', 'Zone 2 · shrinks in', false);
  hud.setTeam([{ name: 'Teammate', hp: 70 }]);
  const close = () => { hud.destroy(); root.remove(); };
  hud.startEdit(settings, (v) => { Object.assign(settings, v); onSaved?.(); close(); }, close);
}
