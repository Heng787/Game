/**
 * Everything in one go: the game, the friends link, and the game window.
 * The desktop icon runs this. Close its window to stop it all.
 */
'use strict';
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const link = require('./link.js');
const PORT = Number(process.env.PORT) || 3000;
const HOME = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (...lines) => console.log(lines.map((l) => `  ${l}`).join('\n'));

const works = async (url) => {
  try { return (await (await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) })).text()) === 'ok'; } catch { return false; }
};

/** Open the game in a window of its own, in the browser you normally use. */
function openGame() {
  if (process.env.NO_WINDOW) return;
  const reg = (key, name) => {
    try { return execFileSync('reg', ['query', key, ...name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/REG_SZ\s+(.+)/)[1].trim(); } catch { return ''; }
  };
  const id = reg('HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice', ['/v', 'ProgId']);
  const exe = [[/^Brave/i, 'brave.exe'], [/^Chrome/i, 'chrome.exe'], [/^MSEdge/i, 'msedge.exe']].find(([r]) => r.test(id))?.[1];
  const file = exe && reg(`HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`, ['/ve']).replace(/"/g, '');
  const child = file && fs.existsSync(file)
    ? spawn(file, [`--app=${HOME}`], { detached: true, stdio: 'ignore' })
    : spawn('explorer.exe', [HOME], { detached: true, stdio: 'ignore' });
  child.on('error', () => say(`Open this in your browser: ${HOME}`));
  child.unref();
}

/*
 * Free services that give a public link, best first. If one gives no working link, the next is tried.
 * None needs an account. Pinggy closes its link after 60 minutes; localhost.run is very slow.
 */
const SSH = ['-T', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'PubkeyAuthentication=no', '-o', 'ServerAliveInterval=30',
  '-o', 'ServerAliveCountMax=3', '-o', 'ExitOnForwardFailure=yes'];
/** Pinggy asks for a password and accepts an empty one. This answers it. */
const EMPTY = path.join(require('os').tmpdir(), 'werewolf-empty.cmd');
fs.writeFileSync(EMPTY, '@echo off\r\necho.\r\n');
const CLOUDFLARED = ['C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe'].find((f) => fs.existsSync(f)) || 'cloudflared';
const SERVICES = [
  { name: 'Cloudflare', exe: CLOUDFLARED, args: ['tunnel', '--no-autoupdate', '--url', HOME], find: /https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/ },
  {
    name: 'Pinggy', exe: 'ssh', find: /https:\/\/(?!dashboard)[a-z0-9.-]+\.pinggy(?:-free)?\.[a-z]+/,
    args: [...SSH, '-p', '443', `-R0:localhost:${PORT}`, 'guest@free.pinggy.io'], env: { SSH_ASKPASS: EMPTY, SSH_ASKPASS_REQUIRE: 'force', DISPLAY: 'x' },
  },
  { name: 'localhost.run', exe: 'ssh', args: [...SSH, '-R', `80:localhost:${PORT}`, 'nokey@localhost.run', '--', '--output', 'json'], find: /https:\/\/[a-z0-9]+\.(?:app\.)?lhr\.life/ },
];
let running = null;
process.on('exit', () => { if (running) { running.kill(); link.clear(PORT); } });

/** Open one public link and keep it open. Resolves when it has stopped, or never worked. */
function tryService({ exe, args, find, env }) {
  return new Promise((done) => {
    const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
    running = child;
    let text = '', url = '', open = false;
    const stop = () => { clearTimeout(late); if (running === child) running = null; link.clear(PORT); done(open); };
    const late = setTimeout(() => { if (!url) child.kill(); }, 20000);
    const read = async (d) => {
      if (url) return;
      text += d;
      url = (text.match(find) || [''])[0];
      if (!url) return;
      // Hand it out only after it has really reached this game.
      for (let i = 0; i < 6 && !open && running === child; i++) { await wait(2500); open = await works(url); }
      if (running !== child) return;
      if (!open) return void child.kill();
      link.set(PORT, url);
      say('', 'FRIENDS LINK (works while this window is open):', url, '', 'In the game, "Copy invite link" copies it for you.', '');
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('error', stop);
    child.on('exit', stop);
  });
}

async function keepLink() {
  for (let i = 0; ; i++) {
    const s = SERVICES[i % SERVICES.length];
    const worked = await tryService(s);
    say(worked ? 'The friends link stopped. Getting a new one: send friends the new link.' : `${s.name} gave no working link. Trying ${SERVICES[(i + 1) % SERVICES.length].name}...`);
    if (worked) i--; // this service was fine, so use it again
    await wait(2000);
  }
}

(async () => {
  process.title = 'Werewolf - close this window to stop the game';
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(0));
  const start = () => { openGame(); say('Getting a link for your friends...'); keepLink(); };
  if (await works(HOME)) {
    if (link.get(PORT)) {
      say('', 'The game is already running, so I just open it.');
      openGame();
      return wait(3000);
    }
    say('', 'WEREWOLF ONLINE', 'The game was already running. Keep this window open for the friends link.', '');
    return start();
  }
  say('', `WEREWOLF ONLINE, version ${require('./public/version.js').number}`, 'Keep this window open while you play. Close it to stop the game.', '');
  const { server } = require('./server.js');
  server.on('error', (e) => { say(`The game could not start: ${e.message}`); setTimeout(() => process.exit(1), 15000); });
  server.on('listening', start);
})();
