/** Every line the narrator says has a recording in every voice.   node test/voices.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const L = require('../public/lines.js');
const R = require('../public/roles.js');
const { CAUSES, QUIET, put } = require('../stories.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// 1. Each story, with awkward names, with and without the role
for (const line of [...Object.values(CAUSES).flatMap((c) => c.slice(1)), ...QUIET]) {
  for (const name of ['Ana', 'J. R. (3rd)', '$&', 'They were a Seer.']) {
    const text = put(line, name), [id] = L.clips(text) || assert.fail(`no recording: ${text}`);
    assert.ok([].concat(L.LINES[id][0]).includes(line), `${id} is not "${line}"`);
    for (const r of Object.values(R.ROLES)) assert.deepStrictEqual(L.clips(`${text} They were ${r.max > 1 ? 'a' : 'the'} ${r.name}.`), [id, L.roleClip(r.name)]);
  }
}
// 2. The lines written in game.js and app.js
const game = read('game.js'), app = read('public/app.js');
const inCode = [
  ...[...game.matchAll(/say(?:\.push\(|: |\s=[^;]*?\[)(['`])(.+?)\1/g)].map((m) => m[2]), ...[...game.matchAll(/say: \['(.+?)'/g)].map((m) => m[1]),
  ...[...game.match(/const TITLES = \{([^]+?)\};/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]),
  ...[...app.matchAll(/speak\((.+)\);/g)].flatMap((m) => [...m[1].matchAll(/(['`])((?:(?!\1).){9,}?)\1/g)].map((x) => x[2])),
].map((t) => t.replace(/\$\{s\.day\}/, '3').replace(/\$\{(?:[^{}]|\{[^}]*\})+\}/g, 'Ana'));
assert.ok(inCode.length > 20, `only ${inCode.length} lines found`);
for (const t of inCode) assert.ok(L.clips(t), `no recording: ${t}`);
assert.strictEqual(L.clips('Something new.'), null);
// 3. Every file is there, and nothing else
const want = [...Object.keys(L.LINES), ...Object.values(R.ROLES).map((r) => L.roleClip(r.name))].map((id) => `${id}.mp3`).sort();
for (const v of L.VOICES) {
  const dir = path.join(__dirname, '..', 'public', 'voices', v.id);
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), want, v.name);
  for (const f of want) assert.ok(fs.statSync(path.join(dir, f)).size > 3000, `${v.id}/${f} is too small`);
}
console.log(`ok   ${want.length} lines recorded in ${L.VOICES.length} voices (${inCode.length} lines found in the code)`);
