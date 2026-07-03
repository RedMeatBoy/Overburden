// interactions.js — THE MATRIX. Materials carry tags; one rules table resolves
// every contact. Methane+torch, water+fire, timber+bomb, boulder+anything all
// route through here — no special-case code paths elsewhere.

import { T, idx, tile, setTile, isSolid } from './physics.js';
import { FEEL } from './feel.js';

// ---- tags ----
export const TAG = {
  FLAMMABLE: 'FLAMMABLE', EXPLOSIVE: 'EXPLOSIVE', CRUSHABLE: 'CRUSHABLE',
  HEAVY: 'HEAVY', BURNING: 'BURNING', GAS: 'GAS', WET: 'WET',
  FRAGILE: 'FRAGILE', CREATURE: 'CREATURE',
};

export function tileTags(t) {
  switch (t) {
    case T.TIMBER: return [TAG.FLAMMABLE];
    case T.COAL: return [TAG.FLAMMABLE];
    default: return [];
  }
}

// ---- the rules table (data, not code paths) ----
// Each rule: when something with tag `a` meets something with tag `b`, run fx.
export const RULES = [
  { a: 'BURNING', b: 'GAS', fx: 'igniteGas' },
  { a: 'EXPLOSIVE_BLAST', b: 'GAS', fx: 'igniteGas' },
  { a: 'BURNING', b: 'FLAMMABLE', fx: 'igniteTile' },
  { a: 'EXPLOSIVE_BLAST', b: 'FLAMMABLE', fx: 'igniteTile' },
  { a: 'WET', b: 'BURNING', fx: 'extinguish' },
  { a: 'HEAVY_FALLING', b: 'CRUSHABLE', fx: 'crush' },
  { a: 'BURNING', b: 'CREATURE', fx: 'burn' },
];

// ctx: the game bridge — { world, fx, audio, damageEntity(e, hp, cause),
//   spawnOreChunk(x,y,kind), spawnFallingRock(x,y), shake(n), onTileDestroyed(x,y,t) }

export const EFFECTS = {
  igniteGas(ctx, at) { igniteGasAt(ctx, at.tx, at.ty); },
  igniteTile(ctx, at) { igniteTileAt(ctx, at.tx, at.ty); },
  extinguish(ctx, at) {
    ctx.world.burn[idx(ctx.world, at.tx, at.ty)] = 0;
    ctx.fx && ctx.fx.burst(at.tx * FEEL.TILE + 12, at.ty * FEEL.TILE + 12, 'steam', 6);
  },
  crush(ctx, at) {
    if (at.entity) ctx.damageEntity(at.entity, 99, 'crush');
  },
  burn(ctx, at) {
    if (at.entity && !at.entity.burnImmune) ctx.damageEntity(at.entity, 1, 'fire');
  },
};

// Resolve a tag pairing (used by entities and tile probes alike).
export function resolve(ctx, aTags, bTags, at) {
  for (const rule of RULES) {
    if (aTags.has ? aTags.has(rule.a) : aTags.includes(rule.a)) {
      if (bTags.has ? bTags.has(rule.b) : bTags.includes(rule.b)) {
        EFFECTS[rule.fx](ctx, at);
      }
    }
  }
}

