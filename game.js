'use strict';
/**
 * The rules of Werewolf: roles, night tasks, deaths, votes and wins. No sockets and no timers.
 * Works on a room { players, settings, roleCounts, day, votes } and keeps its own state in room.g.
 */
const crypto = require('crypto');
const R = require('./public/roles.js');
const { CAUSES, QUIET, put } = require('./stories.js');

const MAX_DAYS = 30;
const PACK_TASKS = ['wolf', 'wolf2', 'wolf3', 'bite'];

// ---------------------------------------------------------------- helpers
const pickOne = (a) => a[crypto.randomInt(a.length)];
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const getP = (room, id) => room.players.find((p) => p.id === id);
const living = (room) => room.players.filter((p) => p.alive);
const isPack = (p) => R.WOLVES.includes(p.role);
const livingPack = (room) => living(room).filter(isPack);
const looksWolf = (p) => isPack(p) || p.role === 'lycan';
const others = (room, p) => living(room).filter((x) => x !== p);
/** "a Villager", but "the Seer": only some roles exist more than once. */
const withArticle = (role) => `${R.ROLES[role].max > 1 ? 'a' : 'the'} ${R.ROLES[role].name}`;
const roleSuffix = (room, p) => (room.settings.revealOnDeath ? ` They were ${withArticle(p.role)}.` : '');
const mine = (room, p) => room.g.me[p.id];
const note = (room, p, text) => mine(room, p).notes.push(text);
const inCult = (g, id) => Object.values(g.cult).some((set) => set.has(id));

const livingSeats = (room) => room.g.seats.filter((id) => getP(room, id)?.alive);
/** Nearest living player on each side, in seat order. */
function neighbors(room, id) {
  const s = livingSeats(room), i = s.indexOf(id), n = s.length;
  return i < 0 ? [] : [...new Set([s[(i + n - 1) % n], s[(i + 1) % n]])].filter((x) => x !== id);
}
function distance(room, a, b) {
  const s = livingSeats(room), d = Math.abs(s.indexOf(a) - s.indexOf(b));
  return Math.min(d, s.length - d);
}

// ---------------------------------------------------------------- start & role changes
const fresh = () => ({ used: {}, picks: {}, nights: 0, stops: 0 });

/** Deal the roles. `deck` (one role per player, in order) is only given by tests. */
function begin(room, counts, deck) {
  deck ||= shuffle(Object.entries(counts).flatMap(([id, n]) => Array(n).fill(id)));
  room.roleCounts = counts;
  room.day = 0;
  room.votes = {};
  room.players.forEach((p, i) => { p.role = deck[i]; p.alive = true; });
  room.g = {
    seats: shuffle(room.players.map((p) => p.id)),
    me: Object.fromEntries(room.players.map((p) => [p.id, { ...fresh(), notes: [], seen: {}, known: {}, letterDay: 0, was: [] }])), // was: roles held before
    links: [], // pairs of lovers
    falls: [], // [a, b, cause]: when a dies, b dies too
    cause: {}, // player id -> how they died, see stories.js
    cult: {}, // leader id -> Set of members
    bites: [], wounds: [], // they die after the next vote
    silenced: new Set(), away: new Set(), revealed: new Set(),
    hunters: [], tanners: [], letters: [],
    fallen: false, // has a Werewolf been eliminated yet?
    cub: false, sick: false, trouble: false, night: null,
  };
  learn(room);
}

/** What p knows about x because of their roles. */
function tie(p, x) {
  if (isPack(p) && isPack(x)) return { icon: 'werewolf', text: 'Your pack', tone: 'red' };
  if (p.role === 'vampire' && x.role === 'vampire') return { icon: 'vampire', text: 'Fellow Vampire', tone: 'purple' };
  if (p.role === 'mason' && x.role === 'mason') return { icon: 'mason', text: 'Fellow Mason', tone: 'good' };
  if (p.role === 'minion' && isPack(x)) return { icon: 'werewolf', text: 'Werewolf', tone: 'bad' };
  return null;
}
const PAST = { 'Your pack': 'Was in your pack', 'Fellow Vampire': 'Was your fellow Vampire', 'Fellow Mason': 'Was your fellow Mason', Werewolf: 'Was a Werewolf' };

/** Lasting knowledge of who is who. Kept after that player dies; marked as past when a role was stolen or switched. */
function learn(room) {
  for (const p of living(room)) {
    const known = mine(room, p).known;
    for (const x of room.players) {
      if (x === p) continue;
      const now = tie(p, x), old = known[x.id];
      if (now && x.alive) known[x.id] = now;
      else if (old && old.text !== now?.text && PAST[old.text]) known[x.id] = { icon: old.icon, text: PAST[old.text], tone: 'info' };
    }
  }
}

