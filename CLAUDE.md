# OVERBURDEN — a fiscally responsible roguelike

Spelunky-style mining platformer with a genuine double-entry accounting engine
underneath. Vanilla ES modules + Canvas, no build step. `npx serve` to run.

## Status: all milestones complete

- **M1** movement kit (coyote 85ms, buffer 100ms, variable jump, ledge grab,
  crawl, ladders/ropes, fall damage, ore weight) — ALL constants in `src/feel.js`.
  *The M1 human-feel gate = Brad's playtest; tune feel.js only.*
- **M2** level generation: 4×4 room grid, guaranteed path, ASCII templates in
  `data/rooms.js`, headless solver. **4,000/4,000 levels validated.**
- **M3** systems: interaction matrix (gas/fire/water/collapse/crush), bombs,
  water CA, 9 enemy kinds, Contractor depots + fraud, trapped miner, Assay
  Sample catastrophes, the Receiver.
- **M4** ledger: full double-entry engine, run financing, quarter close,
  liquidation flow, holdco office with capex/straight-line depreciation,
  insurance, commodity market. **10,000 audit runs, 1.86M entries, 0 violations.**
- **M5** zones 3–4, Continuous Miner boss (level 16, exit caged until it dies),
  2P co-op with stretcher revive, gamepads, Junior Miner mode, lighting, audio.

Tests: `node tests/engine.mjs` → 40 assertions (determinism, matrix, ledger,
full headless victory run, Receiver foreclosure, co-op).

## Architecture

```
src/
  feel.js          EVERY movement constant. The tuning surface.
  physics.js       tile world + one stepEntity() for all entities
  liquids.js       water cellular automata (levels 0-8/cell, ~12Hz)
  interactions.js  THE MATRIX: tags + RULES table + explode/ignite/collapse.
                   methane+torch, water+fire, timber+bomb, boulder+crushable
                   ALL resolve here — no special cases elsewhere (tested).
  levelgen.js      Spelunky path algorithm over data/rooms.js templates;
                   regenerates until solver passes (avg 2.9 attempts)
  solver.js        BFS agent: walk, jump ≤2up/≤3across, climb, fall ≤9
  ledger.js        double-entry engine. post() asserts debits==credits AND
                   A = L + E after EVERY entry. Post.* = the only place
                   gameplay touches accounts.
  market.js        seeded commodity random walk, steps per level
  entities/        player.js (the feel), enemies.js (9 kinds), objects.js
                   (bombs, boulders, NPCs, Receiver, Contractor, boss)
  game.js          state machine, fixed 60Hz step, ictx bridge to the matrix
  ui.js            world/tile render, lighting pass, HUD cash ticker, office,
                   quarter close, liquidation notice
  input.js, fx.js, audio.js
data/  accounts.js (chart + ECON tuning), flavor.js (the jokes), rooms.js
tools/ audit.js (10k bot-runs), validate.js (1k levels/zone)
```

### Ledger API (the test oracle)
```js
ledger.post(desc, [{acct:'cash', dr: 50}, {acct:'revenue', cr: 50}])
// throws if debits != credits, if the balance sheet breaks, or on NaN.
Post.incorporate / buySupplies / useSupply / bankOre / damage / labor /
interest / insurance / depreciation / salvage / windUp(insured)
```
Chart of accounts in `data/accounts.js`; ECON there tunes the whole economy
(wages/sec, interest, Receiver threshold, prices). Wind-up burns non-cash
assets to write-offs, insurance recovers 50%, holdco assumes unpaid debt.

### The Receiver loop
L&O accrues ~$0.9/sec → cash drains → below −$35 for 10s (18s Junior) → the
Receiver spawns (unkillable, drifts through walls, accelerates) → banking ore
restores cash → it withdraws. Pace pressure IS the income statement.

### Interaction matrix
Tags: FLAMMABLE EXPLOSIVE CRUSHABLE HEAVY BURNING GAS WET FRAGILE CREATURE.
RULES table maps tag pairs → effect fns. Add a rule = add a row. `explode()`
routes blasts; `igniteGasAt` flood-fills pockets; `scheduleCollapse` drops
hanging rock 0.9s after a timber dies (rumble telegraph).

### Room templates
10×8 ASCII in `data/rooms.js`. Types LR / LRD (drops out bottom) / LRU
(receives from top) / SIDE. Chars documented in the file header. Zone flavor
(gas %, timber %, water fill, darkness, enemy pool) in ZONE_FLAVOR.

### Adding content
- Enemy: add factory + update case + draw case in `entities/enemies.js`,
  then list it in a zone's ZONE_FLAVOR enemy pool.
- Room: add an ASCII grid to the right type array. Run `tools/validate.js`.
- Account/economy tweak: `data/accounts.js`. Run `tools/audit.js`.
- Jokes: `data/flavor.js` (auditor comments, liquidation notes, barks, tips).

## Verification commands
```
node tests/engine.mjs        # 40 assertions
node tools/audit.js 10000    # ledger invariants under fire
node tools/validate.js 1000  # 1k levels per zone through the solver
```

## Known judgment calls
- Ore chunks carry no inventory basis (found ore = 100% margin on banking);
  the Ore Inventory account exists for depot-bought... nothing yet. Room to grow.
- Announcer/flavor selection uses Math.random (presentation only); everything
  affecting gameplay uses the seeded rng. Seed shown on the death screen.
- Solver assumes ledge-hang shortens drops (fall cap 9); pair with fall damage
  of 1 HP/tile past 4 and falls stay scary but routable.
- The exit banks ore automatically for BOTH players (family-friendly: no one
  gets left holding the bag, literally).
