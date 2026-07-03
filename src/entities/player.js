// entities/player.js — the miner. Coyote time, jump buffering, variable jump,
// ledge grab, crawl, ladders/ropes, carrying, ore weight, pony riding.
// Every constant comes from feel.js — tune there.

import { FEEL } from '../feel.js';
import { T, tile, setTile, isSolid, isClimb, stepEntity, waterAt, idx } from '../physics.js';
import { scheduleCollapse } from '../interactions.js';
import { COMMODITIES } from '../market.js';

export function makePlayer(slot, x, y, opts) {
  opts = opts || {};
  const junior = !!opts.junior;
  const gear = opts.gear || {};
  return {
    kind: 'player', isPlayer: true, slot,
    x, y, vx: 0, vy: 0, w: 8, h: 11,
    dir: 1, hp: 4 + (junior ? 2 : 0), maxHp: 4 + (junior ? 2 : 0),
    junior, gear,
    blastVest: !!gear.vest,
    onGround: false, coyote: 0, jbuf: 0, jumpHeld: false,
    climbing: false, hanging: null, crouch: false,
    fallStart: y, prevVy: 0,
    bombs: 0, ropes: 0, ore: [],
    carrying: null, riding: null,
    pickT: 0, invuln: 0, burnT: 0, breath: 5,
    dead: false, downed: false, cause: null,
    anim: 0, tags: new Set(['CREATURE', 'CRUSHABLE']),
    walkDust: 0,
  };
}

export function weightMult(p) {
  const pen = Math.min(FEEL.maxWeightPenalty, p.ore.length * FEEL.weightSpeedPenalty);
  return 1 - pen;
}
export function jumpMult(p) {
  const pen = Math.min(FEEL.maxWeightPenalty, p.ore.length * FEEL.weightJumpPenalty);
  return 1 - pen;
}

