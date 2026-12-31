/** Direct tests of the trickiest rules in game.js, without a server.   node test/rules.js */
'use strict';
const assert = require('assert');
const G = require('../game.js');
assert.strictEqual(require('../public/version.js').number, require('../package.json').version, 'raise the version in both places');

/** A game where the player ids are a, b, c... in seat order, with these roles. */
function game(...roles) {
  const room = { settings: { revealOnDeath: false }, votes: {}, players: roles.map((_, i) => ({ id: 'abcdefghij'[i], name: 'ABCDEFGHIJ'[i], connected: true })) };
  const counts = {};
  for (const r of roles) counts[r] = (counts[r] || 0) + 1;
  G.begin(room, counts, roles);
  room.g.seats = room.players.map((p) => p.id);
  room.day = 1;
  G.startNight(room);
  return room;
}
const P = (room, id) => room.players.find((p) => p.id === id);
const act = (room, id, task, ...targets) => assert.strictEqual(G.act(room, P(room, id), { task, targets }), null, `${id} ${task} ${targets}`);
const alive = (room) => room.players.filter((p) => p.alive).map((p) => p.id).join('');
const tasks = (room, id) => G.tasksFor(room, P(room, id)).map((t) => t.id).join();
/** votes: 'ab' means a votes b, 'a-' means a skips. */
function vote(room, ...votes) {
  G.startVote(room);
  for (const [a, b] of votes) assert.strictEqual(G.castVote(room, P(room, a), b === '-' ? 'skip' : b), null, `${a} votes ${b}`);
  return G.resolveVote(room);
}
const nextNight = (room) => { G.dusk(room); G.startNight(room); };
const won = (room) => (G.winners(room) || []).map((w) => `${w.team}:${w.playerIds.join('')}`).join(' ');

