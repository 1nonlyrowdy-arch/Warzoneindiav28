# WARZONE INDIA

Mobile-first 3D online multiplayer battle royale (Three.js + Socket.IO + Node/Express + SQLite).
Original low-poly assets only, generated in code. No Free Fire / PUBG assets.

## Build status

| Phase | Content | Status |
|---|---|---|
| 1 | Project setup, register/login, 3D lobby, friends, party, matchmaking queue | **Done (this delivery)** |
| 2 | 3D world, player character controller, camera, mobile controls | next |
| 3 | Airplane, jump, freefall, parachute | planned |
| 4 | Real multiplayer rooms + sync (matchmaker already forms matches) | planned |
| 5-8 | Weapons/combat, loot crates, safe zone, night/snow, deploy tuning | planned |

### What works in Phase 1
- Account registration / login, scrypt-hashed passwords, unique 8-digit Player ID, avatar choice,
  "remember me" sessions (stored as SHA-256 hashes), logout, login lockout, rate limiting.
- SQLite persistence (accounts, inventory, friends, sessions) via Node's built-in `node:sqlite`.
- 3D lobby: animated soldier (procedural, IK arms holding the weapon, idle/look/weapon-check animation),
  drag-to-rotate, Day / Night / Snow stage, Low/Medium/High quality.
- Level + XP, gold, diamonds, weapon collection + shop (server-priced), skins + wardrobe preview, settings.
- Friends (by username or Player ID), party invites (up to 4), leader controls mode/environment.
- Real Socket.IO matchmaking for Solo/Duo/Squad x Day/Night/Snow: live waiting count, timer, duplicate-entry
  prevention, disconnect handling. Target 50; empty slots are filled with configurable bots that are
  **never counted as real players**. The match room itself (airplane + battlefield) arrives in Phases 3-4.

## Run locally

Requires **Node.js >= 22.13** (uses the built-in `node:sqlite`).

```bash
npm install
npm start            # http://localhost:3000
npm test             # server-logic tests (no network needed)
```

Open `http://localhost:3000` on desktop, or on your phone via your PC's LAN IP (same Wi-Fi).
Open two browsers/accounts to test friends, party and matchmaking together.

### Test checklist (Phase 1)
1. Create account -> lobby appears with your username, Lv.1, 1,500 gold, 100 diamonds.
2. Reload page -> you stay logged in. Settings -> Log out -> back at login.
3. Skins: preview, buy `Desert Storm` (800 gold), equip; soldier changes. Weapons: buy `SM9 Cheetah`, equip.
4. Switch Day / Night / Snow -> environment blends smoothly.
5. Two accounts: add friend by username -> accept -> invite to team -> party bar shows both.
6. Press START -> queue overlay with timer and player count; after the wait time a "Match found" card appears.
   Cancel works. Logging into the same account elsewhere replaces the old session.

## Environment variables

| Name | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | HTTP port (Render sets it) |
| `NODE_ENV` | development | `production` enables caching |
| `DATA_DIR` | `./data` | Folder for `warzone.db`. Mount a persistent disk here on Render |
| `CLIENT_ORIGIN` | empty | CORS origin, only if the client is hosted on another domain |
| `MATCH_TARGET_PLAYERS` | 50 | Match size |
| `MIN_REAL_PLAYERS` | 1 | Real players needed before a match may start |
| `MATCH_MAX_WAIT_SEC` | 25 | Max wait before starting with bots |
| `BOTS_ENABLED` | true | Fill empty slots with bots (false = real players only, min 2) |
| `SESSION_DAYS_REMEMBER` | 30 | "Remember me" session length |
| `SESSION_HOURS_SHORT` | 12 | Session length without "remember me" |

## Deploy to Render

1. Push this folder to a GitHub repo.
2. Render -> New -> Blueprint (uses `render.yaml`) or New Web Service: build `npm install --omit=dev`,
   start `npm start`, health check `/healthz`, Node 22.
3. Add a **persistent disk** mounted at `/var/data` and set `DATA_DIR=/var/data`.
   Without a disk the free tier wipes the SQLite file on every deploy/restart (accounts are lost).
4. Socket.IO works as-is: WebSocket with long-polling fallback, `trust proxy` is set for Render's proxy.
   Keep a **single instance** (game rooms live in memory).

## Layout