const groupOf = (role) => (R.WOLVES.includes(role) ? 'pack' : role === 'vampire' ? 'Vampires' : null);
/** Give players new roles with fresh powers, all at the same moment: [[player, role, why]]. */
function recast(room, changes) {
  const g = room.g, before = changes.map(([p]) => p.role);
  changes.forEach(([p, role], i) => {
    p.role = role;
    Object.assign(mine(room, p), fresh());
    mine(room, p).was.push(before[i]);
    // Bonds of the old role end with it. Lovers stay lovers.
    g.falls = g.falls.filter(([a, b, how]) => !(how === 'fear' && a === p.id) && !(how === 'bond' && b === p.id));
  });
  // A cult follows its leader's role.
  const old = changes[before.indexOf('cultleader')]?.[0], next = changes.find(([, role]) => role === 'cultleader')?.[0];
  if (old && old !== next) {
    const cult = g.cult[old.id];
    delete g.cult[old.id];
    if (cult && next) { cult.delete(next.id); g.cult[next.id] = cult; }
  }
  changes.forEach(([p, role, why], i) => {
    note(room, p, `${why} You are now ${withArticle(role)}.`);
    const from = groupOf(before[i]), to = groupOf(role);
    if (from === to) return;
    for (const x of others(room, p)) {
      if (changes.some(([c]) => c === x)) continue; // they learn it from their own new role
      if (from && groupOf(x.role) === from) note(room, x, `${p.name} is no longer one of the ${from}.`);
      if (to && groupOf(x.role) === to) note(room, x, `${p.name} has joined you and is now one of the ${to}.`);
    }
  });
  learn(room);
}
const become = (room, p, role, why) => recast(room, [[p, role, why]]);

// ---------------------------------------------------------------- night tasks
/** Pack members who wake tonight. Fang Face sleeps after his first night while another one lives. */
function awakePack(room) {
  const pack = livingPack(room);
  return pack.filter((p) => p.role !== 'fangface' || pack.length === 1 || mine(room, p).nights <= 1);
}
const prey = (room) => living(room).filter((p) => !isPack(p));

/** The pack's current choice for a shared task: most votes, ties broken by tonight's random order. */
function lead(room, task) {
  const n = room.g.night, tally = {};
  for (const [id, a] of Object.entries(n.picks[task] || {})) {
    if (!getP(room, id)?.alive) continue;
    const t = a.skip ? 'skip' : a.targets[0];
    tally[t] = (tally[t] || 0) + 1;
  }
  const [top] = Object.keys(tally).sort((a, b) => tally[b] - tally[a] || (n.rank[b] ?? -1) - (n.rank[a] ?? -1));
  return top && top !== 'skip' ? top : null;
}

/*
 * title, hint, targets(room, p) -> players; need: how many (default 1);
 * first: only on the first night with the role; once: one use per game, may be skipped; when(room): only then;
 * look(room, target) -> [result text, mark]: shown at once.
 */
