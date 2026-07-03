// entities/enemies.js — the cast. Everything obeys stepEntity physics and the
// interaction matrix; nothing here special-cases what bombs/fire/water do.

import { FEEL } from '../feel.js';
import { T, tile, setTile, isSolid, stepEntity, waterAt, idx } from '../physics.js';
import { TAG, resolve, tileTags } from '../interactions.js';
import { damagePlayer } from './player.js';

const TL = FEEL.TILE;

function base(kind, x, y, hp, w, h) {
  return {
    kind, x, y, vx: 0, vy: 0, w, h, hp, dir: Math.random() < 0.5 ? -1 : 1,
    dead: false, anim: Math.random() * 10, hitT: 0, burnT: 0,
    tags: new Set([TAG.CREATURE, TAG.CRUSHABLE]),
    touchDmg: 1,
  };
}

export function spawnEnemy(kind, x, y) {
  const e = {
    rat: () => ({ ...base('rat', x, y, 1, 8, 6), speed: 55 }),
    gull: () => ({ ...base('gull', x, y, 1, 9, 7), noGravity: true, state: 'perch', stole: 0 }),
    cart: () => ({ ...base('cart', x, y, 6, 14, 9), speed: 0, touchDmg: 2, heavy: true }),
    tommy: () => ({ ...base('tommy', x, y, 2, 8, 9), hopT: 0, loot: null }),
    eel: () => ({ ...base('eel', x, y, 2, 12, 5), noGravity: true, phase: Math.random() * 6 }),
    wisp: () => {
      const s = base('wisp', x, y, 1, 6, 6);
      s.noGravity = true;
      s.tags.add(TAG.BURNING);
      s.burnImmune = true;
      return s;
    },
    drillbot: () => ({ ...base('drillbot', x, y, 3, 10, 9), state: 'idle', touchDmg: 1 }),
    ashghoul: () => ({ ...base('ashghoul', x, y, 2, 9, 11), lobT: 2, speed: 28, burnImmune: true }),
    pony: () => {
      const s = base('pony', x, y, 4, 14, 12);
      s.touchDmg = 0; s.rider = null; s.spooked = 0; s.wanderT = 0;
      return s;
    },
  }[kind]();
  e.enemy = true;
  return e;
}

