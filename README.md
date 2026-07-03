# ⛏ OVERBURDEN

**A fiscally responsible roguelike.**

You are the newly incorporated single-asset subsidiary of a small mining
holdco, lowered into the pit with a pickaxe, a modest line of credit, and a
legal obligation to turn a profit. Dig, blast, dodge boulders, outrun floods —
while underneath the platforming runs a **genuine double-entry accounting
engine**. Every bomb is blasting expense. Every banked ore chunk is revenue.
The balance sheet balances after every single game event, or the game
literally crashes. (It has never crashed. We audited.)

You can ignore the numbers completely and play it as a pure action roguelike.
The numbers are there for the player who gets the joke.

## ▶️ Play it right now

**No install needed:** 👉 **<https://redmeatboy.github.io/Overburden/>** 👈

Keyboard or Xbox controller. 1–2 players (local co-op, shared screen).

## 🕳️ The pit

**16 levels, 4 zones**, procedurally generated and solver-verified:

1. **The Benches** — open terraces, thieving gulls, runaway ore carts
2. **The Drifts** — methane shimmer, support timbers, rideable pit ponies
3. **The Flooded Workings** — real flowing water, eels, rotten ceilings
4. **The Deep Seam** — burning coal, ash ghouls, and **THE CONTINUOUS MINER**,
   a haywire machine that chews the arena into a new shape while hunting you

Everything interacts: fire spreads to timbers, water quenches fires and floods
breached chambers, bombs light methane pockets, collapsing supports drop the
roof, boulders crush whatever believes in being under them.

## 💼 The books

- **Snap decisions:** ore is HEAVY — carry more, jump less. Bank at the exit chute.
- **Real pressure:** wages accrue every second and interest compounds every
  level. Go too broke for too long and *"A Receiver has been appointed"* — an
  unkillable suit who drifts through walls toward you. Bank ore to make him
  file elsewhere.
- **The Contractor** sells charges, ropes, and first aid at depot prices. You
  *can* rob him. He has a pellet gun and an itemized grievance, and fraud
  bumps your borrowing rate 400bps.
- **Quarter close** after every level: a 5-second, fully skippable income
  statement with a dry auditor's note. *"Management notes elevated blasting
  expense. Management was there."*
- **Death is just insolvency.** The subsidiary winds up, holdco writes it off,
  and the liquidation notice is genuinely worth reading.
- **Between runs:** the holdco office. Buy capex (a better pick, blast vest,
  headlamp, ore magnet — all capitalized and *straight-line depreciated over
  N runs*, and yes, fully depreciated gear still works). Watch commodity
  prices. Optionally insure the next run. Book value is your score.

## 🎮 Controls

| Action | Keyboard P1 | Keyboard P2 | Xbox |
|---|---|---|---|
| Move / aim | `WASD` | Arrows | Left stick / d-pad |
| Jump | `Space` | `Numpad0` | **A** |
| Pickaxe / throw | `J` | `Numpad1` | **X** |
| Blasting charge | `K` | `Numpad2` | **B** |
| Rope | `L` | `Numpad3` | **Y** |
| Interact / buy / carry | `E` | `NumpadEnter` | **RB** |
| Pause | `Esc` | `Esc` | **Start** |

**Co-op:** press jump on a second device at the office to join. A downed
partner becomes a carryable stretcher case who revives at the next shaft head.
**Junior Miner mode** (per player): +2 HP, half fall damage, patient Receiver.

## 🧾 Fine print (the good kind)

- Same seed = same level, same market prices. Your seed is on the death screen.
- 1,000 generated levels per zone pass the headless solvability validator.
- 10,000 headless bot-runs post 1.8M+ journal entries with zero
  balance-sheet violations. Opinion: unqualified.

```bash
git clone https://github.com/RedMeatBoy/Overburden.git
cd Overburden && npx serve      # or python -m http.server
node tests/engine.mjs           # 40 assertions
node tools/audit.js 10000       # audit the auditor
node tools/validate.js 1000     # validate the validator
```

Vanilla JS + Canvas, zero dependencies, zero asset files. Developer docs in
[CLAUDE.md](CLAUDE.md).

---

*OVERBURDEN: the waste rock above the seam, and also what debt does to you.*
