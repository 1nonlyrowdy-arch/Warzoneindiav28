import { C2S, C2G, S2C } from '../shared/events.js';
import { MODES, ENVIRONMENTS } from '../shared/config.js';
import { registerRoyaleHandlers } from './royale.js';
import { buildProfile, setAvatar, equipSkin, equipWeapon, buyItem, validateSettingsInput, setCharacter } from './inventory.js';

const str = (v, max = 64) => (typeof v === 'string' && v.length <= max ? v : '');

/** Wraps a handler so a thrown error never crashes the server and the client always gets an ack. */
function safe(name, fn) {
  return (payload, cb) => {
    const ack = typeof cb === 'function' ? cb : () => {};
    try {
      const out = fn(payload ?? {}, ack);
      if (out !== undefined) ack(out);
    } catch (e) {
      console.error(`[socket] ${name} failed`, e);
      ack({ ok: false, error: 'Server error.' });
    }
  };
}

export function registerHandlers(io, socket, ctx) {
  const { db, players, parties, friends, matchmaker, rooms, customRooms } = ctx;
  const uid = socket.data.userId;

  const pushProfile = () => {
    const row = db.getUserById(uid);
    if (row) socket.emit(S2C.PROFILE_UPDATE, buildProfile(db, row));
  };
  const profileReply = (extra = {}) => {
    const row = db.getUserById(uid);
    return { ok: true, profile: buildProfile(db, row), ...extra };
  };

  socket.on(C2S.NET_PING, safe('net:ping', () => ({ ok: true, t: Date.now() })));
  socket.on(C2S.PROFILE_GET, safe('profile:get', () => profileReply()));

  socket.on(C2S.PROFILE_AVATAR, safe('profile:avatar', (p) => {
    const r = setAvatar(db, uid, str(p.avatar, 24));
    if (!r.ok) return r;
    friends.notifyFriendsOf(uid);
    parties.sendTo(uid);
    return profileReply();
  }));

  socket.on(C2S.SETTINGS_SAVE, safe('settings:save', (p) => {
    db.setSettings(uid, validateSettingsInput(p.settings));
    return { ok: true };
  }));

  socket.on(C2S.SHOP_BUY, safe('shop:buy', (p) => {
    const r = buyItem(db, uid, str(p.kind, 12), str(p.id, 40));
    if (!r.ok) return r;
    return profileReply();
  }));

  socket.on(C2S.SKIN_EQUIP, safe('skin:equip', (p) => {
    const r = equipSkin(db, uid, str(p.id, 80));
    if (!r.ok) return r;
    parties.sendTo(uid);
    return profileReply();
  }));

  socket.on(C2S.WEAPON_EQUIP, safe('weapon:equip', (p) => {
    const r = equipWeapon(db, uid, str(p.id, 40));
    if (!r.ok) return r;
    return profileReply();
  }));

  socket.on(C2S.CHARACTER_SET, safe('character:set', (p) => {
    const r = setCharacter(db, uid, str(p.id, 16));
    if (!r.ok) return r;
    parties.sendTo(uid);
    return profileReply();
  }));

  // ----- friends -----
  socket.on(C2S.FRIENDS_LIST, safe('friends:list', () => ({ ok: true, ...friends.list(uid) })));
  socket.on(C2S.FRIENDS_REQUEST, safe('friends:request', (p) => friends.request(uid, str(p.query, 32))));
  socket.on(C2S.FRIENDS_RESPOND, safe('friends:respond', (p) => friends.respond(uid, str(p.id, 16), p.accept === true)));
  socket.on(C2S.FRIENDS_REMOVE, safe('friends:remove', (p) => friends.remove(uid, str(p.id, 16))));

  // ----- party -----
  socket.on(C2S.PARTY_GET, safe('party:get', () => ({ ok: true, party: parties.serialize(uid) })));

  socket.on(C2S.PARTY_INVITE, safe('party:invite', (p) => {
    const target = str(p.id, 16);
    const targetUid = players.userIdByPlayerId(target);
    if (targetUid == null || !friends.areFriends(uid, targetUid)) {
      return { ok: false, error: 'You can only invite online friends.' };
    }
    return parties.invite(uid, target);
  }));

  socket.on(C2S.PARTY_RESPOND, safe('party:respond', (p) => parties.respond(uid, str(p.inviteId, 24), p.accept === true)));
  socket.on(C2S.PARTY_LEAVE, safe('party:leave', () => parties.leave(uid)));
  socket.on(C2S.PARTY_KICK, safe('party:kick', (p) => parties.kick(uid, str(p.id, 16))));
  socket.on(C2S.PARTY_SET_MODE, safe('party:setMode', (p) => {
    const mode = p.mode === undefined ? undefined : str(p.mode, 8);
    const env = p.env === undefined ? undefined : str(p.env, 8);
    return parties.setMode(uid, mode, env);
  }));

  // ----- matchmaking -----
  socket.on(C2S.QUEUE_JOIN, safe('queue:join', (p) => {
    const mode = str(p.mode, 8);
    const env = str(p.env, 8);
    if (!MODES[mode] || !ENVIRONMENTS[env]) return { ok: false, error: 'Invalid mode.' };
    if (rooms.inMatch(uid)) return { ok: false, error: 'You are already in a match.' };
    if (customRooms.has(uid)) return { ok: false, error: 'Leave your custom room first.' };
    return matchmaker.join(uid, mode, env, str(p.map, 16), str(p.bmap, 12));
  }));
  socket.on(C2S.QUEUE_LEAVE, safe('queue:leave', () => ({ ok: true, wasQueued: matchmaker.leave(uid) })));

  // ----- custom rooms (friends-only Clash Squad) -----
  const roomOpts = (p) => ({
    teamSize: p.teamSize === undefined ? undefined : Number(p.teamSize),
    arena: p.arena === undefined ? undefined : str(p.arena, 16),
    env: p.env === undefined ? undefined : str(p.env, 8),
    bots: p.bots === undefined ? undefined : p.bots === true,
  });
  socket.on(C2S.ROOM_CREATE, safe('room:create', (p) => customRooms.create(uid, roomOpts(p))));
  socket.on(C2S.ROOM_JOIN, safe('room:join', (p) => customRooms.join(uid, str(p.code, 10))));
  socket.on(C2S.ROOM_LEAVE, safe('room:leave', () => customRooms.leave(uid)));
  socket.on(C2S.ROOM_SETTINGS, safe('room:settings', (p) => customRooms.settings(uid, roomOpts(p))));
  socket.on(C2S.ROOM_SWAP, safe('room:swap', () => customRooms.swap(uid)));
  socket.on(C2S.ROOM_INVITE, safe('room:invite', (p) => customRooms.invite(uid, str(p.id, 16))));
  socket.on(C2S.ROOM_START, safe('room:start', () => customRooms.start(uid)));
  socket.on(C2S.ROOM_GET, safe('room:get', () => ({ ok: true, room: customRooms.stateOf(uid) })));

  // ----- in-match events (validated inside the room) -----
  for (const ev of Object.values(C2G)) {
    socket.on(ev, safe(ev, (p, ack) => { rooms.dispatch(uid, ev, p && typeof p === 'object' ? p : {}, ack); }));
  }

  // ----- royale events: lobby emote sharing -----
  registerRoyaleHandlers(socket, ctx);

  // Initial state for the freshly connected client.
  pushProfile();
  parties.onReconnect(uid);
  customRooms.onReconnect(uid);
  socket.emit(S2C.FRIENDS_UPDATE, friends.list(uid));
}
