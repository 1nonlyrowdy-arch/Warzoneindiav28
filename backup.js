// Free persistence for hosts with an ephemeral disk (e.g. Render free plan).
//
// The SQLite file is snapshotted to a PRIVATE GitHub repo (contents API) and restored on boot when
// the local file is missing. Enabled only when BACKUP_GITHUB_TOKEN + BACKUP_GITHUB_REPO are set.
//
//   BACKUP_GITHUB_TOKEN  fine-grained PAT, "Contents: read & write" on the backup repo only
//   BACKUP_GITHUB_REPO   owner/repo of a SEPARATE private repo (NOT the game repo, or every backup redeploys the game)
//   BACKUP_GITHUB_PATH   file name inside the repo (default warzone.db)
//   BACKUP_INTERVAL_SEC  how often to check for changes (default 60)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const API = (process.env.BACKUP_API_BASE || 'https://api.github.com').replace(/\/$/, '');
const TOKEN = process.env.BACKUP_GITHUB_TOKEN || '';
const REPO = process.env.BACKUP_GITHUB_REPO || '';
const FILE = process.env.BACKUP_GITHUB_PATH || 'warzone.db';
const INTERVAL = Math.max(15, Number(process.env.BACKUP_INTERVAL_SEC) || 60) * 1000;

export const backupEnabled = Boolean(TOKEN && REPO);

const url = () => `${API}/repos/${REPO}/contents/${encodeURIComponent(FILE)}`;
const headers = (accept) => ({
  Authorization: `Bearer ${TOKEN}`,
  Accept: accept || 'application/vnd.github+json',
  'User-Agent': 'warzone-backup',
  'X-GitHub-Api-Version': '2022-11-28',
});
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// Call BEFORE opening the database. Throws if the backup exists but cannot be read, so we never
// start with an empty database and then overwrite a good backup with it.
export async function restoreIfMissing(dataDir, fileName = 'warzone.db') {
  if (!backupEnabled) return false;
  const dest = path.join(dataDir, fileName);
  if (fs.existsSync(dest)) return false;
  fs.mkdirSync(dataDir, { recursive: true });
  const res = await fetch(url(), { headers: headers('application/vnd.github.raw+json') });
  if (res.status === 404) { console.log('[backup] no backup found yet, starting fresh'); return false; }
  if (!res.ok) throw new Error(`[backup] restore failed: HTTP ${res.status} ${await res.text().catch(() => '')}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  console.log(`[backup] restored database (${buf.length} bytes)`);
  return true;
}

export class Backup {
  constructor(db, dataDir) {
    this.db = db;
    this.dataDir = dataDir;
    this.lastHash = null;
    this.sha = null; // blob sha of the file currently in the repo
    this.busy = false;
    this.timer = null;
  }

  start() {
    if (!backupEnabled || this.timer) return;
    console.log(`[backup] enabled -> ${REPO}/${FILE} every ${INTERVAL / 1000}s`);
    this.timer = setInterval(() => this.run().catch((e) => console.error('[backup]', e.message)), INTERVAL);
    this.timer.unref();
    setTimeout(() => this.run().catch((e) => console.error('[backup]', e.message)), 5000).unref();
  }

  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (!backupEnabled) return;
    for (let i = 0; i < 50 && this.busy; i += 1) await new Promise((r) => setTimeout(r, 100));
    await this.run().catch((e) => console.error('[backup] final backup failed:', e.message));
  }

  async #remoteSha() {
    const res = await fetch(url(), { headers: headers() });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()).sha || null;
  }

  async run() {
    if (!backupEnabled || this.busy) return;
    this.busy = true;
    const tmp = path.join(this.dataDir, '.backup-snapshot.db');
    try {
      fs.rmSync(tmp, { force: true });
      this.db.db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`); // consistent snapshot, WAL included
      const buf = fs.readFileSync(tmp);
      const hash = sha256(buf);
      if (hash === this.lastHash) return;
      if (this.sha === null) this.sha = await this.#remoteSha();
      const body = (sha) => JSON.stringify({
        message: `backup ${new Date().toISOString()}`,
        content: buf.toString('base64'),
        ...(sha ? { sha } : {}),
      });
      let res = await fetch(url(), { method: 'PUT', headers: headers(), body: body(this.sha) });
      if (res.status === 409 || res.status === 422) { // stale sha -> refetch once
        this.sha = await this.#remoteSha();
        res = await fetch(url(), { method: 'PUT', headers: headers(), body: body(this.sha) });
      }
      if (!res.ok) throw new Error(`upload HTTP ${res.status} ${await res.text().catch(() => '')}`);
      this.sha = (await res.json()).content?.sha ?? null;
      this.lastHash = hash;
      console.log(`[backup] saved (${buf.length} bytes)`);
    } finally {
      fs.rmSync(tmp, { force: true });
      this.busy = false;
    }
  }
}
