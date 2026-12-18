// Weapon + item catalogue. The server uses these numbers for combat (Phase 5);
// the client uses them for the lobby collection screen and HUD.
//
// damage   : damage per bullet/pellet at close range
// rpm      : rounds per minute (fire rate)
// reload   : reload time in seconds
// range    : effective range in metres (damage falls off past ~70% of this)
// mag      : magazine size
// spread   : hip-fire spread in degrees (aiming halves it)
// recoil   : vertical kick per shot in degrees
// pellets  : bullets per shot (shotguns)
// headshot : head damage multiplier
// price    : null = starter-only. { gold } or { diamonds }

export const WEAPON_TYPES = Object.freeze({
  smg: { id: 'smg', label: 'SMG' },
  ar: { id: 'ar', label: 'Assault Rifle' },
  shotgun: { id: 'shotgun', label: 'Shotgun' },
  melee: { id: 'melee', label: 'Melee' },
});

export const AMMO_TYPES = Object.freeze({
  '9mm': { id: '9mm', label: '9mm', stack: 120 },
  '5.56': { id: '5.56', label: '5.56mm', stack: 180 },
  '7.62': { id: '7.62', label: '7.62mm', stack: 150 },
  '12g': { id: '12g', label: '12 Gauge', stack: 40 },
});

// Only these guns exist in this build: AK, SCAR, M4A1, UMP and a Shotgun (+ the Kukri melee fallback).
// Internal ids are unchanged so old accounts, 3D models and icons keep working.
export const WEAPONS = Object.freeze({
  ar7_vajra: {
    id: 'ar7_vajra', name: 'AK', title: 'AK47 Red Inferno', type: 'ar', ammo: '7.62', rarity: 'epic', price: null,
    damage: 36, rpm: 520, reload: 2.4, range: 120, mag: 30, spread: 2.9, recoil: 2.4, pellets: 1, headshot: 1.8, auto: true,
  },
  ar3_shakti: {
    id: 'ar3_shakti', name: 'SCAR', title: 'SCAR Golden Hunter', type: 'ar', ammo: '5.56', rarity: 'rare', price: null,
    damage: 30, rpm: 700, reload: 2.0, range: 115, mag: 30, spread: 2.4, recoil: 1.8, pellets: 1, headshot: 1.7, auto: true,
  },
  ar5_garuda: {
    id: 'ar5_garuda', name: 'M4A1', title: 'M4A1 Ice Storm', type: 'ar', ammo: '5.56', rarity: 'rare', price: null,
    damage: 27, rpm: 650, reload: 2.1, range: 110, mag: 30, spread: 2.6, recoil: 1.5, pellets: 1, headshot: 1.7, auto: true,
  },
  sm4_bichhu: {
    id: 'sm4_bichhu', name: 'UMP', title: 'UMP Cyber Blaze', type: 'smg', ammo: '9mm', rarity: 'rare', price: null,
    damage: 20, rpm: 780, reload: 1.5, range: 50, mag: 35, spread: 3.0, recoil: 1.3, pellets: 1, headshot: 1.7, auto: true,
  },
  m1887: {
    id: 'm1887', name: 'Shotgun', title: 'Shotgun Thunder Strike', type: 'shotgun', ammo: '12g', rarity: 'legendary', price: null,
    damage: 16, rpm: 70, reload: 2.2, range: 32, mag: 2, spread: 3.2, recoil: 4.5, pellets: 8, headshot: 2.0, auto: false,
  },
  kukri: {
    id: 'kukri', name: 'Kukri', type: 'melee', ammo: null, rarity: 'common', price: null,
    damage: 45, rpm: 80, reload: 0, range: 2.2, mag: 0, spread: 0, recoil: 0, pellets: 1, headshot: 1.0, auto: false,
  },
});

// Every gun that can spawn as loot (no melee).
export const LOOT_GUNS = Object.freeze(['ar7_vajra', 'ar3_shakti', 'ar5_garuda', 'sm4_bichhu', 'm1887']);

// Ammo is unlimited for real players, so it is no longer found as loot.
export const UNLIMITED_AMMO = 999;

export const ITEMS = Object.freeze({
  medkit: { id: 'medkit', name: 'Medkit', kind: 'heal', heal: 75, useTime: 4.0, stack: 10, fixed: true },
  bandage: { id: 'bandage', name: 'Bandage', kind: 'heal', heal: 15, useTime: 1.5, stack: 10 },
  energy_drink: { id: 'energy_drink', name: 'Energy Drink', kind: 'boost', heal: 25, useTime: 2.5, stack: 6 },
  frag_grenade: { id: 'frag_grenade', name: 'Frag Grenade', kind: 'grenade', damage: 85, radius: 6, fuse: 3.0, stack: 5 },
  smoke_grenade: { id: 'smoke_grenade', name: 'Smoke Grenade', kind: 'grenade', damage: 0, radius: 8, fuse: 2.0, stack: 5 },
  vest_1: { id: 'vest_1', name: 'Armor Lv.1', kind: 'armor', armor: 40, reduction: 0.25 },
  vest_2: { id: 'vest_2', name: 'Armor Lv.2', kind: 'armor', armor: 80, reduction: 0.4 },
  vest_3: { id: 'vest_3', name: 'Armor Lv.3', kind: 'armor', armor: 120, reduction: 0.55 },
  helmet_1: { id: 'helmet_1', name: 'Helmet Lv.1', kind: 'helmet', reduction: 0.3 },
  helmet_2: { id: 'helmet_2', name: 'Helmet Lv.2', kind: 'helmet', reduction: 0.45 },
  helmet_3: { id: 'helmet_3', name: 'Helmet Lv.3', kind: 'helmet', reduction: 0.6 },
  backpack_1: { id: 'backpack_1', name: 'Backpack Lv.1', kind: 'backpack', slots: 8 },
  backpack_2: { id: 'backpack_2', name: 'Backpack Lv.2', kind: 'backpack', slots: 12 },
  backpack_3: { id: 'backpack_3', name: 'Backpack Lv.3', kind: 'backpack', slots: 16 },
});

export const ATTACHMENTS = Object.freeze({
  red_dot: { id: 'red_dot', name: 'Red Dot Sight', slot: 'sight', zoom: 1.2 },
  scope_4x: { id: 'scope_4x', name: '4x Scope', slot: 'sight', zoom: 4 },
  scope_8x: { id: 'scope_8x', name: '8x Scope', slot: 'sight', zoom: 8 },
  suppressor: { id: 'suppressor', name: 'Suppressor', slot: 'muzzle', soundMult: 0.3 },
  ext_mag: { id: 'ext_mag', name: 'Extended Magazine', slot: 'mag', magMult: 1.4 },
  foregrip: { id: 'foregrip', name: 'Vertical Foregrip', slot: 'grip', recoilMult: 0.8 },
});

export function weaponList() {
  return Object.values(WEAPONS);
}