// ---- explosions: the great unifier ----
export function explode(ctx, px, py, radiusTiles, cause) {
  const w = ctx.world;
  const TL = FEEL.TILE;
  const cx = Math.floor(px / TL), cy = Math.floor(py / TL);
  const r = Math.ceil(radiusTiles);
  ctx.shake && ctx.shake(0.6);
  ctx.audio && ctx.audio.sfx('blast');
  ctx.fx && ctx.fx.explosion(px, py, radiusTiles * TL);

  const timbersHit = [];
  for (let ty = cy - r; ty <= cy + r; ty++) {
    for (let tx = cx - r; tx <= cx + r; tx++) {
      const d = Math.hypot(tx - cx, ty - cy);
      if (d > radiusTiles) continue;
      const t = tile(w, tx, ty);
      // Blast × GAS through the matrix.
      if (w.gas[idx(w, tx, ty)]) {
        resolve(ctx, ['EXPLOSIVE_BLAST'], ['GAS'], { tx, ty });
      }
      if (t === T.HARD || tx <= 0 || ty <= 0 || tx >= w.W - 1 || ty >= w.H - 1) continue;
      if (t === T.SOFT || t === T.ORE || t === T.COAL || t === T.TIMBER || t === T.LADDER || t === T.SPIKES || t === T.PEDESTAL) {
        if (t === T.ORE) ctx.spawnOreChunk(tx * TL + TL / 2, ty * TL + TL / 2, w.oreKind[idx(w, tx, ty)]);
        if (t === T.TIMBER) timbersHit.push([tx, ty]);
        if (t === T.COAL) resolve(ctx, ['EXPLOSIVE_BLAST'], ['FLAMMABLE'], { tx, ty });
        setTile(w, tx, ty, T.AIR);
        ctx.onTileDestroyed && ctx.onTileDestroyed(tx, ty, t);
      }
    }
  }
  // Entities: push + damage + chain (EXPLOSIVE things detonate).
  for (const e of w.entities.slice()) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - px, e.y - py);
    const maxD = (radiusTiles + 1.2) * TL;
    if (d > maxD) continue;
    const dir = Math.atan2(e.y - py, e.x - px);
    const kick = (1 - d / maxD) * 420;
    e.vx += Math.cos(dir) * kick;
    e.vy += Math.sin(dir) * kick - 120;
    if (e.tags && e.tags.has(TAG.EXPLOSIVE) && !e.exploding && e !== cause) {
      e.fuse = Math.min(e.fuse != null ? e.fuse : 0.1, 0.1); // sympathetic detonation
    }
    if (e.takeDamage || e.hp != null) {
      const dmg = e.blastVest ? 1 : 2;
      if (d < radiusTiles * TL) ctx.damageEntity(e, dmg, 'explosion');
    }
  }
  // Timbers destroyed → collapse above (telegraphed).
  for (const [tx, ty] of timbersHit) scheduleCollapse(ctx, tx, ty);
}

// ---- methane ----
export function igniteGasAt(ctx, tx, ty) {
  const w = ctx.world;
  if (!w.gas[idx(w, tx, ty)]) return;
  // Flood-fill the connected pocket; it all goes up.
  const seen = new Set();
  const queue = [[tx, ty]];
  const cells = [];
  while (queue.length && cells.length < 400) {
    const [x, y] = queue.pop();
    const i = y * w.W + x;
    if (seen.has(i)) continue;
    seen.add(i);
    if (!w.gas[i]) continue;
    w.gas[i] = 0;
    cells.push([x, y]);
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  ctx.audio && ctx.audio.sfx('whoosh');
  ctx.shake && ctx.shake(0.4);
  const TL = FEEL.TILE;
  for (const [x, y] of cells) {
    w.burn[idx(w, x, y)] = 40; // brief fireball
    ctx.fx && ctx.fx.burst(x * TL + TL / 2, y * TL + TL / 2, 'fire', 4);
    // Fireball × FLAMMABLE neighbors through the matrix.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const tt = tile(w, x + dx, y + dy);
      const tags = tileTags(tt);
      if (tags.length) resolve(ctx, ['BURNING'], tags, { tx: x + dx, ty: y + dy });
    }
    // Anyone standing in it.
    for (const e of w.entities) {
      if (e.dead || e.hp == null) continue;
      if (Math.abs(e.x - (x * TL + TL / 2)) < TL && Math.abs(e.y - (y * TL + TL / 2)) < TL) {
        ctx.damageEntity(e, 1, 'gas');
      }
    }
  }
}

// ---- fire on tiles ----
export function igniteTileAt(ctx, tx, ty) {
  const w = ctx.world;
  const t = tile(w, tx, ty);
  if (t !== T.TIMBER && t !== T.COAL) return;
  const i = idx(w, tx, ty);
  if (w.burn[i]) return;
  w.burn[i] = t === T.COAL ? 255 : 140; // coal burns long and keeps spreading
}

