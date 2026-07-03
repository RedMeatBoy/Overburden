// solver.js — headless solvability validator. A simplified agent (walk, jump
// ≤2 up / ≤3 across, climb, fall ≤9 tiles — a ledge-hang shaves ~2 tiles off
// any drop) must reach the exit with ZERO bombs or ropes, or the level
// regenerates. Runs in Node and in the browser.

const FALL = 10; // max survivable routed fall (hang-drop assumed)

import { T, tile, isSolid, isClimb } from './physics.js';

function standable(w, x, y) {
  const t = tile(w, x, y);
  if (isSolid(w, x, y)) return false;
  if (t === T.SPIKES) return false; // don't route the player through spikes
  return isSolid(w, x, y + 1) || isClimb(w, x, y) || tile(w, x, y + 1) === T.LADDER;
}
function passable(w, x, y) {
  return !isSolid(w, x, y) && tile(w, x, y) !== T.SPIKES;
}

export function solvable(w) {
  // Find entrance and exit tiles.
  let start = null, goal = null;
  for (let y = 0; y < w.H; y++) {
    for (let x = 0; x < w.W; x++) {
      const t = tile(w, x, y);
      if (t === T.ENTRANCE) start = [x, y];
      if (t === T.EXIT) goal = [x, y];
    }
  }
  if (!start || !goal) return false;

  const key = (x, y) => y * w.W + x;
  const seen = new Set([key(...start)]);
  const queue = [start];
  const push = (x, y) => {
    if (x < 1 || y < 1 || x >= w.W - 1 || y >= w.H - 1) return;
    const k = key(x, y);
    if (!seen.has(k)) { seen.add(k); queue.push([x, y]); }
  };

  while (queue.length) {
    const [x, y] = queue.shift();
    if (x === goal[0] && y === goal[1]) return true;
    if (Math.abs(x - goal[0]) + Math.abs(y - goal[1]) <= 1) return true;

    // Walk.
    for (const dx of [-1, 1]) {
      if (passable(w, x + dx, y)) {
        if (standable(w, x + dx, y)) push(x + dx, y);
        else {
          // Step off an edge: fall up to 6 tiles.
          let fy = y;
          while (fy - y < FALL && passable(w, x + dx, fy) && !standable(w, x + dx, fy)) fy++;
          if (fy - y < FALL && standable(w, x + dx, fy)) push(x + dx, fy);
          // Falling into water is always safe.
          if (w.water[fy * w.W + x + dx] > 3) push(x + dx, fy);
        }
      }
    }
    // Climb ladders/ropes.
    if (isClimb(w, x, y) || isClimb(w, x, y - 1)) { if (passable(w, x, y - 1)) push(x, y - 1); }
    if (passable(w, x, y + 1)) {
      if (isClimb(w, x, y + 1)) push(x, y + 1);
      else {
        let fy = y + 1;
        while (fy - y < FALL && passable(w, x, fy) && !standable(w, x, fy)) fy++;
        if (fy - y < FALL && standable(w, x, fy)) push(x, fy);
        if (w.water[fy * w.W + x] > 3) push(x, fy);
      }
    }
    // Jump: up to 2 tiles up, up to 3 across (needs headroom).
    for (const [jx, jy] of [
      [0, -1], [0, -2],
      [-1, -1], [1, -1], [-1, -2], [1, -2],
      [-2, -1], [2, -1], [-2, 0], [2, 0],
      [-3, 0], [3, 0], [-2, 1], [2, 1], [-3, 1], [3, 1],
    ]) {
      const nx = x + jx, ny = y + jy;
      if (!passable(w, nx, ny) || !standable(w, nx, ny)) continue;
      // Headroom: origin and destination need clear space above.
      if (!passable(w, x, y - 1) || !passable(w, nx, ny - 1)) continue;
      // Mid-arc clearance for long hops.
      if (Math.abs(jx) >= 2) {
        const mx = x + Math.sign(jx);
        if (!passable(w, mx, y - 1) || !passable(w, mx, Math.min(y, ny))) continue;
      }
      push(nx, ny);
    }
  }
  return false;
}
