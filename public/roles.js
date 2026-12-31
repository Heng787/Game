/* Every role card, from "Roles and Rules of Werewolf.xlsx". Shared by the server and the page. No game logic here. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.WWRoles = make();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  // id: [name, emoji, team, balance points, most copies, card text]
  const T = {
    villager: ['Villager', '🧑‍🌾', 'village', 1, 20, 'Find the Werewolves and eliminate them.'],
    seer: ['Seer', '🔮', 'village', 7, 1, 'Each night, choose a player to learn if they are a Werewolf or not.'],
    apprentice: ['Apprentice Seer', '📖', 'village', 4, 1, 'If the Seer is eliminated, you become the Seer.'],
    auraseer: ['Aura Seer', '🔵', 'village', 3, 1, 'Each night, choose a player and see their glow: blue for Villagers, red for Werewolves, green for the Cult, purple for Vampires.'],
    pi: ['P.I.', '🕵️', 'village', 3, 1, 'Paranormal Investigator. One night per game, choose a player. You are told if that player or one of their neighbors is a Werewolf.'],
    cupid: ['Cupid', '💘', 'village', -3, 1, 'On the first night, link two players together. If one of them is eliminated, the other dies as well.'],
    bodyguard: ['Bodyguard', '🛡️', 'village', 3, 1, 'Each night, choose a player who cannot be eliminated that night. The second time you stop a Werewolf attack, it kills you.'],
    priest: ['Priest', '✝️', 'village', 3, 1, 'One night per game, choose a player to protect. They cannot be eliminated that night.'],
    hunter: ['Hunter', '🏹', 'village', 3, 1, 'If you are eliminated, you may immediately eliminate another player with your hunting rifle.'],
    mason: ['Mason', '🧱', 'village', 2, 3, 'On the first night, you see who the other Masons are.'],
    pacifist: ['Pacifist', '🕊️', 'village', -1, 1, 'You must always choose skip when it is time to vote.'],
    prince: ['Prince', '👑', 'village', 3, 1, 'If the village votes you out, your role is revealed and you stay.'],
    lycan: ['Lycan', '🌗', 'village', -1, 1, 'You are a Villager, but the Seer, Aura Seer and P.I. see you as a Werewolf.'],
    drunk: ['Drunk', '🍺', 'village', 4, 1, 'You are a Villager until the 3rd night, when you sober up and learn your real role.'],
    ghost: ['Ghost', '👻', 'village', 2, 1, 'You are eliminated on the first night. Each day you may send the village a single letter. You cannot speak or vote.'],
    witch: ['Witch', '🧪', 'village', 4, 1, 'Once per game you may save a player at night, and once per game you may eliminate one.'],
    spellcaster: ['Spellcaster', '🤐', 'village', 1, 1, 'Each night, choose a player who may not speak or chat the following day.'],
    mayor: ['Mayor', '🎩', 'village', 2, 1, 'Your vote counts twice.'],
    woolf: ['Virginia Woolf', '🖋️', 'village', -2, 1, 'On the first night, choose a player to be afraid of you. If you are eliminated, that player is eliminated too.'],
    idiot: ['Village Idiot', '🤪', 'village', 2, 1, 'You always vote for someone. You cannot choose to skip.'],
    troublemaker: ['Troublemaker', '🔥', 'village', -3, 1, 'One night per game, you may stir up trouble: two players are voted out the next day.'],
    toughguy: ['Tough Guy', '💪', 'village', 3, 1, 'If the Werewolves attack you, you survive until the end of the following day.'],
    oldhag: ['Old Hag', '🧙‍♀️', 'village', 1, 1, 'Each night, choose a player to leave the village the next day. They cannot talk or vote, and the Werewolves cannot eliminate them that night. They return after the vote.'],
    doppelganger: ['Doppelganger', '🎭', 'village', -2, 1, 'On the first night, choose a player. When they are eliminated, you take over their role.'],
    diseased: ['Diseased', '🤒', 'village', 3, 1, 'If the Werewolves eliminate you, they cannot eliminate anyone the following night.'],
    tanner: ['Tanner', '😩', 'village', -2, 1, 'You hate your job and your life. You win if you are eliminated. The game goes on without you.'],
    cursed: ['Cursed', '🩸', 'village', -3, 1, 'You are on the Villager team, but if the Werewolves attack you, you turn into a Werewolf instead of dying.'],
    cultleader: ['Cult Leader', '🕯️', 'cult', 1, 1, 'Each night, choose a player to join your cult. You win alone if every living player is in it. You look like a Villager to the Seer, Aura Seer and P.I.'],
    bomber: ['Mad Bomber', '💣', 'village', -2, 1, 'If you are eliminated, the players sitting next to you, one on each side, are eliminated too.'],
    hoodlum: ['Hoodlum', '🗡️', 'village', 0, 1, 'On the first night, choose 2 players. You win if both are eliminated and you are still alive when the game ends.'],
    huntress: ['Huntress', '🧝‍♀️', 'village', 3, 1, 'One night per game, choose a player to be eliminated.'],
    insomniac: ['Insomniac', '🥱', 'village', -1, 1, 'You wake up at night if a player sitting next to you has a night role. You are not told who it is, or which role.'],
    robber: ['Robber', '💰', 'village', -2, 1, 'One night per game, choose a player and steal their role. You take over their role and team, and they become a Villager.'],
    jester: ['Jester', '🃏', 'village', -1, 1, 'One night per game, choose 2 other players. They switch roles with each other.'],
    minion: ['Minion', '🦹', 'wolves', -6, 1, 'You know who the Werewolves are, but you do not wake up with them. They can still eliminate you by mistake.'],
    sorceress: ['Sorceress', '🧿', 'wolves', -3, 1, 'Each night, look for the Seer. You are on the Werewolf team, but the Seer and P.I. see you as a Villager.'],
    werewolf: ['Werewolf', '🐺', 'wolves', -6, 20, 'Each night, wake with the other Werewolves and choose a player to eliminate.'],
    alphawolf: ['Alpha Wolf', '🌕', 'wolves', -8, 1, 'You wake with the other Werewolves. Once a fellow Werewolf has been eliminated, you may turn one player into a Werewolf, one night per game.'],
    lonewolf: ['Lone Wolf', '🌑', 'wolves', -5, 1, 'You wake with the other Werewolves, but you only win if you are the last player alive.'],
    bigbad: ['Big Bad Wolf', '👹', 'wolves', -9, 1, 'You wake with the other Werewolves. While you live, the pack may also eliminate a neighbor of its victim.'],
    wolfcub: ['Wolf Cub', '🐾', 'wolves', -8, 1, 'You wake with the other Werewolves. If you are eliminated, the pack eliminates two players the following night.'],
    direwolf: ['Dire Wolf', '🐕‍🦺', 'wolves', -4, 1, 'You wake with the other Werewolves. On the first night, choose a companion. If they are eliminated, so are you.'],
    fangface: ['Fang Face', '🦷', 'wolves', -5, 1, 'You wake with the other Werewolves on the first night only. You wake again once no other Werewolf is left.'],
    fruitbrute: ['Fruit Brute', '🍇', 'wolves', -3, 1, 'You wake with the other Werewolves. If you are the last Werewolf, you cannot eliminate anyone at night.'],
    wolverine: ['Wolverine', '⚙️', 'wolves', -4, 1, 'You wake with the other Werewolves. If you are the closest Werewolf to the victim, the village hears a metallic sound before waking up.'],
    vampire: ['Vampire', '🧛', 'vampires', -7, 20, 'Each night, choose a player to bite. They live through the day unaware, then die after the vote.'],
  };
  const ROLES = {};
  for (const [id, [name, emoji, team, points, max, desc]] of Object.entries(T)) ROLES[id] = { id, name, emoji, team, points, max, desc };
  const IDS = Object.keys(ROLES);
  const TEAMS = {
    village: { name: 'Villager team', emoji: '🏡' }, wolves: { name: 'Werewolf team', emoji: '🐺' },
    vampires: { name: 'Vampire team', emoji: '🧛' }, cult: { name: 'Cult', emoji: '🕯️' },
  };
  /** Real werewolves: they wake with the pack, and the village must eliminate them all. Not the Minion or Sorceress. */
  const WOLVES = ['werewolf', 'alphawolf', 'lonewolf', 'bigbad', 'wolfcub', 'direwolf', 'fangface', 'fruitbrute', 'wolverine'];

  /** Picked roles as clean counts, without villagers: they fill the empty places. */
  function clean(counts) {
    const out = {};
    for (const id of IDS) {
      const n = Math.min(ROLES[id].max, Math.max(0, Math.round(Number(counts && counts[id])) || 0));
      if (n && id !== 'villager') out[id] = n;
    }
    return out;
  }
  const total = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);
  /** Full setup for n players: the picked roles plus villagers. */
  function fill(counts, n) {
    const c = clean(counts), rest = n - total(c);
    return rest > 0 ? { ...c, villager: rest } : c;
  }
  /** Balance of a setup: above 0 favors the village, below 0 its enemies. */
  const balance = (counts) => Object.entries(counts).reduce((s, [id, k]) => s + ROLES[id].points * k, 0);
  /** Why this setup cannot be played by n players, or null. */
  function problem(counts, n) {
    const c = clean(counts), bad = WOLVES.reduce((s, id) => s + (c[id] || 0), 0) + (c.vampire || 0);
    if (!bad) return 'Pick at least 1 Werewolf or Vampire.';
    if (total(c) > n) return 'There are more roles than players.';
    if (bad >= n - bad) return 'Too many Werewolves and Vampires for this many players.';
    return null;
  }
  /** A balanced, beginner-friendly setup for n players. Always the same for the same n. */
  function auto(n) {
    const c = { werewolf: n <= 6 ? 1 : n <= 10 ? 2 : n <= 14 ? 3 : 4, seer: 1 };
    const extras = ['bodyguard', 'hunter', 'witch', 'cursed', 'mayor', 'lycan', 'prince', 'tanner', 'minion', 'apprentice', 'wolfcub', 'priest'];
    const want = Math.min(6, Math.floor(n / 3));
    let best = [], gap = Infinity;
    // Earlier roles are easier to play, so the first group that is balanced enough wins.
    (function pick(from, chosen) {
      if (gap <= 1) return;
      if (chosen.length === want) {
        const next = { ...c };
        for (const id of chosen) next[id] = 1;
        const g = Math.abs(balance(fill(next, n)));
        if (g < gap && !problem(next, n)) { gap = g; best = chosen; }
        return;
      }
      for (let i = from; i < extras.length; i++) pick(i + 1, [...chosen, extras[i]]);
    })(0, []);
    for (const id of best) c[id] = 1;
    return c;
  }
  return { ROLES, IDS, TEAMS, WOLVES, clean, fill, total, balance, problem, auto };
});
