# Werewolf Online

A real-time Werewolf (Mafia) party game you play in the browser while chatting on **Discord voice**.
The website is the Moderator: it hands out secret roles, runs the night and day timers, counts the votes, and announces deaths.

- One device per player (phone or PC). No app install. An account is only needed for friends.
- Share a 4-letter room code or an invite link.
- If someone refreshes or their phone locks, they rejoin in the same seat automatically.
- **Lost connection**: the game brings you back by itself, or press **Return to your game** on the menu. On another phone or a new link, type the room code and your old name, and the host taps **Let in**.
- **Death scenes**: voted-out players are hanged, and every other cause of death has its own scene. Dead werewolves turn into their true form, unless the host turned off showing roles on death.
- **Connection speed**: everyone's ms is shown next to their name. Slow players automatically get a lighter version of the village and voice.
- A storyteller, with ten recorded voices to pick from (5 male, 5 female), tells how every player died, with the real cause but never the killer.
- Built-in text chat, quick chat and voice chat (or keep using Discord). At night the living are silenced, and the dead only reach the dead.
- **Accounts and friends**: pick a username and password, then add friends by username or from the room. Requests and messages wait until they are back. Playing as a guest works too.
- **Download the game**: the button on the menu gives a ZIP to anyone who wants to host. No GitHub needed.
- **Explore village**: walk around a 3D medieval village. In a room, everyone who presses **Walk in the village** sees each other live, with name tags. It closes by itself when the game starts.
- **A big land to explore**: follow the lantern trails to the castle ruins (climb the tower), the windmill meadow, the misty swamp and the Eagle Lookout above the waterfall. Press T to switch between day, dusk and night.
- **Swimming**: walk into the river, the lake or the pool under the falls. Shift swims faster, Space leaps out onto the dock. **Stuck?** takes you back to the market square.
- **Swings and chairs**: walk up to a free seat and press E. On a swing, W and S swing higher.
- **Secret setup**: only the host sees which roles are picked. During the game nobody can see the list.
- **Phones**: everything works by touch, upright or sideways. In the village the left thumb walks and the right thumb looks. Phones start on Low detail, the screen stays on while you are in a room, and a host who drops out has 30 seconds to come back.
- **Hotkeys**: M opens the chat, hold Left Alt in the village to free the mouse, Y / N answer the invite on screen.
- **Character**: make your own 3D medieval character (gender, height, build, skin, face, hair, beard, clothes, armor, cloak, hat, any color). It is saved on your device and everyone in your room sees it.
- Settings for narrator, voice, chat text size, color themes and 3D quality.

## Download and host it yourself (Windows)

1. Get the ZIP: press **Download the game** on the menu of a friend's game, or here the green **Code** button, then **Download ZIP**.
2. Right-click the ZIP and choose **Extract All**.
3. Open the folder and double-click **Start Werewolf**. The first start takes about a minute. If Node.js is not on the PC, it gets a private copy from nodejs.org.
4. The game opens. The black window shows a **FRIENDS LINK**: send it to your friends, or press **Copy invite link** in the game.

Keep the black window open while you play. Closing it stops the game. The friends link is new each time.

