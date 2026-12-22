# BotArena — sealed bids, swapped seats, every loss replayable

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Kikuk00/makefun-u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Kikuk00/makefun-u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete offline browser app for duelling autonomous bidding bots over delivery
orders. Pick two bots and a seed, watch the sealed bids reveal order by order,
then replay any finished duel from its seed and check the log hash. No network,
no external fonts or scripts, no sign-in — plain ES modules under `game/`.

## Open it

Serve the `game/` folder statically and open it in a desktop browser:

    node serve.ts        # then open the printed local address

Any static file server pointed at `game/` works the same. Screenshot presets:
`?shot=arena&seed=8&botA=taktik&botB=sparfuchs&step=43` (also `replay`,
`leaderboard`, `compare`, `developer`).

## Duel rules (exact)

- A duel is a sequence of **30 delivery orders**. Each order has a size of
  **1–5 capacity units** and a **price ceiling of 8–28 points**.
- Each bot starts each playing with **24 capacity units**. Carrying an order
  costs **3 points per unit** (`cost = 3 × size`).
- Both bots see the order size, the ceiling, and their own remaining capacity,
  then submit a **hidden integer bid** or pass. Neither sees the rival's bid.
- A bid is valid only if it is **greater than cost**, **at most the ceiling**,
  and the bot **has enough capacity** for the order.
- The **lowest valid bid wins**. Equal valid bids go to the fixed seat priority:
  **Seat A wins ties** (shown on every screen). If no bid is valid, nobody wins.
- The winner spends `size` capacity and earns `bid − cost` points.
- The **same 30-order sequence is played twice**, with the **seats swapped** and
  capacity reset to 24 for the second playing. The higher total score across
  both legs wins the duel; equal totals are a draw.

## Screens

1. **Arena** — choose Bot A, Bot B and a seed; Play / Pause / Step fwd / Step
   back through all 60 orders (both legs), with both bids, the winner, capacity
   bars, running totals, a 60-cell order timeline, seed and log hash.
2. **Replay** — open any finished duel from its seed, step or scrub through
   every order of both legs, and read why each order was won or lost (lower bid,
   Seat A tie priority, only valid bid, no valid bid, pass reasons). Seed and
   hash are shown in large type.
3. **Leaderboard** — round robin of the 6 league bots: every ordered pairing
   on seeds 7, 42, 99 (90 duels), W/D/L, league points 3/1/0, average score,
   plus the full pairwise matrix.
4. **Compare versions** — bot version X vs Y (default Taktik v1 vs Taktik v2)
   against the same 3 opponents on the same 4 seeds, with the score diff per
   opponent and every order whose winner changed.
5. **Developer** — the bot interface, an example bot, and JSON export/import of
   the full duel log (textarea, download, file upload). Import validates the
   orders against the seed, the seat swap, every winning bid and running total,
   and recomputes the hash before replaying.

## Bots

Seven deterministic reference bots in `game/src/reference-bots.js`: **Sprint**
(low bids, volume), **Marge** (margin hunter), **Taktik** (adaptive to capacity
vs orders left), **Taktik v2** (retuned, for version comparison), **Zufall-fix**
(seeded PRNG), **Sparfuchs** (capacity hoarder), **Konter** (counter-reader
that shades under the expected rival price, harder from Seat B).

## Bot interface

A bot is a plain object with one function. Return an integer bid or `null`:

```js
const myBot = {
  id: "my-bot", name: "My Bot", version: "v1",
  decide(state) {
    // state: orderIndex, leg, seat, size, ceiling, cost, capacityLeft,
    // score, ordersLeft, ordersTotal, startCapacity, costPerUnit,
    // tieSeat ("A"), seed, history (past orders this leg)
    if (state.capacityLeft < state.size) return null;
    const headroom = state.ceiling - state.cost;
    if (headroom < 3) return null;
    return state.cost + Math.ceil(headroom * 0.35);
  },
};
```

To add a bot to the app, append it to `ALL_BOTS` in
`game/src/reference-bots.js` — it then appears in every picker, the league
(if added to `LEAGUE_BOTS`) and the version comparison.

## Determinism and the log hash

Orders are generated from the seed with a mulberry32 PRNG
(`ordersFromSeed` in `game/src/duel-engine.js`), and every reference bot is
deterministic, so the same seed and bots always rebuild the identical duel
log. The log hash is an 8-hex-character FNV-1a hash over the canonical
(sorted-key) JSON of the log, shown on the Arena and Replay screens and
verified on import. Export a duel from the Developer tab, hand the JSON to
anyone, and they can import it and replay the exact same 60 orders — or just
share the seed, the two bot names, and the hash.

## Layout

- `game/index.html` — page shell and styles
- `game/src/duel-engine.js` — orders, bid validation, legs, duel, hash, export/import
- `game/src/reference-bots.js` — the 7 bots and the interface docs
- `game/src/leaderboard.js` — round robin and version comparison
- `game/src/arena-ui.js` — the five screens
- `game/src/main.js` — boot and tab routing
- `main.ts` — copies `game/` + `screenshots/` to the output and writes `dossier.json`
- `serve.ts` — tiny local static server for `game/`
