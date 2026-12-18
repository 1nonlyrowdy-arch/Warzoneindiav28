// REST client for authentication + session token storage.
// Tip: if the client is hosted separately from the server, set <meta name="wz-server" content="https://your-server">.

export const SERVER_URL = (document.querySelector('meta[name="wz-server"]')?.content || '').replace(/\/$/, '');
const KEY = 'wz_token';

export const session = {
  get token() {
    return localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || '';
  },
  save(token, remember) {
    this.clear();
    (remember ? localStorage : sessionStorage).setItem(KEY, token);
  },
  clear() {
    try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
  },
};

async function request(path, { method = 'GET', body, token } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${SERVER_URL}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON error page */ }
    if (!data) return { ok: false, status: res.status, error: `Server error (${res.status}).` };
    return { status: res.status, ...data };
  } catch (e) {
    return { ok: false, status: 0, error: e.name === 'AbortError' ? 'Server took too long to respond.' : 'Cannot reach the server. Check your internet connection.' };
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  register: (username, password, avatar, remember) => request('/api/auth/register', { method: 'POST', body: { username, password, avatar, remember } }),
  login: (username, password, remember) => request('/api/auth/login', { method: 'POST', body: { username, password, remember } }),
  me: (token) => request('/api/auth/me', { token }),
  logout: (token) => request('/api/auth/logout', { method: 'POST', token }),
};
