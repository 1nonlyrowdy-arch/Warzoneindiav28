// Runs before `npm start`. Gives a clear message if the repo was uploaded without its folders.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = [
  'server/server.js', 'server/authentication.js', 'shared/config.js', 'shared/events.js',
  'shared/weapons.js', 'client/index.html', 'client/js/main.js', 'client/js/weaponGlb.js', 'client/css/style.css',
];
const missing = required.filter((f) => !fs.existsSync(path.join(root, f)));
if (missing.length) {
  console.error('\n[WARZONE] Repo structure is wrong. Missing files:\n  - ' + missing.join('\n  - '));
  console.error('\nUpload the folders client/, server/, shared/ (with their contents) to the repo ROOT,');
  console.error('next to package.json. Do not upload files flat without folders.\n');
  process.exit(1);
}
