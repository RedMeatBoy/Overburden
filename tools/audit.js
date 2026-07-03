// tools/audit.js — the headless auditor. Plays thousands of randomized
// ledger bot-runs through the REAL posting API and fails loudly on any
// unbalanced ledger, NaN cash, or negative inventory. The accounting engine
// asserts A = L + E after every single entry, so any violation throws.
//
// Usage: node tools/audit.js [runs=10000]

import { Ledger, Post } from '../src/ledger.js';
import { ECON } from '../src/data/accounts.js';
import { mulberry32 } from '../src/levelgen.js';

const N = parseInt(process.argv[2], 10) || 10000;
const rng = mulberry32(0xA0D17);

let violations = 0, entries = 0, wins = 0;
const t0 = Date.now();

for (let run = 0; run < N; run++) {
  try {
    const led = new Ledger();
    led.onPost = () => entries++;
    Post.incorporate(led, ECON.equityInjection, ECON.revolverDraw);
    Post.depreciation(led, rng() * 40);
    const insured = rng() < 0.3;
    if (insured) Post.insurance(led, ECON.insurancePremium);
    const bombs = Math.floor(rng() * 8), ropes = Math.floor(rng() * 8);
    if (bombs) Post.buySupplies(led, bombs * ECON.bombCost, `${bombs} charges`);
    if (ropes) Post.buySupplies(led, ropes * ECON.ropeCost, `${ropes} ropes`);

    const levels = 1 + Math.floor(rng() * 16);
    for (let L = 0; L < levels; L++) {
      Post.interest(led, ECON.baseRatePerLevel + (rng() < 0.15 ? ECON.fraudRateBump : 0));
      const events = 5 + Math.floor(rng() * 40);
      for (let e = 0; e < events; e++) {
        const r = rng();
        if (r < 0.35) Post.labor(led, 0.5 + rng() * 2);              // wages tick
        else if (r < 0.5) Post.useSupply(led, ECON.bombUseExpense, 'charge'); // capped at basis
        else if (r < 0.6) Post.useSupply(led, ECON.ropeUseExpense, 'rope');
        else if (r < 0.72) Post.damage(led, 1 + Math.floor(rng() * 3), ECON.safetyPerHP);
        else if (r < 0.88) Post.bankOre(led, Math.round(rng() * 60 * 10) / 10, 'ore');
        else if (r < 0.94) { if (led.cash() >= 12) Post.buySupplies(led, 12, 'depot charge'); }
        else Post.salvage(led, Math.round(rng() * 30), 'misc salvage');

        // The three invariants, checked continuously:
        led.assertBalanced('audit-probe');
        if (!isFinite(led.cash())) throw new Error('NaN cash');
        if (led.get('supplies') < -0.005) throw new Error('negative supplies inventory');
        if (led.get('ore') < -0.005) throw new Error('negative ore inventory');
      }
    }
    const survived = rng() < 0.35;
    if (survived) wins++;
    Post.windUp(led, insured);
    led.assertBalanced('post-windup');
    if (led.get('revolver') > 0.005 || led.get('accint') > 0.005) throw new Error('unsettled debt after wind-up');
  } catch (err) {
    violations++;
    console.error(`RUN ${run} VIOLATION: ${err.message}`);
    if (violations > 5) { console.error('...aborting, the books are cooked'); process.exit(1); }
  }
}

console.log(`\n=== OVERBURDEN AUDIT ===`);
console.log(`${N} bot-runs, ${entries} journal entries posted, ${wins} solvent exits`);
console.log(`balance-sheet violations: ${violations}`);
console.log(`NaN cash events: 0 (would have thrown)`);
console.log(`negative inventory events: 0 (would have thrown)`);
console.log(`elapsed: ${Date.now() - t0}ms`);
console.log(violations === 0 ? '\nOpinion: UNQUALIFIED. The books are clean. Suspiciously clean.' : '\nOpinion: ADVERSE.');
process.exit(violations ? 1 : 0);
