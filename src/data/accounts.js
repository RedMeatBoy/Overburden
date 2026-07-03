// data/accounts.js — the chart of accounts. type drives the balance-sheet
// identity: assets - contra = liabilities + equity + (revenue - expense).

export const ACCOUNTS = [
  { id: 'cash',        name: 'Cash',                     type: 'asset' },
  { id: 'ore',         name: 'Ore Inventory',            type: 'asset' },
  { id: 'supplies',    name: 'Blasting Supplies',        type: 'asset' },
  { id: 'equipment',   name: 'Equipment (at cost)',      type: 'asset' },
  { id: 'accdep',      name: 'Accumulated Depreciation', type: 'contra' },
  { id: 'revolver',    name: 'Revolver Payable',         type: 'liability' },
  { id: 'accint',      name: 'Accrued Interest',         type: 'liability' },
  { id: 'equity',      name: 'Holdco Equity Injection',  type: 'equity' },
  { id: 'revenue',     name: 'Ore Revenue',              type: 'revenue' },
  { id: 'salvage',     name: 'Salvage & Awards',         type: 'revenue' },
  { id: 'blasting',    name: 'Blasting Expense',         type: 'expense' },
  { id: 'labor',       name: 'Labor & Overhead',         type: 'expense' },
  { id: 'safety',      name: 'Safety Incidents',         type: 'expense' },
  { id: 'interest',    name: 'Interest Expense',         type: 'expense' },
  { id: 'insurance',   name: 'Insurance Expense',        type: 'expense' },
  { id: 'writeoff',    name: 'Write-offs & Disposals',   type: 'expense' },
  { id: 'depreciation',name: 'Depreciation Expense',     type: 'expense' },
  { id: 'gear',        name: 'Small Tools & Gear',       type: 'expense' },
];

// Economic tuning — one place.
export const ECON = {
  equityInjection: 60,     // holdco seed money per run
  revolverDraw: 40,        // starting line of credit
  baseRatePerLevel: 0.05,  // 5% interest per level on revolver
  fraudRateBump: 0.04,     // +400bps for robbing the Contractor
  laborPerSec: 0.9,        // the real clock pressure
  safetyPerHP: 6,          // each HP lost books an incident
  bombCost: 12, ropeCost: 6, medkitCost: 15,
  bombUseExpense: 12,      // Dr Blasting, Cr Supplies when thrown
  ropeUseExpense: 6,
  receiverCashFloor: -35,  // below this for receiverGraceSec -> Receiver
  receiverGraceSec: 10,
  receiverGraceJunior: 18,
  insurancePremium: 25,    // optional per-run, reduces wind-up loss 50%
  minerAward: 20,          // safety award for rescuing the trapped miner
  assayValue: [90, 130, 170, 220], // by zone
  bossSalvage: 400,
};

export const CAPEX = [
  { id: 'pick2',   name: 'Carbide Pickaxe',    cost: 80,  life: 5, desc: 'breaks soft rock in ONE hit' },
  { id: 'vest',    name: 'Blast-Rated Vest',   cost: 100, life: 5, desc: 'bombs & explosions: half damage' },
  { id: 'lamp',    name: 'Long-Throw Headlamp',cost: 60,  life: 6, desc: 'see twice as far in the dark' },
  { id: 'magnet',  name: 'Ore Magnet',         cost: 120, life: 4, desc: 'nearby ore chunks crawl to you' },
  { id: 'boots',   name: 'Spring Boots',       cost: 90,  life: 5, desc: 'safe fall distance +2 tiles' },
];
