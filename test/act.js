'use strict';
/** What a bot does with a state: [key, event, data] for each open choice. The key stays the same until the choice changes. */
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const some = (a, n) => [...a].sort(() => Math.random() - 0.5).slice(0, n);

module.exports = function choices(s) {
  const me = s.players.find((p) => p.id === s.meId), out = [];
  const add = (key, event, data = {}) => out.push([[s.phase, s.day, key].join('|'), event, data]);
  if (s.phase === 'reveal') add('ready', 'ready');
  if (s.phase === 'night' && me.alive) {
    const friends = Object.entries(s.night.packVotes || {}).filter(([id]) => id !== me.id).flatMap(([, t]) => t);
    for (const t of s.night.tasks) {
      if (t.final || t.picked || t.skipped || (t.need && !t.targets.length)) continue;
      const shared = ['wolf', 'wolf2', 'wolf3', 'bite'].includes(t.id);
      // The pack follows its first voter, or its first choice in a fixed order, so it always agrees.
      const targets = shared ? [t.targets.find((id) => friends.includes(id)) || [...t.targets].sort()[0]] : some(t.targets, t.need);
      const skip = t.canSkip && !shared && Math.random() < 0.5;
      add(`${t.id}|${shared ? t.targets : ''}`, 'nightAction', skip ? { task: t.id, skip: true } : { task: t.id, targets });
    }
  }
  // One key for the whole day: the letter may be sent in the discussion or in the vote.
  if (s.ghost && s.ghost.canSend) out.push([`letter|${s.day}`, 'ghostLetter', { letter: pick([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']) }]);
  if (s.phase === 'discussion' && me.alive && !me.away) add('skip', 'skipDiscussion');
  if (s.phase === 'vote' && s.vote.canVote) {
    const targets = s.vote.targets.filter((id) => id !== me.id);
    const skip = s.vote.mustSkip || !targets.length || (s.vote.canSkip && Math.random() < 0.15);
    add('vote', 'vote', { targetId: skip ? 'skip' : pick(targets) });
  }
  if (s.phase === 'hunter' && s.hunterId === me.id) add('shoot', 'hunterShoot', { targetId: pick(s.players.filter((p) => p.alive)).id });
  return out;
};
