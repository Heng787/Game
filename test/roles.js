/** One check for every role card.   node test/roles.js */
'use strict';
const assert = require('assert');
const G = require('../game.js');
const R = require('../public/roles.js');
const eq = assert.strictEqual;

/** Players a, b, c... sit in this order and have these roles. It is night 1. */
function game(...roles) {
  const room = { settings: { revealOnDeath: false }, votes: {}, phase: 'night', players: roles.map((_, i) => ({ id: 'abcdefghij'[i], name: 'ABCDEFGHIJ'[i], connected: true })) };
  const counts = {};
  for (const r of roles) counts[r] = (counts[r] || 0) + 1;
  G.begin(room, counts, roles);
  room.g.seats = room.players.map((p) => p.id);
  room.day = 1;
  G.startNight(room);
  return room;
}
const P = (r, id) => r.players.find((p) => p.id === id);
const act = (r, id, task, ...targets) => eq(G.act(r, P(r, id), { task, targets }), null, `${id} ${task} ${targets}`);
const refuse = (r, id, task, ...targets) => assert.ok(G.act(r, P(r, id), { task, targets }), `${id} must not ${task} ${targets}`);
const alive = (r) => r.players.filter((p) => p.alive).map((p) => p.id).join('');
const tasks = (r, id) => G.tasksFor(r, P(r, id)).map((t) => t.id).join();
const result = (r, id) => G.tasksFor(r, P(r, id))[0].result;
const marks = (r, me, p) => G.marksFor(r, P(r, me), P(r, p)).map((m) => m.text).join();
const notes = (r, id) => G.notesFor(r, P(r, id)).join(' ');
const night = (r) => { G.dusk(r); G.startNight(r); };
const won = (r) => (G.winners(r) || []).map((w) => `${w.team}:${w.playerIds.join('')}`).join(' ');
function vote(r, ...votes) {
  G.startVote(r);
  for (const [a, b] of votes) eq(G.castVote(r, P(r, a), b === '-' ? 'skip' : b), null, `${a} votes ${b}`);
  return G.resolveVote(r);
}
const V = 'villager', W = 'werewolf';
/** The wolf attacks `who`; returns the game the next morning. */
const attack = (role, extra = []) => { const r = game(role, W, V, V, V, ...extra); act(r, 'b', 'wolf', 'a'); G.resolveNight(r); return r; };