export function updateEnemy(e, dt, game) {
  const w = game.world;
  e.anim += dt;
  e.hitT = Math.max(0, e.hitT - dt);
  e.burnT = Math.max(0, e.burnT - dt);
  const target = nearestPlayer(game, e);

  switch (e.kind) {
    case 'rat': {
      e.vx = e.dir * e.speed;
      if (e.hitWall) e.dir *= -1;
      // Turn at edges.
      const ftx = Math.floor((e.x + e.dir * (e.w + 4)) / TL);
      const fty = Math.floor((e.y + e.h + 4) / TL);
      if (e.onGround && !isSolid(w, ftx, fty)) e.dir *= -1;
      stepEntity(w, e, dt);
      break;
    }
    case 'gull': {
      if (e.state === 'perch') {
        if (target && Math.hypot(target.x - e.x, target.y - e.y) < 130 && target.ore.length > 0) {
          e.state = 'swoop';
          game.audio.sfx('squawk');
        }
      } else if (e.state === 'swoop' && target) {
        const a = Math.atan2(target.y - 6 - e.y, target.x - e.x);
        e.vx = Math.cos(a) * 140; e.vy = Math.sin(a) * 140;
        if (Math.abs(target.x - e.x) < 12 && Math.abs(target.y - e.y) < 14) {
          if (target.ore.length && !target.invuln) {
            const kind = target.ore.pop();
            e.stole = kind;
            game.fx.text(e.x, e.y - 14, 'YOINK', '#fff', 14);
            game.audio.sfx('squawk');
          }
          e.state = 'flee';
        }
      } else { // flee
        e.vy = -90; e.vx = e.dir * 70;
        if (e.y < 30) { e.dead = true; } // off it goes, with your copper
      }
      e.x += e.vx * dt; e.y += e.vy * dt;
      break;
    }
    case 'cart': {
      // Runs on rails; rolls free otherwise. Crushes what it hits.
      const onRail = tile(w, Math.floor(e.x / TL), Math.floor((e.y + e.h + 2) / TL)) === T.RAIL ||
                     isSolid(w, Math.floor(e.x / TL), Math.floor((e.y + e.h + 2) / TL));
      e.speed = Math.min(190, e.speed + 120 * dt);
      e.vx = e.dir * e.speed;
      if (e.hitWall) { e.dir *= -1; e.speed = 40; game.audio.sfx('clank'); }
      stepEntity(w, e, dt);
      if (Math.abs(e.vx) > 90) {
        for (const p of game.players) {
          if (!p.dead && !p.downed && Math.abs(p.x - e.x) < e.w + p.w && Math.abs(p.y - e.y) < e.h + p.h) {
            resolve(game.ictx, ['HEAVY_FALLING'], [TAG.CRUSHABLE], { entity: null }); // matrix bookkeeping
            damagePlayer(game, p, 2, 'crush');
            p.vx = e.dir * 260; p.vy = -180;
          }
        }
      }
      break;
    }
    case 'tommy': {
      e.hopT -= dt;
      if (e.onGround && e.hopT <= 0 && target) {
        e.hopT = 0.9 + Math.random() * 0.5;
        const toward = e.loot ? -Math.sign(target.x - e.x) : Math.sign(target.x - e.x);
        e.dir = toward || e.dir;
        e.vx = e.dir * 110;
        e.vy = -220;
        game.audio.sfx('chitter');
      }
      stepEntity(w, e, dt);
      if (!e.loot && target && Math.abs(target.x - e.x) < 12 && Math.abs(target.y - e.y) < 14 && !target.invuln) {
        if (target.bombs > 0) { target.bombs--; e.loot = 'bomb'; }
        else if (target.ropes > 0) { target.ropes--; e.loot = 'rope'; }
        if (e.loot) { game.fx.text(e.x, e.y - 14, 'HEHEHE', '#c97bc4', 12); game.audio.sfx('chitter'); }
      }
      break;
    }
    case 'eel': {
      const inWater = waterAt(w, Math.floor(e.x / TL), Math.floor(e.y / TL)) > 2;
      if (!inWater) { e.noGravity = false; stepEntity(w, e, dt); e.noGravity = true; break; }
      e.phase += dt * 3;
      if (target && target.inWater && Math.hypot(target.x - e.x, target.y - e.y) < 110) {
        const a = Math.atan2(target.y - e.y, target.x - e.x);
        e.vx = Math.cos(a) * 120; e.vy = Math.sin(a) * 120;
      } else {
        e.vx = e.dir * 46; e.vy = Math.sin(e.phase) * 26;
        if (e.hitWall) e.dir *= -1;
      }
      stepEntity(w, e, dt);
      break;
    }
    case 'wisp': {
      // A floating ignition source. The matrix does the rest.
      e.phase = (e.phase || 0) + dt;
      const drift = target ? Math.sign(target.x - e.x) : e.dir;
      e.vx = drift * 22 + Math.sin(e.phase * 2) * 14;
      e.vy = Math.sin(e.phase * 1.3) * 20;
      e.x += e.vx * dt; e.y += e.vy * dt;
      const tx = Math.floor(e.x / TL), ty = Math.floor(e.y / TL);
      if (isSolid(w, tx, ty)) { e.dir *= -1; e.x -= e.vx * dt * 2; }
      // BURNING × GAS / FLAMMABLE via the matrix.
      if (w.gas[idx(w, tx, ty)]) resolve(game.ictx, ['BURNING'], ['GAS'], { tx, ty });
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const tags = tileTags(tile(w, tx + dx, ty + dy));
        if (tags.length && Math.random() < 0.02) resolve(game.ictx, ['BURNING'], tags, { tx: tx + dx, ty: ty + dy });
      }
      // WET × BURNING: water kills it.
      if (waterAt(w, tx, ty) > 2) {
        game.fx.burst(e.x, e.y, 'steam', 6);
        e.dead = true;
      }
      break;
    }
    case 'drillbot': {
      if (e.state === 'idle') {
        if (target && Math.abs(target.y - e.y) < 18 && Math.abs(target.x - e.x) < 200) {
          e.state = 'rev'; e.revT = 0.5; e.dir = Math.sign(target.x - e.x) || 1;
          game.audio.sfx('rev');
        }
      } else if (e.state === 'rev') {
        e.revT -= dt;
        e.vx = Math.sin(e.anim * 40) * 10;
        if (e.revT <= 0) e.state = 'charge';
      } else {
        e.vx = e.dir * 210;
        // Chews soft rock as it goes (emergent tunnels!).
        const ftx = Math.floor((e.x + e.dir * (e.w + 3)) / TL);
        const fty = Math.floor(e.y / TL);
        const t = tile(w, ftx, fty);
        if (t === T.SOFT || t === T.ORE || t === T.COAL) {
          if (t === T.ORE) game.spawnOreChunk(ftx * TL + TL / 2, fty * TL + TL / 2, w.oreKind[idx(w, ftx, fty)]);
          setTile(w, ftx, fty, T.AIR);
          game.fx.burst(ftx * TL + TL / 2, fty * TL + TL / 2, 'dust', 4);
          e.vx = e.dir * 60;
        } else if (t === T.HARD || t === T.TIMBER) {
          e.state = 'idle';
          game.shake(0.15);
          game.audio.sfx('clank');
        }
      }
      stepEntity(w, e, dt);
      if (e.hitWall && e.state === 'charge') e.state = 'idle';
      break;
    }
    case 'ashghoul': {
      e.vx = e.dir * e.speed;
      if (e.hitWall) e.dir *= -1;
      const ftx = Math.floor((e.x + e.dir * (e.w + 4)) / TL);
      if (e.onGround && !isSolid(w, ftx, Math.floor((e.y + e.h + 4) / TL))) e.dir *= -1;
      stepEntity(w, e, dt);
      e.lobT -= dt;
      if (e.lobT <= 0 && target && Math.hypot(target.x - e.x, target.y - e.y) < 180) {
        e.lobT = 2.6;
        const a = Math.atan2(target.y - e.y - 40, target.x - e.x);
        game.spawnEmber(e.x, e.y - 8, Math.cos(a) * 150, Math.sin(a) * 150 - 60);
        game.audio.sfx('whoosh');
      }
      break;
    }
    case 'pony': {
      e.spooked = Math.max(0, e.spooked - dt);
      if (e.rider && e.ctrl && !e.spooked) {
        const inp = e.ctrl;
        e.vx += inp.mx * 1600 * dt;
        const cap = FEEL.ponyMax;
        if (Math.abs(e.vx) > cap) e.vx = Math.sign(e.vx) * cap;
        if (!inp.mx) e.vx *= (1 - 6 * dt);
        if (inp.jumpP && e.onGround) { e.vy = FEEL.ponyJumpVel; game.audio.sfx('whinny'); }
        e.dir = e.vx > 5 ? 1 : e.vx < -5 ? -1 : e.dir;
      } else {
        e.wanderT -= dt;
        if (e.wanderT <= 0) { e.wanderT = 2 + Math.random() * 3; e.dir *= Math.random() < 0.5 ? -1 : 1; }
        e.vx = e.dir * (e.spooked ? 150 : 25);
        if (e.hitWall) e.dir *= -1;
        if (e.spooked && e.onGround && Math.random() < 0.1) e.vy = -240;
      }
      stepEntity(w, e, dt);
      break;
    }
  }

  // Contact damage to players (universal, gated on touchDmg).
  if (e.touchDmg > 0 && e.kind !== 'cart') {
    for (const p of game.players) {
      if (p.dead || p.downed || p.invuln > 0) continue;
      if (p.riding === e) continue;
      if (Math.abs(p.x - e.x) < e.w + p.w - 2 && Math.abs(p.y - e.y) < e.h + p.h - 2) {
        damagePlayer(game, p, e.touchDmg, e.kind === 'wisp' ? 'fire' : 'enemy');
        p.vx = Math.sign(p.x - e.x) * 200;
        p.vy = -140;
      }
    }
  }
}

