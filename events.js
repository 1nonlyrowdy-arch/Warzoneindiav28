// Socket.IO event names shared by client and server. Never hard-code strings elsewhere.

export const C2S = Object.freeze({
  NET_PING: 'net:ping',
  PROFILE_GET: 'profile:get',
  PROFILE_AVATAR: 'profile:avatar',
  SETTINGS_SAVE: 'settings:save',
  SHOP_BUY: 'shop:buy',
  SKIN_EQUIP: 'skin:equip',
  WEAPON_EQUIP: 'weapon:equip',
  CHARACTER_SET: 'character:set',

  FRIENDS_LIST: 'friends:list',
  FRIENDS_REQUEST: 'friends:request',
  FRIENDS_RESPOND: 'friends:respond',
  FRIENDS_REMOVE: 'friends:remove',

  PARTY_GET: 'party:get',
  PARTY_INVITE: 'party:invite',
  PARTY_RESPOND: 'party:respond',
  PARTY_LEAVE: 'party:leave',
  PARTY_KICK: 'party:kick',
  PARTY_SET_MODE: 'party:setMode',

  QUEUE_JOIN: 'queue:join',
  QUEUE_LEAVE: 'queue:leave',

  LOBBY_EMOTE: 'lobby:emote', // play an emote on the lobby stage (party mates see it)

  // custom rooms (friends-only CS rooms, like Free Fire)
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  ROOM_SETTINGS: 'room:settings',
  ROOM_SWAP: 'room:swap', // move yourself to the other team
  ROOM_INVITE: 'room:invite',
  ROOM_START: 'room:start',
  ROOM_GET: 'room:get',
});

export const S2C = Object.freeze({
  PROFILE_UPDATE: 'profile:update',
  FRIENDS_UPDATE: 'friends:update',
  PARTY_UPDATE: 'party:update',
  PARTY_INVITE: 'party:invite',
  PARTY_INVITE_CANCEL: 'party:inviteCancel',
  QUEUE_STATUS: 'queue:status',
  MATCH_READY: 'match:ready',
  SESSION_REPLACED: 'session:replaced',
  TOAST: 'toast',
  LOBBY_EMOTE: 'lobby:emoteOn', // a party mate played an emote on the lobby stage
  ROOM_UPDATE: 'room:update', // custom room state (null = you are no longer in a room)
  ROOM_INVITE: 'room:invited', // a friend invited you to a custom room
});

// ---------- in-match events ----------
export const C2G = Object.freeze({
  READY: 'g:ready', // client finished loading the map
  JUMP: 'g:jump', // leave the airplane
  CHUTE: 'g:chute', // open parachute
  MOVE: 'g:move', // position / look / pose at ~15 Hz
  SHOOT: 'g:shoot',
  RELOAD: 'g:reload',
  SWITCH: 'g:switch',
  PICKUP: 'g:pickup',
  DROP: 'g:drop',
  USE: 'g:use',
  THROW: 'g:throw',
  GLOO: 'g:gloo',
  SKILL: 'g:skill',
  EMOTE: 'g:emote',
  REVIVE: 'g:revive',
  ATTACH: 'g:attach',
  DETACH: 'g:detach',
  CRATE_OPEN: 'g:crateOpen',
  CRATE_TAKE: 'g:crateTake',
  SETTINGS: 'g:settings',
  LEAVE: 'g:leave',
  VOICE: 'g:voice', // WebRTC voice signalling
});

export const G2C = Object.freeze({
  INIT: 'g:init',
  SNAP: 'g:snap',
  YOU: 'g:you',
  PHASE: 'g:phase',
  CORRECT: 'g:corr',
  SHOT: 'g:shot',
  HIT: 'g:hit',
  DAMAGED: 'g:dmg',
  KILL: 'g:kill',
  DOWN: 'g:down',
  REVIVED: 'g:revived',
  LOOT_ADD: 'g:loot+',
  LOOT_DEL: 'g:loot-',
  LOOT_SET: 'g:loot~',
  CRATE_ADD: 'g:crate+',
  CRATE_DEL: 'g:crate-',
  CRATE_SET: 'g:crate~',
  GLOO_ADD: 'g:gloo+',
  GLOO_DEL: 'g:gloo-',
  GLOO_HP: 'g:gloo~',
  EMOTE: 'g:emoteOn',
  SKILL: 'g:skillOn',
  SKILL_END: 'g:skillOff',
  NADE: 'g:nade',
  BOOM: 'g:boom',
  USING: 'g:using',
  END: 'g:end',
  ALIVE: 'g:alive',
  MSG: 'g:msg',
  VOICE: 'g:voiceMsg',
  CS: 'g:cs', // Clash Squad round flow: round start / live / round end / spawn
});
