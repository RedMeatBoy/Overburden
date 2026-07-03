# Build "OVERBURDEN" — a Spelunky-style mining roguelike with a real ledger underneath

Build a complete, browser-based, procedurally generated 2D platformer roguelike in the mechanical style of Spelunky 2, 100% original in name, art, and writing. Theme: you are the newly incorporated single-asset subsidiary of a small mining holdco, sent down the pit to extract ore and — critically — to turn a profit. Underneath the platforming runs a genuine double-entry accounting engine: every bomb is blasting expense, every ore banked is revenue, and the balance sheet must balance after every single game event. The player can ignore the numbers entirely and play it as a pure action roguelike; the numbers are there for the player who gets the joke.

Title treatment: OVERBURDEN — "A fiscally responsible roguelike." (Overburden = the waste rock above the seam, and also what debt does to you.)

## Design pillars

1. **Spelunky-grade movement and emergence first.** If the platforming doesn't feel great, nothing else matters. All systems interact through one global interaction matrix so chain reactions emerge naturally.
2. **The ledger is ambient, never homework.** Moment-to-moment play is pure action. Financials surface only at natural pauses (end-of-level "quarter close," between-run office screen) and in a small live cash ticker.
3. **The accounting engine is also the test oracle.** Assets = Liabilities + Equity is asserted after every posted event, in gameplay and in headless simulation. An unbalanced ledger is a crash-level bug.

## Core platforming (Spelunky mechanics, original everything)

- Tile-based 2D platformer physics with best-in-class feel: variable-height jump, coyote time (~80ms), input buffering (~100ms), ledge grab and climb, crouch/crawl, pushable blocks, ladders/ropes, fall damage above ~4 tiles. All movement constants live in a single `feel.js` config for tuning.
- Player tools per run: **pickaxe** (short melee arc, breaks soft tile in 2 hits), **blasting charges** (bombs; throwable, 3s fuse, destroys terrain in a radius), **climbing ropes** (deployable up/down), all limited-quantity and purchasable.
- Destructible terrain: soft rock, hard rock (bomb-only), ore-bearing tiles (drop ore chunks), support timbers (destroying them collapses hanging rock above — telegraphed with cracking).
- **Ore has weight.** Carried ore slows movement and shortens jumps slightly, scaling with load. Greed is literally heavy. Bank ore at the exit chute to convert to revenue.
- Entities: everything obeys the same physics — thrown pots, ore chunks, enemy bodies, dropped gear all trigger traps, break on impact, knock things over.

## The interaction matrix (build this as one system, not special cases)

Define materials/tags (FLAMMABLE, EXPLOSIVE, CONDUCTS_CURRENT?, CRUSHABLE, HEAVY, WET, BURNING, GAS) and one rules table that resolves any contact/overlap between tagged things. Required emergent behaviors, all falling out of the matrix rather than scripted:
- **Methane pockets** (invisible-ish shimmer in sealed voids): contact with any BURNING or EXPLOSIVE source ignites a fireball that propagates through connected gas.
- Fire spreads across FLAMMABLE (timbers, coal seams — a lit coal seam keeps burning and spreads slowly, permanently altering the level).
- Water (cellular-automata liquid) flows, fills cavities, extinguishes fire, and floats light objects; breaching a flooded chamber wall floods lower tunnels in real time.
- Boulders and haul-cart runaways crush anything CRUSHABLE, including enemies, shop stock, and you.
- Collapses: removing support timbers or bombing above a hanging wall drops connected loose-rock regions with a rumble telegraph.

## Level generation (the Spelunky algorithm, plus a solver)

