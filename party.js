import { randomBytes } from 'node:crypto';
import { LIMITS, MODES, ENVIRONMENTS } from '../shared/config.js';
import { S2C } from '../shared/events.js';

const rid = () => randomBytes(6).toString('hex');

/**
 * Parties (teams formed in the lobby). A party exists only while it has 2+ members.
 * Only the leader chooses mode/environment and starts matchmaking.
 */
export class PartyManager {
  /**
   * @param players PlayerManager
   * @param hooks { onLeaveQueue(userId), isQueued(userId), onChange(userIds) }
   */
  constructor(players, hooks) {
    this.players = players;
    this.hooks = hooks;
    this.parties = new Map(); // partyId -> { id, leaderId, members: [userId], mode, env }
    this.partyOf = new Map(); // userId -> partyId
    this.invites = new Map(); // inviteId -> { id, from, to, partyId|null, timer }
    this.graceTimers = new Map(); // userId -> Timeout (disconnect grace)
  }

  get(userId) {
    const id = this.partyOf.get(userId);
    return id ? this.parties.get(id) ?? null : null;
  }

  /** The users that queue together: the whole party or just this user. */
  teamUnit(userId) {
    return this.get(userId)?.members.slice() ?? [userId];
  }

  serialize(userId) {
    const p = this.get(userId);
    if (!p) return null;
    return {
      id: p.id,
      leader: this.players.db.getUserById(p.leaderId)?.player_id ?? null,
      mode: p.mode,
      env: p.env,
      members: p.members.map((uid) => this.players.card(uid)).filter(Boolean),
    };
  }

