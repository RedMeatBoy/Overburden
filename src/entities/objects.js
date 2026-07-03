// entities/objects.js — pots, ore, boulders, bombs, NPCs, the Receiver,
// the Contractor's stock, the Assay Sample, and the Continuous Miner.

import { FEEL } from '../feel.js';
import { T, tile, setTile, isSolid, stepEntity, idx, overlap } from '../physics.js';
import { TAG, explode, resolve } from '../interactions.js';
import { damagePlayer } from './player.js';
import { COMMODITIES } from '../market.js';

const TL = FEEL.TILE;

export function makePot(x, y) {
  return { kind: 'pot', x, y, vx: 0, vy: 0, w: 7, h: 8, dead: false,
    carryable: true, tags: new Set([TAG.FRAGILE]), bounces: false, thrownT: 0 };
}
export function makeOreChunk(x, y, kindIdx) {
  return { kind: 'orechunk', x, y, vx: (Math.random() - 0.5) * 120, vy: -120, w: 6, h: 6,
    dead: false, oreKind: kindIdx || 1, settleT: 0.35, floats: false };
}
export function makeBoulder(x, y) {
  return { kind: 'boulder', x, y, vx: 0, vy: 0, w: 11, h: 11, dead: false,
    tags: new Set([TAG.HEAVY]), heavy: true, noFriction: true, hp: 999 };
}
export function makeFallingRock(x, y, oreKind) {
  return { kind: 'fallrock', x, y, vx: 0, vy: 30, w: 10, h: 10, dead: false, oreKind };
}
export function makeBomb(x, y, vx, vy) {
  return { kind: 'bomb', x, y, vx, vy, w: 6, h: 6, dead: false, fuse: FEEL.bombFuse,
    carryable: true, tags: new Set([TAG.EXPLOSIVE]), bounces: true };
}
export function makeEmber(x, y, vx, vy) {
  return { kind: 'ember', x, y, vx, vy, w: 4, h: 4, dead: false, life: 3,
    tags: new Set([TAG.BURNING]) };
}
export function makePellet(x, y, vx) {
  return { kind: 'pellet', x, y, vx, vy: 0, w: 3, h: 3, dead: false, life: 1.6, noGravity: true };
}
export function makeMiner(x, y) {
  return { kind: 'miner', x, y, vx: 0, vy: 0, w: 8, h: 10, dead: false,
    carryable: true, rescued: false, anim: Math.random() * 9 };
}
export function makeAssay(x, y, zone) {
  return { kind: 'assay', x, y, vx: 0, vy: 0, w: 8, h: 9, dead: false,
    carryable: true, taken: false, zone, glint: 0,
    onPickedUp(game) {
      if (this.taken) return;
      this.taken = true;
      game.triggerCatastrophe(this.zone); // the mountain objects
    } };
}
export function makeDepotItem(x, y, item, price) {
  return { kind: 'depotitem', x, y, vx: 0, vy: 0, w: 7, h: 8, dead: false,
    carryable: true, item, price, paid: false, homeX: x, homeY: y, noGravity: true };
}
export function makeContractor(x, y) {
  return { kind: 'contractor', x, y, vx: 0, vy: 0, w: 9, h: 12, dead: false,
    hp: 6, hostile: false, shootT: 0, anim: 0, barkT: 3 };
}
export function makeReceiver(x, y) {
  return { kind: 'receiver', x, y, vx: 0, vy: 0, w: 9, h: 14, dead: false,
    noGravity: true, speed: 26, age: 0, withdrawing: false, unkillable: true };
}
export function makeBoss(x, y) {
  return { kind: 'boss', x, y, vx: 0, vy: 0, w: 30, h: 22, dead: false,
    hp: 14, maxHp: 14, state: 'chew', stateT: 5, dir: -1, touch: 2, heavy: true, boss: true };
}

