// ledger.js — a genuine double-entry accounting engine, and the game's test
// oracle. Every post() asserts debits == credits AND that the balance sheet
// balances. An unbalanced ledger throws — crash-level bug by design.

import { ACCOUNTS } from './data/accounts.js';

const EPS = 0.005;

export class Ledger {
  constructor() {
    this.bal = {};
    this.types = {};
    for (const a of ACCOUNTS) { this.bal[a.id] = 0; this.types[a.id] = a.type; }
    this.journal = [];
    this.onPost = null;
  }

  // lines: [{acct, dr}] and/or [{acct, cr}] — amounts >= 0.
  post(desc, lines) {
    let dr = 0, cr = 0;
    for (const l of lines) {
      if (!(l.acct in this.bal)) throw new Error(`Ledger: unknown account "${l.acct}"`);
      const amt = l.dr != null ? l.dr : l.cr;
      if (!(amt >= 0) || !isFinite(amt)) throw new Error(`Ledger: bad amount ${amt} in "${desc}"`);
      if (l.dr != null) dr += l.dr; else cr += l.cr;
    }
    if (Math.abs(dr - cr) > EPS) throw new Error(`Ledger: unbalanced entry "${desc}" dr=${dr} cr=${cr}`);
    for (const l of lines) {
      const t = this.types[l.acct];
      const sign = (t === 'asset' || t === 'expense' || t === 'contraNeg') ? 1 : -1;
      // Normal-balance convention: debits increase assets/expenses/contra-neg,
      // credits increase liabilities/equity/revenue/contra(-asset).
      if (l.dr != null) this.bal[l.acct] += (t === 'asset' || t === 'expense') ? l.dr : -l.dr;
      else this.bal[l.acct] += (t === 'asset' || t === 'expense') ? -l.cr : l.cr;
    }
    this.journal.push({ desc, lines });
    this.assertBalanced(desc);
    if (this.onPost) this.onPost(desc, lines);
  }

  assertBalanced(where) {
    const A = this.sumType('asset') - this.sumType('contra');
    const L = this.sumType('liability');
    const E = this.sumType('equity') + this.netIncome();
    if (!isFinite(A) || !isFinite(L) || !isFinite(E)) {
      throw new Error(`Ledger: NaN on the books after "${where}"`);
    }
    if (Math.abs(A - (L + E)) > EPS) {
      throw new Error(`Ledger: BALANCE SHEET DOES NOT BALANCE after "${where}": A=${A.toFixed(2)} L+E=${(L + E).toFixed(2)}`);
    }
  }

  sumType(t) {
    let s = 0;
    for (const id in this.bal) if (this.types[id] === t) s += this.bal[id];
    return s;
  }
  get(id) { return this.bal[id]; }
  cash() { return this.bal.cash; }
  revenueTotal() { return this.sumType('revenue'); }
  expenseTotal() { return this.sumType('expense'); }
  netIncome() { return this.sumType('revenue') - this.sumType('expense'); }

  // Income statement lines for the quarter-close card.
  statement() {
    const exp = ACCOUNTS.filter(a => a.type === 'expense' && this.bal[a.id] > 0.004)
      .map(a => ({ name: a.name, amt: this.bal[a.id] }));
    return {
      revenue: this.revenueTotal(),
      revLines: ACCOUNTS.filter(a => a.type === 'revenue' && this.bal[a.id] > 0.004)
        .map(a => ({ name: a.name, amt: this.bal[a.id] })),
      expenses: exp,
      expenseTotal: this.expenseTotal(),
      netIncome: this.netIncome(),
      cash: this.bal.cash,
      revolver: this.bal.revolver,
      ore: this.bal.ore,
    };
  }
}