  #broadcast(party) {
    for (const uid of party.members) this.players.emitTo(uid, S2C.PARTY_UPDATE, this.serialize(uid));
    this.hooks.onChange?.(party.members);
  }

  sendTo(userId) {
    this.players.emitTo(userId, S2C.PARTY_UPDATE, this.serialize(userId));
  }

  invite(fromId, targetPlayerId) {
    const toId = this.players.userIdByPlayerId(targetPlayerId);
    if (toId == null) return { ok: false, error: 'That player is offline.' };
    if (toId === fromId) return { ok: false, error: "You can't invite yourself." };
    if (this.hooks.isQueued(fromId)) return { ok: false, error: 'Cancel matchmaking first.' };

    const mine = this.get(fromId);
    if (mine && mine.leaderId !== fromId) return { ok: false, error: 'Only the party leader can invite.' };
    if (mine && mine.members.length >= LIMITS.PARTY_MAX) return { ok: false, error: 'Your party is full.' };
    if (this.get(toId)) return { ok: false, error: 'That player is already in a party.' };
    if (this.hooks.isQueued(toId)) return { ok: false, error: 'That player is searching for a match.' };

    for (const inv of this.invites.values()) {
      if (inv.from === fromId && inv.to === toId) return { ok: false, error: 'Invite already sent.' };
    }

    const inv = { id: rid(), from: fromId, to: toId, partyId: mine?.id ?? null, timer: null };
    inv.timer = setTimeout(() => this.#expire(inv.id), LIMITS.PARTY_INVITE_TTL_SEC * 1000);
    inv.timer.unref?.();
    this.invites.set(inv.id, inv);

    this.players.emitTo(toId, S2C.PARTY_INVITE, {
      inviteId: inv.id,
      from: this.players.card(fromId),
      ttl: LIMITS.PARTY_INVITE_TTL_SEC,
    });
    return { ok: true, inviteId: inv.id };
  }

  #expire(inviteId) {
    const inv = this.invites.get(inviteId);
    if (!inv) return;
    this.invites.delete(inviteId);
    this.players.emitTo(inv.to, S2C.PARTY_INVITE_CANCEL, { inviteId });
  }

  respond(userId, inviteId, accept) {
    const inv = this.invites.get(inviteId);
    if (!inv || inv.to !== userId) return { ok: false, error: 'Invite expired.' };
    clearTimeout(inv.timer);
    this.invites.delete(inviteId);
    if (!accept) return { ok: true, declined: true };

    if (!this.players.isOnline(inv.from)) return { ok: false, error: 'The inviter went offline.' };
    if (this.get(userId)) return { ok: false, error: 'Leave your current party first.' };
    if (this.hooks.isQueued(userId)) return { ok: false, error: 'Cancel matchmaking first.' };
    if (this.hooks.isQueued(inv.from)) return { ok: false, error: 'The party is searching for a match.' };

    let party = this.get(inv.from);
    if (!party) {
      party = { id: rid(), leaderId: inv.from, members: [inv.from], mode: 'squad', env: 'day' };
      this.parties.set(party.id, party);
      this.partyOf.set(inv.from, party.id);
    } else if (party.leaderId !== inv.from) {
      // Inviter is no longer leader — still allow joining, they are a member.
    }
    if (party.members.length >= LIMITS.PARTY_MAX) return { ok: false, error: 'Party is full.' };

    party.members.push(userId);
    this.partyOf.set(userId, party.id);
    this.#broadcast(party);
    return { ok: true };
  }

  setMode(userId, mode, env) {
    const party = this.get(userId);
    if (!party) return { ok: false, error: 'Not in a party.' };
    if (party.leaderId !== userId) return { ok: false, error: 'Only the leader can change the mode.' };
    if (this.hooks.isQueued(userId)) return { ok: false, error: 'Cancel matchmaking first.' };
    if (mode !== undefined) {
      if (!MODES[mode]) return { ok: false, error: 'Invalid mode.' };
      party.mode = mode;
    }
    if (env !== undefined) {
      if (!ENVIRONMENTS[env]) return { ok: false, error: 'Invalid environment.' };
      party.env = env;
    }
    this.#broadcast(party);
    return { ok: true };
  }

  leave(userId, reason = 'left') {
    const party = this.get(userId);
    if (!party) return { ok: false, error: 'Not in a party.' };
    this.hooks.onLeaveQueue?.(userId); // cancels the whole party's search
    party.members = party.members.filter((m) => m !== userId);
    this.partyOf.delete(userId);
    this.players.emitTo(userId, S2C.PARTY_UPDATE, null);
    this.#cancelInvitesFor(userId);

    if (party.members.length <= 1) {
      this.#dissolve(party);
    } else {
      if (party.leaderId === userId) party.leaderId = party.members[0];
      this.#broadcast(party);
    }
    this.hooks.onChange?.([userId]);
    return { ok: true, reason };
  }

  kick(leaderId, targetPlayerId) {
    const party = this.get(leaderId);
    if (!party || party.leaderId !== leaderId) return { ok: false, error: 'Only the leader can kick.' };
    const targetId = this.players.userIdByPlayerId(targetPlayerId)
      ?? party.members.find((m) => this.players.db.getUserById(m)?.player_id === String(targetPlayerId));
    if (targetId == null || targetId === leaderId || !party.members.includes(targetId)) {
      return { ok: false, error: 'Player not in your party.' };
    }
    return this.leave(targetId, 'kicked');
  }

  #dissolve(party) {
    for (const uid of party.members) {
      this.partyOf.delete(uid);
      this.players.emitTo(uid, S2C.PARTY_UPDATE, null);
    }
    this.parties.delete(party.id);
    this.hooks.onChange?.(party.members);
  }

  #cancelInvitesFor(userId) {
    for (const inv of [...this.invites.values()]) {
      if (inv.from === userId || inv.to === userId) {
        clearTimeout(inv.timer);
        this.invites.delete(inv.id);
        this.players.emitTo(inv.to, S2C.PARTY_INVITE_CANCEL, { inviteId: inv.id });
      }
    }
  }

  /** Socket dropped. Give the player 20s to reconnect before removing them from the party. */
  onDisconnect(userId) {
    this.#cancelInvitesFor(userId);
    if (!this.get(userId)) return;
    clearTimeout(this.graceTimers.get(userId));
    const t = setTimeout(() => {
      this.graceTimers.delete(userId);
      if (!this.players.isOnline(userId)) this.leave(userId, 'disconnected');
    }, 20_000);
    t.unref?.();
    this.graceTimers.set(userId, t);
  }

  onReconnect(userId) {
    const t = this.graceTimers.get(userId);
    if (t) { clearTimeout(t); this.graceTimers.delete(userId); }
    this.sendTo(userId);
  }
}