export function updatePlayer(p, dt, game, inp) {
  const w = game.world;
  const TL = FEEL.TILE;
  if (p.dead || p.downed) return;
  p.anim += dt;
  p.invuln = Math.max(0, p.invuln - dt);
  p.burnT = Math.max(0, p.burnT - dt);
  p.pickT = Math.max(0, p.pickT - dt);

  // ---- riding a pony: pony drives, we perch ----
  if (p.riding) {
    const pony = p.riding;
    if (pony.dead) { p.riding = null; }
    else {
      pony.rider = p;
      pony.ctrl = inp;
      p.x = pony.x; p.y = pony.y - 14;
      p.vx = pony.vx; p.vy = pony.vy;
      if (inp.interactP) { p.riding.rider = null; p.riding = null; p.vy = -140; }
      handleTools(p, dt, game, inp);
      collectAndHazards(p, dt, game);
      return;
    }
  }

  const carrySlow = p.carrying ? FEEL.carrySlow : 1;
  const maxRun = (p.crouch ? FEEL.crawlMax : FEEL.runMax) * weightMult(p) * carrySlow;

  // ---- hanging on a ledge ----
  if (p.hanging) {
    p.vx = 0; p.vy = 0;
    p.fallStart = p.y;
    if (inp.jumpP || inp.my < -0.4) {
      // Climb up.
      p.x = p.hanging.tx * TL + TL / 2;
      p.y = p.hanging.ty * TL - p.h - 1;
      p.hanging = null;
      game.audio.sfx('step');
    } else if (inp.my > 0.4 || inp.interactP) {
      p.hanging = null; // drop (fall re-measured from here)
    }
    handleTools(p, dt, game, inp);
    collectAndHazards(p, dt, game);
    return;
  }

  // ---- ladders & ropes ----
  const tx = Math.floor(p.x / TL), ty = Math.floor(p.y / TL);
  const onClimbable = isClimb(w, tx, ty) || isClimb(w, tx, Math.floor((p.y + p.h - 2) / TL));
  if (!p.climbing && onClimbable && Math.abs(inp.my) > 0.4) {
    p.climbing = true;
    p.x = tx * TL + TL / 2;
  }
  if (p.climbing) {
    if (!onClimbable) p.climbing = false;
    else {
      p.vy = inp.my * 110;
      p.vx = inp.mx * 40;
      p.fallStart = p.y;
      if (inp.jumpP) {
        p.climbing = false;
        p.vy = FEEL.jumpVel * 0.7 * jumpMult(p);
        p.vx = inp.mx * maxRun;
      }
      p.noGravity = true;
      stepEntity(w, p, dt);
      p.noGravity = false;
      handleTools(p, dt, game, inp);
      collectAndHazards(p, dt, game);
      return;
    }
  }

  // ---- normal movement ----
  p.crouch = p.onGround && inp.my > 0.5;
  const accel = p.onGround ? FEEL.runAccel : FEEL.airAccel;
  if (Math.abs(inp.mx) > 0.05) {
    p.vx += inp.mx * accel * dt;
    const cap = maxRun * Math.abs(inp.mx);
    if (Math.abs(p.vx) > cap) p.vx = Math.sign(p.vx) * Math.max(cap, Math.abs(p.vx) - FEEL.groundFriction * dt);
    p.dir = inp.mx > 0 ? 1 : -1;
    if (p.onGround && !p.crouch) {
      p.walkDust += dt;
      if (p.walkDust > 0.22) { p.walkDust = 0; game.fx.burst(p.x - p.dir * 6, p.y + p.h - 2, 'dust', 1); }
    }
  } else {
    const fr = (p.onGround ? FEEL.groundFriction : FEEL.airFriction) * dt;
    p.vx = Math.abs(p.vx) <= fr ? 0 : p.vx - Math.sign(p.vx) * fr;
  }

  // Jump: buffer + coyote + variable height.
  p.coyote = p.onGround ? FEEL.coyoteTime : Math.max(0, p.coyote - dt);
  p.jbuf = inp.jumpP ? FEEL.jumpBuffer : Math.max(0, p.jbuf - dt);
  if (p.jbuf > 0 && p.coyote > 0) {
    p.vy = FEEL.jumpVel * jumpMult(p);
    p.coyote = 0; p.jbuf = 0;
    game.audio.sfx('jump');
    game.fx.burst(p.x, p.y + p.h, 'dust', 2);
  }
  p.gravMult = (p.vy < 0 && !inp.jump) ? FEEL.releaseGravityMult : 1;

  // Fall tracking.
  if (p.onGround || p.vy <= 0) p.fallStart = Math.min(p.fallStart, p.y);
  if (p.vy <= 0) p.fallStart = p.y;

  stepEntity(w, p, dt);

  // Landing: fall damage (water is a mattress).
  if (p.justLanded) {
    const tiles = (p.y - p.fallStart) / TL;
    const safe = FEEL.safeFallTiles + (p.gear.boots ? 2 : 0);
    const inWater = waterAt(w, Math.floor(p.x / TL), Math.floor(p.y / TL)) > 2;
    if (tiles > safe && !inWater) {
      let dmg = Math.floor((tiles - safe) * FEEL.fallDmgPerTile);
      if (p.junior) dmg = Math.ceil(dmg / 2);
      if (dmg > 0) damagePlayer(game, p, dmg, 'fall');
      game.fx.burst(p.x, p.y + p.h, 'dust', 8);
      game.shake(0.25);
    } else if (tiles > 2) {
      game.fx.burst(p.x, p.y + p.h, 'dust', 3);
      game.audio.sfx('step');
    }
    p.fallStart = p.y;
  }

  // Ledge grab: airborne, falling, pressing into a wall with a grabbable lip.
  if (!p.onGround && p.vy > 40 && Math.abs(inp.mx) > 0.3) {
    const d = Math.sign(inp.mx);
    const handX = Math.floor((p.x + d * (p.w + FEEL.grabReach)) / TL);
    const handY = Math.floor((p.y - p.h * 0.4) / TL);
    if (isSolid(w, handX, handY) && !isSolid(w, handX, handY - 1) &&
        p.y - p.h * 0.4 > handY * TL - 2 && p.y - p.h * 0.4 < handY * TL + 10) {
      p.hanging = { tx: handX, ty: handY, side: d };
      p.vx = 0; p.vy = 0;
      p.x = handX * TL + (d > 0 ? -p.w - 1 : TL + p.w + 1);
      p.fallStart = p.y;
      game.audio.sfx('grab');
    }
  }

  handleTools(p, dt, game, inp);
  collectAndHazards(p, dt, game);
}

