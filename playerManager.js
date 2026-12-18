import { buildCard } from './inventory.js';

/**
 * Tracks which accounts are online and which socket belongs to them.
 * One live socket per account: a new login replaces the old one (prevents duplicate entries).
 */
export class PlayerManager {
  constructor(io, db) {
    this.io = io;
    this.db = db;
    this.byUser = new Map(); // userId -> { userId, playerId, socketId }
    this.byPlayerId = new Map(); // playerId -> userId
  }

  attach(socket, userRow) {
    const existing = this.byUser.get(userRow.id);
    if (existing && existing.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(existing.socketId);
      if (old) {
        old.emit('session:replaced', { message: 'You logged in from another device.' });
        old.data.replaced = true;
        old.disconnect(true);
      }
    }
    this.byUser.set(userRow.id, { userId: userRow.id, playerId: userRow.player_id, socketId: socket.id });
    this.byPlayerId.set(userRow.player_id, userRow.id);
  }

  /** Returns true if this socket was the active one for the account. */
  detach(socket) {
    const uid = socket.data.userId;
    if (uid == null) return false;
    const rec = this.byUser.get(uid);
    if (!rec || rec.socketId !== socket.id) return false;
    this.byUser.delete(uid);
    this.byPlayerId.delete(rec.playerId);
    return true;
  }

  isOnline(userId) { return this.byUser.has(userId); }

  userIdByPlayerId(playerId) { return this.byPlayerId.get(String(playerId)) ?? null; }

  socketOf(userId) {
    const rec = this.byUser.get(userId);
    return rec ? this.io.sockets.sockets.get(rec.socketId) ?? null : null;
  }

  emitTo(userId, event, payload) {
    const s = this.socketOf(userId);
    if (s) s.emit(event, payload);
  }

  card(userId) {
    const row = this.db.getUserById(userId);
    return row ? { ...buildCard(row), online: this.isOnline(userId) } : null;
  }

  get onlineCount() { return this.byUser.size; }
}