- Levels assembled on a 4×4 room grid using the classic guaranteed-path method: a marked path of rooms from entrance (top) to exit (bottom) using room templates tagged by required openings (left/right/down/drop), off-path rooms as optional treasure/danger. Room templates in `data/rooms/` as ASCII grids with probabilistic tile substitution characters, so adding rooms is data-only.
- **Required: a headless solvability validator.** After generation, an automated agent with simplified movement rules (walk, jump N tiles, fall) must reach the exit using zero bombs/ropes. Regenerate on failure. Also validate: no unreachable required items, exit chute present, gas pockets never spawn adjacent to the entrance.
- **Four zones, ~4 levels each:** 1) **The Benches** — open-pit terraces, surface weather, haul roads, birds, runaway ore carts; 2) **The Drifts** — tight tunnels, methane, support timbers, pit ponies (rideable mounts, Spelunky-style: they buck, they flee, they can be loaded with ore); 3) **The Flooded Workings** — water physics centerpiece, rotten timbers, eels; 4) **The Deep Seam** — burning coal, ash, the finale. Boss: **The Continuous Miner** — a haywire autonomous mining machine that chews through terrain toward you, reshaping the arena as the fight progresses.
- Secrets: at least one branching hidden route (a sealed "Old Workings" shaft accessible by noticing draft particles and bombing through).

## Roguelike structure and cast

- Runs are 10–30 minutes, death is fast and fair, everything telegraphs.
- **The Receiver** (ghost analog): every level has a soft time/cost budget; once your run entity's cash goes deeply negative for too long, "A Receiver has been appointed." — an unkillable suited specter drifts toward you, accelerating. Banking ore (restoring solvency) makes it withdraw. This ties pace pressure directly to the economics.
- **The Contractor** (shopkeeper analog): supply depots inside levels sell charges, ropes, gear, health (first-aid). Prices are real transactions on the ledger. You *can* rob the depot; the Contractor is heavily armed, and theft flags a **fraud** condition: every subsequent depot in the run is hostile and your borrowing rate jumps 400bps. 
- **The trapped miner** (damsel analog): carry them to the exit for a morale bonus (+1 max HP this run) and a small "safety award" income item.
- **The Assay Sample** (idol analog): a high-grade motherlode sample on a pedestal; taking it triggers a zone-specific catastrophe (cave-in, flood surge, inspection drone swarm) but sells for a fortune.
- Enemies per zone (8+ types): gulls that steal ore, rats, runaway carts, tommyknockers (gremlins that cut ropes and steal charges), cave eels, methane wisps (floating ignition sources), feral drill-bots, ash ghouls. All original, all physics-obedient.

## The ledger (the layer that makes this game yours)

- A real double-entry engine (`ledger.js`): chart of accounts (Cash, Ore Inventory, Equipment, Accumulated Depreciation, Revolver Payable, Accrued Interest, Equity, Revenue, COGS, Blasting Expense, Labor & Overhead, Insurance Expense, Write-offs, Gain/Loss on Disposal). Every gameplay event posts a journal entry through one API: buy charges (Dr Supplies/Expense, Cr Cash), bank ore (Dr Cash, Cr Revenue at current commodity price), take damage (Dr Safety Expense — incidents cost money), time passing (Dr L&O accrual, the real clock pressure), interest accruing per level on the revolver.
- **Run financing:** each run starts by incorporating a subsidiary: holdco injects equity, and a revolver (line of credit) funds the loadout you choose at the shaft head. Interest accrues per level. Banked ore pays it down automatically.
- **Quarter close:** end of each level shows a 5-second, fully skippable income statement card (Revenue, expenses by line, Net Income, cash position) with a one-line dry auditor's comment ("Management notes elevated blasting expense. Management was there.").
- **Death = insolvency, not game over for the meta.** The subsidiary is wound up; holdco writes off its equity injection and the run's gear (Loss on Subsidiary Wind-up). The failure screen is a liquidation notice.
- **Meta-progression = the holdco office screen:** retained earnings across runs fund **capex** — durable equipment (better pick, blast-resistant vest, headlamp, ore magnet) that is *capitalized and straight-line depreciated over N runs*, shown honestly on the balance sheet, and eventually fully depreciated but still usable (the joke writes itself). Optional per-run **insurance** premium reduces the write-off on death.
- **Commodity market:** coal, copper, silver, gold prices follow a seeded random walk with cycles, shown as a sparkline chart at the office. Zones skew toward different commodities, so route choice becomes a price-driven decision. Score/leaderboard = holdco book value.
- **Invariant:** after every posted entry, assert the balance sheet balances and cash never goes NaN. Ship `tools/audit.js` — a headless harness that plays thousands of randomized bot-runs and fails loudly on any unbalanced ledger, orphaned entry, or negative inventory.