function nearestPlayer(game, e) {
  let best = null, bd = Infinity;
  for (const p of game.players) {
    if (p.dead || p.downed) continue;
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

// ---- drawing (chunky pixel-critters) ----
export function drawEnemy(ctx, e) {
  ctx.save();
  ctx.translate(e.x, e.y);
  if (e.hitT > 0) { ctx.globalAlpha = 0.6; }
  ctx.scale(e.dir || 1, 1);
  switch (e.kind) {
    case 'rat':
      ctx.fillStyle = '#8a7a68';
      ctx.fillRect(-8, -4, 16, 8);
      ctx.fillStyle = '#6a5a48';
      ctx.beginPath(); ctx.arc(8, -2, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c9a0a0'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.quadraticCurveTo(-14, -2 + Math.sin(e.anim * 8) * 2, -16, 2); ctx.stroke();
      ctx.fillStyle = '#222'; ctx.fillRect(9, -4, 2, 2);
      break;
    case 'gull':
      ctx.fillStyle = '#f0f0f0';
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
      const flap = e.state === 'perch' ? 0 : Math.sin(e.anim * 18) * 6;
      ctx.fillStyle = '#c8ccd8';
      ctx.beginPath(); ctx.ellipse(-3, -4 - flap, 8, 3, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8a33a';
      ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(13, 0); ctx.lineTo(8, 2); ctx.fill();
      ctx.fillStyle = '#222'; ctx.fillRect(5, -4, 2, 2);
      if (e.stole) { ctx.fillStyle = '#d1722f'; ctx.fillRect(-3, 5, 6, 5); }
      break;
    case 'cart':
      ctx.fillStyle = '#6a5a48';
      ctx.fillRect(-13, -8, 26, 13);
      ctx.fillStyle = '#4a4038';
      ctx.fillRect(-13, -8, 26, 3);
      ctx.fillStyle = '#3a3a44';
      ctx.beginPath(); ctx.arc(-7, 7, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(7, 7, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8a7a5a';
      ctx.fillRect(-10, -12, 20, 4);
      break;
    case 'tommy':
      ctx.fillStyle = '#7a9a5a';
      ctx.fillRect(-6, -8, 12, 14);
      ctx.fillStyle = '#5a7a3a';
      ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(-9, -14); ctx.lineTo(-3, -9); ctx.fill();
      ctx.beginPath(); ctx.moveTo(6, -8); ctx.lineTo(9, -14); ctx.lineTo(3, -9); ctx.fill();
      ctx.fillStyle = '#ffd966'; ctx.fillRect(1, -5, 3, 3);
      if (e.loot) { ctx.fillStyle = e.loot === 'bomb' ? '#3a3a44' : '#c9a05a'; ctx.beginPath(); ctx.arc(0, -14, 4, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'eel':
      ctx.strokeStyle = '#5a8a6a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const px = -12 + i * 6;
        const py = Math.sin(e.anim * 6 + i) * 3;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.fillStyle = '#ffd966'; ctx.fillRect(10, -3, 2, 2);
      break;
    case 'wisp': {
      const fl = Math.sin(e.anim * 10) * 2;
      ctx.fillStyle = 'rgba(255,180,80,0.35)';
      ctx.beginPath(); ctx.arc(0, 0, 9 + fl, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffb350';
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff2b0';
      ctx.beginPath(); ctx.arc(0, -1, 2.5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'drillbot':
      ctx.fillStyle = '#8a8a96';
      ctx.fillRect(-9, -7, 18, 14);
      ctx.fillStyle = e.state === 'charge' ? '#e05c5c' : e.state === 'rev' ? '#e8a33a' : '#5aa9ff';
      ctx.fillRect(-5, -4, 5, 4);
      ctx.fillStyle = '#5a5a66';
      const spin = e.state !== 'idle' ? e.anim * 30 : 0;
      ctx.save(); ctx.translate(11, 0); ctx.rotate(spin);
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(7, 0); ctx.lineTo(0, 6); ctx.fill();
      ctx.restore();
      break;
    case 'ashghoul':
      ctx.fillStyle = '#5a5a66';
      ctx.beginPath();
      ctx.moveTo(-8, 11);
      ctx.quadraticCurveTo(-10, -8, 0, -11);
      ctx.quadraticCurveTo(10, -8, 8, 11);
      ctx.fill();
      ctx.fillStyle = '#ffb350';
      ctx.fillRect(-4, -6, 3, 3); ctx.fillRect(2, -6, 3, 3);
      ctx.fillStyle = 'rgba(200,200,210,0.4)';
      ctx.beginPath(); ctx.arc(Math.sin(e.anim * 3) * 4, -14, 3, 0, Math.PI * 2); ctx.fill();
      break;
    case 'pony':
      ctx.fillStyle = '#8a6b45';
      ctx.fillRect(-13, -8, 24, 12);
      ctx.fillRect(6, -16, 8, 10);
      ctx.fillStyle = '#6a5335';
      ctx.fillRect(-12, 4, 4, 9); ctx.fillRect(6, 4, 4, 9);
      ctx.fillRect(9, -20, 6, 5);
      ctx.fillStyle = '#4a3a25';
      ctx.fillRect(4, -18, 3, 9); // mane
      ctx.fillStyle = '#222'; ctx.fillRect(11, -15, 2, 2);
      ctx.strokeStyle = '#4a3a25'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-13, -4); ctx.quadraticCurveTo(-18, 0, -16, 6); ctx.stroke();
      break;
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