```
client/   index.html, css/, js/ (main, auth, lobby, lobbyScene, character, weaponModels, panels, ...)
server/   server.js, authentication.js, database.js, matchmaking.js, party.js, friends.js, inventory.js, ...
shared/   config.js, weapons.js, events.js  (used by both client and server)
tests/    phase1.test.js
```
Three.js is served from `node_modules` at `/vendor/three`, so no CDN is needed.

## v0.2 — playable match

Press START → the server builds a match room → the client loads the Himgiri map (day / night / **snow**) → airplane → jump → parachute → loot → fight → shrinking safe zone → results (XP, gold, RP rank).

- **Heroes**: Fauji (*Tiranga Kavach*: shield + 30% less damage for 10 s) and Wukong (*Cloud Camouflage*: bush stealth + 20% speed for 10 s). Active skill, then back to normal (cooldown 45 s).
- **Gloo wall**: unlimited uses, max 3 alive per player; the 4th replaces the oldest.
- **M1887** shotgun + **One-Tap assist** (Settings, or pause menu in a match).
- **Loot boxes**: when anyone is eliminated a box drops holding their real inventory.
- **Kill feed** shows every kill; real players are marked with ★ and blue.
- **Emotes** (LOL / Crying / Indian flag): tap your hero in the lobby, or the emote button in a match; the username shows above the head.
- **Customizable HUD**: Settings → Customize HUD layout, or pause menu → EDIT HUD in a match.
- Env vars: `ZONE_SPEED` (1 = normal, 3 = fast testing), `CRATE_TTL_SEC`, `READY_TIMEOUT_SEC`.

## v5 — lag fix + RUN button
- Fixed rubber-banding: the server no longer sends false position corrections (it did this on ~1/3 of move packets); the client only snaps on a real mismatch.
- New RUN button (tap to toggle auto-run). Joystick-edge sprint still works. Run switches off when you aim, shoot, crouch, go prone or get downed.
- Lighter shading on Low/Medium quality (High unchanged) and quicker adaptive resolution for smoother FPS on phones.

## v6 — auto-run, place names, calmer bots
- RUN button is now a real auto-run: tap it and you keep running forward without touching the joystick (joystick steers left/right, pull it back or tap RUN again to stop; crouch / prone / menu also stop it).
- Place names (Rampur Gaon, Shakti Base, Godown Chowk, Pahadi Basti, Sheher Bazaar) on the minimap and big map, and floating above each town while in the plane / parachuting.
- Bots now drop only ONE gloo wall and then run away (no shooting while running), so they can be chased and killed. Real players are unaffected.

## v7 — HUD editor fix, damage numbers, party in lobby
- Lobby → Settings → Customize HUD layout no longer freezes: the editor was drawn behind the lobby screen; it now sits on top.
- Floating damage numbers appear on the body you hit (yellow = headshot, red = kill) with a small hit spark.
- Friends in your party now stand next to your soldier in your lobby (with their own skin, weapon, character and name).
- The LEAVE button in the party bar is now a clear red "LEAVE PARTY" button (any member can leave; if the leader leaves, the next member becomes leader).

## v9 — 5 guns, unlimited ammo, one big match, smarter bots
- **Guns**: only AK, SCAR, M4A1, UMP and Shotgun (+ Kukri melee). Old accounts are migrated automatically.
- **Loot**: every loot point is rolled twice and always holds a gun. Ammo is no longer loot.
- **Unlimited ammo** for everyone (players and bots); HUD shows ∞, reloads are free.
- **One big match**: everybody searching the same mode (Solo/Duo/Squad) is put into the SAME match, whatever map they picked (the map of the player who waited longest is used). Empty seats are filled with bots.
- **Teams**: parties stay together; other waiting players fill empty seats; remaining seats are bot teammates who stick close to you.
- **Enemies**: real players on another team ARE enemies (like Free Fire) and bots are enemies too. Set env `HUMANS_ALLIED=true` if you ever want real players to be friendly to each other.
- **Name tags** only above your own teammates (also in emotes).
- **Smarter bots**: see further (100 m), aim better (more headshots), chase the last place they saw you, and never run out of ammo.
- `npm test` runs all three test files.

## v9 (update) — bots can't kill you, Booyah reward
- Bots can hurt you but always leave you at **1 HP** (they never knock or kill you). Real enemy players still can. Env `BOTS_CANT_KILL=false` turns this off.
- Winning shows **BOOYAH! / JAY HIND! JAY BHARAT!** (with a spoken shout) and pays **10,000 diamonds** (`WIN_DIAMONDS` in `shared/config.js`).