// ---- game-event posting helpers (the only place gameplay touches accounts) ----
export const Post = {
  incorporate(led, equity, revolver) {
    led.post('Incorporation of subsidiary', [
      { acct: 'cash', dr: equity }, { acct: 'equity', cr: equity },
    ]);
    if (revolver > 0) {
      led.post('Revolver draw at shaft head', [
        { acct: 'cash', dr: revolver }, { acct: 'revolver', cr: revolver },
      ]);
    }
  },
  buySupplies(led, cost, what) {
    led.post(`Purchase: ${what}`, [{ acct: 'supplies', dr: cost }, { acct: 'cash', cr: cost }]);
  },
  buyGear(led, cost, what) {
    led.post(`Purchase: ${what}`, [{ acct: 'gear', dr: cost }, { acct: 'cash', cr: cost }]);
  },
  useSupply(led, cost, what) {
    // Cap at supplies on hand (free-found charges carry zero basis).
    const amt = Math.min(cost, led.get('supplies'));
    if (amt <= 0) return;
    led.post(`Consumed: ${what}`, [{ acct: 'blasting', dr: amt }, { acct: 'supplies', cr: amt }]);
  },
  bankOre(led, amount, what) {
    led.post(`Ore banked: ${what}`, [{ acct: 'cash', dr: amount }, { acct: 'revenue', cr: amount }]);
    // Sweep: banked cash pays the revolver down automatically.
    const pay = Math.min(led.get('revolver'), Math.max(0, led.cash()));
    if (pay > 0.004) {
      led.post('Revolver auto-paydown', [{ acct: 'revolver', dr: pay }, { acct: 'cash', cr: pay }]);
    }
  },
  salvage(led, amount, what) {
    led.post(`Salvage: ${what}`, [{ acct: 'cash', dr: amount }, { acct: 'salvage', cr: amount }]);
  },
  damage(led, hp, perHP) {
    const amt = hp * perHP;
    led.post(`Safety incident (${hp} HP)`, [{ acct: 'safety', dr: amt }, { acct: 'cash', cr: amt }]);
  },
  labor(led, amt) {
    led.post('L&O accrual', [{ acct: 'labor', dr: amt }, { acct: 'cash', cr: amt }]);
  },
  interest(led, rate) {
    const amt = led.get('revolver') * rate;
    if (amt <= 0.004) return 0;
    led.post('Interest on revolver', [{ acct: 'interest', dr: amt }, { acct: 'accint', cr: amt }]);
    return amt;
  },
  insurance(led, premium) {
    led.post('Run insurance premium', [{ acct: 'insurance', dr: premium }, { acct: 'cash', cr: premium }]);
  },
  depreciation(led, amt) {
    if (amt <= 0.004) return;
    led.post('Depreciation of holdco equipment', [
      { acct: 'depreciation', dr: amt }, { acct: 'accdep', cr: amt },
    ]);
  },
  capitalizeEquipment(led, cost, what) {
    led.post(`Capex: ${what}`, [{ acct: 'equipment', dr: cost }, { acct: 'cash', cr: cost }]);
  },
  // Wind-up: burn remaining non-cash assets to write-offs, settle what cash
  // can settle, forgive the rest against the write-off line. Returns net cash.
  windUp(led, insured) {
    const ore = led.get('ore'), sup = led.get('supplies');
    if (ore > 0.004) led.post('Wind-up: ore abandoned in pit', [{ acct: 'writeoff', dr: ore }, { acct: 'ore', cr: ore }]);
    if (sup > 0.004) led.post('Wind-up: supplies abandoned', [{ acct: 'writeoff', dr: sup }, { acct: 'supplies', cr: sup }]);
    // Insurance recovers half of the write-offs so far this run.
    if (insured) {
      const recovery = (led.get('writeoff')) * 0.5;
      if (recovery > 0.004) {
        led.post('Insurance recovery', [{ acct: 'cash', dr: recovery }, { acct: 'salvage', cr: recovery }]);
      }
    }
    // Settle debts with available cash; forgive the remainder (holdco eats it).
    for (const debt of ['accint', 'revolver']) {
      const owed = led.get(debt);
      if (owed <= 0.004) continue;
      const pay = Math.min(owed, Math.max(0, led.cash()));
      if (pay > 0.004) led.post(`Wind-up: settle ${debt}`, [{ acct: debt, dr: pay }, { acct: 'cash', cr: pay }]);
      const left = led.get(debt);
      if (left > 0.004) {
        // Holdco assumes the debt: booked as additional equity support.
        led.post(`Wind-up: holdco assumes ${debt}`, [{ acct: debt, dr: left }, { acct: 'equity', cr: left }]);
      }
    }
    return led.cash();
  },
};