On Mac or Linux, or to run it by hand, see [Run it on your PC](#run-it-on-your-pc).

> Voice chat needs an `https` link or `localhost`. It connects players directly to each other when it can (using Google's public STUN server), so players' devices can see each other's IP address. Where a network blocks that, the sound goes through the game itself after about 5 seconds. That uses the host's internet, so with many players talking, Discord may sound better.

---

## How a game works

| Phase | What happens | On Discord |
|---|---|---|
| **Lobby** | Friends join with the code and can walk around the village. The host picks the roles. | Everyone in one voice channel |
| **Role reveal** | Everyone taps their card to see their secret role. | Don't say your role! |
| **Day 1** | Everyone stands around the well to meet and talk (5 minutes). No vote today. | Talk! |
| **Night** | Every role with a night power uses it (1 minute). | **Everyone stays silent** |
| **Morning** | The site announces who died, or that nobody died. | |
| **Day** | Argue, accuse, defend (5 minutes). It ends early when **everyone** presses "Ready to vote". | Talk! |
| **Vote** | Tap a player to vote them out, or Skip (1 minute). Most votes is eliminated. A tie means nobody goes. | |
| **Hunter** | If the Hunter dies, they may shoot one player right away. | |

Night, day and vote repeat until somebody wins. The host can change every time in the lobby.

### Who wins
- **Villager team**: no Werewolves and no Vampires are left.
- **Werewolf team**: only one other player is left. The Minion and Sorceress win too.
- **Vampires**: only Vampires are alive.
- **Lone Wolf**: is the very last player alive. Never wins with the pack.
- **Cult Leader**: every living player is in the cult.
- **Tanner**: was eliminated, in any way. The game goes on, and the Tanner is named at the end.
- **Hoodlum**: both targets are eliminated and the Hoodlum is alive at the end.

### Roles
Points show who a role helps: above 0 the village, below 0 its enemies. A fair game adds up to about 0.
Villager, Mason (up to 3), Werewolf and Vampire can be added more than once.

| Role | Team | Points | What it does |
|---|---|---|---|
| **Villager** | Villager | +1 | Find the Werewolves and eliminate them. |
| **Seer** | Villager | +7 | Each night, choose a player to learn if they are a Werewolf or not. |
| **Apprentice Seer** | Villager | +4 | If the Seer is eliminated, you become the Seer. |
| **Aura Seer** | Villager | +3 | Each night, choose a player and see their glow: blue for Villagers, red for Werewolves, green for the Cult, purple for Vampires. |
| **P.I.** | Villager | +3 | Paranormal Investigator. One night per game, choose a player. You are told if that player or one of their neighbors is a Werewolf. |
| **Cupid** | Villager | -3 | On the first night, link two players together. If one of them is eliminated, the other dies as well. |
| **Bodyguard** | Villager | +3 | Each night, choose a player who cannot be eliminated that night. The second time you stop a Werewolf attack, it kills you. |
| **Priest** | Villager | +3 | One night per game, choose a player to protect. They cannot be eliminated that night. |
| **Hunter** | Villager | +3 | If you are eliminated, you may immediately eliminate another player with your hunting rifle. |
| **Mad Bomber** | Villager | -2 | If you are eliminated, the players sitting next to you, one on each side, are eliminated too. |
| **Mason** | Villager | +2 | On the first night, you see who the other Masons are. |
| **Pacifist** | Villager | -1 | You must always choose skip when it is time to vote. |
| **Prince** | Villager | +3 | If the village votes you out, your role is revealed and you stay. |
| **Lycan** | Villager | -1 | You are a Villager, but the Seer, Aura Seer and P.I. see you as a Werewolf. |
| **Drunk** | Villager | +4 | You are a Villager until the 3rd night, when you sober up and learn your real role. |
| **Ghost** | Villager | +2 | You are eliminated on the first night. Each day you may send the village a single letter. You cannot speak or vote. |
| **Witch** | Villager | +4 | Once per game you may save a player at night, and once per game you may eliminate one. |
| **Spellcaster** | Villager | +1 | Each night, choose a player who may not speak or chat the following day. |
| **Huntress** | Villager | +3 | One night per game, choose a player to be eliminated. |
| **Insomniac** | Villager | -1 | You wake up at night if a player sitting next to you has a night role. You are not told who it is, or which role. |
| **Robber** | Villager | -2 | One night per game, choose a player and steal their role. You take over their role and team, and they become a Villager. |
| **Jester** | Villager | -1 | One night per game, choose 2 other players. They switch roles with each other. |
| **Mayor** | Villager | +2 | Your vote counts twice. |
| **Virginia Woolf** | Villager | -2 | On the first night, choose a player to be afraid of you. If you are eliminated, that player is eliminated too. |
| **Village Idiot** | Villager | +2 | You always vote for someone. You cannot choose to skip. |
| **Alpha Wolf** | Werewolf | -8 | You wake with the other Werewolves. Once a fellow Werewolf has been eliminated, you may turn one player into a Werewolf, one night per game. |
| **Troublemaker** | Villager | -3 | One night per game, you may stir up trouble: two players are voted out the next day. |
| **Tough Guy** | Villager | +3 | If the Werewolves attack you, you survive until the end of the following day. |
| **Old Hag** | Villager | +1 | Each night, choose a player to leave the village the next day. They cannot talk or vote, and the Werewolves cannot eliminate them that night. They return after the vote. |
| **Doppelganger** | Villager | -2 | On the first night, choose a player. When they are eliminated, you take over their role. |
| **Diseased** | Villager | +3 | If the Werewolves eliminate you, they cannot eliminate anyone the following night. |
| **Tanner** | Villager | -2 | You hate your job and your life. You win if you are eliminated. The game goes on without you. |
| **Cursed** | Villager | -3 | You are on the Villager team, but if the Werewolves attack you, you turn into a Werewolf instead of dying. |
| **Cult Leader** | Cult | +1 | Each night, choose a player to join your cult. You win alone if every living player is in it. You look like a Villager to the Seer, Aura Seer and P.I. |
| **Hoodlum** | Villager | +0 | On the first night, choose 2 players. You win if both are eliminated and you are still alive when the game ends. |
| **Minion** | Werewolf | -6 | You know who the Werewolves are, but you do not wake up with them. They can still eliminate you by mistake. |
| **Sorceress** | Werewolf | -3 | Each night, look for the Seer. You are on the Werewolf team, but the Seer and P.I. see you as a Villager. |
| **Werewolf** | Werewolf | -6 | Each night, wake with the other Werewolves and choose a player to eliminate. |
| **Lone Wolf** | Werewolf | -5 | You wake with the other Werewolves, but you only win if you are the last player alive. |
| **Big Bad Wolf** | Werewolf | -9 | You wake with the other Werewolves. While you live, the pack may also eliminate a neighbor of its victim. |
| **Wolf Cub** | Werewolf | -8 | You wake with the other Werewolves. If you are eliminated, the pack eliminates two players the following night. |
| **Dire Wolf** | Werewolf | -4 | You wake with the other Werewolves. On the first night, choose a companion. If they are eliminated, so are you. |
| **Fang Face** | Werewolf | -5 | You wake with the other Werewolves on the first night only. You wake again once no other Werewolf is left. |
| **Fruit Brute** | Werewolf | -3 | You wake with the other Werewolves. If you are the last Werewolf, you cannot eliminate anyone at night. |
| **Wolverine** | Werewolf | -4 | You wake with the other Werewolves. If you are the closest Werewolf to the victim, the village hears a metallic sound before waking up. |
| **Vampire** | Vampire | -7 | Each night, choose a player to bite. They live through the day unaware, then die after the vote. |

With **Auto-balance** on, the site picks a fair, easy mix for the number of players. Turn it off to pick the roles yourself.

### Discord etiquette
1. Everyone joins one voice channel, then opens the game link.
2. At **night** nobody talks, so nobody can tell who is busy tapping their phone.
3. **Dead players stay muted** (they can see every role, so no spoilers).

---

## Run it on your PC

1. Install **Node.js LTS** (v18 or newer) from https://nodejs.org
2. In this folder:
   ```bash
   npm install
   npm start
   ```
3. Open http://localhost:3000

Run the automated test (plays full games with bots):
```bash
npm test
```

---

## Accounts

Accounts are kept on the PC that hosts the game, in the file `.werewolf-online/accounts.json` in the user's home folder. They are not in the game folder, so a newer copy of the game keeps them, and the ZIP never contains them.

- An account works only on the game of that host. If another friend hosts, players make an account there.
- The friends link is new each time, so players sign in again after opening a new link.
- Forgot the password? Use the recovery code shown when the account was made.
- Passwords are stored scrambled (scrypt). Still, do not reuse an important password.
- On Render's free plan accounts are lost whenever it restarts, because it has no lasting disk.

---

## Host it so friends can join

### Easiest: Start Werewolf
Double-click **Start Werewolf** in this folder (or run `npm run play`). It starts the game, gets a link for friends and opens the game. **Copy invite link** then copies the friends link. Keep the black window open while you play; closing it stops everything. The link is new each time. It tries Cloudflare first, then Pinggy (friends press "Enter site" once, and the link changes after 60 minutes), then localhost.run (slow).

### Option A: Quick tunnel by hand (free, about 1 minute)
Your PC has to stay on during the game.

1. Start the game with `npm start`.
2. Install Cloudflare Tunnel: `winget install --id Cloudflare.cloudflared`
3. In a second terminal:
   ```bash
   cloudflared tunnel --url http://localhost:3000
   ```
4. It prints a link like `https://random-words.trycloudflare.com`. **Open that link yourself** (not localhost), create a room, and press **Copy invite link** to paste into Discord.

(Alternative: `ngrok http 3000`.)

### Option B: Free 24/7 hosting on Render (permanent link, your PC can be off)
1. On https://github.com sign in and press **Fork** on this page to get your own copy.
2. On https://render.com sign up with GitHub, then **New → Blueprint** and pick your copy. The settings come from `render.yaml`.
3. When it is deployed, share the `https://….onrender.com` link Render shows you.

> The free plan sleeps after 15 minutes with nobody connected and takes about a minute to wake up. Render may also restart it at any time, which ends games in progress. Rooms are kept in memory only.

Railway and Fly.io also work.

**Vercel** opens the game, but is only good for trying it out. It closes every connection after a few minutes (players reconnect by themselves), and it may move players to another copy of the server, where their room does not exist. Accounts cannot be saved there, and the ZIP download is off. Netlify functions do not work.

### Option C: Website on Vercel, game on Render
Players use your Vercel link, and the page connects to the game on Render by itself.

1. Do Option B and copy the `https://….onrender.com` link.
2. On Vercel open the project, then **Settings → Environment Variables**. Add `GAME_SERVER` with that link as the value.
3. **Deployments → ⋯ → Redeploy**, so Vercel uses it.

If Render is asleep, the page says it is waking up the game server.

---

## Config (environment variables)
| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port to listen on (cloud hosts set this automatically) |
| `MIN_PLAYERS` | `4` | Minimum players needed to start |
| `GAME_SERVER` | empty | Only for the website on Vercel: the address where the game runs |
| `WW_DATA` | `~/.werewolf-online` | Folder for the accounts file |

## Project structure
```
server.js          Game server: rooms, phases, timers, secret-safe state
game.js            The rules: night powers, deaths, votes, wins
stories.js         How each death is told, on screen and by the narrator
accounts.js        Accounts, friends lists and messages, saved on the host's PC
friends.js         Signing in, requests, invites and messages over the socket
download.js        Makes the ZIP for the Download the game button
public/roles.js    All 46 role cards and the balance points
public/index.html  Page shell
public/app.js      Player UI (lobby, role card, night actions, voting, narrator)
public/style.css   Styling (mobile-first, dark night / day themes)
public/scene.js    3D forest background (three.js)
public/village.html, public/world/   Walkable 3D village
public/icons.js    The pictures for roles and events (game-icons.net)
public/lines.js    Every line the narrator says, and the ten recorded voices in public/voices
public/chat.js, voice.js, friends.js, settings.js, ui.js   Chat, voice, friends, settings, pop-ups
test/social.js     Checks chat, voice and friends secrecy
public/voicepipe.js, account.js, getgame.js   Voice through the game, sign-in windows, download window
test/voicechat.js, accounts.js, download.js   Check those three parts
public/net.js      Reconnecting, getting a seat back, speed in ms
public/buttons.js, buttons.css   One look and icon for each kind of button
test/connection.js Checks drops, lost seats and slow players
public/world/pbr.js, surfaces.js   PBR textures drawn in code (High graphics only)
public/world/hard.js, trim.js   Beveled shapes, bolts, nails, hoops and wheels
public/world/blood.js    Cartoon blood for the death scenes
public/world/deaths.js   Death scenes, public/avatar/wolf.js the 3D werewolf
test/cleanup.js    Checks abandoned rooms are deleted
test/characters.js Checks everyone sees each other's character and position
test/simulate.js   Bot test that plays full games and checks for info leaks
```

## Credits

Role and event icons by Lorc, Delapouite and other artists of [game-icons.net](https://game-icons.net), licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
