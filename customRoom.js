// Custom rooms (like Free Fire): a player creates a private Clash Squad room, shares the 6-digit room code
// (or invites a friend directly), friends join, the host starts. Default is a 1v1 with a real friend.
//
// A room lives only in memory while it is waiting in the lobby. "Start" turns it into a normal CS match
// (GameRoom) through the `startMatch` hook. Custom matches never pay rewards (no friend farming).
import { randomBytes, randomInt } from 'node:crypto';
import { S2C } from '../shared/events.js';
import { CS, CS_ARENAS } from '../shared/cs.js';
import { ENVIRONMENTS } from '../shared/config.js';

export const ROOM_SIZES = Object.freeze([1, 2, 4]); // players per team: 1v1, 2v2, 4v4
const rid = () => randomBytes(6).toString('hex');
const ARENA_IDS = new Set(CS_ARENAS.map((a) => a.id));

export class CustomRooms {
  /**
   * @param o.players   PlayerManager
   * @param o.friends   FriendsService (areFriends)
   * @param o.isBusy    (userId) => true while queued or inside a running match
   * @param o.startMatch(match) builds the GameRoom and tells the players
   */
  constructor({ players, friends, isBusy, startMatch, now = () => Date.now() }) {
    this.players = players;
    this.friends = friends;
    this.isBusy = isBusy;
    this.startMatch = startMatch;
    this.now = now;
    this.rooms = new Map(); // code -> room
    this.roomOfUser = new Map(); // userId -> code
    this.grace = new Map(); // userId -> Timeout (disconnect grace)
    this.timer = null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.#sweep(), 30_000);
    this.timer.unref?.();
  }

  stop() { clearInterval(this.timer); this.timer = null; }

  has(userId) { return this.roomOfUser.has(userId); }

  get(userId) { return this.rooms.get(this.roomOfUser.get(userId)) ?? null; }

