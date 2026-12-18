import { LIMITS } from '../shared/config.js';
import { S2C } from '../shared/events.js';
import { buildCard } from './inventory.js';

export class FriendsService {
  /**
   * @param db Database
   * @param players PlayerManager
   * @param statusOf (userId) => 'offline' | 'online' | 'party' | 'queue'
   */
  constructor(db, players, statusOf) {
    this.db = db;
    this.players = players;
    this.statusOf = statusOf;
  }

  list(userId) {
    const friends = [];
    const incoming = [];
    const outgoing = [];
    for (const row of this.db.listFriendRows(userId)) {
      const otherId = row.user_a === userId ? row.user_b : row.user_a;
      const other = this.db.getUserById(otherId);
      if (!other) continue;
      const card = { ...buildCard(other), status: this.statusOf(otherId) };
      if (row.status === 'accepted') friends.push(card);
      else if (row.requested_by === userId) outgoing.push(card);
      else incoming.push(card);
    }
    const order = { queue: 0, party: 1, online: 2, offline: 3 };
    friends.sort((a, b) => order[a.status] - order[b.status] || a.username.localeCompare(b.username));
    return { friends, incoming, outgoing };
  }

  notify(userId) {
    if (this.players.isOnline(userId)) this.players.emitTo(userId, S2C.FRIENDS_UPDATE, this.list(userId));
  }

  /** Re-send friend lists to everyone who has `userId` as a friend (presence changed). */
  notifyFriendsOf(userId) {
    for (const row of this.db.listFriendRows(userId)) {
      if (row.status !== 'accepted') continue;
      this.notify(row.user_a === userId ? row.user_b : row.user_a);
    }
  }

  #findTarget(query) {
    const q = String(query ?? '').trim();
    if (!q || q.length > 32) return null;
    return /^\d{8}$/.test(q) ? this.db.getUserByPlayerId(q) : this.db.getUserByName(q);
  }

  request(userId, query) {
    const target = this.#findTarget(query);
    if (!target) return { ok: false, error: 'Player not found.' };
    if (target.id === userId) return { ok: false, error: "You can't add yourself." };
    if (this.db.countFriends(userId) >= LIMITS.FRIENDS_MAX) return { ok: false, error: 'Friend list is full.' };

    const row = this.db.getFriendRow(userId, target.id);
    if (row?.status === 'accepted') return { ok: false, error: 'Already friends.' };
    if (row && row.requested_by === userId) return { ok: false, error: 'Request already sent.' };
    if (row) {
      // They already asked us: treat as acceptance.
      this.db.acceptFriend(userId, target.id);
    } else {
      this.db.insertFriendRequest(userId, target.id);
    }
    this.notify(userId);
    this.notify(target.id);
    return { ok: true, accepted: !!row, username: target.username };
  }

  respond(userId, playerId, accept) {
    const other = this.db.getUserByPlayerId(playerId);
    if (!other) return { ok: false, error: 'Player not found.' };
    const row = this.db.getFriendRow(userId, other.id);
    if (!row || row.status !== 'pending' || row.requested_by === userId) return { ok: false, error: 'No such request.' };
    if (accept) {
      if (this.db.countFriends(userId) >= LIMITS.FRIENDS_MAX) return { ok: false, error: 'Friend list is full.' };
      this.db.acceptFriend(userId, other.id);
    } else {
      this.db.deleteFriend(userId, other.id);
    }
    this.notify(userId);
    this.notify(other.id);
    return { ok: true };
  }

  remove(userId, playerId) {
    const other = this.db.getUserByPlayerId(playerId);
    if (!other) return { ok: false, error: 'Player not found.' };
    if (!this.db.getFriendRow(userId, other.id)) return { ok: false, error: 'Not in your list.' };
    this.db.deleteFriend(userId, other.id);
    this.notify(userId);
    this.notify(other.id);
    return { ok: true };
  }

  areFriends(a, b) {
    return this.db.getFriendRow(a, b)?.status === 'accepted';
  }
}