const seen = (icon, text, tone) => ({ icon, text, tone });
const TASKS = {
  wolf: { title: 'Choose a victim', hint: 'Agree with the pack. The player with the most votes is attacked.', targets: prey },
  wolf2: {
    title: 'Choose a second victim', hint: 'Revenge for the Wolf Cub: the pack attacks one more player tonight.',
    targets: (room) => prey(room).filter((x) => x.id !== lead(room, 'wolf')),
  },
  wolf3: {
    title: 'Attack a neighbor too', hint: 'The Big Bad Wolf lets the pack attack a neighbor of its victim. Choose the first victim before this one.', skip: true,
    targets: (room) => {
      const near = neighbors(room, lead(room, 'wolf')), second = lead(room, 'wolf2');
      return prey(room).filter((x) => near.includes(x.id) && x.id !== second);
    },
  },
  bite: {
    title: 'Choose a player to bite', hint: 'Agree with the other Vampires. The bitten player dies after the next vote.',
    targets: (room) => living(room).filter((x) => x.role !== 'vampire'),
  },
  seer: {
    title: 'Look into a player', hint: 'Learn if they are a Werewolf.', targets: others,
    look: (_r, t) => (looksWolf(t) ? [`${t.name} is a Werewolf.`, seen('werewolf', 'Werewolf', 'bad')] : [`${t.name} is not a Werewolf.`, seen('check', 'Not a Werewolf', 'good')]),
  },
  auraseer: {
    title: 'See a glow', hint: 'Blue: Villager. Red: Werewolf. Green: Cult. Purple: Vampire.', targets: others,
    look: (room, t) => {
      const [c, e] = looksWolf(t) || t.role === 'sorceress' ? ['Red', 'dot'] : t.role === 'vampire' ? ['Purple', 'dot'] : inCult(room.g, t.id) ? ['Green', 'dot'] : ['Blue', 'dot'];
      return [`${t.name} has a ${c.toLowerCase()} glow.`, seen(e, `${c} glow`, c.toLowerCase())];
    },
  },
  pi: {
    title: 'Investigate a player', hint: 'Once per game: learn if this player or a neighbor is a Werewolf.', once: true, targets: others,
    look: (room, t) => ([t, ...neighbors(room, t.id).map((id) => getP(room, id))].some(looksWolf)
      ? [`${t.name} or one of their neighbors is a Werewolf.`, seen('pi', 'Werewolf here or next to them', 'bad')]
      : [`Neither ${t.name} nor their neighbors are Werewolves.`, seen('pi', 'No Werewolf here or next to them', 'good')]),
  },
  sorceress: {
    title: 'Look for the Seer', hint: 'Learn if this player is the Seer.', targets: others,
    look: (_r, t) => (t.role === 'seer' ? [`${t.name} is the Seer.`, seen('seer', 'The Seer', 'purple')] : [`${t.name} is not the Seer.`, seen('cross', 'Not the Seer', 'info')]),
  },
  cupid: { title: 'Link two players', hint: 'If one of them dies, so does the other. You may pick yourself.', first: true, need: 2, targets: living },
  woolf: { title: 'Who is afraid of you?', hint: 'If you are eliminated, that player is eliminated too.', first: true, targets: others },
  direwolf: { title: 'Choose a companion', hint: 'If they are eliminated, so are you.', first: true, targets: prey },
  doppelganger: { title: 'Choose a player to copy', hint: 'When they are eliminated, you take over their role.', first: true, targets: others },
  hoodlum: { title: 'Choose your 2 targets', hint: 'You win if both are eliminated and you live to the end.', first: true, need: 2, targets: others },
  bodyguard: { title: 'Protect a player', hint: 'They cannot be eliminated tonight. The second Werewolf attack you stop kills you.', targets: living },
  priest: { title: 'Bless a player', hint: 'Once per game: they cannot be eliminated tonight.', once: true, targets: living },
  save: { title: 'Save a player', hint: 'Once per game: they cannot be eliminated tonight.', once: true, targets: living },
  poison: { title: 'Eliminate a player', hint: 'Once per game: they die tonight, unless someone protects them.', once: true, targets: others },
  huntress: { title: 'Hunt a player', hint: 'Once per game: they are eliminated tonight, unless someone protects them.', once: true, targets: others },
  recruit: {
    title: 'Turn a player into a Werewolf', hint: 'Once per game: a fellow Werewolf has fallen, so you may recruit a new one.', once: true,
    when: (room) => room.g.fallen, targets: prey,
  },
  robber: { title: 'Steal a role', hint: 'Once per game: at the end of the night you take over their role and team, and they become a Villager.', once: true, targets: others },
  jester: { title: 'Switch two roles', hint: 'Once per game: at the end of the night these two players switch roles.', once: true, need: 2, targets: others },
  spellcaster: { title: 'Silence a player', hint: 'They cannot speak or chat tomorrow.', targets: others },
  oldhag: { title: 'Send a player away', hint: 'Werewolves cannot eliminate them tonight. Tomorrow they are away until the vote is over.', targets: others },
  trouble: { title: 'Stir up trouble', hint: 'Once per game: two players are voted out tomorrow.', once: true, need: 0, targets: () => [] },
  cultleader: {
    title: 'Recruit a player', hint: 'They join your cult. You win when every living player is in it.',
    targets: (room, p) => others(room, p).filter((x) => !room.g.cult[p.id]?.has(x.id)),
  },
};
const ROLE_TASKS = { witch: ['save', 'poison'], troublemaker: ['trouble'], vampire: ['bite'], alphawolf: ['recruit'] };
/** Does this role wake up at night to do something? The Insomniac hears it. */
const wakes = (role) => R.WOLVES.includes(role) || !!TASKS[role] || !!ROLE_TASKS[role];

