/** Where play.js leaves the friends link, so any running copy of the game can find it. */
'use strict';
const fs = require('fs');
const path = require('path');
const file = (port) => path.join(require('os').tmpdir(), `werewolf-link-${port}.json`);

module.exports = {
  /** The link, or null if the program that opened it is gone. */
  get(port) {
    try {
      const { url, pid } = JSON.parse(fs.readFileSync(file(port), 'utf8'));
      process.kill(pid, 0); // only asks if it still runs
      return url;
    } catch { return null; }
  },
  set(port, url) { fs.writeFileSync(file(port), JSON.stringify({ url, pid: process.pid })); },
  clear(port) { try { fs.unlinkSync(file(port)); } catch { /* already gone */ } },
};