export function updateObject(e, dt, game) {
  const w = game.world;
  switch (e.kind) {
    case 'pot': {
      if (e.carriedBy) { e.x = e.carriedBy.x; e.y = e.carriedBy.y - 20; return; }
      if (e.thrownT > 0) e.thrownT -= dt;
      const wasV = Math.abs(e.vx) + Math.abs(e.vy);
      stepEntity(w, e, dt);
      // FRAGILE: breaks on hard impact.
      if ((e.justLanded && e.landVy > 240) || (e.hitWall && wasV > 200)) {
        e.dead = true;
        game.audio.sfx('break');
        game.fx.burst(e.x, e.y, 'shard', 6);
        const r = game.rng();
        if (r < 0.55) game.spawnOreChunk(e.x, e.y - 4, 1 + Math.floor(game.rng() * 2));
        else if (r < 0.7) { const b = makeBomb(e.x, e.y - 4, 0, -60); b.fuse = 999; b.pickup = 'bomb'; w.entities.push(b); }
        else if (r < 0.85) w.entities.push({ kind: 'ropepick', x: e.x, y: e.y - 4, vx: 0, vy: -60, w: 6, h: 6, dead: false, pickup: 'rope' });
      }
      // Thrown pots whack enemies.
      if (e.thrownT > 0) {
        for (const en of w.entities) {
          if (en.enemy && !en.dead && overlap(e, en)) {
            game.damageEntity(en, 1, 'pot');
            e.vx *= -0.3;
            e.thrownT = 0;
          }
        }
      }
      break;
    }
    case 'ropepick': {
      stepEntity(w, e, dt);
      for (const p of game.players) {
        if (!p.dead && !p.downed && overlap(e, p)) {
          p.ropes++; e.dead = true; game.audio.sfx('coin');
          game.fx.text(e.x, e.y - 12, '+1 rope', '#c9a05a', 12);
        }
      }
      break;
    }
    case 'orechunk': {
      e.settleT -= dt;
      stepEntity(w, e, dt);
      if (e.settleT <= 0) {
        for (const p of game.players) {
          if (!p.dead && !p.downed && Math.abs(p.x - e.x) < 14 && Math.abs(p.y - e.y) < 16) {
            p.ore.push(e.oreKind);
            e.dead = true;
            game.audio.sfx('clink');
            const c = COMMODITIES[e.oreKind - 1];
            game.fx.text(e.x, e.y - 12, c.name, c.color, 11);
            break;
          }
        }
      }
      break;
    }
    case 'boulder': {
      const prevVy = e.vy;
      stepEntity(w, e, dt);
      // Rolls on slopes-ish: keep momentum, low friction.
      e.vx *= (1 - 0.4 * dt);
      const moving = Math.abs(e.vx) > 70 || prevVy > 190;
      if (moving) {
        for (const other of w.entities) {
          if (other === e || other.dead) continue;
          if (other.tags && other.tags.has(TAG.CRUSHABLE) && overlap(e, other)) {
            resolve(game.ictx, ['HEAVY_FALLING'], [TAG.CRUSHABLE], { entity: other });
            e.vx *= 0.6;
          }
        }
        if (e.justLanded && e.landVy > 200) { game.shake(0.25); game.audio.sfx('thud'); }
      }
      break;
    }
    case 'fallrock': {
      stepEntity(w, e, dt);
      for (const other of w.entities) {
        if (other === e || other.dead) continue;
        if (other.tags && other.tags.has(TAG.CRUSHABLE) && e.vy > 60 && overlap(e, other)) {
          resolve(game.ictx, ['HEAVY_FALLING'], [TAG.CRUSHABLE], { entity: other });
        }
      }
      if (e.onGround) {
        e.dead = true;
        game.fx.burst(e.x, e.y, 'dust', 5);
        if (e.oreKind) game.spawnOreChunk(e.x, e.y - 4, e.oreKind);
      }
      break;
    }
    case 'bomb': {
      if (e.carriedBy) { e.x = e.carriedBy.x; e.y = e.carriedBy.y - 20; }
      else stepEntity(w, e, dt);
      if (e.pickup) { // unlit pickup bomb from pots
        for (const p of game.players) {
          if (!p.dead && !p.downed && overlap(e, p)) {
            p.bombs++; e.dead = true; game.audio.sfx('coin');
            game.fx.text(e.x, e.y - 12, '+1 charge', '#e05c5c', 12);
          }
        }
        break;
      }
      e.fuse -= dt;
      if (Math.random() < 0.3) game.fx.burst(e.x, e.y - 6, 'spark', 1);
      if (e.fuse <= 0 && !e.exploding) {
        e.exploding = true;
        e.dead = true;
        if (e.carriedBy) { e.carriedBy.carrying = null; e.carriedBy = null; }
        explode(game.ictx, e.x, e.y, FEEL.bombRadius, e);
      }
      break;
    }
    case 'ember': {
      e.life -= dt;
      stepEntity(w, e, dt);
      const tx = Math.floor(e.x / TL), ty = Math.floor(e.y / TL);
      if (w.gas[idx(w, tx, ty)]) { resolve(game.ictx, ['BURNING'], ['GAS'], { tx, ty }); e.dead = true; }
      if (game.world.water[idx(w, tx, ty)] > 2) { game.fx.burst(e.x, e.y, 'steam', 3); e.dead = true; }
      for (const p of game.players) {
        if (!p.dead && !p.downed && overlap(e, p)) {
          resolve(game.ictx, ['BURNING'], [TAG.CREATURE], { entity: p });
          e.dead = true;
        }
      }
      if (e.onGround || e.life <= 0) e.dead = true;
      if (Math.random() < 0.4) game.fx.burst(e.x, e.y, 'fire', 1);
      break;
    }
    case 'pellet': {
      e.life -= dt;
      e.x += e.vx * dt;
      if (e.life <= 0 || isSolid(w, Math.floor(e.x / TL), Math.floor(e.y / TL))) { e.dead = true; break; }
      for (const p of game.players) {
        if (!p.dead && !p.downed && overlap(e, p)) { damagePlayer(game, p, 1, 'enemy'); e.dead = true; }
      }
      break;
    }
    case 'miner': {
      e.anim += dt;
      if (e.carriedBy) { e.x = e.carriedBy.x; e.y = e.carriedBy.y - 22; return; }
      stepEntity(w, e, dt);
      break;
    }
    case 'assay': {
      e.glint += dt;
      if (e.carriedBy) {
        e.x = e.carriedBy.x; e.y = e.carriedBy.y - 22;
        return;
      }
      stepEntity(w, e, dt);
      break;
    }
    case 'depotitem': {
      if (e.carriedBy) {
        e.x = e.carriedBy.x; e.y = e.carriedBy.y - 20;
        // Walking off with unpaid stock = fraud. The Contractor notices.
        if (!e.paid && Math.hypot(e.x - e.homeX, e.y - e.homeY) > TL * 3.2) {
          game.flagFraud('shoplifting');
          e.stolen = true;
          e.paid = true; // no double-flag
        }
        return;
      }
      break;
    }
    case 'contractor': {
      e.anim += dt;
      e.barkT -= dt;
      stepEntity(w, e, dt);
      const target = game.players.find(p => !p.dead && !p.downed);
      if (e.barkT <= 0 && target && Math.hypot(target.x - e.x, target.y - e.y) < 90) {
        e.barkT = 6 + Math.random() * 4;
        game.contractorBark(e);
      }
      if ((e.hostile || game.fraud) && target) {
        const d = Math.hypot(target.x - e.x, target.y - e.y);
        e.dir = Math.sign(target.x - e.x) || 1;
        e.shootT -= dt;
        if (d < 220 && e.shootT <= 0) {
          e.shootT = 1.1;
          game.world.entities.push(makePellet(e.x + e.dir * 10, e.y - 4, e.dir * 300));
          game.audio.sfx('pop');
        }
      }
      break;
    }
    case 'receiver': {
      e.age += dt;
      const target = game.players.find(p => !p.dead && !p.downed);
      if (e.withdrawing) {
        e.y -= 40 * dt;
        e.op = (e.op || 1) - dt * 0.7;
        if (e.op <= 0) e.dead = true;
        break;
      }
      if (target) {
        const sp = e.speed + e.age * 2.2; // it accelerates. it always accelerates.
        const a = Math.atan2(target.y - e.y, target.x - e.x);
        e.x += Math.cos(a) * sp * dt;   // drifts through terrain — it's not physical, it's legal
        e.y += Math.sin(a) * sp * dt;
        if (Math.abs(target.x - e.x) < 10 && Math.abs(target.y - e.y) < 14) {
          damagePlayer(game, target, 99, 'receiver');
        }
      }
      if (Math.random() < 0.1) game.fx.burst(e.x, e.y + 8, 'paper', 1);
      break;
    }
    case 'boss': {
      updateBoss(e, dt, game);
      break;
    }
  }
}

