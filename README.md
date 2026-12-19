# makefun-lantern-post

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/GavinJackson168/makefun-lantern-post/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/GavinJackson168/makefun-lantern-post/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Lantern Post — Dusk Courier: an original dusk coastal flight game in plain canvas JavaScript, no libraries, no build step, no network requests. Fly the evening mail run in a little cream-and-red plane — thread eight lantern rings strung over the coast, drop parcels by parachute to three villages (Emberwick, Gullrock Light, Saltmarsh), then bring her home to the lit runway before dark. Chase and cockpit views, a HUD with speed, altitude, heading compass, throttle, score and a coast minimap, procedural terrain, villages and lighthouse, and synthesised WebAudio sound. Keyboard and mouse, fully offline.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or serve the `game/` folder with any static server and open it in a desktop browser. Everything the game loads is under `game/`, so it plays fully offline.

## Controls

| Input | Action |
| --- | --- |
| W / S or ↑ / ↓ | Climb / dive |
| A / D or ← / → | Bank left / right |
| R / F (or Shift / Ctrl) | Throttle up / down |
| Space | Drop a parcel |
| C | Chase ⇄ cockpit view |
| P / Esc | Pause |
| M | Sound on / off |
| Mouse | Hold off-centre to steer; wheel sets throttle; click to start |
| Enter | Take off / fly again |

## The run

- **Rings** score 260, or 380 dead centre. The compass tape carries an amber
  bug for the current objective, and an edge arrow points the way when it is
  off-screen.
- **Drops** score by accuracy inside the lit village green; parcels drift
  under a canopy, so lead the target and mind the altitude. Nine parcels for
  three villages.
- **Landing** needs the runway, roughly aligned, slow and gentle; a soft,
  centred touchdown plus a quick route earns the most.
- Watch the stall warning, the eastern ridge, and the sea. The HUD shows
  speed (kt), altitude (ft), vertical speed, heading, throttle, score, time,
  parcels and a coast minimap; the cockpit has lit gauges, an artificial
  horizon and a yoke that follows your hands.

Terrain, villages, the lighthouse, clouds and birds are procedural; sound is
synthesised with WebAudio (engine hum, chimes). Best score is kept locally.

## Layout

- `game/index.html` + `game/src/main.js` — the whole game
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` via
  `buildDossier` from `vendor/makefun-game.ts`
- `screenshots/` — real renders of the game (`?shot=cover|rings|drop|landing`
  poses the same simulation for each frame)
- `serve.ts` — tiny static server for local play

MIT licensed; see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