## Royale events (v13)

New lobby button **Royale** (👑) with three wheels. All prices/rolls run on the server (`server/royale.js`, config in `shared/royale.js`).

| Wheel | Grand prize | Notes |
|---|---|---|
| Character Royale | **Cheetah** hero, skill *First Speed* (8 s, +35% run speed, 40 s cooldown) | Cheetah is locked until won; Heroes screen shows "WIN IT" |
| Emotes Royale | 6 new emotes (Namaste, Booyah, Cheetah Dash, Tornado, Shimmy, Trophy Jump) | usable in lobby + match like every emote |
| Faded Wheel | Legendary/epic skins (Golden Eagle, Crimson Strike, Tiranga Ace, Toofan) | all owned -> 500 diamonds |

- **1 spin = 9 diamonds, 10 spins = 500 diamonds**, grand prize guaranteed within **50 spins** (separate counter per wheel). Edit `ROYALE_COST` / `ROYALE_PITY` in `shared/royale.js`.
- **Booyah bonus:** winning a match pays **+2000 diamonds** on top of the normal win reward (`BOOYAH_BONUS_DIAMONDS`).
- **Emote sharing:** party mates see your emote on their lobby stage (`lobby:emote`); in matches every nearby player already sees emotes (now including the Royale ones).
- Tests: `tests/royale.test.js` (part of `npm test`).

## Free hosting: keep accounts without a paid disk (Render free plan)

Render's free disk is wiped on every deploy / restart / idle spin-down. `server/backup.js` saves the SQLite file to a
**separate private GitHub repo** and restores it on boot. Setup:
1. Create a new PRIVATE repo, e.g. `warzone-backup` (not the game repo, or each backup would redeploy the game).
2. GitHub -> Settings -> Developer settings -> Fine-grained tokens -> only that repo -> Permission "Contents: Read and write".
3. In Render -> Environment add `BACKUP_GITHUB_TOKEN` (the token) and `BACKUP_GITHUB_REPO` (`yourname/warzone-backup`).
4. Redeploy. Logs show `[backup] enabled` and later `[backup] saved`.
Optional: `BACKUP_INTERVAL_SEC` (default 60). A final backup also runs when Render stops the server.

## Maps

Battle royale maps live side by side and the player picks one with the **Map** button in the lobby.
- `shared/map_himgiri.js` - **Himgiri** (default): mountains, a river and 5 towns.
- `shared/map_island.js` - **Neel Dweep**: original Indian island with Veer Qila (fort), Prachin Mandir (temple),
  Sheher Bazaar, Rail Station (train + tracks), Godown Chowk (port), Shakti Base, Rampur Gaon, Deep Prakash (lighthouse),
  a lake, a river with a bridge and roads linking everything. Safe-zone centres are kept on land.
- `shared/map.js` is the selector: every match remembers its map (`room.mapId`) and the server switches to it whenever it
  enters that room; the client switches once when the match starts (`info.bmap`).
To add another map: copy `map_island.js`, change the layout, then register it in `shared/map.js` (import + IMPLS + MAPS).
Godown Chowk and Shakti Base must exist on every map (the Clash Squad arenas are cut out of them).


## Animated fighter models

The optional Battle Royale Character Pack models are stored in `client/models/characters/`.
The client loads the male/female GLB templates with Three.js `GLTFLoader` and alternates them by roster slot. Idle, Walk, Run, and Jump clips are selected from the player's current movement/pose; the original procedural character remains as the fallback and supplies existing weapon/FX behavior. The pack's Shoot and Reload clips are included in the GLBs but are not yet driven by network combat events.


## Character model integration (v31 update)

- `client/models/characters/male_fighter.glb` and `female_fighter.glb` are included character assets.
- The main lobby Fauji and lobby party-mate characters now load the male GLB fighter; multiplayer roster avatars continue alternating the included male/female models.
- GLB animation clips available in these assets are Idle, Walk, Run, Jump, Shoot and Reload. Movement states use Idle/Walk/Run/Jump. The current GLOO gesture uses the available Shoot clip as a visual approximation; these assets do not contain a dedicated GLOO-throw clip.
- A copy of the selected weapon is attached to the animated model's `Right_Hand` node. If the model or asset fails to load, the procedural soldier remains as fallback.
- GLOO wall placement remains the existing server-authoritative preview-and-place mechanic (arm GLOO, then press FIRE); it is not a physically simulated thrown GLOO grenade.