function taskIds(room, p) {
  const n = room.g.night, me = mine(room, p);
  if (!n || !p.alive) return [];
  const ids = [];
  if (isPack(p) && n.hunt && awakePack(room).includes(p)) {
    ids.push('wolf');
    if (n.cub) ids.push('wolf2');
    if (living(room).some((x) => x.role === 'bigbad')) ids.push('wolf3');
  }
  for (const id of ROLE_TASKS[p.role] || (TASKS[p.role] ? [p.role] : [])) {
    if ((TASKS[id].first && me.nights !== 1) || me.used[id] || (TASKS[id].when && !TASKS[id].when(room))) continue;
    ids.push(id);
  }
  return ids;
}

/** Tonight's tasks of one player, ready to send to them. */
function tasksFor(room, p) {
  const out = [];
  for (const id of taskIds(room, p)) {
    const t = TASKS[id], need = t.need ?? 1, a = room.g.night.picks[id]?.[p.id];
    const targets = t.targets(room, p).map((x) => x.id);
    if (targets.length < need && id !== 'wolf3') continue;
    out.push({
      id, title: t.title, hint: t.hint, need, canSkip: !!(t.once || t.skip), targets,
      picked: a && !a.skip ? a.targets : null, skipped: !!(a && a.skip),
      final: !!a && !PACK_TASKS.includes(id), result: (a && a.result) || null,
    });
  }
  return out;
}

function startNight(room) {
  const g = room.g;
  g.silenced.clear();
  g.away.clear();
  g.night = null;
  if (room.day >= 3) {
    const pool = Object.keys(room.roleCounts).filter((r) => r !== 'drunk' && r !== 'ghost');
    for (const p of living(room)) if (p.role === 'drunk') become(room, p, pickOne(pool), 'You sobered up.');
  }
  for (const p of living(room)) {
    mine(room, p).nights++;
    if (p.role !== 'insomniac') continue;
    const near = neighbors(room, p.id).map((id) => getP(room, id)), names = near.map((x) => x.name);
    note(room, p, near.some((x) => wakes(x.role))
      ? `Night ${room.day}: you woke up. ${names.length > 1 ? `${names.join(' or ')}, or both,` : names[0]} must have a night role.`
      : `Night ${room.day}: you slept well. ${names.length > 1 ? `Neither ${names.join(' nor ')} has` : `${names[0]} does not have`} a night role.`);
  }
  const pack = livingPack(room);
  const tooWeak = pack.length === 1 && pack[0].role === 'fruitbrute';
  const hunt = pack.length > 0 && !g.sick && !tooWeak;
  g.night = {
    picks: {}, // task -> { playerId: { targets, result } | { skip } }
    rank: Object.fromEntries(shuffle(living(room).map((p) => p.id)).map((id, i) => [id, i])),
    sick: g.sick, tooWeak, hunt, cub: hunt && g.cub,
  };
  g.sick = false;
  if (g.night.cub) g.cub = false;
}

/** A player answers one of their tasks. Returns an error text or null. */
function act(room, p, { task, targets, skip } = {}) {
  const t = room.g?.night && p.alive && tasksFor(room, p).find((x) => x.id === task);
  if (!t) return 'You have no such action right now.';
  if (t.final) return 'You already did this tonight.';
  const picks = (room.g.night.picks[t.id] ||= {});
  if (skip) {
    if (!t.canSkip) return 'You cannot skip this.';
    picks[p.id] = { skip: true };
  } else {
    const ids = Array.isArray(targets) ? [...new Set(targets)] : [];
    if (ids.length !== t.need || (Array.isArray(targets) && targets.length !== t.need)) return t.need === 2 ? 'Pick 2 different players.' : 'Pick one player.';
    if (!ids.every((id) => t.targets.includes(id))) return 'You cannot pick that player.';
    const a = (picks[p.id] = { targets: ids });
    if (TASKS[t.id].look) {
      const [text, mark] = TASKS[t.id].look(room, getP(room, ids[0]));
      a.result = text;
      (mine(room, p).seen[ids[0]] ||= {})[t.id] = mark;
    }
  }
  // A new first victim can make the other picks of the pack impossible.
  for (const id of ['wolf2', 'wolf3']) {
    const ok = TASKS[id].targets(room, p).map((x) => x.id), all = room.g.night.picks[id] || {};
    for (const [who, a] of Object.entries(all)) if (!a.skip && !ok.includes(a.targets[0])) delete all[who];
  }
  return null;
}

/** Has every living, connected player finished, and does the pack agree? */
function nightDone(room) {
  const said = {};
  for (const p of living(room)) {
    if (!p.connected) continue;
    for (const t of tasksFor(room, p)) {
      if (t.need && !t.targets.length) continue;
      if (!t.picked && !t.skipped) return false;
      if (PACK_TASKS.includes(t.id)) (said[t.id] ||= new Set()).add(t.skipped ? 'skip' : t.picked[0]);
    }
  }
  return Object.values(said).every((s) => s.size === 1);
}

