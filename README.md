[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/tranquilnaturevista-code/ashen-banner/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/tranquilnaturevista-code/ashen-banner/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

# Ashen Banner — Hold the Ashen Gate

Four heroes, one banner, and a horde coming through the ember vents.
Ser Branna the knight, Wren the archer, Ilse the ember mage and Brother
Tam the cleric fight a three-map campaign — Emberwood Ford, the Ruined
Chapel, and the Ashen Gate itself, where Warlord Vesskar waits above the
vents. Every unit acts in speed order with two actions a turn; every shot
shows its forecast before you commit; and the ground itself is a weapon:
trees and gate stones give cover, high ground hits harder, an ally across
your target flanks, shrines mend, and ember vents burn whoever lingers.

**Entry for the [make.fun bounty "Make the best turn-based tactics game"](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)** ($100, 50 places, closes 2026-12-14 16:00 UTC).

## How to play

Open `game/index.html` in desktop Chrome (or run `node serve.ts` and open
http://localhost:8080). No network, no install, no build step.

- **Turn order:** fastest first, shown in the left panel. Each unit gets
  **2 actions** — move, attack and special in any order, even move twice.
  **E** ends a turn early and **braces**: unspent actions become footing,
  −2 damage taken until your next turn (the Aegis Drill boon makes it −4).
  Spending both actions leaves you open — sometimes the best second
  action is not taking one.
- **Move (1):** blue tiles are reachable (forests and hills cost 2, rivers
  and ruin walls block); the dotted line previews the path, and a gold
  **⚔** marks tiles that keep a shot for your second action. **T** paints
  the horde's threat wash — every tile a foe can strike next turn after
  moving — so you can end a turn knowing exactly who can reach you.
- **Attack (2):** red tiles are weapon range. Hover a foe for the
  **forecast** — hit %, damage, the foe's HP after the blow (KILLS or
  not), and the counterattack you will eat, including a lethal-trade
  warning. Cover cuts hit chance, flanking adds +2 damage, archers
  cannot shoot adjacent foes.
- **Special (3):** Shield Wall guards Branna and her neighbours; Volley
  and Fireball strike a cross of tiles (the preview forecasts hit %,
  damage and HP left for everyone caught); Mend heals a wounded ally
  and is only offered when one is in reach. Specials cool down over
  turns, and the turn order shows 🔥/🛡/✦ status at a glance.
- **The horde thinks:** goblins set up flanks opposite their packmates,
  archers keep their distance, take cover and break contact when cornered
  and bleeding, cultists hex the healthy, nobody clusters while Fireball
  or Volley is ready, and everyone finishes your wounded — a cleric about
  to Mend is target number one. Enemy turns resolve one readable action
  at a time, logged.
- **Campaign:** win a map, choose one of three boons (blades, plate,
  boots, banner, second wind, aegis drill), fight on with wounds partly
  carried and the fallen dragged back at 40%. Defeat Vesskar (marked ⚑)
  to win and take your grade (S–C); lose the squad and the banner falls.
- **Keys:** mouse, or WASD/arrows + Enter; **1/2/3** actions, **E** end/
  brace, **T** threat wash, **H** help, **M** sound, **R** restart.
  `?seed=N` replays a
  campaign exactly. All art is drawn in code and every sound is
  synthesised with WebAudio — no assets, no network requests.

## Source layout

Plain ES modules under `game/src/`, no library:

- `config-terrain-and-classes.js` — stage layout, terrain rules, hero and enemy classes, boons
- `maps-and-campaign.js` — the three maps, objectives and enemy rosters
- `battle-state-and-rules.js` — initiative queue, Dijkstra movement, forecasts with cover/height/flanking, counterattacks, specials, status, win/lose
- `enemy-ai.js` — scores every reachable tile and shot: damage, kills, cover, ember danger, counter risk
- `render-board-and-units.js` — painted terrain, range overlays, a distinct silhouette per class
- `render-panels-and-overlays.js` — turn order, unit card, forecast, buttons, battle log, title/boon/victory/help
- `input-mouse-and-keys.js`, `sound-synth.js`, `seeded-random.js`, `screenshot-scenes.js`, `main-boot.js`

`main.ts` (Node 22) hands the entry in: it copies `game/` and
`screenshots/` to `/output` and writes `dossier.json` with the vendored
`vendor/makefun-game.ts`, unchanged from the kit. Screenshots are real
renders of the game's own `?shot=` scenes in headless Chromium.

MIT licensed — see `LICENSE`.
