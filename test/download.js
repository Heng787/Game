/**
 * Checks the game download: the ZIP opens, holds exactly what is allowed and no
 * secrets, and many people can ask at once.
 *   node test/download.js
 */
'use strict';
process.env.PORT = '3995';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');
const express = require('express');
const download = require('../download.js');

const crcOf = (data) => {
  let c = -1;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ -1) >>> 0;
};

/** Read a ZIP by its central directory and check every file in it. */
function unzip(buf) {
  const end = buf.length - 22;
  assert.strictEqual(buf.readUInt32LE(end), 0x06054b50, 'end of ZIP');
  const files = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    assert.strictEqual(buf.readUInt32LE(at), 0x02014b50, 'central entry');
    assert.ok(buf.readUInt16LE(at + 8) & 0x0800, 'UTF-8 names');
    const method = buf.readUInt16LE(at + 10), crc = buf.readUInt32LE(at + 16), packed = buf.readUInt32LE(at + 20);
    const size = buf.readUInt32LE(at + 24), nameLength = buf.readUInt16LE(at + 28), local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLength);
    assert.strictEqual(buf.readUInt32LE(local), 0x04034b50, 'local entry');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const body = buf.subarray(start, start + packed);
    const data = method === 8 ? zlib.inflateRawSync(body) : body;
    assert.strictEqual(data.length, size, `size of ${name}`);
    assert.strictEqual(zlib.crc32 ? zlib.crc32(data) >>> 0 : crcOf(data), crc, `CRC of ${name}`);
    assert.ok(name.startsWith('Werewolf/'), name);
    assert.ok(!files.has(name), `${name} twice`);
    files.set(name.slice(9), { data, method });
    at += 46 + nameLength;
  }
  return files;
}

const get = (port, url, method = 'GET') => new Promise((done, fail) => {
  http.request({ port, path: url, method, agent: false }, (res) => {
    const parts = [];
    res.on('data', (d) => parts.push(d));
    res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
  }).on('error', fail).end();
});
/** Ask, but do not read yet: the download stays running. */
const hold = (port) => new Promise((done, fail) => {
  http.get({ port, path: '/download', agent: false }, (res) => { res.pause(); done(res); }).on('error', fail);
});
const drain = (res) => new Promise((done) => { let n = 0; res.on('data', (d) => { n += d.length; }); res.on('end', () => done(n)); res.resume(); });

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-dl-'));
  const root = path.join(tmp, 'game');
  const put = (name, data = name) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  };
  const big = crypto.randomBytes(30 * 1024 * 1024);
  const good = ['server.js', 'play.js', 'download.js', 'package.json', 'public/index.html', 'public/avatar/look.js',
    'public/voices/big.mp3', 'public/café ☾.txt', 'test/rules.js'];
  for (const f of good) put(f);
  put('public/voices/big.mp3', big);
  put('public/version.js', "x({ number: '9.8.7' });");
  put('public/app.js', 'let wolf = 1;\n'.repeat(5000));
  // Kept in ./upload by the owner. README is in both places: the one in ./upload is written for friends, so it wins.
  put('upload/Start Werewolf.bat', 'spare bat');
  put('upload/werewolf.ico', 'spare ico');
  put('upload/.gitignore', 'spare ignore');
  put('upload/README.md', 'friends readme');
  put('README.md', 'owner readme');
  const secrets = ['.env', 'public/.env', '.swarm/log.json', '.claude/settings.json', 'public/.secret/key', 'node_modules/x/index.js',
    'public/node_modules/y.js', 'node/node.exe', 'my-game/a.js', 'accounts.json', 'data/accounts.json', 'secret.txt', 'upload/secret.txt'];
  for (const f of secrets) put(f, 'SECRET');
  fs.mkdirSync(path.join(tmp, 'outside'));
  fs.writeFileSync(path.join(tmp, 'outside', 'passwords.txt'), 'SECRET');
  fs.symlinkSync(path.join(tmp, 'outside'), path.join(root, 'public', 'linked'), 'junction');

  const app = express();
  const stats = download(app, root);
  const small = app.listen(0);
  const port = small.address().port;
  try {
    // Many at once, one build
    const infos = await Promise.all(Array.from({ length: 6 }, () => get(port, '/download/info')));
    const info = JSON.parse(infos[0].body);
    assert.strictEqual(stats.builds, 1, 'built once');
    assert.strictEqual(info.version, '9.8.7');

    const res = await get(port, '/download');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers['content-type'], 'application/zip');
    assert.match(res.headers['content-disposition'], /attachment; filename="Werewolf-9\.8\.7\.zip"/);
    assert.strictEqual(Number(res.headers['content-length']), res.body.length);
    assert.strictEqual(res.body.length, info.size);
    const head = await get(port, '/download', 'HEAD');
    assert.strictEqual(Number(head.headers['content-length']), info.size);

    const files = unzip(res.body);
    const want = [...good, 'public/version.js', 'public/app.js', 'Start Werewolf.bat', 'werewolf.ico', '.gitignore', 'README.md'];
    assert.deepStrictEqual([...files.keys()].sort(), want.sort());
    assert.ok(![...files.values()].some((f) => f.data.includes('SECRET')), 'no secrets');
    assert.strictEqual(String(files.get('README.md').data), 'friends readme');
    assert.strictEqual(String(files.get('Start Werewolf.bat').data), 'spare bat');
    assert.strictEqual(files.get('public/voices/big.mp3').method, 0, 'mp3 is stored');
    assert.strictEqual(files.get('public/app.js').method, 8, 'code is squeezed');
    assert.ok(files.get('public/voices/big.mp3').data.equals(big));

    // Only three at a time
    const held = [await hold(port), await hold(port), await hold(port)];
    assert.deepStrictEqual(held.map((r) => r.statusCode), [200, 200, 200]);
    const extra = await get(port, '/download');
    assert.strictEqual(extra.status, 503);
    assert.ok(extra.headers['retry-after']);
    assert.deepStrictEqual(await Promise.all(held.map(drain)), [info.size, info.size, info.size]);
    assert.strictEqual((await get(port, '/download')).status, 200, 'free again');
    // Someone who gives up frees their place
    for (let i = 0; i < 5; i++) { const r = await hold(port); assert.strictEqual(r.statusCode, 200); r.destroy(); await new Promise((d) => setTimeout(d, 100)); }
    assert.strictEqual(stats.builds, 1, 'still the first build');

    // A changed file means a new ZIP
    put('server.js', 'changed, and longer than before');
    assert.strictEqual(String(unzip((await get(port, '/download')).body).get('server.js').data), 'changed, and longer than before');
    assert.strictEqual(stats.builds, 2);
  } finally {
    small.close();
    fs.rmSync(path.join(root, 'public', 'linked'), { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // The real game offers itself, and that copy can offer it again
  const { server } = require('../server.js');
  if (!server.listening) await new Promise((d) => server.once('listening', d));
  const res = await get(3995, '/download');
  assert.strictEqual(res.status, 200);
  const files = unzip(res.body);
  for (const f of ['server.js', 'download.js', 'play.js', 'link.js', 'package.json', 'public/index.html', 'public/getgame.js', 'Start Werewolf.bat']) assert.ok(files.has(f), `${f} is in the ZIP`);
  assert.ok(![...files.keys()].some((f) => /^(node|node_modules|upload|my-game)\/|(^|\/)\.env|^\.(swarm|claude)/.test(f)));
  console.log(`Download: all checks passed (${files.size} files, ${(res.body.length / 1048576).toFixed(1)} MB).`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