function handleTools(p, dt, game, inp) {
  const w = game.world;
  const TL = FEEL.TILE;

  // ---- pickaxe / throw ----
  if (inp.attackP && p.pickT <= 0) {
    if (p.carrying) { throwCarried(p, game, inp); }
    else {
      p.pickT = FEEL.pickCooldown;
      game.audio.sfx('pick');
      const aimY = inp.my < -0.5 ? -1 : inp.my > 0.5 ? 1 : 0;
      const txx = Math.floor((p.x + (aimY === 0 ? p.dir * (p.w + FEEL.pickRange * 0.7) : 0)) / TL);
      const tyy = Math.floor((p.y + aimY * (p.h + 10)) / TL);
      const t = tile(w, txx, tyy);
      if (t === T.SOFT || t === T.ORE || t === T.COAL || t === T.TIMBER) {
        const i = idx(w, txx, tyy);
        const need = (t === T.SOFT || t === T.ORE) && p.gear.pick2 ? 1 : 2;
        w.hits[i]++;
        game.fx.burst(txx * TL + TL / 2, tyy * TL + TL / 2, 'spark', 3);
        if (w.hits[i] >= need) {
          if (t === T.ORE) game.spawnOreChunk(txx * TL + TL / 2, tyy * TL + TL / 2, w.oreKind[i]);
          setTile(w, txx, tyy, T.AIR);
          game.audio.sfx('break');
          game.fx.burst(txx * TL + TL / 2, tyy * TL + TL / 2, 'dust', 5);
          if (t === T.TIMBER) scheduleCollapse(game.ictx, txx, tyy);
        }
      }
      // Swing also whacks entities.
      for (const e of w.entities) {
        if (e === p || e.dead || e.hp == null || e.isPlayer) continue;
        const dx = e.x - p.x, dy = e.y - p.y;
        if (Math.abs(dy) < 20 && dx * p.dir > 0 && Math.abs(dx) < FEEL.pickRange + e.w) {
          game.damageEntity(e, 1, 'pick');
          e.vx += p.dir * 160; e.vy -= 80;
        }
      }
    }
  }

  // ---- bomb ----
  if (inp.bombP && p.bombs > 0) {
    p.bombs--;
    game.postBombUse();
    game.spawnBomb(p.x, p.y - 6, p.dir * FEEL.bombThrow * (0.5 + Math.abs(inp.mx) * 0.5) + p.vx, -160 + (inp.my < -0.4 ? -120 : 0));
    game.audio.sfx('fuse');
  }

  // ---- rope ----
  if (inp.ropeP && p.ropes > 0) {
    p.ropes--;
    game.postRopeUse();
    deployRope(game, p);
  }

  // ---- interact: pick up / drop / mount / buy / bank ----
  if (inp.interactP) {
    if (p.carrying) { dropCarried(p, game); }
    else {
      let done = game.tryDepotBuy && game.tryDepotBuy(p);
      if (!done) {
        for (const e of w.entities) {
          if (e.dead || e === p) continue;
          const dx = Math.abs(e.x - p.x), dy = Math.abs(e.y - p.y);
          if (dx < 22 && dy < 24) {
            if (e.kind === 'pony' && !e.rider) { p.riding = e; e.rider = p; game.audio.sfx('whinny'); done = true; break; }
            if (e.carryable) {
              p.carrying = e; e.carriedBy = p;
              if (e.onPickedUp) e.onPickedUp(game, p);
              game.audio.sfx('step');
              done = true; break;
            }
          }
        }
      }
    }
  }
}

function throwCarried(p, game, inp) {
  const e = p.carrying;
  p.carrying = null; e.carriedBy = null;
  e.x = p.x + p.dir * 10; e.y = p.y - 10;
  e.vx = p.dir * 240 + p.vx;
  e.vy = inp.my < -0.4 ? -260 : inp.my > 0.4 ? 60 : -120;
  e.thrownT = 0.4;
  game.audio.sfx('whoosh');
}
function dropCarried(p, game) {
  const e = p.carrying;
  p.carrying = null; e.carriedBy = null;
  e.x = p.x + p.dir * 12; e.y = p.y;
  e.vx = p.vx * 0.5; e.vy = -40;
}

function deployRope(game, p) {
  const w = game.world;
  const TL = FEEL.TILE;
  const tx = Math.floor(p.x / TL);
  // Anchor: first solid ceiling within 4 tiles up, else 4 up in open air.
  let ay = Math.floor(p.y / TL);
  for (let i = 0; i < 4; i++) {
    if (isSolid(w, tx, ay - 1)) break;
    ay--;
  }
  // Unroll downward.
  let len = 0;
  for (let y = ay; y < w.H - 1 && len < FEEL.ropeLength; y++, len++) {
    if (isSolid(w, tx, y)) break;
    w.rope[idx(w, tx, y)] = 1;
  }
  game.audio.sfx('rope');
  game.fx.burst(tx * TL + TL / 2, ay * TL, 'dust', 3);
}

function collectAndHazards(p, dt, game) {
  const w = game.world;
  const TL = FEEL.TILE;
  const tx = Math.floor(p.x / TL), ty = Math.floor(p.y / TL);

  // Spikes: only falling onto them hurts (Spelunky rule).
  if (tile(w, tx, Math.floor((p.y + p.h) / TL)) === T.SPIKES && p.vy > 150) {
    damagePlayer(game, p, 2, 'spikes');
    p.vy = -100;
  }

  // Breath / drowning.
  const headWater = waterAt(w, tx, Math.floor((p.y - p.h * 0.5) / TL)) > 4;
  if (headWater) {
    p.breath -= dt;
    if (p.breath <= 0) { p.breath = 1.2; damagePlayer(game, p, 1, 'drown'); }
  } else p.breath = Math.min(5, p.breath + dt * 2);

  // Exit chute: bank & advance (game handles).
  if (tile(w, tx, ty) === T.EXIT || tile(w, tx, ty + 1) === T.EXIT) {
    game.reachExit(p);
  }

  // Ore magnet gear.
  if (p.gear.magnet) {
    for (const e of w.entities) {
      if (e.kind === 'orechunk' && !e.dead) {
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy);
        if (d < 70 && d > 4) { e.vx += (dx / d) * 500 * dt; e.vy += (dy / d) * 300 * dt; }
      }
    }
  }
}