/** What the pack (or the vampires) picked so far, or null for everyone else. */
function packVotes(room, p) {
  const ids = taskIds(room, p).filter((t) => PACK_TASKS.includes(t));
  if (!ids.length) return null;
  const out = {};
  for (const t of ids) for (const [id, a] of Object.entries(room.g.night.picks[t] || {})) if (!a.skip) (out[id] ||= []).push(a.targets[0]);
  return out;
}

// ---------------------------------------------------------------- deaths
/** Eliminate players and everyone who falls with them. Returns all the dead, the given ones first. `cause`: one for all, or by player id. */
function kill(room, ids, cause = 'vote') {
  const g = room.g, dead = [], seats = livingSeats(room);
  const take = (id, how) => {
    const p = getP(room, id);
    if (p && p.alive) { p.alive = false; g.cause[id] = how; dead.push(p); }
  };
  ids.forEach((id) => take(id, cause[id] || cause));
  for (let i = 0; i < dead.length; i++) {
    const p = dead[i];
    for (const [a, b, how] of g.falls) if (a === p.id) take(b, how);
    // The bomb hits whoever sat beside them when this moment began.
    if (p.role === 'bomber') for (const k of [-1, 1]) take(seats[(seats.indexOf(p.id) + k + seats.length) % seats.length], 'bomb');
    if (p.role === 'hunter') g.hunters.push(p.id);
    if (p.role === 'tanner') g.tanners.push(p.id);
    if (p.role === 'wolfcub') g.cub = true;
    if (isPack(p)) g.fallen = true;
  }
  // Roles are inherited last, so nobody inherits while dying in the same moment.
  for (const p of living(room)) {
    const model = p.role === 'doppelganger' && dead.find((d) => d.id === mine(room, p).picks.doppelganger?.[0]);
    if (model) become(room, p, model.role, `${model.name} was eliminated.`);
  }
  if (dead.some((d) => d.role === 'seer')) {
    for (const p of living(room)) if (p.role === 'apprentice') become(room, p, 'seer', 'The Seer was eliminated.');
  }
  return dead;
}

/** How they died: the line on screen, and the story for the narrator. */
const fate = (room, p) => put(CAUSES[room.g.cause[p.id]][0], p.name) + roleSuffix(room, p);
const story = (room, p) => put(pickOne(CAUSES[room.g.cause[p.id]].slice(1)), p.name) + roleSuffix(room, p);
const tell = (room, dead) => dead.map((p) => story(room, p));

/** Remember first-night choices and tell the players who must know. */
function bind(room, p, task, ids) {
  const g = room.g, names = ids.map((id) => getP(room, id).name);
  mine(room, p).picks[task] = ids;
  if (task === 'cupid') {
    const [a, b] = ids;
    g.links.push(ids);
    g.falls.push([a, b, 'love'], [b, a, 'love']);
    note(room, p, `You linked ${names[0]} and ${names[1]}.`);
    ids.forEach((id, i) => note(room, getP(room, id), `You are linked with ${names[1 - i]}. If one of you dies, so does the other.`));
  } else if (task === 'woolf') {
    g.falls.push([p.id, ids[0], 'fear']);
    note(room, p, `${names[0]} is afraid of you. If you are eliminated, so are they.`);
  } else if (task === 'direwolf') {
    g.falls.push([ids[0], p.id, 'bond']);
    note(room, p, `${names[0]} is your companion. If they are eliminated, so are you.`);
  } else if (task === 'doppelganger') note(room, p, `When ${names[0]} is eliminated, you take over their role.`);
  else if (task === 'hoodlum') note(room, p, `Your targets are ${names[0]} and ${names[1]}. You win if both are eliminated and you live to the end.`);
}

