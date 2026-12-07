# PHASEPAIR
Two players. Two screens. Open the same site on both devices. Create a room on one and join from the other. One player calls a three-symbol clue; the other enters the shapes. Correct clues swap roles. After three regular clues, hold the relay charge while your partner enters the next clue. The round is 45 seconds. Both screens show the same score and both players confirm the rematch.

## Build
Node.js 22.13+; no package install. Run `node scripts/build.mjs`, then `node --test scripts/api.test.mjs`. Run `node scripts/local.mjs` for isolated SQLite-based localhost dry runs. Hosted deployment uses an ordered SQL migration and a D1 binding; in-memory edge state is never used. WebStorm was used to edit and test an earlier PHASEPAIR game prototype. The online room adapter was developed separately.

## Data
No user accounts, names, voice or uploaded files. A room code, hashed temporary seat credentials, game state and timestamps are used solely for multiplayer. A room is rejected 30 minutes after creation; expired records are removed when a room is next created. Do not share invite links publicly unless you want spectators to try joining. Call or talk separately; the game does not carry sound.
