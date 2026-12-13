# Ember Spire — a roguelike deckbuilder

[![make.fun bounty](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/jarvis-yim/roguelike-deckbuilder-20261213/rank.svg)](https://make.fun/c/best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/jarvis-yim/roguelike-deckbuilder-20261213/reward.svg)](https://make.fun/c/best-roguelike-deckbuilder-game-20261212-1600)

An entry for the make.fun bounty
[Make the best roguelike deckbuilder game](https://make.fun/c/best-roguelike-deckbuilder-game-20261212-1600)
([bounty page](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600)).

Climb a 16-floor spire one card at a time. Build your deck from combat rewards,
choose your route across a branching map — fights, elites, rest sites, shops,
events and treasure — collect relics and potions, and kill the Spire Lord at
the top. HP carries between battles, death is permanent, and every run is
reproducible from its seed.

![Combat](screenshots/2-combat.jpg)

## How to play

- Each turn you have **3 Energy** and draw **5 cards**. Click a card to play it;
  attack cards ask you to pick a target when several enemies are present.
- Enemies telegraph their **intent** above their heads — the number is the
  damage coming next turn. Block the big hits.
- Status effects matter: **Vulnerable** (+50% attack damage taken), **Weak**
  (−25% attack damage dealt), **Poison** (HP loss every turn), **Strength** and
  **Dexterity** (per-combat scaling), plus Regen and Thorns.
- After combat, pick **1 of 3** cards (or skip to keep the deck lean), pocket
  the gold, and choose the next node on the map. Elites guard **relics**;
  rest sites heal 35% or upgrade a card; shops sell cards, relics, potions and
  card removal.
- 30+ cards, 10 relics, 5 potions, 10 enemy types, 3 elites and a boss.
- Keys: **1–9** play a card, **E / Space** end turn, **D** view deck,
  **M** mute, **Esc** pause. Click and tap work everywhere too.
- Sound is synthesized with WebAudio — no audio files. The whole game is
  static HTML/CSS/JS with no network requests and no external assets.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or just open `game/index.html` in a browser. Add `?seed=12345` to the URL to
replay a specific run.

## Hand in (make.fun)

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into the output directory and writes
`dossier.json` using the vendored library in `vendor/`.

## Layout

- `game/index.html` — page, styles
- `game/src/data.js` — cards, enemies, relics, potions, events
- `game/src/engine.js` — seeded RNG, map generation, combat rules, rewards
- `game/src/main.js` — rendering, input, animation
- `game/src/audio.js` — WebAudio synth sound effects
- `main.ts` — dossier hand-in · `serve.ts` — local static server

## License

MIT — see [LICENSE](LICENSE).
