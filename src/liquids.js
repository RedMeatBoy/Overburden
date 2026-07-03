// liquids.js — cellular-automata water. Levels 0..8 per tile; flows down,
// then spreads sideways. Breach a flooded chamber and it drains for real.
// Water extinguishes fire on contact (through the interaction dispatcher).

import { T, idx, isSolid } from './physics.js';

const MAXW = 8;

export function updateWater(w, onExtinguish) {
  const { W, H, water, tiles } = w;
  // Bottom-up so falling water settles in one pass.
  for (let y = H - 2; y >= 1; y--) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      let lvl = water[i];
      if (lvl === 0) continue;
      if (isSolid(w, x, y)) { water[i] = 0; continue; } // squeezed out by terrain edits

      // Extinguish fire in/adjacent (matrix rule WATER × BURNING).
      if (w.burn[i]) { w.burn[i] = 0; if (onExtinguish) onExtinguish(x, y); }

      // Flow down.
      const below = (y + 1) * W + x;
      if (!isSolid(w, x, y + 1)) {
        const room = MAXW - water[below];
        if (room > 0) {
          const move = Math.min(room, lvl);
          water[below] += move;
          lvl -= move;
        }
      }
      if (lvl > 0) {
        // Spread sideways toward lower neighbors.
        for (const dx of (x & 1) ? [-1, 1] : [1, -1]) {
          if (lvl <= 1) break;
          const nx2 = x + dx;
          if (isSolid(w, nx2, y)) continue;
          const ni = y * W + nx2;
          if (water[ni] < lvl - 1) {
            const move = Math.ceil((lvl - water[ni]) / 3);
            water[ni] += move;
            lvl -= move;
            if (w.burn[ni]) { w.burn[ni] = 0; if (onExtinguish) onExtinguish(nx2, y); }
          }
        }
      }
      water[i] = lvl;
    }
  }
}

export function fillWater(w, x, y, lvl) {
  if (x < 1 || y < 1 || x >= w.W - 1 || y >= w.H - 1) return;
  if (!isSolid(w, x, y)) w.water[idx(w, x, y)] = Math.min(MAXW, lvl);
}

// Render helper: fraction of tile filled (visual).
export function waterFrac(w, x, y) {
  const v = w.water[idx(w, x, y)];
  if (!v) return 0;
  // A cell under water renders full.
  if (w.water[idx(w, x, Math.max(0, y - 1))] > 0) return 1;
  return v / MAXW;
}
