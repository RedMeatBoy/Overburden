// physics.js — tile world + entity integration. One physics for everything:
// players, pots, ore, bodies, boulders all move through stepEntity().

import { FEEL } from './feel.js';

export const T = {
  AIR: 0, SOFT: 1, HARD: 2, ORE: 3, TIMBER: 4, LADDER: 5, SPIKES: 6,
  COAL: 7, RAIL: 8, EXIT: 9, ENTRANCE: 10, PEDESTAL: 11,
};

export const SOLID = new Set([T.SOFT, T.HARD, T.ORE, T.TIMBER, T.COAL]);

export function makeWorld(W, H, zone, level) {
  return {
    W, H, zone, level,
    tiles: new Uint8Array(W * H),
    oreKind: new Uint8Array(W * H),   // commodity index + 1
    gas: new Uint8Array(W * H),       // methane
    water: new Uint8Array(W * H),     // 0..8
    burn: new Uint8Array(W * H),      // fire intensity/ticks on tile
    rope: new Uint8Array(W * H),      // deployed rope (climbable)
    hits: new Uint8Array(W * H),      // pick damage on soft tiles
    entities: [],
    spawn: { x: 0, y: 0 },
    exit: { x: 0, y: 0 },
  };
}

export const idx = (w, x, y) => y * w.W + x;
export function tile(w, x, y) {
  if (x < 0 || y < 0 || x >= w.W || y >= w.H) return T.HARD;
  return w.tiles[idx(w, x, y)];
}
export function setTile(w, x, y, t) {
  if (x < 0 || y < 0 || x >= w.W || y >= w.H) return;
  w.tiles[idx(w, x, y)] = t;
  if (t === T.AIR) w.hits[idx(w, x, y)] = 0;
}
export function isSolid(w, x, y) { return SOLID.has(tile(w, x, y)); }
export function isClimb(w, x, y) {
  const i = y * w.W + x;
  if (x < 0 || y < 0 || x >= w.W || y >= w.H) return false;
  return w.tiles[i] === T.LADDER || w.rope[i] > 0;
}
export function waterAt(w, x, y) {
  if (x < 0 || y < 0 || x >= w.W || y >= w.H) return 0;
  return w.water[idx(w, x, y)];
}

// AABB vs solid tiles. Entity: x,y = center; w,h half-extents in px.
export function stepEntity(w, e, dt) {
  const TL = FEEL.TILE;
  if (!e.noGravity) {
    const inWater = waterAt(w, Math.floor(e.x / TL), Math.floor(e.y / TL)) > 3;
    e.inWater = inWater;
    const g = FEEL.gravity * (e.gravMult || 1) * (inWater ? 0.35 : 1);
    e.vy = Math.min(inWater ? FEEL.fallMax * 0.35 : FEEL.fallMax, e.vy + g * dt);
    if (inWater && e.floats && e.vy > -20) e.vy -= FEEL.gravity * 0.75 * dt;
    if (inWater) e.vx *= (1 - 1.8 * dt);
  }
  e.hitWall = 0; e.hitCeil = false;
  const wasGround = e.onGround;
  e.onGround = false;

  // X axis
  let nx = e.x + e.vx * dt;
  if (e.vx !== 0) {
    const dir = Math.sign(e.vx);
    const edge = nx + dir * e.w;
    const tx = Math.floor(edge / TL);
    const y0 = Math.floor((e.y - e.h + 2) / TL), y1 = Math.floor((e.y + e.h - 2) / TL);
    let blocked = false;
    for (let ty = y0; ty <= y1; ty++) if (isSolid(w, tx, ty)) { blocked = true; break; }
    if (blocked) {
      nx = dir > 0 ? tx * TL - e.w - 0.01 : (tx + 1) * TL + e.w + 0.01;
      e.hitWall = dir;
      if (e.bounces) e.vx = -e.vx * 0.5; else e.vx = 0;
    }
  }
  e.x = nx;

  // Y axis
  let ny = e.y + e.vy * dt;
  if (e.vy !== 0) {
    const dir = Math.sign(e.vy);
    const edge = ny + dir * e.h;
    const ty = Math.floor(edge / TL);
    const x0 = Math.floor((e.x - e.w + 2) / TL), x1 = Math.floor((e.x + e.w - 2) / TL);
    let blocked = false;
    for (let tx = x0; tx <= x1; tx++) if (isSolid(w, tx, ty)) { blocked = true; break; }
    if (blocked) {
      if (dir > 0) {
        ny = ty * TL - e.h - 0.01;
        e.onGround = true;
        e.landVy = e.vy;
        if (e.bounces && e.vy > 60) e.vy = -e.vy * 0.45;
        else e.vy = 0;
      } else {
        ny = (ty + 1) * TL + e.h + 0.01;
        e.vy = 0;
        e.hitCeil = true;
      }
    }
  }
  e.y = ny;
  e.justLanded = e.onGround && !wasGround;

  // Ground friction for free objects.
  if (e.onGround && !e.isPlayer && !e.noFriction) {
    e.vx *= (1 - Math.min(1, 6 * dt));
    if (Math.abs(e.vx) < 4) e.vx = 0;
  }
}

export function entityTileRange(e, TL) {
  return {
    x0: Math.floor((e.x - e.w) / TL), x1: Math.floor((e.x + e.w) / TL),
    y0: Math.floor((e.y - e.h) / TL), y1: Math.floor((e.y + e.h) / TL),
  };
}

export function overlap(a, b) {
  return Math.abs(a.x - b.x) < a.w + b.w && Math.abs(a.y - b.y) < a.h + b.h;
}
