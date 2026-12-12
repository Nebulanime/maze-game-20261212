# 1. LANTERN DEPTHS — 12 Floors, 4 Tools, 1 Way Out

[![Make the best maze game](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![Bounty rank](https://make.fun/badge/best-maze-game-20261212-1200/Nebulanime/maze-game-20261212/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![Bounty reward](https://make.fun/badge/best-maze-game-20261212-1200/Nebulanime/maze-game-20261212/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

A handcrafted, dependency-free canvas maze descent. The lighthouse beacon has drowned; carry the last lantern flame through twelve shifting vaults, map the dark, spend four tools wisely, and relight the beacon.

## How to play

Open `game/index.html` through any static file server (ES modules need HTTP, not `file://`). For example:

```sh
python3 -m http.server 8080
# then visit http://localhost:8080/game/
```

Every floor hides an exit beacon. Walk the corridors, keep oil in the lantern, and reach the teal portal to descend. The twelfth portal relights the beacon and ends the run.

## Features

- Twelve deterministic procedural floors with their own palettes, banner titles, wardens and hazard mixes.
- Four tools: brass keys open gates, bomb charges breach cracked walls, survey light reveals a floor briefly, and gems pay for bold detours.
- Lantern oil drains with time; refill caches, warden catches and spike traps all cost flame.
- Rune pairs and ladders teleport, rapids drag you downstream, ice steals your footing, and spike traps breathe in rhythm.
- Warden sentries patrol with visible vision cones; get caught and you lose oil and wake at the floor stair.
- Fog-of-war exploration feeds a gold minimap fill, compass distance and a dead-end cold-draft hint.
- Timer, steps, score, best time, difficulty (Calm/Standard/Brutal), floor select and local save/continue.
- Pause, restart floor, mute, touch controls and a paused-on-tab-away loop.
- Deterministic demo states for screenshots: `?shot=cover`, `?shot=deep`, `?shot=finish`, `?shot=menu`.

## Controls

| Input | Action |
| --- | --- |
| `WASD` / arrow keys | Move |
| Click | Pathfind to a tile |
| `B` | Bomb a nearby cracked wall |
| `Q` / `V` | Spend a survey charge |
| `E` | Open an adjacent gate or bomb |
| `Esc` / `P` | Pause or resume |
| `R` | Restart the current floor |
| `M` | Mute or unmute |

## Repository layout

- `game/` — the playable static game (`index.html`, `style.css`, `js/`).
- `screenshots/` — hand-in renders added before submission; the first is the cover.
- `main.ts` — copies `game/` and `screenshots/` into the output directory and writes `dossier.json`.
- `vendor/makefun-game.ts` — the make.fun dossier library (unmodified).

Build the submission output with:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/maze-out node main.ts
```

## License

MIT. See `LICENSE`.