/** End the night and start the next day. Returns the morning announcement. */
function resolveNight(room) {
  const g = room.g, n = g.night;
  const list = (task) => Object.entries(n.picks[task] || {}).filter(([, a]) => !a.skip).map(([id, a]) => [getP(room, id), a.targets]);
  const chosen = (task) => list(task).map(([, ids]) => ids[0]);

  const victims = n.hunt ? [...new Set(['wolf', 'wolf2', 'wolf3'].map((t) => lead(room, t)).filter(Boolean))] : [];
  const bitten = lead(room, 'bite');
  const pack = awakePack(room);
  const metal = victims.some((v) => {
    const near = Math.min(...pack.map((w) => distance(room, w.id, v)));
    return pack.some((w) => w.role === 'wolverine' && distance(room, w.id, v) === near);
  });

  for (const id of Object.keys(TASKS)) {
    for (const [p, ids] of list(id)) {
      if (TASKS[id].once) mine(room, p).used[id] = true;
      if (TASKS[id].first) bind(room, p, id, ids);
    }
  }
  for (const [p, [id]] of list('cultleader')) {
    (g.cult[p.id] ||= new Set()).add(id);
    note(room, getP(room, id), 'You are now in a cult.');
  }
  if (list('trouble').length) g.trouble = true;
  // Roles change hands before anyone dies: first the Robber, then the Jester, then the Alpha Wolf.
  for (const [p, [id]] of list('robber')) {
    const t = getP(room, id);
    recast(room, [[p, t.role, `You stole the role of ${t.name}.`], [t, 'villager', 'Your role was stolen in the night.']]);
  }
  for (const [p, ids] of list('jester')) {
    const [a, b] = ids.map((id) => getP(room, id)), why = 'Your role was switched in the night.';
    note(room, p, `You switched the roles of ${a.name} and ${b.name}.`);
    recast(room, [[a, b.role, why], [b, a.role, why]]);
  }
  const recruits = chosen('recruit');
  for (const id of recruits) if (!isPack(getP(room, id))) become(room, getP(room, id), 'werewolf', 'The Alpha Wolf bit you, and let you live.');

  const hidden = new Set(chosen('oldhag'));
  const guards = list('bodyguard');
  const safe = new Set([...chosen('bodyguard'), ...chosen('priest'), ...chosen('save')]);
  const dying = {}; // id -> cause; the first cause counts
  const doom = (id, how) => { dying[id] ||= how; };
  for (const p of living(room)) if (p.role === 'ghost') doom(p.id, 'ghost');
  for (const id of victims) {
    const v = getP(room, id);
    if (hidden.has(id) || recruits.includes(id)) continue; // the pack does not eat its newest member
    if (safe.has(id)) {
      for (const [b, [t]] of guards) if (t === id && ++mine(room, b).stops >= 2) doom(b.id, 'guard');
    } else if (v.role === 'cursed') become(room, v, 'werewolf', 'The Werewolves attacked you, and the curse woke up.');
    else if (v.role === 'toughguy') g.wounds.push(id);
    else {
      doom(id, 'wolf');
      if (v.role === 'diseased') g.sick = true;
    }
  }
  for (const id of chosen('poison')) if (!safe.has(id)) doom(id, 'poison');
  for (const id of chosen('huntress')) if (!safe.has(id)) doom(id, 'hunted');
  if (bitten && !safe.has(bitten)) g.bites.push(bitten);

  const silenced = chosen('spellcaster');
  g.night = null;
  // Shuffled, so the order never tells whose death caused another.
  const dead = shuffle(kill(room, Object.keys(dying), dying));
  g.silenced = new Set(silenced);
  g.away = hidden;
  room.day += 1;
  const lines = dead.map((p) => fate(room, p));
  const say = dead.length ? ['The sun rises, but not for everyone.', ...tell(room, dead)] : [pickOne(QUIET)];
  if (!lines.length) lines.push('{pacifist} A peaceful night. Nobody died.');
  if (metal) {
    lines.push('You hear a scrape of metal in the dark.');
    say.push('And somewhere in the dark, metal scraped against stone.');
  }
  return { title: `{sunrise} Day ${room.day}: the sun rises`, lines, say: say.join('\n'), ...(metal && { sound: 'metal' }) };
}

/** The Hunter's last shot, or none. */
function shoot(room, hunter, target) {
  if (!target || !target.alive) return { title: "{hunter} The Hunter's Revenge", lines: [`{hunter} ${hunter.name}, the Hunter, did not shoot anyone.`], say: `${hunter.name} lowers the rifle. There has been enough blood today.` };
  const [first, ...rest] = kill(room, [target.id], 'shot');
  return {
    title: "{hunter} The Hunter's Revenge",
    lines: [`{blast} ${hunter.name}, the Hunter, fired a final shot at ${first.name}!${roleSuffix(room, first)}`, ...rest.map((p) => fate(room, p))],
    say: tell(room, [first, ...rest]).join('\n'),
  };
}

/** After the vote: bites and the Tough Guy's wounds. Returns an announcement, or null if nobody dies. */
function dusk(room) {
  const g = room.g, dying = Object.fromEntries([...g.wounds.map((id) => [id, 'wound']), ...g.bites.map((id) => [id, 'bite'])]);
  g.bites = [];
  g.wounds = [];
  const dead = shuffle(kill(room, Object.keys(dying), dying));
  return dead.length ? { title: '{sunset} The sun goes down', lines: dead.map((p) => fate(room, p)), say: ['The sun goes down, and the day claims its due.', ...tell(room, dead)].join('\n') } : null;
}

