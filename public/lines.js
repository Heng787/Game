/*
 * Every line the narrator says, and which recording belongs to it (voices/<voice>/<id>.mp3).
 * Recordings cannot say names, so a line about a player has its own spoken text without the name.
 * After changing a line here, in stories.js, game.js or app.js, it must be recorded again; until then the device's own voice says it.
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.WWLines = make();
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const VOICES = [
    ['bm_george', 'George', 'British', 'm'], ['bm_fable', 'Fable', 'British', 'm'], ['am_fenrir', 'Fenrir', 'American', 'm'], ['am_michael', 'Michael', 'American', 'm'], ['am_onyx', 'Onyx', 'American', 'm'],
    ['bf_emma', 'Emma', 'British', 'f'], ['bf_isabella', 'Isabella', 'British', 'f'], ['af_heart', 'Heart', 'American', 'f'], ['af_bella', 'Bella', 'American', 'f'], ['af_nicole', 'Nicole', 'American', 'f'],
  ].map(([id, name, accent, sex]) => ({ id, name, accent, sex }));

  // id: [the line as the game writes it (% = a name, # = a number), the recorded text when it differs]
  const LINES = {
    wolf1: ['Claws scraped at the door of %. By dawn, only the claw marks were left to tell the tale.', 'Claws scraped at a door in the dark. By dawn, only the claw marks were left to tell the tale.'],
    wolf2: ['A howl, very close. Then a scream. The wolves had found %.', 'A howl, very close. Then a scream. The wolves had found their prey.'],
    wolf3: ['% heard breathing behind them, and turned around too late. The wolves fed well.', 'Someone heard breathing behind them, and turned around too late. The wolves fed well.'],
    poison1: ['% drank one last cup before bed. It tasted bitter. It was poison.', 'Someone drank one last cup before bed. It tasted bitter. It was poison.'],
    poison2: ['They found % at the table, lips black, the cup still in hand. Poison.', 'They found the body at the table, lips black, the cup still in hand. Poison.'],
    guard1: ['% stood between the wolves and their prey once too often. The prey lived. % did not.', 'Someone stood between the wolves and their prey once too often. The prey lived. The protector did not.'],
    guard2: ['There was a fight in the dark. % held the door until the very end, and saved a life.', 'There was a fight in the dark. Someone held the door until the very end, and saved a life.'],
    ghost1: ['% went to sleep and never woke. But the air in that room is still cold, as if someone never left.', 'One of you went to sleep and never woke. But the air in that room is still cold, as if someone never left.'],
    ghost2: ['No wound, no sound. % simply faded away. Listen closely, and you may still hear them.', 'No wound, no sound. One of you simply faded away. Listen closely, and you may still hear them.'],
    bite1: ['% grew paler with every hour. Two small marks on the neck. Not a drop of blood was left.', 'Someone grew paler with every hour. Two small marks on the neck. Not a drop of blood was left.'],
    bite2: ['As the sun went down, % fell without a sound. Something had been drinking from them since last night.', 'As the sun went down, someone fell without a sound. Something had been drinking from them since last night.'],
    wound1: ['% had fought off the wolves, and told no one about the wound. As the light faded, so did they.', 'Someone had fought off the wolves, and told no one about the wound. As the light faded, so did they.'],
    wound2: ['All day % hid the blood under their coat. At sunset, their strength ran out.', 'All day long, someone hid the blood under their coat. At sunset, their strength ran out.'],
    love1: ['When % heard the news, their heart simply stopped. Some loves do not end at the grave.', 'When their beloved heard the news, their heart simply stopped. Some loves do not end at the grave.'],
    love2: ['% could not live in a world without the one they loved. They were gone within the hour.', 'Someone could not live in a world without the one they loved. They were gone within the hour.'],
    fear1: ['% saw the body, and the old fear took hold. Their heart gave out. They were frightened to death.', 'Someone saw the body, and the old fear took hold. Their heart gave out. They were frightened to death.'],
    fear2: ['Pale and shaking, % whispered one name, and died of pure fear.', 'Pale and shaking, someone whispered one name, and died of pure fear.'],
    bond1: ['A secret bond tied % to the one who died. When one fell, so did the other.', 'A secret bond tied someone to the one who died. When one fell, so did the other.'],
    bond2: ['Far from the body, % let out a terrible howl, and fell. Their companion was dead.', 'Far from the body, someone let out a terrible howl, and fell. Their companion was dead.'],
    bomb1: ['A spark. A hiss. Then a blast that shook every window in the village. % was standing too close.', 'A spark. A hiss. Then a blast that shook every window in the village. Someone was standing too close.'],
    bomb2: ['The bomb went off without warning. When the smoke cleared, % was gone.', 'The bomb went off without warning. When the smoke cleared, someone was gone.'],
    shot1: ['One last shot rang out over the rooftops. % looked down, surprised, and fell.', 'One last shot rang out over the rooftops. Someone looked down, surprised, and fell.'],
    shot2: ['A trembling finger, one final bullet. It found %.', 'A trembling finger, one final bullet. It found its mark.'],
    hunted1: ['A single shot in the dark, from someone who never misses. % did not even hear it.', 'A single shot in the dark, from someone who never misses. The victim did not even hear it.'],
    hunted2: ['Someone followed the footprints of % through the mist. The hunt was short.', 'Someone followed a trail of footprints through the mist. The hunt was short.'],
    vote1: ['The village has decided. % is led to the gallows. The rope creaks once, and then there is silence.', 'The village has decided. The condemned is led to the gallows. The rope creaks once, and then there is silence.'],
    vote2: ['Every finger points at %. They beg and they swear, but nobody listens. The rope is waiting.', 'Every finger points at one neighbor. They beg and they swear, but nobody listens. The rope is waiting.'],
    quiet1: ['The night passed without a sound. Every door opens, and every face is still here. For now.'],
    quiet2: ['The rooster crows, and everyone wakes. Nobody died. But something was out there, watching.'],
    sunrise: ['The sun rises, but not for everyone.'],
    metal: ['And somewhere in the dark, metal scraped against stone.'],
    noshot: ['% lowers the rifle. There has been enough blood today.', 'The Hunter lowers the rifle. There has been enough blood today.'],
    sunset: ['The sun goes down, and the day claims its due.'],
    tie: ['The village is split in two. The rope hangs empty tonight.'],
    prince: ['The crowd drags % forward, and then falls to its knees. This is the Prince. The Prince stays.', 'The crowd drags someone forward, and then falls to its knees. This is the Prince. The Prince stays.'],
    novote: ['The village looks away, and goes home. Nobody hangs today. Let us hope that was wise.'],
    begin: ['The tale begins. Look at your card, and tell no one.'],
    night: ['Night # falls. Close your eyes, and make no sound.', 'Night falls. Close your eyes, and make no sound.'],
    gather: ['The village gathers. Look closely at your neighbors.'],
    talk: ['Now, speak. Someone among you is lying.'],
    vote: ['The time for talk is over. Cast your vote.'],
    hunter: ['The Hunter has fallen. But the rifle is still raised.'],
    winvillage: ['The Village wins!'], winwolves: ['The Werewolves win!'], winvampires: ['The Vampires win!'], wincult: ['The Cult Leader wins!'],
    winlonewolf: ['The Lone Wolf wins!'], winnobody: ['Nobody wins.'], wintanner: ['The Tanner wins!'], winhoodlum: ['The Hoodlum wins!'],
    end: ['And so the tale ends.'],
    test: ['The candle died at midnight. By morning, old Tom lay cold beside the well.'],
  };
  const roleClip = (name) => 'role-' + name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  const ROLE = /^(.+) They were (?:a|the) (.{3,24})\.$/;
  const RULES = Object.entries(LINES).map(([id, [line]]) => [id, new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.+').replace(/#/g, '\\d+')}$`)]);
  const find = (line) => RULES.find(([, r]) => r.test(line))?.[0];
  /** The recordings for one line of the game, in order, or null when it has none. */
  function clips(line) {
    line = line.replace(/^\{[a-z]+\} /, '').replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, '').replace(/\s+/g, ' ').trim();
    // With the role first: some stories end with the name, and a name may be anything.
    const role = line.match(ROLE), story = role && find(role[1]);
    if (story) return [story, roleClip(role[2])];
    const id = find(line);
    return id ? [id] : null;
  }
  return { VOICES, LINES, clips, roleClip };
});
