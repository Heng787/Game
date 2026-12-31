/**
 * GET /download: the whole game as one ZIP, so friends can host without visiting GitHub.
 * Only what is on the list below goes in. GET /download/info gives its name and size.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { Readable, pipeline } = require('stream');
const deflate = require('util').promisify(zlib.deflateRaw);

const FILES = ['server.js', 'game.js', 'stories.js', 'link.js', 'play.js', 'accounts.js', 'friends.js', 'download.js', 'package.json',
  'package-lock.json', 'README.md', 'render.yaml', 'werewolf.ico', 'Start Werewolf.bat', '.gitignore'];
const FOLDERS = ['public', 'test'];
/** The owner's own folder keeps the copies meant for friends in ./upload. */
const SPARE = new Set(['Start Werewolf.bat', 'werewolf.ico', 'README.md', '.gitignore']);
const PACKED = /\.(mp3|ogg|m4a|png|jpe?g|gif|webp|woff2?|zip|gz|mp4|webm)$/i; // squeezing these again gains nothing
const MAX_AT_ONCE = 3; // more would choke the host's upload
const STALL_MS = 60 * 1000;
const MAX_MS = 20 * 60 * 1000;

/** Size and time of a real file or folder, or null. A link (or junction) counts as not there, so nothing outside is followed. */
async function look(file) {
  try {
    const s = await fs.promises.lstat(file);
    return s.isSymbolicLink() ? null : s;
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw e;
  }
}

async function list(root) {
  const found = [];
  const add = (name, file, s) => { if (s && s.isFile()) found.push({ name, file, size: s.size, time: s.mtime }); return !!s; };
  const spare = await look(path.join(root, 'upload'));
  for (const name of FILES) {
    const file = path.join(root, name);
    if (SPARE.has(name) && spare && spare.isDirectory()) {
      const other = path.join(root, 'upload', name);
      if (add(name, other, await look(other))) continue;
    }
    add(name, file, await look(file));
  }
  const walk = async (rel) => {
    for (const n of (await fs.promises.readdir(path.join(root, rel))).sort()) {
      if (n.startsWith('.') || n === 'node_modules') continue;
      const name = `${rel}/${n}`;
      const file = path.join(root, rel, n);
      const s = await look(file);
      if (s && s.isDirectory()) await walk(name);
      else add(name, file, s);
    }
  };
  for (const folder of FOLDERS) {
    const s = await look(path.join(root, folder));
    if (s && s.isDirectory()) await walk(folder);
  }
  return found;
}

const TABLE = Int32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
const crc32 = zlib.crc32 || ((data) => { // zlib.crc32 is missing in older Node
  let c = -1;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
});

/** One ZIP with everything inside a folder called Werewolf. */
async function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const data = await fs.promises.readFile(f.file);
    const small = PACKED.test(f.name) ? null : await deflate(data, { level: 6 });
    const method = small && small.length < data.length ? 8 : 0;
    const body = method ? small : data;
    const name = Buffer.from(`Werewolf/${f.name}`, 'utf8');
    const t = f.time;
    const year = Math.min(2107, Math.max(1980, t.getFullYear()));
    // The part both headers share: version, UTF-8 names, method, time, date, CRC, sizes, name length.
    const info = Buffer.alloc(26);
    info.writeUInt16LE(20, 0);
    info.writeUInt16LE(0x0800, 2);
    info.writeUInt16LE(method, 4);
    info.writeUInt16LE((t.getHours() << 11) | (t.getMinutes() << 5) | (t.getSeconds() >> 1), 6);
    info.writeUInt16LE(((year - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate(), 8);
    info.writeUInt32LE(crc32(data) >>> 0, 10);
    info.writeUInt32LE(body.length, 14);
    info.writeUInt32LE(data.length, 18);
    info.writeUInt16LE(name.length, 22);

    const local = Buffer.alloc(4);
    local.writeUInt32LE(0x04034b50);
    parts.push(local, info, name, body);

    const head = Buffer.alloc(6), tail = Buffer.alloc(14);
    head.writeUInt32LE(0x02014b50);
    head.writeUInt16LE(20, 4);
    tail.writeUInt32LE(offset, 10); // the rest stays 0: no comment, disk 0, no file attributes
    central.push(head, info, tail, name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}

module.exports = (app, root) => {
  let cache = null; // { key, data, name, version }
  let pending = null;
  let sending = 0;
  const stats = { builds: 0 };

  async function fresh() {
    const files = await list(root);
    const key = files.map((f) => `${f.file}|${f.size}|${f.time.getTime()}`).join('\n');
    if (cache && cache.key === key) return cache;
    const text = await fs.promises.readFile(path.join(root, 'public', 'version.js'), 'utf8');
    const version = (text.match(/number:\s*'([\w.-]+)'/) || [])[1] || '0';
    const data = await zip(files);
    stats.builds++;
    cache = { key, data, version, name: `Werewolf-${version}.zip` };
    return cache;
  }
  /** Requests that arrive together share one build. */
  const get = () => pending || (pending = fresh().finally(() => { pending = null; }));

  const fail = (res, e) => {
    console.error(`Download could not be made: ${e.message}`);
    res.status(500).type('text').send('The download could not be made. Try again.');
  };

  app.get('/download/info', (_req, res) => get().then(
    ({ name, version, data }) => res.set('Cache-Control', 'no-store').json({ name, version, size: data.length }),
    (e) => fail(res, e),
  ));

  app.get('/download', (req, res) => get().then(({ name, data }) => {
    if (res.destroyed) return;
    const head = { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Length': data.length, 'Cache-Control': 'no-store' };
    if (req.method === 'HEAD') return res.writeHead(200, head).end();
    if (sending >= MAX_AT_ONCE) return res.status(503).set('Retry-After', '30').type('text').send('Many people are downloading right now. Try again in a minute.');
    sending++;
    const late = setTimeout(() => res.destroy(), MAX_MS);
    res.setTimeout(STALL_MS, () => res.destroy());
    res.writeHead(200, head);
    // In pieces, so a slow friend does not look stuck and the game keeps its turn.
    let at = 0;
    const source = new Readable({ read() { this.push(at < data.length ? data.subarray(at, (at += 65536)) : null); } });
    pipeline(source, res, () => { sending--; clearTimeout(late); });
  }, (e) => fail(res, e)));

  return stats;
};