// ---------------------------------------------------------------- vote
const isAway = (room, p) => !!room.g?.away.has(p.id);
const present = (room) => living(room).filter((p) => !isAway(room, p));

function startVote(room) {
  room.votes = {};
  const crowd = present(room);
  // The Pacifist's automatic vote stays hidden for a while: an instant skip would give them away.
  room.g.showAuto = 1 + crypto.randomInt(Math.max(1, crowd.length - 1));
  for (const p of crowd) if (p.role === 'pacifist') room.votes[p.id] = 'skip';
}

function votesFor(room, me) {
  const auto = (id) => getP(room, id).role === 'pacifist';
  const all = Object.entries(room.votes);
  const show = all.filter(([id]) => !auto(id)).length >= room.g.showAuto;
  return Object.fromEntries(all.filter(([id]) => show || id === me.id || !auto(id)));
}

function voteInfo(room, me) {
  const away = isAway(room, me), can = me.alive && !away;
  const pacifist = can && me.role === 'pacifist', idiot = can && me.role === 'idiot';
  return {
    canVote: can, canSkip: can && !idiot, mustSkip: pacifist,
    targets: can && !pacifist ? present(room).map((p) => p.id) : [],
    note: away && me.alive ? 'You are away from the village until the vote is over.' : pacifist ? 'You are the Pacifist. You always skip.'
      : idiot ? 'You are the Village Idiot. You must vote for someone.' : null,
    double: room.g.trouble,
  };
}

function castVote(room, p, targetId) {
  const v = voteInfo(room, p);
  if (!v.canVote) return 'You cannot vote right now.';
  if (targetId === 'skip' ? !v.canSkip : v.mustSkip) return v.note;
  if (targetId !== 'skip' && !v.targets.includes(targetId)) return 'Pick a living player who is in the village.';
  room.votes[p.id] = targetId;
  return null;
}
const voteDone = (room) => present(room).every((p) => !p.connected || room.votes[p.id]);

function resolveVote(room) {
  const g = room.g, tally = {}, breakdown = [], lines = [], say = [];
  for (const p of present(room)) {
    if (p.role === 'idiot' && !room.votes[p.id]) {
      const options = present(room).filter((x) => x !== p);
      if (options.length) room.votes[p.id] = pickOne(options).id;
    }
    const t = room.votes[p.id];
    if (!t) continue;
    tally[t] = (tally[t] || 0) + (p.role === 'mayor' ? 2 : 1);
    breakdown.push({ from: p.name, to: t === 'skip' ? 'Skip' : getP(room, t).name });
  }
  if (g.trouble) delete tally.skip;
  const ranked = shuffle(Object.entries(tally)).sort((a, b) => b[1] - a[1]);
  let out = [];
  if (g.trouble) out = ranked.slice(0, 2).map((e) => e[0]);
  else if (ranked.length > 1 && ranked[0][1] === ranked[1][1]) {
    lines.push('{scales} The vote was tied. Nobody was eliminated.');
    say.push('The village is split in two. The rope hangs empty tonight.');
  }
  else if (ranked.length && ranked[0][0] !== 'skip') out = [ranked[0][0]];
  g.trouble = false;
  g.away.clear();

  const princes = out.filter((id) => getP(room, id).role === 'prince');
  for (const id of princes) {
    g.revealed.add(id);
    lines.push(`{prince} The village voted for ${getP(room, id).name}, but they are the Prince and stay.`);
    say.push(`The crowd drags ${getP(room, id).name} forward, and then falls to its knees. This is the Prince. The Prince stays.`);
  }
  out = out.filter((id) => !princes.includes(id));
  const dead = kill(room, out);
  lines.push(...dead.map((p) => fate(room, p)));
  say.push(...tell(room, dead));
  if (!lines.length) {
    lines.push('{scales} The village chose not to eliminate anyone.');
    say.push('The village looks away, and goes home. Nobody hangs today. Let us hope that was wise.');
  }
  return { title: '{scales} The village has voted', lines, say: say.join('\n'), breakdown };
}

// ---------------------------------------------------------------- winning
const TITLES = {
  village: '{village} The Village wins!', wolves: '{werewolf} The Werewolves win!', vampires: '{vampire} The Vampires win!', cult: '{cultleader} The Cult Leader wins!',
  lonewolf: '{lonewolf} The Lone Wolf wins!', nobody: '{grave} Nobody wins.', tanner: '{tanner} The Tanner wins!', hoodlum: '{hoodlum} The Hoodlum wins!',
};