// Called at ~10Hz: spread fire, consume fuel, hurt the unwary.
export function updateFire(ctx) {
  const w = ctx.world;
  const TL = FEEL.TILE;
  for (let y = 1; y < w.H - 1; y++) {
    for (let x = 1; x < w.W - 1; x++) {
      const i = y * w.W + x;
      let b = w.burn[i];
      if (!b) continue;
      const t = w.tiles[i];
      // Water beats fire (matrix rule handled in liquids too; belt & braces).
      if (w.water[i] > 0) { w.burn[i] = 0; continue; }
      ctx.fx && Math.random() < 0.25 && ctx.fx.burst(x * TL + TL / 2, y * TL + 6, 'fire', 1);
      // Spread to FLAMMABLE neighbors.
      if (b > 30 && Math.random() < (t === T.COAL ? 0.22 : 0.12)) {
        const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(Math.random() * 4)];
        resolve(ctx, ['BURNING'], tileTags(tile(w, x + dx, y + dy)), { tx: x + dx, ty: y + dy });
        // Fire also finds gas.
        if (w.gas[idx(w, x + dx, y + dy)]) resolve(ctx, ['BURNING'], ['GAS'], { tx: x + dx, ty: y + dy });
      }
      // Burn entities standing on/in it.
      for (const e of w.entities) {
        if (e.dead || e.hp == null || e.burnT > 0) continue;
        if (Math.abs(e.x - (x * TL + TL / 2)) < TL * 0.8 && Math.abs(e.y - (y * TL + TL / 2)) < TL * 0.9) {
          resolve(ctx, ['BURNING'], [TAG.CREATURE], { entity: e });
          e.burnT = 0.8;
        }
      }
      b -= (t === T.COAL ? 1 : 3);
      if (b <= 0) {
        w.burn[i] = 0;
        if (t === T.TIMBER) { setTile(w, x, y, T.AIR); scheduleCollapse(ctx, x, y); }
        else if (t === T.COAL) { setTile(w, x, y, T.AIR); ctx.onTileDestroyed && ctx.onTileDestroyed(x, y, t); }
      } else w.burn[i] = b;
    }
  }
}

// ---- collapses ----
// Removing a support timber (by pick, bomb, or fire) destabilizes hanging
// rock above: after a rumbling telegraph, loose tiles fall as HEAVY entities.
export function scheduleCollapse(ctx, tx, ty) {
  const w = ctx.world;
  const cells = [];
  for (let y = ty - 1; y >= Math.max(1, ty - 4); y--) {
    for (let x = Math.max(1, tx - 1); x <= Math.min(w.W - 2, tx + 1); x++) {
      const t = tile(w, x, y);
      if (t === T.SOFT || t === T.ORE) {
        // Only hanging rock (air somewhere below the region) falls.
        cells.push([x, y, t, w.oreKind[idx(w, x, y)]]);
      }
    }
  }
  if (!cells.length) return;
  ctx.audio && ctx.audio.sfx('rumble');
  ctx.shake && ctx.shake(0.3);
  (ctx.pendingCollapses || (ctx.pendingCollapses = [])).push({ cells, t: 0.9 });
  for (const [x, y] of cells) ctx.fx && ctx.fx.burst(x * FEEL.TILE + 12, y * FEEL.TILE + 20, 'dust', 2);
}

export function updateCollapses(ctx, dt) {
  if (!ctx.pendingCollapses) return;
  for (let i = ctx.pendingCollapses.length - 1; i >= 0; i--) {
    const c = ctx.pendingCollapses[i];
    c.t -= dt;
    if (c.t > 0) continue;
    ctx.pendingCollapses.splice(i, 1);
    for (const [x, y, t, kind] of c.cells) {
      if (tile(ctx.world, x, y) !== t) continue; // already gone
      setTile(ctx.world, x, y, T.AIR);
      ctx.spawnFallingRock(x * FEEL.TILE + FEEL.TILE / 2, y * FEEL.TILE + FEEL.TILE / 2, t === T.ORE ? kind : 0);
    }
    ctx.audio && ctx.audio.sfx('collapse');
    ctx.shake && ctx.shake(0.5);
  }
}
