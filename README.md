# VOID PROSPECTOR — 21 Worlds · 3 Sectors · 18 Missions · 1 Vault

[![Void Prospector](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![Rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/arshamax16/void-prospector/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![Reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/arshamax16/void-prospector/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

A 3D space exploration game for the [make.fun "Make the best space exploration game" bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200).

You are Captain Ilka Voss of the survey ship **SSV Kestrel**. Three sectors —
the Veil Reach, the Ember Deep, the Hollow Crown — twenty-one worlds, derelicts
and anomalies to chart, eighteen missions to complete, and one sealed Vault
waiting at the far end of the dark. Fuel is money. Every scan is a gamble.
Chart it all and bring the atlas home.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any static
server). No network, no account — everything is vendored under `game/`.

- **Fly** — `W` thrust, `A`/`D` turn, `S` brake, or click a world to autopilot there.
- **Scan** — press `E` in scanner range to learn what a world hides.
- **Land + survey** — press `F` up close to land on a world, harvest ore and data,
  and log the find. Landings pay a 20% yield bonus.
- **Missions** — press `J` for the contract board: 18 missions that pay in credits.
- **Trade** — sell ore and data at any relay. Prices rise in deeper sectors.
- **Warp** — buy a Warp Drive at a relay, then press `G` at a warp gate to jump
  to the next sector.
- **Survive** — mind the asteroid belt, the sun's solar flares, and the drifting
  void storm. Mind your fuel gauge. Board derelicts — or leave the dead their ship.
- **Upgrade** — dock at a relay (`B`) and spend credits on 8 lines: bigger tanks,
  longer-range scanners, faster engines, hull plating, shield arrays, cargo holds,
  warp drives and mining lasers.
- **Win** — survey all twenty-one sites, answer the Lost Beacon, open the Vault,
  and complete the atlas. Lose the hull — or run dry with no credits for a rescue
  tug — and the mission ends.

## What is in the repo

- `game/` — the playable game (Three.js, vendored under `game/vendor/`)
  - `js/main.js` — boot, input, frame loop, warp, missions, encounters
  - `js/sector.js` — three procedurally-seeded sectors (same every run)
  - `js/world.js` — the 3D scene: starfield, nebula, suns, planets, belts, storm
  - `js/ship.js` — the Kestrel: flight physics, autopilot, chase + cinematic camera
  - `js/game.js` — resources, scanning, landing, trading, warping, hazards, upgrades, win/lose
  - `js/missions.js` — the 18-mission contract board
  - `js/npcs.js` — drifter prospectors and the derelict encounter
  - `js/hud.js` — meters, captain's log, target panel, radar, outfitter, trade, missions
  - `js/audio.js` — synthesised WebAudio sounds (no audio files)
- `screenshots/` — real renders of the game in a browser
- `main.ts` — the make.fun entrypoint (Node 22 stdlib only)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

## License

MIT — see `LICENSE`.