export function damagePlayer(game, p, dmg, cause) {
  if (p.invuln > 0 || p.dead || p.downed) return;
  if (cause === 'explosion' && p.blastVest) dmg = Math.ceil(dmg / 2);
  p.hp -= dmg;
  p.invuln = FEEL.invulnTime;
  p.cause = cause;
  game.postDamage(dmg);
  game.audio.sfx('hurt');
  game.shake(0.3);
  game.fx.burst(p.x, p.y, 'spark', 5);
  if (p.riding) { const pony = p.riding; pony.rider = null; p.riding = null; p.vy = -200; p.vx = -p.dir * 150; pony.spooked = 2; }
  if (p.hp <= 0) {
    p.hp = 0;
    if (game.players.length > 1 && game.players.some(q => q !== p && !q.dead && !q.downed)) {
      p.downed = true;
      game.onPlayerDowned(p);
    } else {
      p.dead = true;
      game.onPlayerDead(p, cause);
    }
  }
}

// ---- rendering ----
export function drawPlayer(ctx, p, game) {
  if (p.dead) return;
  const TL = FEEL.TILE;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.invuln > 0 && Math.floor(p.invuln * 12) % 2 === 0) ctx.globalAlpha = 0.45;
  const col = p.slot === 0 ? '#e8a33a' : '#5aa9ff';
  const skin = '#e8c8a0';
  const bob = p.onGround && Math.abs(p.vx) > 20 ? Math.sin(p.anim * 14) * 1.5 : 0;

  if (p.downed) {
    // Stretcher case: flat and dramatic.
    ctx.fillStyle = '#b8b8c0';
    ctx.fillRect(-12, 4, 24, 4);
    ctx.fillStyle = col;
    ctx.fillRect(-9, -1, 18, 6);
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(8, 1, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }

  ctx.scale(p.dir, 1);
  const crouchShift = p.crouch ? 4 : 0;
  // Legs
  ctx.fillStyle = '#4a5a6a';
  ctx.fillRect(-5, 2 + crouchShift + bob, 4, 9 - crouchShift);
  ctx.fillRect(1, 2 + crouchShift - bob, 4, 9 - crouchShift);
  // Body (overalls)
  ctx.fillStyle = col;
  ctx.fillRect(-6, -6 + crouchShift, 12, 10 - crouchShift * 0.5);
  // Head
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, -10 + crouchShift * 0.7, 5, 0, Math.PI * 2); ctx.fill();
  // Helmet + lamp
  ctx.fillStyle = '#e8c33a';
  ctx.beginPath(); ctx.arc(0, -11 + crouchShift * 0.7, 5.5, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#fff8d0';
  ctx.fillRect(3, -14 + crouchShift * 0.7, 3, 3);
  // Eye
  ctx.fillStyle = '#222';
  ctx.fillRect(2, -11 + crouchShift * 0.7, 1.6, 2);
  // Pick swing
  if (p.pickT > FEEL.pickCooldown * 0.4) {
    const sw = (FEEL.pickCooldown - p.pickT) / (FEEL.pickCooldown * 0.6);
    ctx.save();
    ctx.rotate(-1.2 + sw * 2.2);
    ctx.fillStyle = '#8a6b45';
    ctx.fillRect(4, -3, 12, 2.5);
    ctx.fillStyle = '#b8bec8';
    ctx.fillRect(14, -6, 3, 9);
    ctx.restore();
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // Carried item hint (drawn by the item itself; add hands)
  if (p.carrying) {
    ctx.strokeStyle = '#e8c8a0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x - 4, p.y - 6); ctx.lineTo(p.x - 3, p.y - 16);
    ctx.moveTo(p.x + 4, p.y - 6); ctx.lineTo(p.x + 3, p.y - 16);
    ctx.stroke();
  }
  // Breath bubbles
  if (p.breath < 4.5) {
    ctx.fillStyle = 'rgba(200,230,255,0.7)';
    for (let i = 0; i < Math.ceil(p.breath); i++) {
      ctx.beginPath(); ctx.arc(p.x - 8 + i * 5, p.y - 22, 2, 0, Math.PI * 2); ctx.fill();
    }
  }
}
