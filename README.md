# Void Prospector

[![Void Prospector](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![Rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/arshamax16/void-prospector/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![Reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/arshamax16/void-prospector/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

A 3D space exploration game for the [make.fun "Make the best space exploration game" bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200).

You are Captain Ilka Voss of the survey ship **SSV Kestrel**. The Veil Reach — five
uncharted worlds, one derelict, one lost beacon — is yours to map. Fuel is money.
Every scan is a gamble. Chart the whole sector and bring the atlas home.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any static
server). No network, no account — everything is vendored under `game/`.

- **Fly** — `W` thrust, `A`/`D` turn, `S` brake, or click a world to autopilot there.
- **Scan** — press `E` in scanner range to learn what a world hides.
- **Survey** — press `F` up close to land, harvest ore and data, and log the find.
- **Survive** — mind the asteroid belt, the sun's solar flares, and the drifting
  void storm. Mind your fuel gauge.
- **Upgrade** — dock at Tessell Relay (`B`) and spend credits on bigger tanks,
  longer-range scanners, faster engines and hull plating.
- **Win** — survey all seven sites, answer the Lost Beacon, and complete the atlas.
  Lose the hull — or run dry with no credits for a rescue tug — and the mission ends.

## What is in the repo

- `game/` — the playable game (Three.js, vendored under `game/vendor/`)
  - `js/main.js` — boot, input, frame loop
  - `js/sector.js` — the procedurally-seeded Veil Reach (same every run)
  - `js/world.js` — the 3D scene: starfield, nebula, sun, planets, belt, storm
  - `js/ship.js` — the Kestrel: flight physics, autopilot, chase camera
  - `js/game.js` — resources, scanning, surveying, hazards, upgrades, win/lose
  - `js/hud.js` — meters, captain's log, target panel, radar, outfitter
  - `js/audio.js` — synthesised WebAudio sounds (no audio files)
- `screenshots/` — real renders of the game in a browser
- `main.ts` — the make.fun entrypoint (Node 22 stdlib only)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

## License

MIT — see `LICENSE`.
