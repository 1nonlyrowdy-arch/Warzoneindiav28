// Socket.IO connection wrapper: promise-based requests, auto reconnect, latency measurement.
// Gameplay synchronisation (movement, shooting, loot) is layered onto this in Phases 4-6.
import { C2S, S2C, G2C } from '/shared/events.js';
import { SERVER_URL } from './api.js';

const listeners = new Map();
let socket = null;
let pingTimer = null;

function emitLocal(name, payload) {
  for (const fn of listeners.get(name) ?? []) {
    try { fn(payload); } catch (e) { console.error(`[net] handler for ${name} failed`, e); }
  }
}

export const net = {
  get connected() { return !!socket?.connected; },

  on(name, fn) {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(fn);
    return () => listeners.get(name)?.delete(fn);
  },

  /** Resolves once connected. Rejects with Error('AUTH_REQUIRED') if the token is invalid. */
  connect(token) {
    this.disconnect();
    if (typeof window.io !== 'function') return Promise.reject(new Error('Socket.IO client failed to load.'));
    return new Promise((resolve, reject) => {
      let settled = false;
      socket = window.io(SERVER_URL || undefined, {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelay: 800,
        reconnectionDelayMax: 5000,
        timeout: 10000,
      });

      socket.on('connect', () => {
        if (!settled) { settled = true; resolve(); }
        emitLocal('connected', null);
        this.startPing();
      });
      socket.on('connect_error', (err) => {
        if (err?.message === 'AUTH_REQUIRED') {
          socket.disconnect();
          if (!settled) { settled = true; reject(new Error('AUTH_REQUIRED')); } else emitLocal('auth-failed', null);
          return;
        }
        if (!settled) emitLocal('reconnecting', null);
      });
      socket.on('disconnect', (reason) => {
        this.stopPing();
        emitLocal('disconnected', reason);
      });
      socket.io.on('reconnect_attempt', () => emitLocal('reconnecting', null));

      for (const ev of Object.values(S2C)) socket.on(ev, (payload) => emitLocal(ev, payload));
      for (const ev of Object.values(G2C)) socket.on(ev, (payload) => emitLocal(ev, payload));

      setTimeout(() => {
        if (!settled) { settled = true; reject(new Error('Connection timed out.')); }
      }, 12000);
    });
  },

  disconnect() {
    this.stopPing();
    if (socket) { socket.removeAllListeners(); socket.disconnect(); socket = null; }
  },

  /** emit with acknowledgement; always resolves ({ ok:false, error } on failure). */
  request(event, payload = {}, timeoutMs = 8000) {
    return new Promise((resolve) => {
      if (!socket?.connected) { resolve({ ok: false, error: 'Not connected to the server.' }); return; }
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; resolve({ ok: false, error: 'Server did not respond.' }); } }, timeoutMs);
      socket.emit(event, payload, (res) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        resolve(res ?? { ok: false, error: 'Empty response.' });
      });
    });
  },

  /** reliable fire-and-forget (shots, reload, switch) */
  emit(event, payload = {}) { if (socket?.connected) socket.emit(event, payload); },

  /** fire-and-forget (used for high-frequency in-match input) */
  send(event, payload = {}) { if (socket?.connected) socket.volatile.emit(event, payload); },

  startPing() {
    this.stopPing();
    const ping = async () => {
      const t0 = performance.now();
      const r = await this.request(C2S.NET_PING, {}, 4000);
      emitLocal('latency', r.ok ? Math.round(performance.now() - t0) : null);
    };
    ping();
    pingTimer = setInterval(ping, 4000);
  },

  stopPing() {
    clearInterval(pingTimer);
    pingTimer = null;
  },
};