function updateBoss(e, dt, game) {
  const w = game.world;
  e.stateT -= dt;
  const target = game.players.find(p => !p.dead && !p.downed);
  if (e.state === 'chew') {
    if (target) e.dir = Math.sign(target.x - e.x) || e.dir;
    e.vx = e.dir * 34;
    // Chew a 3-tall column at the face — the arena reshapes as it hunts you.
    const ftx = Math.floor((e.x + e.dir * (e.w + 4)) / TL);
    const cty = Math.floor(e.y / TL);
    for (let dy = -1; dy <= 1; dy++) {
      const t = tile(w, ftx, cty + dy);
      if (t === T.SOFT || t === T.ORE || t === T.COAL || t === T.TIMBER) {
        if (t === T.ORE && Math.random() < 0.5) game.spawnOreChunk(ftx * TL + 12, (cty + dy) * TL + 12, w.oreKind[idx(w, ftx, cty + dy)]);
        setTile(w, ftx, cty + dy, T.AIR);
        game.fx.burst(ftx * TL + 12, (cty + dy) * TL + 12, 'dust', 2);
      }
    }
    if (Math.random() < 0.2) game.shake(0.06);
    if (e.stateT <= 0) { e.state = 'overheat'; e.stateT = 3.2; game.audio.sfx('rev'); }
  } else { // overheat: vents open, vulnerable, dramatic
    e.vx = 0;
    if (Math.random() < 0.3) game.fx.burst(e.x + (Math.random() - 0.5) * 30, e.y - 14, 'steam', 2);
    if (e.stateT <= 0) { e.state = 'chew'; e.stateT = 5 + Math.random() * 2; }
  }
  stepEntity(w, e, dt);
  // Contact damage.
  for (const p of game.players) {
    if (p.dead || p.downed || p.invuln > 0) continue;
    if (overlap(e, p)) {
      damagePlayer(game, p, 2, 'boss');
      p.vx = Math.sign(p.x - e.x) * 300; p.vy = -200;
    }
  }
}

