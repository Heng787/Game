'use strict';
/**
 * How players die, in words. For each cause: the line on screen, then stories for the narrator.
 * A story tells the real cause, but never who did it and never a role name.
 */
const CAUSES = {
  wolf: ['{werewolf} % was torn apart by wolves.',
    'Claws scraped at the door of %. By dawn, only the claw marks were left to tell the tale.',
    'A howl, very close. Then a scream. The wolves had found %.',
    '% heard breathing behind them, and turned around too late. The wolves fed well.'],
  poison: ['{poison} % was poisoned.',
    '% drank one last cup before bed. It tasted bitter. It was poison.',
    'They found % at the table, lips black, the cup still in hand. Poison.'],
  guard: ['{bodyguard} % died shielding someone else.',
    '% stood between the wolves and their prey once too often. The prey lived. % did not.',
    'There was a fight in the dark. % held the door until the very end, and saved a life.'],
  ghost: ['{ghost} % faded away in the night.',
    '% went to sleep and never woke. But the air in that room is still cold, as if someone never left.',
    'No wound, no sound. % simply faded away. Listen closely, and you may still hear them.'],
  bite: ['{vampire} % was drained of blood.',
    '% grew paler with every hour. Two small marks on the neck. Not a drop of blood was left.',
    'As the sun went down, % fell without a sound. Something had been drinking from them since last night.'],
  wound: ['{wound} % died of their wounds.',
    '% had fought off the wolves, and told no one about the wound. As the light faded, so did they.',
    'All day % hid the blood under their coat. At sunset, their strength ran out.'],
  love: ['{heartbreak} % died of a broken heart.',
    'When % heard the news, their heart simply stopped. Some loves do not end at the grave.',
    '% could not live in a world without the one they loved. They were gone within the hour.'],
  fear: ['{scream} % died of fright.',
    '% saw the body, and the old fear took hold. Their heart gave out. They were frightened to death.',
    'Pale and shaking, % whispered one name, and died of pure fear.'],
  bond: ['{direwolf} % fell dead along with their companion.',
    'A secret bond tied % to the one who died. When one fell, so did the other.',
    'Far from the body, % let out a terrible howl, and fell. Their companion was dead.'],
  bomb: ['{blast} % was killed in an explosion.',
    'A spark. A hiss. Then a blast that shook every window in the village. % was standing too close.',
    'The bomb went off without warning. When the smoke cleared, % was gone.'],
  shot: ['{hunter} % was shot.',
    'One last shot rang out over the rooftops. % looked down, surprised, and fell.',
    'A trembling finger, one final bullet. It found %.'],
  hunted: ['{huntress} % was hunted down in the night.',
    'A single shot in the dark, from someone who never misses. % did not even hear it.',
    'Someone followed the footprints of % through the mist. The hunt was short.'],
  vote: ['{scales} The village eliminated %.',
    'The village has decided. % is led to the gallows. The rope creaks once, and then there is silence.',
    'Every finger points at %. They beg and they swear, but nobody listens. The rope is waiting.'],
};
const QUIET = [
  'The night passed without a sound. Every door opens, and every face is still here. For now.',
  'The rooster crows, and everyone wakes. Nobody died. But something was out there, watching.',
];
/** Fills in the name. A function, so names holding $ stay as they are. */
const put = (text, name) => text.replace(/%/g, () => name);

module.exports = { CAUSES, QUIET, put };
