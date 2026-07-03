// levelgen.js — Spelunky-style guaranteed-path assembly on a 4×4 room grid,
// fully deterministic per seed, validated by solver.js (regenerate on failure).

import { makeWorld, T, setTile, tile, idx, isSolid } from './physics.js';
import { ROOMS, ZONE_FLAVOR } from './data/rooms.js';
import { solvable } from './solver.js';
import { ZONE_ORE, COMMODITIES } from './market.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RW = 10, RH = 8, GRID = 4;
export const WORLD_W = RW * GRID + 2, WORLD_H = RH * GRID + 2;

function pickOreKind(rng, zone) {
  const weights = ZONE_ORE[zone];
  let total = 0;
  for (const [, w] of weights) total += w;
  let r = rng() * total;
  for (const [id, w] of weights) { r -= w; if (r <= 0) return COMMODITIES.findIndex(c => c.id === id) + 1; }
  return 1;
}

// Generate one level; returns { world, spawnPoints } — deterministic per seed.
export function generateLevel(seed, zone, levelInZone, opts) {
  opts = opts || {};
  let attempt = 0;
  while (attempt < 60) {
    const rng = mulberry32((seed + attempt * 7717) >>> 0);
    const result = tryGenerate(rng, zone, levelInZone, opts);
    if (result && solvable(result.world)) {
      result.world.seed = seed;
      result.world.attempts = attempt + 1;
      return result;
    }
    attempt++;
  }
  // Pathological fallback: an open shaft (still playable, still solvable).
  const rng = mulberry32(seed);
  return tryGenerate(rng, zone, levelInZone, { ...opts, fallbackOpen: true });
}

function tryGenerate(rng, zone, levelInZone, opts) {
  const w = makeWorld(WORLD_W, WORLD_H, zone, levelInZone);
  const flavor = ZONE_FLAVOR[zone];
  const spawnMarks = [];

  // Border of hard rock.
  for (let x = 0; x < w.W; x++) { setTile(w, x, 0, T.HARD); setTile(w, x, w.H - 1, T.HARD); }
  for (let y = 0; y < w.H; y++) { setTile(w, 0, y, T.HARD); setTile(w, w.W - 1, y, T.HARD); }

  // ---- carve the guaranteed path over the 4×4 grid ----
  const types = Array.from({ length: GRID }, () => new Array(GRID).fill('SIDE'));
  let col = Math.floor(rng() * GRID), row = 0;
  const startCol = col;
  types[row][col] = 'LR';
  const path = [[col, row]];
  while (row < GRID - 1) {
    const r = rng();
    let dir;
    if (r < 0.38 && col > 0 && types[row][col - 1] === 'SIDE') dir = 'L';
    else if (r < 0.76 && col < GRID - 1 && types[row][col + 1] === 'SIDE') dir = 'R';
    else dir = 'D';
    if (dir === 'D') {
      if (types[row][col] === 'LRU') types[row][col] = 'LRD'; // pass-through shaft
      else types[row][col] = 'LRD';
      row++;
      types[row][col] = 'LRU';
      path.push([col, row]);
    } else {
      col += dir === 'L' ? -1 : 1;
      types[row][col] = 'LR';
      path.push([col, row]);
    }
  }
  const exitRoom = path[path.length - 1];
  const startRoom = [startCol, 0];

  // ---- stamp templates ----
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const set = ROOMS[types[gy][gx]] || ROOMS.SIDE;
      const tpl = set[Math.floor(rng() * set.length)];
      stampRoom(w, rng, tpl, gx * RW + 1, gy * RH + 1, zone, flavor, spawnMarks, opts);
    }
  }

  if (opts.fallbackOpen) {
    // Clear a central shaft so the fallback is trivially completable.
    const sx = startCol * RW + 1 + 4;
    for (let y = 1; y < w.H - 1; y++) for (let dx = 0; dx < 2; dx++) setTile(w, sx + dx, y, T.AIR);
    for (let y = 4; y < w.H - 2; y += 1) setTile(w, sx, y, T.LADDER);
  }

  // ---- entrance & exit ----
  const spawn = placeOnFloor(w, rng, startRoom, T.ENTRANCE);
  const exit = placeOnFloor(w, rng, exitRoom, T.EXIT);
  if (!spawn || !exit) return null;
  w.spawn = { x: (spawn.x + 0.5) * 24, y: spawn.y * 24 - 14 };
  w.exit = exit;

  // Clear hazards around the entrance (no gas / spikes ambushes at spawn).
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const x = spawn.x + dx, y = spawn.y + dy;
      w.gas[idx(w, Math.max(0, Math.min(w.W - 1, x)), Math.max(0, Math.min(w.H - 1, y)))] = 0;
      if (tile(w, x, y) === T.SPIKES) setTile(w, x, y, T.AIR);
    }
  }

  // Secret: one sealed "Old Workings" pocket with treasure, hinted by drafts.
  carveSecret(w, rng, zone);

  return { world: w, spawnMarks };
}