const TESTS = {
  villager() { const r = attack(V); eq(tasks(r, 'c'), ''); eq(alive(r), 'bcde'); },
  seer() {
    const seen = { [W]: 1, lycan: 1, wolfcub: 1, minion: 0, sorceress: 0, cultleader: 0, vampire: 0, cursed: 0, [V]: 0 };
    for (const [role, bad] of Object.entries(seen)) {
      const r = game('seer', role, V, V, W);
      act(r, 'a', 'seer', 'b');
      eq(result(r, 'a'), bad ? 'B is a Werewolf.' : 'B is not a Werewolf.', role);
      refuse(r, 'a', 'seer', 'c'); // one look a night
      eq(marks(r, 'c', 'b'), '');
    }
  },
  apprentice() { const r = game('apprentice', 'seer', W, V, V); eq(tasks(r, 'a'), ''); G.kill(r, ['b']); eq(P(r, 'a').role, 'seer'); assert.match(notes(r, 'a'), /Seer/); },
  auraseer() {
    const glow = { [V]: 'blue', cultleader: 'blue', minion: 'blue', [W]: 'red', lycan: 'red', sorceress: 'red', vampire: 'purple' };
    for (const [role, color] of Object.entries(glow)) { const r = game('auraseer', role, V, V, W); act(r, 'a', 'auraseer', 'b'); eq(result(r, 'a'), `B has a ${color} glow.`); }
    const r = game('auraseer', 'cultleader', V, V, W); act(r, 'b', 'cultleader', 'c'); G.resolveNight(r); night(r);
    act(r, 'a', 'auraseer', 'c'); eq(result(r, 'a'), 'C has a green glow.');
  },
  pi() {
    const r = game('pi', V, V, W, V, V, V);
    act(r, 'a', 'pi', 'c'); assert.match(result(r, 'a'), /is a Werewolf/);
    G.resolveNight(r); night(r); eq(tasks(r, 'a'), '');
    const q = game('pi', V, V, W, V, V, V); act(q, 'a', 'pi', 'f'); assert.match(result(q, 'a'), /^Neither/);
    const s = game('pi', V, V, W, V, V, V); eq(G.act(s, P(s, 'a'), { task: 'pi', skip: true }), null); G.resolveNight(s); night(s); eq(tasks(s, 'a'), 'pi');
  },
  cupid() {
    const r = game('cupid', V, V, W, V, V); refuse(r, 'a', 'cupid', 'b', 'b'); act(r, 'a', 'cupid', 'b', 'c');
    eq(notes(r, 'b'), ''); G.resolveNight(r); assert.match(notes(r, 'b'), /linked with C/); eq(marks(r, 'b', 'c'), 'Your lover'); eq(marks(r, 'e', 'c'), '');
    vote(r, 'ab', 'cb', 'e-'); eq(alive(r), 'adef'); night(r); eq(tasks(r, 'a'), '');
  },
  bodyguard() {
    const r = game('bodyguard', W, 'vampire', 'witch', V, V);
    act(r, 'a', 'bodyguard', 'e'); act(r, 'b', 'wolf', 'e'); act(r, 'c', 'bite', 'e'); act(r, 'd', 'poison', 'e');
    G.resolveNight(r); eq(alive(r), 'abcdef'); G.dusk(r); eq(alive(r), 'abcdef');
  },
  priest() {
    const r = game('priest', W, V, V, V); act(r, 'a', 'priest', 'c'); act(r, 'b', 'wolf', 'c'); G.resolveNight(r);
    eq(alive(r), 'abcde'); night(r); eq(tasks(r, 'a'), ''); act(r, 'b', 'wolf', 'c'); G.resolveNight(r); eq(alive(r), 'abde');
  },
  hunter() { const r = attack('hunter'); assert.deepStrictEqual(r.g.hunters, ['a']); G.shoot(r, P(r, 'a'), P(r, 'b')); eq(won(r), 'village:acde'); },
  bomber() {
    const r = game('bomber', V, V, W, V, V, V); vote(r, 'ba', 'ca', 'd-'); eq(alive(r), 'cdef'); // b and g sat next to a
    eq(r.g.cause.b + r.g.cause.g + r.g.cause.a, 'bombbombvote');
    const n = attack('bomber', [V]); eq(alive(n), 'cde'); // also at night: b and f
    eq(won(n), 'village:acdef');
    const h = game('bomber', 'hunter', V, W, V, V); act(h, 'd', 'wolf', 'a'); const news = G.resolveNight(h);
    assert.deepStrictEqual(h.g.hunters, ['b']); assert.match(news.lines.join(), /B was killed in an explosion/); assert.match(news.say, /B/);
    const both = game('bomber', V, V, W, 'witch', V); act(both, 'd', 'wolf', 'a'); act(both, 'e', 'poison', 'b'); G.resolveNight(both); eq(alive(both), 'cde'); // a dead neighbor does not pass the bomb on
  },
  mason() { const r = game('mason', 'mason', V, W, 'mason'); eq(marks(r, 'a', 'b') + marks(r, 'e', 'a'), 'Fellow MasonFellow Mason'); eq(marks(r, 'a', 'c') + marks(r, 'c', 'a'), ''); eq(R.clean({ mason: 9 }).mason, 3); },
  pacifist() { const r = game('pacifist', W, V, V); G.resolveNight(r); G.startVote(r); eq(r.votes.a, 'skip'); assert.ok(G.castVote(r, P(r, 'a'), 'b')); },
  prince() { const r = game('prince', W, V, V); G.resolveNight(r); const n = vote(r, 'ba', 'ca'); assert.match(n.lines[0], /Prince/); eq(alive(r), 'abcd'); eq(attack('prince').players[0].alive, false); },
  lycan() { const r = game('lycan', W, V, V); eq(marks(r, 'b', 'a') + tasks(r, 'a'), ''); G.kill(r, ['b']); eq(won(r), 'village:acd'); },
  drunk() {
    const r = game('drunk', W, 'seer', V, V, V);
    for (let i = 0; i < 2; i++) { eq(P(r, 'a').role, 'drunk'); eq(tasks(r, 'a'), ''); G.resolveNight(r); night(r); }
    assert.ok([W, 'seer', V].includes(P(r, 'a').role)); assert.match(notes(r, 'a'), /sobered up/);
  },
  ghost() {
    const r = game('ghost', W, V, V, V); G.resolveNight(r); eq(alive(r), 'bcde'); r.phase = 'discussion';
    assert.ok(G.sendLetter(r, P(r, 'a'), 'AB')); eq(G.sendLetter(r, P(r, 'a'), 'B'), null); assert.ok(G.sendLetter(r, P(r, 'a'), 'C')); assert.ok(G.sendLetter(r, P(r, 'b'), 'C'));
    G.startVote(r); assert.ok(G.castVote(r, P(r, 'a'), 'b')); r.day++; eq(G.sendLetter(r, P(r, 'a'), 'C'), null);
  },
  witch() {
    const r = game('witch', W, V, V, V); act(r, 'a', 'save', 'c'); act(r, 'a', 'poison', 'd'); act(r, 'b', 'wolf', 'c'); G.resolveNight(r);
    eq(alive(r), 'abce'); night(r); eq(tasks(r, 'a'), '');
  },
  spellcaster() {
    const r = game('spellcaster', W, V, V, V); act(r, 'a', 'spellcaster', 'c'); G.resolveNight(r); assert.ok(r.g.silenced.has('c'));
    G.startVote(r); eq(G.castVote(r, P(r, 'c'), 'b'), null); night(r); eq(r.g.silenced.size, 0);
  },
  mayor() { const r = game('mayor', W, V, V, V); G.resolveNight(r); vote(r, 'ab', 'bc'); eq(alive(r), 'acde'); },
  woolf() { const r = game('woolf', W, V, V, V); act(r, 'a', 'woolf', 'c'); act(r, 'b', 'wolf', 'a'); G.resolveNight(r); eq(alive(r), 'bde'); eq(notes(r, 'c'), ''); },
  idiot() { const r = game('idiot', W, V, V); G.resolveNight(r); G.startVote(r); assert.ok(G.castVote(r, P(r, 'a'), 'skip')); G.resolveVote(r); assert.ok('bcd'.includes(r.votes.a)); },
  troublemaker() { const r = game('troublemaker', W, V, V, V, V); act(r, 'a', 'trouble'); G.resolveNight(r); vote(r, 'ac', 'bc', 'ed'); eq(alive(r), 'abef'); night(r); eq(tasks(r, 'a'), ''); },
  toughguy() { const r = attack('toughguy'); eq(alive(r), 'abcde'); eq(notes(r, 'a'), ''); vote(r, 'a-'); G.dusk(r); eq(alive(r), 'bcde'); },
  oldhag() {
    const r = game('oldhag', W, V, V, V); act(r, 'a', 'oldhag', 'c'); act(r, 'b', 'wolf', 'c'); G.resolveNight(r); eq(alive(r), 'abcde'); assert.ok(r.g.away.has('c'));
    G.startVote(r); assert.ok(G.castVote(r, P(r, 'c'), 'b') && G.castVote(r, P(r, 'b'), 'c')); assert.ok(G.castVote(r, P(r, 'a'), 'd') === null); G.resolveVote(r); eq(r.g.away.size, 0);
  },
  doppelganger() { const r = game('doppelganger', W, 'witch', V, V); act(r, 'a', 'doppelganger', 'c'); act(r, 'b', 'wolf', 'c'); G.resolveNight(r); eq(P(r, 'a').role, 'witch'); night(r); eq(tasks(r, 'a'), 'save,poison'); },
  diseased() { const r = attack('diseased'); night(r); eq(tasks(r, 'b'), ''); G.resolveNight(r); night(r); eq(tasks(r, 'b'), 'wolf'); },
  tanner() { for (const how of ['wolf', 'vote']) { const r = how === 'wolf' ? attack('tanner') : game('tanner', W, V, V, V); if (how === 'vote') { G.resolveNight(r); vote(r, 'ba'); } eq(won(r), ''); G.kill(r, ['b']); eq(won(r), 'village:cde tanner:a'); } },
  cursed() { const r = attack('cursed'); eq(alive(r), 'abcde'); eq(P(r, 'a').role, W); night(r); eq(tasks(r, 'a'), 'wolf'); const q = game('cursed', W, V, V); G.resolveNight(q); vote(q, 'ba'); eq(alive(q), 'bcd'); },
  cultleader() {
    const r = game('cultleader', W, V, V);
    for (const id of ['b', 'c', 'd']) { eq(won(r), ''); act(r, 'a', 'cultleader', id); G.resolveNight(r); if (id !== 'd') night(r); }
    eq(won(r), 'cult:a'); eq(marks(r, 'a', 'b'), 'In your cult'); eq(marks(r, 'b', 'c'), ''); assert.match(notes(r, 'b'), /cult/);
  },
  hoodlum() {
    const make = () => { const r = game('hoodlum', W, V, V, V); act(r, 'a', 'hoodlum', 'c', 'd'); G.resolveNight(r); return r; };
    let r = make(); G.kill(r, ['c', 'd', 'b']); eq(won(r), 'village:cde hoodlum:a');
    r = make(); G.kill(r, ['c', 'b']); eq(won(r), 'village:cde');
    r = make(); G.kill(r, ['c', 'd', 'a']); eq(won(r), 'wolves:b');
  },
  huntress() {
    const r = game('huntress', W, V, V, V, V); refuse(r, 'a', 'huntress', 'a'); act(r, 'a', 'huntress', 'c'); const news = G.resolveNight(r);
    eq(alive(r), 'abdef'); assert.match(news.lines.join(), /C was hunted down/); night(r); eq(tasks(r, 'a'), '');
    const s = game('huntress', W, 'bodyguard', V, V); act(s, 'c', 'bodyguard', 'd'); act(s, 'a', 'huntress', 'd'); G.resolveNight(s); eq(alive(s), 'abcde');
    const k = game('huntress', W, V, V); eq(G.act(k, P(k, 'a'), { task: 'huntress', skip: true }), null); G.resolveNight(k); night(k); eq(tasks(k, 'a'), 'huntress'); // skipping keeps it
  },
  insomniac() {
    const r = game('insomniac', V, 'seer', W, V, V); eq(tasks(r, 'a'), ''); assert.match(notes(r, 'a'), /slept well. Neither . nor . has/); // b and f are plain
    G.resolveNight(r); G.kill(r, ['b']); night(r); assert.match(notes(r, 'a'), /Night 2: you woke up. . or ., or both/); // now next to the Seer
    for (const [role, up] of [[W, 1], ['witch', 1], ['vampire', 1], ['cupid', 1], ['alphawolf', 1], ['robber', 1], ['minion', 0], ['mason', 0], ['hunter', 0]]) {
      eq(/woke up/.test(notes(game('insomniac', role, W, V, V), 'a')), !!up, role);
    }
  },
  robber() {
    let r = game('robber', W, 'seer', V, V, V); act(r, 'a', 'robber', 'c'); act(r, 'c', 'seer', 'b'); G.resolveNight(r);
    eq(P(r, 'a').role + P(r, 'c').role, 'seervillager'); assert.match(notes(r, 'a'), /stole the role of C.*the Seer/); assert.match(notes(r, 'c'), /stolen.*a Villager/); assert.ok(!/\bA\b/.test(notes(r, 'c'))); // not told by whom
    night(r); eq(tasks(r, 'a'), 'seer'); eq(tasks(r, 'c'), '');
    r = game('robber', W, W, V, V, V); act(r, 'a', 'robber', 'b'); act(r, 'b', 'wolf', 'd'); act(r, 'c', 'wolf', 'd'); G.resolveNight(r); // steals from the pack
    eq(P(r, 'a').role + P(r, 'b').role, 'werewolfvillager'); eq(alive(r), 'abcef'); eq(marks(r, 'a', 'c') + marks(r, 'c', 'a'), 'Your packYour pack');
    eq(marks(r, 'b', 'c') + marks(r, 'c', 'b'), 'Was in your packWas in your pack'); eq(marks(r, 'b', 'a'), ''); assert.match(notes(r, 'c'), /A has joined you/); assert.match(notes(r, 'c'), /B is no longer one of the pack/);
    G.kill(r, ['c', 'e']); G.kill(r, ['f']); eq(won(r), 'wolves:ac'); // the thief wins with the pack, the robbed player does not
    r = game('robber', W, 'direwolf', V, V, V); act(r, 'c', 'direwolf', 'd'); act(r, 'a', 'robber', 'c'); G.resolveNight(r); G.kill(r, ['d']); eq(alive(r), 'abcef'); night(r); eq(tasks(r, 'a'), 'wolf,direwolf'); // the old bond is gone
    r = game('robber', W, 'witch', V, V, V); act(r, 'a', 'robber', 'c'); act(r, 'b', 'wolf', 'c'); G.resolveNight(r); eq(P(r, 'a').role + alive(r), 'witchabdef'); // the robbed player dies as a Villager
    eq(P(r, 'c').role, V);
  },
  jester() {
    let r = game('jester', W, 'seer', V, V, V); refuse(r, 'a', 'jester', 'a', 'b'); refuse(r, 'a', 'jester', 'b'); act(r, 'a', 'jester', 'b', 'c'); G.resolveNight(r);
    eq(P(r, 'b').role + P(r, 'c').role, 'seerwerewolf'); eq(P(r, 'a').role, 'jester'); eq(won(r), ''); night(r); eq(tasks(r, 'a'), ''); eq(tasks(r, 'b'), 'seer'); eq(tasks(r, 'c'), 'wolf');
    eq(marks(r, 'b', 'c') + marks(r, 'c', 'b'), ''); assert.match(notes(r, 'b'), /switched in the night. You are now the Seer/);
    r = game('jester', V, W, W, V, V); act(r, 'a', 'jester', 'b', 'c'); G.resolveNight(r); eq(marks(r, 'c', 'b') + marks(r, 'b', 'c'), ''); eq(marks(r, 'd', 'c') + marks(r, 'd', 'b'), 'Was in your packYour pack');
    r = game('jester', W, W, 'minion', V, V, V); G.kill(r, ['c']); act(r, 'a', 'jester', 'b', 'd'); G.resolveNight(r); eq(marks(r, 'b', 'c') + marks(r, 'b', 'd'), 'Was in your packWerewolf'); // a wolf who becomes the Minion
    r = game('jester', 'cultleader', V, W, V, V); act(r, 'b', 'cultleader', 'e'); act(r, 'a', 'jester', 'b', 'c'); G.resolveNight(r); eq(marks(r, 'c', 'e') + marks(r, 'b', 'e'), 'In your cult'); // the cult follows its leader's role
    r = game('jester', 'robber', 'seer', W, V, V); act(r, 'b', 'robber', 'c'); act(r, 'a', 'jester', 'b', 'e'); G.resolveNight(r); eq(P(r, 'b').role + P(r, 'c').role + P(r, 'e').role, 'villagervillagerseer'); // Robber first
  },
  minion() { const r = game('minion', W, V, V, V); eq(marks(r, 'a', 'b'), 'Werewolf'); eq(marks(r, 'b', 'a') + tasks(r, 'a'), ''); act(r, 'b', 'wolf', 'a'); G.kill(r, ['c', 'd']); G.kill(r, ['e']); eq(won(r), 'wolves:ab'); },
  sorceress() { const r = game('sorceress', 'seer', W, V, V); act(r, 'a', 'sorceress', 'b'); eq(result(r, 'a'), 'B is the Seer.'); G.resolveNight(r); night(r); act(r, 'a', 'sorceress', 'c'); eq(result(r, 'a'), 'C is not the Seer.'); eq(marks(r, 'a', 'c'), 'Not the Seer'); },
  werewolf() {
    const r = game(W, W, V, V, V, V); eq(marks(r, 'a', 'b'), 'Your pack'); refuse(r, 'a', 'wolf', 'b'); refuse(r, 'c', 'wolf', 'd');
    act(r, 'a', 'wolf', 'c'); act(r, 'b', 'wolf', 'd'); eq(G.nightDone(r), false); act(r, 'b', 'wolf', 'c'); eq(G.nightDone(r), true); G.resolveNight(r); eq(alive(r), 'abdef');
  },
  alphawolf() {
    let r = game('alphawolf', W, V, 'seer', V, V, V); eq(tasks(r, 'a'), 'wolf'); eq(marks(r, 'b', 'a'), 'Your pack'); G.resolveNight(r); vote(r, 'cb'); night(r);
    eq(tasks(r, 'a'), 'wolf,recruit'); refuse(r, 'a', 'recruit', 'a'); act(r, 'a', 'wolf', 'c'); eq(G.nightDone(r), false); act(r, 'a', 'recruit', 'd'); act(r, 'd', 'seer', 'e'); eq(G.nightDone(r), true); const news = G.resolveNight(r);
    eq(P(r, 'd').role, W); eq(alive(r), 'adefg'); eq(marks(r, 'd', 'a') + marks(r, 'a', 'd'), 'Your packYour pack'); eq(marks(r, 'd', 'b'), ''); assert.ok(!/\bD\b/.test(news.lines.join() + news.say)); // the village hears nothing
    night(r); eq(tasks(r, 'a'), 'wolf'); eq(tasks(r, 'd'), 'wolf'); G.kill(r, ['e', 'f']); eq(won(r), 'wolves:abd');
    r = game('alphawolf', W, V, V, V, V); G.kill(r, ['b']); night(r); act(r, 'a', 'wolf', 'c'); act(r, 'a', 'recruit', 'c'); G.resolveNight(r); eq(alive(r) + P(r, 'c').role, 'acdefwerewolf'); // recruited, so not eaten
    r = game('alphawolf', V, V, V); G.resolveNight(r); vote(r, 'bc'); night(r); eq(tasks(r, 'a'), 'wolf'); // no fellow Werewolf has fallen
    r = game('alphawolf', W, V, V, V, V); G.kill(r, ['b']); night(r); G.act(r, P(r, 'a'), { task: 'recruit', skip: true }); G.resolveNight(r); night(r); eq(tasks(r, 'a'), 'wolf,recruit');
  },
  lonewolf() { const r = game('lonewolf', W, V, V, V); eq(tasks(r, 'a'), 'wolf'); G.kill(r, ['b']); G.kill(r, ['c', 'd']); eq(won(r), ''); G.kill(r, ['e']); eq(won(r), 'lonewolf:a'); },
  bigbad() { const r = game('bigbad', V, V, V, V, V); act(r, 'a', 'wolf', 'c'); refuse(r, 'a', 'wolf3', 'f'); act(r, 'a', 'wolf3', 'b'); G.resolveNight(r); eq(alive(r), 'adef'); },
  wolfcub() { const r = game('wolfcub', W, V, V, V, V, V); G.resolveNight(r); vote(r, 'ca'); night(r); eq(tasks(r, 'b'), 'wolf,wolf2'); act(r, 'b', 'wolf', 'c'); act(r, 'b', 'wolf2', 'd'); G.resolveNight(r); eq(alive(r), 'befg'); night(r); eq(tasks(r, 'b'), 'wolf'); },
  direwolf() { const r = game('direwolf', W, V, V, V, V); refuse(r, 'a', 'direwolf', 'b'); act(r, 'a', 'direwolf', 'c'); G.resolveNight(r); vote(r, 'dc'); eq(alive(r), 'bdef'); },
  fangface() { const r = game('fangface', W, V, V, V, V); eq(tasks(r, 'a'), 'wolf'); G.resolveNight(r); night(r); eq(tasks(r, 'a'), ''); G.kill(r, ['b']); eq(tasks(r, 'a') || (G.startNight(r), tasks(r, 'a')), 'wolf'); },
  fruitbrute() { const r = game('fruitbrute', W, V, V, V); eq(tasks(r, 'a'), 'wolf'); G.resolveNight(r); vote(r, 'cb'); night(r); eq(tasks(r, 'a'), ''); eq(won(r), ''); G.kill(r, ['c', 'd']); eq(won(r), 'wolves:ab'); },
  wolverine() { const r = game('wolverine', V, V, W, V, V); act(r, 'a', 'wolf', 'b'); act(r, 'd', 'wolf', 'b'); const n = G.resolveNight(r); eq(n.sound, 'metal'); assert.match(n.lines.join(), /metal/); },
  vampire() {
    const r = game('vampire', 'vampire', V, V, V); refuse(r, 'a', 'bite', 'b'); act(r, 'a', 'bite', 'c'); act(r, 'b', 'bite', 'c'); G.resolveNight(r);
    eq(alive(r), 'abcde'); eq(marks(r, 'c', 'a') + notes(r, 'c'), ''); eq(marks(r, 'b', 'c'), 'Will die after the vote'); vote(r, 'a-'); G.dusk(r); eq(alive(r), 'abde');
    eq(won(r), ''); G.kill(r, ['d', 'e']); eq(won(r), 'vampires:ab');
  },
};

let failed = 0;
for (const id of R.IDS) {
  try { assert.ok(TESTS[id], 'no test'); TESTS[id](); } catch (e) { failed++; console.log(`FAIL ${id}: ${e.message.split('\n').slice(0, 6).join(' ')} ${(e.stack.match(/roles\.js:\d+/g) || []).slice(0, 3)}`); }
}
console.log(failed ? `${failed} roles failed` : `ok   All ${R.IDS.length} roles do what their card says`);
process.exit(failed ? 1 : 0);