const TESTS = {
  'deaths cascade: lovers, Woolf, Dire Wolf, Hunter, Tanner'() {
    const r = game('cupid', 'woolf', 'direwolf', 'hunter', 'tanner', 'villager', 'villager');
    act(r, 'a', 'cupid', 'f', 'b');
    act(r, 'b', 'woolf', 'd');
    act(r, 'c', 'direwolf', 'd');
    act(r, 'c', 'wolf', 'f');
    const news = G.resolveNight(r);
    assert.strictEqual(alive(r), 'aeg');
    assert.deepStrictEqual(r.g.hunters, ['d']);
    assert.deepStrictEqual(r.g.cause, { f: 'wolf', b: 'love', d: 'fear', c: 'bond' });
    assert.strictEqual(news.lines.length, 4);
    assert.strictEqual(news.say.split('\n').length, 5); // an opening, then one story each
    G.shoot(r, P(r, 'd'), P(r, 'e'));
    assert.strictEqual(won(r), 'village:abdfg tanner:e');
  },
  'Doppelganger and Apprentice inherit, with fresh first-night picks'() {
    const r = game('doppelganger', 'cupid', 'seer', 'apprentice', 'werewolf', 'villager', 'villager');
    act(r, 'a', 'doppelganger', 'b');
    act(r, 'b', 'cupid', 'b', 'c');
    act(r, 'e', 'wolf', 'b');
    G.resolveNight(r);
    assert.strictEqual(P(r, 'a').role + P(r, 'd').role, 'cupidseer');
    nextNight(r);
    assert.strictEqual(tasks(r, 'a') + tasks(r, 'd'), 'cupidseer');
  },
  'Cursed turns, and the pack and Minion learn it'() {
    const r = game('cursed', 'werewolf', 'minion', 'villager', 'villager');
    act(r, 'b', 'wolf', 'a');
    assert.match(G.resolveNight(r).lines[0], /Nobody died/);
    assert.strictEqual(P(r, 'a').role, 'werewolf');
    assert.strictEqual(G.marksFor(r, P(r, 'b'), P(r, 'a'))[0].text, 'Your pack');
    assert.strictEqual(G.marksFor(r, P(r, 'c'), P(r, 'a'))[0].text, 'Werewolf');
    assert.deepStrictEqual(G.marksFor(r, P(r, 'd'), P(r, 'a')), []);
    assert.strictEqual(G.notesFor(r, P(r, 'd')).length, 0);
  },
  'Tough Guy and bitten players die after the vote'() {
    const r = game('toughguy', 'werewolf', 'vampire', 'villager', 'villager', 'villager');
    act(r, 'b', 'wolf', 'a');
    act(r, 'c', 'bite', 'd');
    G.resolveNight(r);
    assert.strictEqual(G.notesFor(r, P(r, 'a')).length + G.marksFor(r, P(r, 'b'), P(r, 'd')).length, 0);
    vote(r, 'ae');
    assert.strictEqual(alive(r), 'abcdf');
    G.dusk(r);
    assert.strictEqual(alive(r), 'bcf');
  },
  'Bodyguard dies on the second stop, the target lives'() {
    const r = game('bodyguard', 'werewolf', 'villager', 'villager', 'villager');
    for (const left of ['abcde', 'bcde']) {
      act(r, 'a', 'bodyguard', 'c');
      act(r, 'b', 'wolf', 'c');
      G.resolveNight(r);
      assert.strictEqual(alive(r), left);
      nextNight(r);
    }
  },
  'Diseased stops the next hunt, and the Wolf Cub bonus waits'() {
    const r = game('diseased', 'werewolf', 'wolfcub', 'witch', 'villager', 'villager', 'villager', 'villager');
    act(r, 'b', 'wolf', 'a'); act(r, 'c', 'wolf', 'a'); act(r, 'd', 'poison', 'c');
    G.resolveNight(r);
    nextNight(r);
    assert.strictEqual(tasks(r, 'b'), '');
    G.resolveNight(r);
    nextNight(r);
    assert.strictEqual(tasks(r, 'b'), 'wolf,wolf2');
    assert.strictEqual(tasks(r, 'd'), 'save');
  },
  'Big Bad Wolf: only neighbors, and a new victim clears old picks'() {
    const r = game('bigbad', 'villager', 'villager', 'villager', 'villager', 'villager');
    act(r, 'a', 'wolf', 'c');
    assert.ok(G.act(r, P(r, 'a'), { task: 'wolf3', targets: ['e'] }));
    act(r, 'a', 'wolf3', 'd');
    act(r, 'a', 'wolf', 'f');
    assert.strictEqual(G.tasksFor(r, P(r, 'a'))[1].picked, null);
    act(r, 'a', 'wolf3', 'e');
    G.resolveNight(r);
    assert.strictEqual(alive(r), 'abcd');
  },
  'Fang Face sleeps after night 1, Fruit Brute alone cannot hunt'() {
    const r = game('fangface', 'fruitbrute', 'villager', 'villager', 'villager', 'villager');
    assert.strictEqual(tasks(r, 'a') + tasks(r, 'b'), 'wolfwolf');
    G.resolveNight(r); nextNight(r);
    assert.strictEqual(tasks(r, 'a') + tasks(r, 'b'), 'wolf');
    assert.strictEqual(G.packVotes(r, P(r, 'a')), null);
    G.kill(r, ['a']);
    assert.strictEqual(tasks(game('fruitbrute', 'villager', 'villager'), 'a'), '');
  },
  'Old Hag hides from Werewolves but not from poison, and blocks the vote'() {
    const r = game('oldhag', 'werewolf', 'villager', 'villager', 'witch');
    act(r, 'a', 'oldhag', 'c'); act(r, 'b', 'wolf', 'c');
    G.resolveNight(r);
    assert.strictEqual(alive(r), 'abcde');
    G.startVote(r);
    assert.ok(G.castVote(r, P(r, 'c'), 'a') && G.castVote(r, P(r, 'a'), 'c'));
    G.resolveVote(r);
    assert.strictEqual(r.g.away.size, 0);
  },
  'votes: Prince stays, Mayor counts twice, ties, Pacifist, Idiot'() {
    const r = game('prince', 'mayor', 'pacifist', 'idiot', 'werewolf', 'villager');
    G.resolveNight(r);
    vote(r, 'ba', 'de', 'fa');
    assert.ok(P(r, 'a').alive && r.g.revealed.has('a'));
    vote(r, 'bf', 'df', 'fb', 'eb', 'ab');
    assert.strictEqual(alive(r), 'abcdef', 'tie 3 to 3');
    G.startVote(r);
    assert.strictEqual(r.votes.c, 'skip');
    assert.ok(G.castVote(r, P(r, 'c'), 'a') && G.castVote(r, P(r, 'd'), 'skip'));
    G.resolveVote(r);
    assert.ok(r.votes.d && r.votes.d !== 'skip' && r.votes.d !== 'd');
  },
  'trouble: the top two go, skips are ignored, only once'() {
    const r = game('troublemaker', 'werewolf', 'villager', 'villager', 'villager', 'villager', 'villager');
    act(r, 'a', 'trouble');
    G.resolveNight(r);
    vote(r, 'ac', 'bc', 'cd', 'd-', 'e-', 'f-', 'g-');
    assert.strictEqual(alive(r), 'abefg');
    nextNight(r);
    assert.strictEqual(tasks(r, 'a'), '');
    G.resolveNight(r);
    vote(r, 'ae', 'be', 'ef');
    assert.strictEqual(alive(r), 'abfg');
  },
  'Drunk sobers up on night 3, the Ghost dies on night 1'() {
    const r = game('drunk', 'ghost', 'werewolf', 'villager', 'villager', 'villager');
    G.resolveNight(r);
    assert.strictEqual(alive(r), 'acdef');
    nextNight(r);
    assert.strictEqual(P(r, 'a').role, 'drunk');
    G.resolveNight(r); nextNight(r);
    assert.ok(['werewolf', 'villager'].includes(P(r, 'a').role));
  },
  'Wolverine is heard only when closest to the victim'() {
    for (const [victim, sound] of [['b', 'metal'], ['e', undefined], ['c', 'metal']]) {
      const r = game('wolverine', 'villager', 'villager', 'villager', 'werewolf', 'villager');
      if (victim === 'e') r.g.seats = ['a', 'f', 'd', 'c', 'e', 'b'];
      const v = victim === 'e' ? 'c' : victim;
      act(r, 'a', 'wolf', v); act(r, 'e', 'wolf', v);
      assert.strictEqual(G.resolveNight(r).sound, sound, victim);
    }
  },
  'every way to win'() {
    const end = (roles, dead, setup) => { const r = game(...roles); if (setup) setup(r); G.kill(r, [...dead]); return won(r); };
    assert.strictEqual(end(['werewolf', 'villager', 'villager'], 'a'), 'village:bc');
    assert.strictEqual(end(['werewolf', 'villager', 'villager', 'minion', 'lonewolf'], 'bd'), 'wolves:ad');
    assert.strictEqual(end(['werewolf', 'minion', 'villager'], ''), '', 'the Minion counts while a real opponent lives');
    assert.strictEqual(end(['werewolf', 'minion', 'sorceress', 'villager'], 'd'), 'wolves:abc');
    assert.strictEqual(end(['lonewolf', 'villager', 'villager'], 'b'), '');
    assert.strictEqual(end(['lonewolf', 'villager', 'villager'], 'bc'), 'lonewolf:a');
    assert.strictEqual(end(['vampire', 'werewolf', 'villager'], 'c'), '');
    assert.strictEqual(end(['vampire', 'vampire', 'villager'], 'bc'), 'vampires:ab');
    assert.strictEqual(end(['werewolf', 'villager'], 'ab'), 'nobody:');
    assert.strictEqual(end(['cultleader', 'werewolf', 'villager'], 'c', (r) => { act(r, 'a', 'cultleader', 'b'); G.resolveNight(r); }), 'cult:a');
    assert.strictEqual(end(['hoodlum', 'werewolf', 'villager', 'villager'], 'bc', (r) => { act(r, 'a', 'hoodlum', 'b', 'c'); G.resolveNight(r); }), 'village:cd hoodlum:a');
    assert.strictEqual(G.winners(game('werewolf', 'villager', 'villager'), true)[0].team, 'nobody');
  },
};

let failed = 0;
for (const [name, test] of Object.entries(TESTS)) {
  try { test(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n${e.stack.split('\n').slice(0, 6).join('\n')}`); }
}
process.exit(failed ? 1 : 0);