function stampRoom(w, rng, tpl, ox, oy, zone, flavor, marks, opts) {
  for (let y = 0; y < RH; y++) {
    for (let x = 0; x < RW; x++) {
      const ch = tpl[y][x];
      const tx = ox + x, ty = oy + y;
      let t = T.AIR;
      switch (ch) {
        case '#': t = T.SOFT; break;
        case 'H': t = T.HARD; break;
        case 'O': t = rng() < 0.6 ? T.ORE : T.SOFT; break;
        case '?': t = rng() < 0.5 ? T.SOFT : T.AIR; break;
        case 'T': t = rng() < Math.max(0.35, ZONE_FLAVOR[zone].timberChance + 0.3) ? T.TIMBER : T.SOFT; break;
        case 'L': t = T.LADDER; break;
        case 'S': t = rng() < 0.7 ? T.SPIKES : T.AIR; break;
        case 'C': t = rng() < 0.75 ? T.COAL : T.SOFT; break;
        case '~':
          t = T.AIR;
          if (flavor.waterFill) w.water[idx(w, tx, ty)] = 8;
          break;
        case 'G':
          t = T.AIR;
          if (rng() < flavor.gasChance) w.gas[idx(w, tx, ty)] = 1;
          break;
        case 'P': t = T.AIR; if (rng() < 0.7) marks.push({ kind: 'pot', tx, ty }); break;
        case 'E': t = T.AIR; if (rng() < 0.8) marks.push({ kind: 'enemy', tx, ty }); break;
        case 'B': t = T.AIR; if (rng() < 0.6) marks.push({ kind: 'boulder', tx, ty }); break;
        case '*': t = T.AIR; if (rng() < 0.8) marks.push({ kind: 'ore', tx, ty }); break;
        case 'M': t = T.AIR; if (rng() < 0.30) marks.push({ kind: 'miner', tx, ty }); break;
        case 'A': t = T.AIR; if (rng() < 0.25) marks.push({ kind: 'assay', tx, ty }); break;
        case 'D': t = T.AIR; if (rng() < 0.45) marks.push({ kind: 'depot', tx, ty }); break;
        default: t = T.AIR;
      }
      setTile(w, tx, ty, t);
      if (t === T.ORE) w.oreKind[idx(w, tx, ty)] = pickOreKind(rng, zone);
      // Zone seasoning on plain soft rock.
      if (t === T.SOFT) {
        if (rng() < ZONE_FLAVOR[zone].coalChance * 0.15) { setTile(w, tx, ty, T.COAL); }
        else if (rng() < 0.06) { setTile(w, tx, ty, T.ORE); w.oreKind[idx(w, tx, ty)] = pickOreKind(rng, zone); }
      }
    }
  }
}

function placeOnFloor(w, rng, [gx, gy], t) {
  const ox = gx * RW + 1, oy = gy * RH + 1;
  const spots = [];
  for (let y = 1; y < RH; y++) {
    for (let x = 1; x < RW - 1; x++) {
      const tx = ox + x, ty = oy + y;
      if (tile(w, tx, ty) === T.AIR && isSolid(w, tx, ty + 1) && tile(w, tx, ty - 1) === T.AIR) {
        spots.push({ x: tx, y: ty });
      }
    }
  }
  if (!spots.length) {
    // Force one: clear a pocket at room center with a floor.
    const tx = ox + 4, ty = oy + 5;
    setTile(w, tx, ty, T.AIR); setTile(w, tx, ty - 1, T.AIR);
    setTile(w, tx, ty + 1, T.SOFT);
    setTile(w, tx, ty, t);
    return { x: tx, y: ty };
  }
  const s = spots[Math.floor(rng() * spots.length)];
  setTile(w, s.x, s.y, t);
  return s;
}

function carveSecret(w, rng, zone) {
  // A 3×3 sealed pocket of ore behind hard rock with one soft "bombable" wall,
  // leaking draft particles (rendered by fx) from the soft seal.
  const gx = Math.floor(rng() * GRID), gy = Math.floor(rng() * GRID);
  const ox = gx * RW + 1 + 2, oy = gy * RH + 1 + 2;
  let ok = true;
  for (let y = 0; y < 5 && ok; y++) for (let x = 0; x < 5; x++) {
    if (tile(w, ox + x, oy + y) === T.EXIT || tile(w, ox + x, oy + y) === T.ENTRANCE) { ok = false; break; }
  }
  if (!ok) return;
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) setTile(w, ox + x, oy + y, T.HARD);
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) {
    setTile(w, ox + x, oy + y, T.ORE);
    w.oreKind[idx(w, ox + x, oy + y)] = pickOreKind(rng, Math.min(3, zone + 1));
  }
  setTile(w, ox + 2, oy + 2, T.AIR);
  // One breachable seal on a random side.
  const side = Math.floor(rng() * 4);
  const seal = [[2, 0], [2, 4], [0, 2], [4, 2]][side];
  setTile(w, ox + seal[0], oy + seal[1], T.SOFT);
  w.secretSeal = { x: ox + seal[0], y: oy + seal[1] };
}
