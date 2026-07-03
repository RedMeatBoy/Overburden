// market.js — seeded commodity random walk with cycles. Deterministic per
// seed; advances one step per level. Zones skew toward different commodities,
// so route timing becomes a price decision (or just vibes — also fine).

import { mulberry32 } from './levelgen.js';

export const COMMODITIES = [
  { id: 'coal',   name: 'Coal',   base: 3,  color: '#5a5a66' },
  { id: 'copper', name: 'Copper', base: 6,  color: '#d1722f' },
  { id: 'silver', name: 'Silver', base: 10, color: '#c8ccd8' },
  { id: 'gold',   name: 'Gold',   base: 18, color: '#e8c33a' },
];

export class Market {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed ^ 0xC0FFEE);
    this.t = 0;
    this.history = { coal: [], copper: [], silver: [], gold: [] };
    this.phase = {};
    for (const c of COMMODITIES) this.phase[c.id] = this.rng() * Math.PI * 2;
    for (let i = 0; i < 12; i++) this.step(); // pre-roll some history
  }
  step() {
    this.t++;
    for (const c of COMMODITIES) {
      const cycle = 1 + 0.3 * Math.sin(this.t * 0.45 + this.phase[c.id]);
      const noise = 0.85 + this.rng() * 0.3;
      const price = Math.max(1, c.base * cycle * noise);
      const h = this.history[c.id];
      h.push(Math.round(price * 10) / 10);
      if (h.length > 40) h.shift();
    }
  }
  price(id) {
    const h = this.history[id];
    return h[h.length - 1];
  }
}

// Which commodity each zone's ore tiles skew toward (weights).
export const ZONE_ORE = [
  [['copper', 6], ['coal', 3], ['silver', 1]],
  [['silver', 5], ['copper', 4], ['gold', 1]],
  [['silver', 4], ['gold', 3], ['copper', 3]],
  [['gold', 5], ['coal', 4], ['silver', 2]],
];