function mainWinner(room) {
  const g = room.g, alive = living(room);
  const leader = alive.find((l) => l.role === 'cultleader' && alive.every((p) => p === l || g.cult[l.id]?.has(p.id)));
  if (leader) return ['cult', [leader]];
  if (!alive.length) return ['nobody', []];
  if (alive.length === 1 && alive[0].role === 'lonewolf') return ['lonewolf', alive];
  if (alive.every((p) => p.role === 'vampire')) return ['vampires', room.players.filter((p) => p.role === 'vampire')];
  const pack = alive.filter(isPack), team = (p) => R.ROLES[p.role].team;
  if (alive.some((p) => p.role === 'vampire')) return null;
  if (!pack.length) return ['village', room.players.filter((p) => team(p) === 'village' && p.role !== 'tanner' && p.role !== 'hoodlum')];
  if (pack.length === 1 && pack[0].role === 'lonewolf' && alive.length === 2) return null;
  const rest = alive.some((p) => team(p) !== 'wolves') ? alive.length - pack.length : 0;
  return rest <= 1 ? ['wolves', room.players.filter((p) => team(p) === 'wolves' && p.role !== 'lonewolf')] : null;
}

/** The list of winners, or null while the game goes on. `draw` ends it with nobody winning. */
function winners(room, draw) {
  const main = mainWinner(room) || (draw ? ['nobody', []] : null);
  if (!main) return null;
  const list = [main];
  const tanners = room.g.tanners.map((id) => getP(room, id)).filter(Boolean);
  const hoodlums = living(room).filter((p) => p.role === 'hoodlum' && mine(room, p).picks.hoodlum?.every((id) => !getP(room, id)?.alive));
  if (tanners.length) list.push(['tanner', tanners]);
  if (hoodlums.length) list.push(['hoodlum', hoodlums]);
  return list.map(([team, who]) => ({ team, title: TITLES[team], playerIds: who.map((p) => p.id) }));
}

// ---------------------------------------------------------------- what one player knows
function marksFor(room, me, p) {
  const g = room.g, my = g.me[me.id], out = [];
  const add = (icon, text, tone) => out.push({ icon, text, tone });
  const chose = (task) => my.picks[task]?.includes(p.id);
  if (my.known[p.id]) out.push(my.known[p.id]);
  out.push(...Object.values(my.seen[p.id] || {}));
  if (me !== p && g.links.some((l) => l.includes(me.id) && l.includes(p.id))) add('cupid', 'Your lover', 'info');
  if (chose('cupid')) add('cupid', 'Linked by you', 'info');
  if (chose('woolf')) add('woolf', 'Afraid of you', 'info');
  if (chose('direwolf')) add('direwolf', 'Your companion', 'info');
  if (chose('doppelganger')) add('doppelganger', 'You copy them', 'info');
  if (chose('hoodlum')) add('target', 'Your target', 'info');
  if (g.cult[me.id]?.has(p.id)) add('cultleader', 'In your cult', 'green');
  if (me.role === 'vampire' && g.bites.includes(p.id)) add('wound', 'Will die after the vote', 'purple');
  return out;
}

function notesFor(room, me) {
  const n = room.g.night, out = [...room.g.me[me.id].notes];
  if (n && me.alive && isPack(me)) {
    if (n.sick) out.push('Your last victim was Diseased. The pack cannot eliminate anyone tonight.');
    else if (n.tooWeak) out.push('You are the last Werewolf. You cannot eliminate anyone at night.');
  }
  return out;
}

const canSendLetter = (room, p) => !p.alive && p.role === 'ghost' && ['discussion', 'vote'].includes(room.phase) && mine(room, p).letterDay !== room.day;
function sendLetter(room, p, letter) {
  if (!room.g || !canSendLetter(room, p)) return 'You cannot send a letter right now.';
  if (typeof letter !== 'string' || !/^[A-Z]$/.test(letter)) return 'Pick one letter from A to Z.';
  mine(room, p).letterDay = room.day;
  room.g.letters.push({ day: room.day, letter });
  return null;
}

module.exports = {
  MAX_DAYS, begin, startNight, tasksFor, packVotes, act, nightDone, resolveNight, kill, shoot, dusk, neighbors,
  present, startVote, votesFor, voteInfo, castVote, voteDone, resolveVote, winners, marksFor, notesFor, canSendLetter, sendLetter,
};