  #newCode() {
    for (let i = 0; i < 50; i += 1) {
      const c = String(randomInt(100000, 1000000));
      if (!this.rooms.has(c)) return c;
    }
    return rid().slice(0, 8);
  }

  serialize(room) {
    const members = room.members.map((m) => {
      const c = this.players.card(m.userId);
      return c ? { id: c.id, username: c.username, avatar: c.avatar, level: c.level, team: m.team, host: m.userId === room.hostId } : null;
    }).filter(Boolean);
    const total = room.teamSize * 2;
    return {
      code: room.code, host: this.players.card(room.hostId)?.id ?? null,
      teamSize: room.teamSize, arena: room.arena, env: room.env, bots: room.bots,
      members, capacity: total, rounds: CS.ROUNDS, wins: CS.WINS,
      canStart: members.some((m) => m.team === 1) && members.some((m) => m.team === 2),
    };
  }

  #broadcast(room) {
    for (const m of room.members) this.players.emitTo(m.userId, S2C.ROOM_UPDATE, this.serialize(room));
  }

  /** The state a user should see right now (null when they are not in a room). */
  stateOf(userId) {
    const r = this.get(userId);
    return r ? this.serialize(r) : null;
  }

  #validate(p, base) {
    const out = { ...base };
    if (p.teamSize !== undefined) {
      const n = Number(p.teamSize);
      if (!ROOM_SIZES.includes(n)) return { error: 'Choose 1v1, 2v2 or 4v4.' };
      out.teamSize = n;
    }
    if (p.arena !== undefined) {
      if (!ARENA_IDS.has(p.arena)) return { error: 'Unknown map.' };
      out.arena = p.arena;
    }
    if (p.env !== undefined) {
      if (!ENVIRONMENTS[p.env]) return { error: 'Invalid environment.' };
      out.env = p.env;
    }
    if (p.bots !== undefined) out.bots = p.bots === true;
    return { value: out };
  }

  create(userId, p = {}) {
    if (this.has(userId)) return { ok: false, error: 'You are already in a room.' };
    if (this.isBusy(userId)) return { ok: false, error: 'Finish your search or match first.' };
    const v = this.#validate(p, { teamSize: 1, arena: CS_ARENAS[0].id, env: 'day', bots: false });
    if (v.error) return { ok: false, error: v.error };
    const room = { code: this.#newCode(), hostId: userId, ...v.value, members: [{ userId, team: 1 }], createdAt: this.now() };
    this.rooms.set(room.code, room);
    this.roomOfUser.set(userId, room.code);
    this.#broadcast(room);
    return { ok: true, room: this.serialize(room) };
  }

  join(userId, codeIn) {
    const code = String(codeIn ?? '').trim();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'Room not found. Check the code.' };
    if (room.members.some((m) => m.userId === userId)) return { ok: true, room: this.serialize(room) };
    if (this.has(userId)) return { ok: false, error: 'Leave your current room first.' };
    if (this.isBusy(userId)) return { ok: false, error: 'Finish your search or match first.' };
    const count = (t) => room.members.filter((m) => m.team === t).length;
    const open = [1, 2].filter((t) => count(t) < room.teamSize).sort((a, b) => count(a) - count(b) || a - b); // emptier team first (so a 1v1 joiner lands opposite the host), ties -> team 1
    if (!open.length) return { ok: false, error: 'Room is full.' };
    room.members.push({ userId, team: open[0] });
    this.roomOfUser.set(userId, code);
    this.#broadcast(room);
    return { ok: true, room: this.serialize(room) };
  }

  leave(userId, reason = 'left') {
    const room = this.get(userId);
    if (!room) return { ok: false, error: 'You are not in a room.' };
    clearTimeout(this.grace.get(userId)); this.grace.delete(userId);
    room.members = room.members.filter((m) => m.userId !== userId);
    this.roomOfUser.delete(userId);
    this.players.emitTo(userId, S2C.ROOM_UPDATE, null);
    if (!room.members.length) { this.rooms.delete(room.code); return { ok: true, reason }; }
    if (room.hostId === userId) room.hostId = room.members[0].userId;
    this.#broadcast(room);
    return { ok: true, reason };
  }

  settings(userId, p = {}) {
    const room = this.get(userId);
    if (!room) return { ok: false, error: 'You are not in a room.' };
    if (room.hostId !== userId) return { ok: false, error: 'Only the host can change settings.' };
    const v = this.#validate(p, { teamSize: room.teamSize, arena: room.arena, env: room.env, bots: room.bots });
    if (v.error) return { ok: false, error: v.error };
    const count = (t) => room.members.filter((m) => m.team === t).length;
    if (count(1) > v.value.teamSize || count(2) > v.value.teamSize) return { ok: false, error: 'Too many players for that size. Ask someone to leave first.' };
    Object.assign(room, v.value);
    this.#broadcast(room);
    return { ok: true, room: this.serialize(room) };
  }

  swap(userId) {
    const room = this.get(userId);
    if (!room) return { ok: false, error: 'You are not in a room.' };
    const me = room.members.find((m) => m.userId === userId);
    const to = me.team === 1 ? 2 : 1;
    if (room.members.filter((m) => m.team === to).length >= room.teamSize) return { ok: false, error: 'The other team is full.' };
    me.team = to;
    this.#broadcast(room);
    return { ok: true };
  }

  invite(userId, targetPlayerId) {
    const room = this.get(userId);
    if (!room) return { ok: false, error: 'Create a room first.' };
    const toId = this.players.userIdByPlayerId(targetPlayerId);
    if (toId == null || !this.friends.areFriends(userId, toId)) return { ok: false, error: 'You can only invite online friends.' };
    if (this.has(toId)) return { ok: false, error: 'That player is already in a room.' };
    if (this.isBusy(toId)) return { ok: false, error: 'That player is busy.' };
    if (room.members.length >= room.teamSize * 2) return { ok: false, error: 'Room is full.' };
    this.players.emitTo(toId, S2C.ROOM_INVITE, { code: room.code, from: this.players.card(userId), teamSize: room.teamSize, arena: room.arena });
    return { ok: true };
  }

  /** Host presses START: turns the waiting room into a Clash Squad match. */
  start(userId) {
    const room = this.get(userId);
    if (!room) return { ok: false, error: 'You are not in a room.' };
    if (room.hostId !== userId) return { ok: false, error: 'Only the host can start.' };
    room.members = room.members.filter((m) => this.players.isOnline(m.userId));
    if (!room.members.some((m) => m.team === 1) || !room.members.some((m) => m.team === 2)) {
      return { ok: false, error: 'Need at least one player on each team.' };
    }
    if (room.members.some((m) => this.isBusy(m.userId))) return { ok: false, error: 'A player is busy in another match.' };

    const teams = [1, 2].map((id) => ({ id, members: room.members.filter((m) => m.team === id).map((m) => m.userId) }));
    const realIds = room.members.map((m) => m.userId);
    const botCount = room.bots ? room.teamSize * 2 - realIds.length : 0;
    const match = {
      id: rid(), mode: 'cs', env: room.env, teamSize: room.teamSize, targetPlayers: room.teamSize * 2, botCount,
      gameType: 'cs', arena: room.arena, custom: true, createdAt: this.now(),
      players: room.members.map((m) => ({ userId: m.userId, teamId: m.team })), teams,
    };
    // the waiting room is over: everybody leaves it
    this.rooms.delete(room.code);
    for (const m of room.members) { this.roomOfUser.delete(m.userId); this.players.emitTo(m.userId, S2C.ROOM_UPDATE, null); }
    this.startMatch(match);
    return { ok: true };
  }

  /** Socket dropped: give the player 20 s to come back before they are removed from the waiting room. */
  onDisconnect(userId) {
    if (!this.has(userId)) return;
    clearTimeout(this.grace.get(userId));
    const t = setTimeout(() => {
      this.grace.delete(userId);
      if (!this.players.isOnline(userId)) this.leave(userId, 'disconnected');
    }, 20_000);
    t.unref?.();
    this.grace.set(userId, t);
  }

  onReconnect(userId) {
    const t = this.grace.get(userId);
    if (t) { clearTimeout(t); this.grace.delete(userId); }
    const room = this.get(userId);
    if (room) this.players.emitTo(userId, S2C.ROOM_UPDATE, this.serialize(room));
  }

  #sweep() {
    const cutoff = this.now() - CS.CUSTOM_IDLE_SEC * 1000;
    for (const room of [...this.rooms.values()]) {
      if (room.createdAt >= cutoff) continue;
      for (const m of [...room.members]) this.leave(m.userId, 'expired');
    }
  }
}
