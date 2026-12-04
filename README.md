# Silent Orbit

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/cxdpo-9302/silent-orbit/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/cxdpo-9302/silent-orbit/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)


A static desktop browser space-exploration game set in orbit around the ringed gas giant **Kestrel-IV**. Pilot a compact survey vessel across four moons (**Nix**, **Relay**, **Vesper**, **Umbra**) from orbital station **Home** to trace a repeating 43 s signal under strict fuel (40) and deep-scan power (1) budgets.

## Gameplay & Controls
- **Gameplay:** Follow the strongest launch carrier to ice moon **Nix**, uncover a 43 s echo pointing toward **Vesper** and **Relay**, weigh fuel return margins or spend your single Deep Scan charge to reveal a 7-fuel slingshot shortcut, and return to **Home** with evidence to file a survey report (or strand if return fuel runs short).
- **Controls:** Hover any connected moon to preview leg cost and projected return margin/shortfall; click a moon and press **Confirm flight** (or `Enter`) to launch; press **`Space`** for a free normal scan, **`D`** for a Deep Scan at Nix after the echo clue, **`SFX`** to mute/unmute WebAudio, and **`New run`** to restart.
- **Local Play & Shot Modes:** Open `game/index.html` directly (`file://`) or run `node serve.ts` and open `http://localhost:8080`; append `?seed=N` for seeded starfield/orbital layout variation or `?shot=start|play|divert|report&seed=1` for deterministic capture states.

## Source Modules
- `game/config.js` — Single source of truth for starting resources (`40` fuel, `1` power), moon definitions, bidirectional route costs, discoveries, seeded PRNG, and frozen shot presets.
- `game/world.js` — Pure simulation state, single-charge flight settlement, Dijkstra minimum return-cost & margin calculation, normal/deep scans, and ending evaluation (complete report, interim report, stranded, docked).
- `game/render.js` — 2D Canvas orbital map (starfield, banded ringed gas giant, illustrated moons, animated route arcs, scan ripples, vessel silhouette) and synchronized 1280×800 sidebar HUD.
- `game/input.js` — Canvas pointer hit-testing for hover previews and destination selection, flight confirmation, and non-scrolling keyboard scan bindings (`Space`, `D`, `Enter`).
- `game/main.js` — Classic-script bootstrap, URL query parsing, `requestAnimationFrame` loop, procedural WebAudio synthesizer, and `New run` lifecycle management.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