## Modes, input, accessibility

- Solo, plus **2-player local co-op** (shared screen with soft zoom, both players active simultaneously; a downed partner becomes a carryable "stretcher case" who revives at the next level's shaft head).
- Input: keyboard P1 (WASD + J/K/L for whip—wait, pickaxe/bomb/rope), keyboard P2 (arrows + numpad), and Xbox Series X controllers via Gamepad API (standard mapping: left stick/d-pad move, A jump, X pickaxe, B charge, Y rope, RB interact, deadzone ~0.18). Any device binds to any player slot via press-to-join. All menus navigable by keyboard and controller with contextual glyphs. Handle pad disconnects by pausing.
- **Junior Miner mode** (per-player toggle): +2 HP, fall damage halved, Receiver arrives later. No shame iconography.
- Rendering: HTML5 Canvas, code-drawn chunky pixel-art style (procedural sprites, dust/smoke/spark particles, screen shake with an off toggle, headlamp lighting cone in dark zones with a simple 2D light/shadow pass). 60 fps with full liquid sim and 100+ active entities; fixed-timestep update, object pooling.
- Audio: WebAudio synth — pick clinks, deep blast thumps, gas whoosh, ominous Receiver drone, cheerful cash-register ding on banking ore. Mute toggle.

## Tech and structure

- Vanilla JS (ES modules), no build step, `npx serve`. Modules: `main.js`, `game.js`, `feel.js`, `physics.js`, `liquids.js`, `interactions.js` (the matrix), `levelgen.js`, `solver.js`, `entities/`, `ledger.js`, `market.js`, `input.js`, `ui.js`, `fx.js`, `audio.js`, `data/` (rooms, entities, accounts, prices, flavor lines). localStorage for holdco state, settings, unlocks.
- `battle`-equivalent determinism: given a seed, level generation and the market walk are fully reproducible; display the run seed on the death screen for repeatable debugging.

## Build order — gate each milestone, feel first

1. **M1 — Movement feel on a handcrafted test level.** Full platforming kit, tuned via `feel.js`, one screen-sized gym level with every terrain/trap type. STOP HERE for human playtest sign-off on feel before proceeding.
2. **M2 — Level generation + solver.** Room-template system, Zone 1 template set, guaranteed-path assembly, headless solvability validation, exit/entrance flow across 4 levels.
3. **M3 — Systems and emergence.** Interaction matrix, bombs/destructibles, gas, fire, water CA, collapses, Zone 1–2 enemies, Contractor depots, trapped miner, Assay Sample, the Receiver.
4. **M4 — The ledger.** Full double-entry engine, run financing, quarter close, insolvency flow, holdco office with capex/depreciation, insurance, commodity market, `tools/audit.js` passing 10,000 headless runs clean.
5. **M5 — Zones 3–4, boss, co-op, controllers, polish.** Flooded Workings, Deep Seam, Continuous Miner fight, co-op + stretcher revive, gamepad support, Junior Miner mode, particles/lighting/audio pass, balance.

After each milestone: syntax-check all modules, list manual playtest steps, update CLAUDE.md (architecture, room-template format, interaction-matrix rules, ledger API, chart of accounts, simulator/audit usage, milestone status).

## Acceptance criteria

- Movement feel signed off by a human before any generation work begins (M1 gate).
- 1,000 consecutive generated levels pass the headless solvability validator on every zone.
- 10,000 headless bot-runs produce zero balance-sheet violations, zero NaN cash, zero negative inventory (`tools/audit.js`).
- Methane + torch, water + fire, timber + bomb, and boulder + anything all resolve through the interaction matrix — no special-case code paths.
- A full run is completable start-to-finish on one Xbox Series X controller, menus included; keyboard+controller co-op works.
- A player who never opens a financial screen can play and win; a player who reads them finds the statements are actually correct.
- 60 fps in Chrome with liquids active; same seed twice = same level and same market path; no copyrighted names, art, or text.