// ---- drawing ----
export function drawObject(ctx, e, game) {
  switch (e.kind) {
    case 'pot':
      ctx.fillStyle = '#b58a5a';
      ctx.beginPath(); ctx.ellipse(e.x, e.y, 7, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8a6540';
      ctx.fillRect(e.x - 4, e.y - 9, 8, 3);
      break;
    case 'orechunk': {
      const c = COMMODITIES[e.oreKind - 1] || COMMODITIES[0];
      ctx.fillStyle = '#6a5a48';
      ctx.beginPath();
      ctx.moveTo(e.x - 6, e.y + 5); ctx.lineTo(e.x - 3, e.y - 5); ctx.lineTo(e.x + 5, e.y - 3); ctx.lineTo(e.x + 6, e.y + 5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = c.color;
      ctx.fillRect(e.x - 2, e.y - 2, 4, 4);
      ctx.fillRect(e.x + 1, e.y - 4, 2, 2);
      break;
    }
    case 'boulder':
      ctx.fillStyle = '#7a7268';
      ctx.beginPath(); ctx.arc(e.x, e.y, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#948a7e';
      ctx.beginPath(); ctx.arc(e.x - 3, e.y - 3, 4, 0, Math.PI * 2); ctx.fill();
      break;
    case 'fallrock':
      ctx.fillStyle = '#6a6258';
      ctx.fillRect(e.x - 9, e.y - 8, 18, 16);
      ctx.fillStyle = '#57504a';
      ctx.fillRect(e.x - 9, e.y, 18, 8);
      break;
    case 'bomb': {
      ctx.fillStyle = '#3a3a44';
      ctx.beginPath(); ctx.arc(e.x, e.y, 6, 0, Math.PI * 2); ctx.fill();
      if (!e.pickup) {
        const fl = e.fuse < 1 ? Math.floor(e.fuse * 10) % 2 === 0 : false;
        ctx.strokeStyle = '#c9a05a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(e.x, e.y - 6); ctx.quadraticCurveTo(e.x + 3, e.y - 10, e.x + 5, e.y - 9); ctx.stroke();
        ctx.fillStyle = fl ? '#fff' : '#ffb350';
        ctx.fillRect(e.x + 4, e.y - 11, 3, 3);
      } else {
        ctx.fillStyle = '#e05c5c'; ctx.fillRect(e.x - 2, e.y - 2, 4, 4);
      }
      break;
    }
    case 'ropepick':
      ctx.fillStyle = '#c9a05a';
      ctx.beginPath(); ctx.arc(e.x, e.y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a6b45'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(e.x, e.y, 3, 0, Math.PI * 2); ctx.stroke();
      break;
    case 'ember':
      ctx.fillStyle = '#ffb350';
      ctx.beginPath(); ctx.arc(e.x, e.y, 3.5, 0, Math.PI * 2); ctx.fill();
      break;
    case 'pellet':
      ctx.fillStyle = '#d8d8e0';
      ctx.fillRect(e.x - 2, e.y - 1.5, 4, 3);
      break;
    case 'miner': {
      ctx.fillStyle = '#c96a2e';
      ctx.fillRect(e.x - 5, e.y - 5, 10, 10);
      ctx.fillStyle = '#e8c8a0';
      ctx.beginPath(); ctx.arc(e.x, e.y - 8, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8c33a';
      ctx.beginPath(); ctx.arc(e.x, e.y - 9, 4.5, Math.PI, 0); ctx.fill();
      if (!e.carriedBy && !e.rescued) {
        const b = Math.sin(e.anim * 3) > 0;
        if (b) { ctx.fillStyle = '#fff'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.fillText('help!', e.x, e.y - 16); }
      }
      break;
    }
    case 'assay': {
      const g = Math.sin(e.glint * 4);
      ctx.fillStyle = '#e8c33a';
      ctx.beginPath();
      ctx.moveTo(e.x - 7, e.y + 6); ctx.lineTo(e.x - 4, e.y - 6); ctx.lineTo(e.x + 4, e.y - 7); ctx.lineTo(e.x + 7, e.y + 6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff2b0';
      ctx.fillRect(e.x - 2 + g * 2, e.y - 3, 3, 3);
      if (!e.taken) {
        ctx.fillStyle = 'rgba(255,240,150,0.25)';
        ctx.beginPath(); ctx.arc(e.x, e.y, 14 + g * 2, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'depotitem': {
      const icon = e.item;
      if (icon === 'bomb') { ctx.fillStyle = '#3a3a44'; ctx.beginPath(); ctx.arc(e.x, e.y, 6, 0, Math.PI * 2); ctx.fill(); }
      else if (icon === 'rope') { ctx.fillStyle = '#c9a05a'; ctx.beginPath(); ctx.arc(e.x, e.y, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#8a6b45'; ctx.beginPath(); ctx.arc(e.x, e.y, 3, 0, Math.PI * 2); ctx.stroke(); }
      else { ctx.fillStyle = '#f0f0f0'; ctx.fillRect(e.x - 6, e.y - 5, 12, 10); ctx.fillStyle = '#e05c5c'; ctx.fillRect(e.x - 1.5, e.y - 3, 3, 6); ctx.fillRect(e.x - 3, e.y - 1.5, 6, 3); }
      if (!e.paid && !e.carriedBy) {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('$' + e.price, e.x, e.y - 12);
      }
      break;
    }
    case 'contractor':
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.scale(e.dir || 1, 1);
      ctx.fillStyle = '#5a6a7a';
      ctx.fillRect(-6, -6, 12, 14);
      ctx.fillStyle = '#e8c8a0';
      ctx.beginPath(); ctx.arc(0, -10, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a3a2a'; // magnificent mustache
      ctx.fillRect(-4, -8, 8, 2.5);
      ctx.fillStyle = '#c9a05a'; // hard hat
      ctx.beginPath(); ctx.arc(0, -12, 5.5, Math.PI, 0); ctx.fill();
      if (e.hostile || game.fraud) {
        ctx.fillStyle = '#3a3a44';
        ctx.fillRect(2, -4, 10, 3); // the grievance implement
      }
      ctx.restore();
      break;
    case 'receiver': {
      ctx.save();
      ctx.globalAlpha = (e.op != null ? e.op : 0.85) * (0.75 + Math.sin(e.age * 3) * 0.1);
      // A suit. A briefcase. No face to speak of.
      ctx.fillStyle = '#2a2a3a';
      ctx.fillRect(e.x - 7, e.y - 10, 14, 22);
      ctx.fillStyle = '#f0f0f0';
      ctx.fillRect(e.x - 2, e.y - 8, 4, 10); // shirt
      ctx.fillStyle = '#8a2a35';
      ctx.fillRect(e.x - 1, e.y - 8, 2, 8);  // tie
      ctx.fillStyle = 'rgba(220,225,235,0.9)';
      ctx.beginPath(); ctx.arc(e.x, e.y - 15, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a3a44';
      ctx.fillRect(e.x + 7, e.y + 2, 8, 7);  // the briefcase of consequences
      ctx.restore();
      break;
    }
    case 'boss': {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.scale(e.dir, 1);
      ctx.fillStyle = '#8a8a3a';
      ctx.fillRect(-28, -18, 56, 34);
      ctx.fillStyle = '#6a6a2a';
      ctx.fillRect(-28, 8, 56, 8);
      // Treads
      ctx.fillStyle = '#3a3a30';
      for (let i = -3; i <= 3; i++) ctx.beginPath(), ctx.arc(i * 8, 18, 5, 0, Math.PI * 2), ctx.fill();
      // The chewing drum
      const spin = performance.now() / 60;
      ctx.save();
      ctx.translate(32, 0);
      ctx.rotate(e.state === 'chew' ? spin : 0);
      ctx.fillStyle = '#b8b8c8';
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(8, -3, 8, 6);
      }
      ctx.fillStyle = '#5a5a66';
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // Vents (weak point when overheating)
      ctx.fillStyle = e.state === 'overheat' ? '#ff6a3a' : '#4a4a3a';
      ctx.fillRect(-20, -14, 8, 6); ctx.fillRect(-6, -14, 8, 6);
      // Cab light
      ctx.fillStyle = e.state === 'overheat' ? '#e05c5c' : '#ffd966';
      ctx.fillRect(-26, -16, 5, 5);
      ctx.restore();
      // HP pips
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(e.x - 30, e.y - 32, 60, 6);
      ctx.fillStyle = '#e05c5c';
      ctx.fillRect(e.x - 30, e.y - 32, 60 * (e.hp / e.maxHp), 6);
      break;
    }
  }
}
