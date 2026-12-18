// Owns every running match: creates rooms from matchmaker results, ticks them, routes game events
// by user id and applies the rewards to the database when a player's match is over.
import { S2C } from '../shared/events.js';
import { applyBooyahBonus } from './royale.js';
import { C2G } from '../shared/events.js';
import { TICK_HZ } from '../shared/game.js';
import { rankFromRp } from '../shared/config.js';
import { buildProfile } from './inventory.js';
import { GameRoom } from './gameRoom.js';

const GAME_EVENTS = new Set(Object.values(C2G));

export class RoomManager {
  constructor({ players, db, cfg = {} }) {
    this.players = players;
    this.db = db;
    this.cfg = cfg;
    this.rooms = new Map();
    this.roomOfUser = new Map();
    this.timer = null;
    this.last = Date.now();
  }

  start() {
    this.last = Date.now();
    this.timer = setInterval(() => this.#loop(), 1000 / TICK_HZ);
    this.timer.unref?.();
  }

  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  inMatch(userId) {
    const r = this.roomOfUser.get(userId);
    return !!r && r.phase !== 'ended' && !!r.byUser.get(userId) && !r.byUser.get(userId).finished;
  }

  /** Called with the formed match from the matchmaker. */
  create(match) {
    const humans = [];
    for (const p of match.players) {
      const row = this.db.getUserById(p.userId);
      if (!row) continue;
      const prof = buildProfile(this.db, row);
      humans.push({
        userId: p.userId, teamId: p.teamId,
        profile: { username: prof.username, avatar: prof.avatar, skin: prof.skin, character: prof.character, level: prof.level, weapon: prof.weapon, settings: prof.settings },
      });
    }
    if (!humans.length) return null;
    const room = new GameRoom({
      id: match.id, mode: match.mode, env: match.env, mapId: match.bmap, teamSize: match.teamSize, target: match.targetPlayers,
      humans, botCount: match.botCount, cfg: this.cfg,
      cs: match.gameType === 'cs' ? { arena: match.arena, custom: !!match.custom } : null,
      emit: { to: (uid, ev, payload) => this.players.emitTo(uid, ev, payload) },
      hooks: {
        onFinish: (uid, result) => this.#applyResult(uid, result),
        onEmpty: (r) => this.#remove(r),
      },
    });
    this.rooms.set(room.id, room);
    for (const h of humans) this.roomOfUser.set(h.userId, room);
    return room;
  }

  #applyResult(userId, r) {
    const before = this.db.getUserById(userId);
    if (!before) return null;
    if (r.custom) { // friend matches: only the win diamonds, no xp/gold/rank/stats
      if (r.rewards?.diamonds) {
        this.db.addRewards(userId, { gold: 0, xp: 0, diamonds: r.rewards.diamonds });
        const sock = this.players.socketOf(userId);
        if (sock) sock.emit(S2C.PROFILE_UPDATE, buildProfile(this.db, this.db.getUserById(userId)));
      }
      return null;
    }
    if (!r.cs) applyBooyahBonus(r); // +2000 diamonds for a battle royale win (shown on the end screen, paid below)
    const rpBefore = before.rp || 0;
    this.db.transaction(() => {
      this.db.addRewards(userId, { gold: r.rewards.gold, xp: r.rewards.xp, diamonds: r.rewards.diamonds ?? 0 });
      this.db.addStats(userId, { matches: 1, wins: r.won ? 1 : 0, kills: r.kills, deaths: r.won ? 0 : 1 });
      this.db.addRp(userId, r.rewards.rp);
    });
    const after = this.db.getUserById(userId);
    const rankBefore = rankFromRp(rpBefore);
    const rankAfter = rankFromRp(after.rp || 0);
    const sock = this.players.socketOf(userId);
    if (sock) sock.emit(S2C.PROFILE_UPDATE, buildProfile(this.db, after));
    return { before: rankBefore, after: rankAfter, rp: after.rp || 0, levelUp: before.xp !== after.xp };
  }

  #remove(room) {
    if (!this.rooms.has(room.id)) return;
    this.rooms.delete(room.id);
    for (const [uid, r] of this.roomOfUser) if (r === room) this.roomOfUser.delete(uid);
  }

  dispatch(userId, ev, payload, ack) {
    if (!GAME_EVENTS.has(ev)) return ack?.({ ok: false, error: 'Unknown event.' });
    const room = this.roomOfUser.get(userId);
    if (!room) return ack?.({ ok: false, error: 'Not in a match.', code: 'NO_MATCH' });
    return room.handle(userId, ev, payload, ack);
  }

  /** A socket (re)connected: if the player is still in a running match, send them back into it. */
  onConnect(userId) {
    const room = this.roomOfUser.get(userId);
    if (!room || !this.inMatch(userId)) return false;
    const e = room.byUser.get(userId);
    e.connected = true;
    this.players.emitTo(userId, S2C.MATCH_READY, {
      matchId: room.id, mode: room.mode, env: room.env, bmap: room.mapId, resume: true, gameType: room.cs ? 'cs' : 'br', arena: room.cs?.arena.id, custom: !!room.cs?.custom, target: room.targetPlayers,
      teamId: e.team, botCount: room.entities.filter((x) => x.bot).length, realPlayers: room.humans.length, teammates: [],
    });
    return true;
  }

  onDisconnect(userId) {
    const room = this.roomOfUser.get(userId);
    if (room) room.onDisconnect(userId);
  }

  #loop() {
    const now = Date.now();
    let dt = (now - this.last) / 1000;
    this.last = now;
    dt = Math.min(dt, 0.25);
    // fixed 20 Hz steps (catch up at most 3 steps per call)
    const step = 1 / TICK_HZ;
    this.acc = (this.acc ?? 0) + dt;
    let n = 0;
    while (this.acc >= step && n < 3) {
      this.acc -= step; n += 1;
      for (const room of [...this.rooms.values()]) {
        try { room.tick(step); } catch (err) { console.error('[room] tick failed', room.id, err); }
      }
    }
    if (this.acc > step * 3) this.acc = 0;
  }
}
