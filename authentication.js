import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { LIMITS, AVATARS, STARTER } from '../shared/config.js';
import { CFG } from './config.js';
import { buildProfile, isValidAvatar, starterItems } from './inventory.js';

const scrypt = promisify(scryptCb);
const USERNAME_RE = /^[A-Za-z0-9_]+$/;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEYLEN = 64;

// ---------- password hashing (never stored in plain text) ----------
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, SCRYPT_PARAMS);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  const actual = await scrypt(password, salt, expected.length, SCRYPT_PARAMS);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Used so that "unknown user" takes as long as "wrong password".
let dummyHashPromise = null;
function dummyHash() {
  dummyHashPromise ??= hashPassword('dummy-password-for-timing');
  return dummyHashPromise;
}

// ---------- validation ----------
export function validateCredentials(username, password) {
  if (typeof username !== 'string' || typeof password !== 'string') return 'Username and password are required.';
  if (username.length < LIMITS.USERNAME_MIN || username.length > LIMITS.USERNAME_MAX) {
    return `Username must be ${LIMITS.USERNAME_MIN}-${LIMITS.USERNAME_MAX} characters.`;
  }
  if (!USERNAME_RE.test(username)) return 'Username may only contain letters, numbers and underscore.';
  if (password.length < LIMITS.PASSWORD_MIN) return `Password must be at least ${LIMITS.PASSWORD_MIN} characters.`;
  if (password.length > LIMITS.PASSWORD_MAX) return `Password must be at most ${LIMITS.PASSWORD_MAX} characters.`;
  return null;
}

// ---------- sessions ----------
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function createSession(db, userId, remember) {
  const token = randomBytes(32).toString('base64url');
  const ttl = remember ? CFG.sessionDaysRemember * 86_400_000 : CFG.sessionHoursShort * 3_600_000;
  db.createSession(userId, sha256(token), Date.now() + ttl);
  return { token, expiresAt: Date.now() + ttl };
}

/** Returns the user row for a valid token, else null. */
export function authenticateToken(db, token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const hash = sha256(token);
  const sess = db.findSession(hash);
  if (!sess) return null;
  if (sess.expires_at < Date.now()) { db.deleteSession(hash); return null; }
  return db.getUserById(sess.user_id);
}

export function logoutToken(db, token) {
  if (typeof token === 'string' && token.length < 100) db.deleteSession(sha256(token));
}

// ---------- core actions (framework independent, unit-testable) ----------
export async function registerUser(db, { username, password, avatar }) {
  const err = validateCredentials(username, password);
  if (err) return { ok: false, status: 400, error: err };
  const avatarId = isValidAvatar(avatar) ? avatar : AVATARS[0].id;
  if (db.getUserByName(username)) return { ok: false, status: 409, error: 'That username is already taken.' };

  const passHash = await hashPassword(password);
  let userId;
  try {
    userId = db.createUser({
      username,
      passHash,
      avatar: avatarId,
      skin: STARTER.equippedSkin,
      weapon: STARTER.equippedWeapon,
      gold: STARTER.gold,
      diamonds: STARTER.diamonds,
      items: starterItems(),
    });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return { ok: false, status: 409, error: 'That username is already taken.' };
    throw e;
  }
  return { ok: true, userId };
}

const failures = new Map(); // username_lower -> { count, lockedUntil }
const MAX_FAILS = 5;
const LOCK_MS = 60_000;

export async function loginUser(db, { username, password }) {
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return { ok: false, status: 400, error: 'Username and password are required.' };
  }
  const key = username.toLowerCase().slice(0, 64);
  const f = failures.get(key);
  if (f && f.lockedUntil > Date.now()) {
    return { ok: false, status: 429, error: 'Too many failed attempts. Try again in a minute.' };
  }
  const user = db.getUserByName(username);
  const good = user
    ? await verifyPassword(password, user.pass_hash)
    : (await verifyPassword(password, await dummyHash()), false);
  if (!good) {
    const cur = failures.get(key) ?? { count: 0, lockedUntil: 0 };
    cur.count += 1;
    if (cur.count >= MAX_FAILS) { cur.lockedUntil = Date.now() + LOCK_MS; cur.count = 0; }
    failures.set(key, cur);
    return { ok: false, status: 401, error: 'Invalid username or password.' };
  }
  failures.delete(key);
  db.touchLogin(user.id);
  return { ok: true, userId: user.id };
}

// ---------- IP rate limiting for the auth endpoints ----------
const ipHits = new Map();
function rateLimit(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || entry.reset < now) {
    ipHits.set(ip, { count: 1, reset: now + 60_000 });
    return next();
  }
  entry.count += 1;
  if (entry.count > 30) return res.status(429).json({ ok: false, error: 'Too many requests. Slow down.' });
  return next();
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, e] of ipHits) if (e.reset < now) ipHits.delete(ip);
}, 120_000).unref();

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

// ---------- Express router ----------
export function createAuthRouter(express, db) {
  const router = express.Router();
  router.use(express.json({ limit: '10kb' }));
  router.use(rateLimit);

  router.post('/register', async (req, res) => {
    try {
      const { username, password, avatar, remember } = req.body ?? {};
      const result = await registerUser(db, { username, password, avatar });
      if (!result.ok) return res.status(result.status).json({ ok: false, error: result.error });
      const session = createSession(db, result.userId, remember !== false);
      const profile = buildProfile(db, db.getUserById(result.userId));
      return res.json({ ok: true, token: session.token, expiresAt: session.expiresAt, profile });
    } catch (e) {
      console.error('[auth] register failed', e);
      return res.status(500).json({ ok: false, error: 'Server error. Please try again.' });
    }
  });

  router.post('/login', async (req, res) => {
    try {
      const { username, password, remember } = req.body ?? {};
      const result = await loginUser(db, { username, password });
      if (!result.ok) return res.status(result.status).json({ ok: false, error: result.error });
      const session = createSession(db, result.userId, !!remember);
      const profile = buildProfile(db, db.getUserById(result.userId));
      return res.json({ ok: true, token: session.token, expiresAt: session.expiresAt, profile });
    } catch (e) {
      console.error('[auth] login failed', e);
      return res.status(500).json({ ok: false, error: 'Server error. Please try again.' });
    }
  });

  router.get('/me', (req, res) => {
    const user = authenticateToken(db, bearer(req));
    if (!user) return res.status(401).json({ ok: false, error: 'Session expired. Please log in again.' });
    return res.json({ ok: true, profile: buildProfile(db, user) });
  });

  router.post('/logout', (req, res) => {
    logoutToken(db, bearer(req));
    res.json({ ok: true });
  });

  return router;
}
