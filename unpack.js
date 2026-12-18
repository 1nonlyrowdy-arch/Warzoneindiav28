// Extracts a zip using only Node (no unzip tool needed). Usage: node unpack.js [file.zip] [outDir]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const zipPath = process.argv[2] || 'warzone_v29_fixed.zip';
const outDir = path.resolve(process.argv[3] || '.');
const buf = fs.readFileSync(zipPath);

let eocd = -1;
for (let i = buf.length - 22; i >= 0; i -= 1) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
if (eocd < 0) throw new Error('Not a valid zip file');
const count = buf.readUInt16LE(eocd + 10);
let p = buf.readUInt32LE(eocd + 16);

let files = 0;
for (let n = 0; n < count; n += 1) {
  if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Bad central directory');
  const method = buf.readUInt16LE(p + 10);
  const csize = buf.readUInt32LE(p + 20);
  const nameLen = buf.readUInt16LE(p + 28);
  const extraLen = buf.readUInt16LE(p + 30);
  const commentLen = buf.readUInt16LE(p + 32);
  const local = buf.readUInt32LE(p + 42);
  const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
  p += 46 + nameLen + extraLen + commentLen;

  const dest = path.resolve(outDir, name);
  if (dest !== outDir && !dest.startsWith(outDir + path.sep)) throw new Error('Unsafe path in zip: ' + name);
  if (name.endsWith('/')) { fs.mkdirSync(dest, { recursive: true }); continue; }

  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const raw = buf.subarray(start, start + csize);
  const data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null;
  if (!data) throw new Error(`Unsupported compression ${method} for ${name}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, data);
  files += 1;
}
console.log(`[unpack] extracted ${files} files from ${zipPath}`);
