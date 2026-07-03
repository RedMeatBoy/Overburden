// game.js — state machine + the run loop. Fixed-timestep simulation, the
// ledger wired to every gameplay event, the Receiver tied to solvency.

import { FEEL } from './feel.js';
import * as physicsRef from './physics.js';
import { T, tile, setTile, isSolid, idx, makeWorld } from './physics.js';
import { updateWater } from './liquids.js';
import { updateFire, updateCollapses, explode } from './interactions.js';
import { generateLevel, WORLD_W, WORLD_H, mulberry32 } from './levelgen.js';
import { Market, COMMODITIES } from './market.js';
import { Ledger, Post } from './ledger.js';
import { ECON, CAPEX } from './data/accounts.js';
import { LEVEL_NAMES, RECEIVER_LINES, RECEIVER_WITHDRAW, CONTRACTOR_BARKS, CONTRACTOR_ANGRY } from './data/flavor.js';
import { makePlayer, updatePlayer, drawPlayer, damagePlayer } from './entities/player.js';
import { spawnEnemy, updateEnemy, drawEnemy } from './entities/enemies.js';
import * as OBJ from './entities/objects.js';
import { InputManager } from './input.js';
import { AudioSystem } from './audio.js';
import { FX } from './fx.js';
import { UI } from './ui.js';
import { ZONE_FLAVOR } from './data/rooms.js';

const STEP = 1 / 60;
const SAVE_KEY = 'overburden_v1';
export const VIEW_W = 1280, VIEW_H = 720;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.input = new InputManager();
    this.audio = new AudioSystem();
    this.fx = new FX();
    this.ui = new UI(this);
    this.state = 'title';
    this.paused = false;
    this.pauseReason = '';
    this.players = [];
    this.world = null;
    this.run = null;
    this.camera = { x: 0, y: 0, zoom: 2 };
    this.acc = 0;
    this.liquidT = 0; this.fireT = 0; this.laborAcc = 0;
    this.holdco = this.load();
    this.fx.shakeEnabled = this.holdco.settings.shake;
    this.audio.setMuted(this.holdco.settings.muted);
    this.rng = Math.random;
    this.darkCanvas = null;
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        return {
          cash: s.cash != null ? s.cash : 100,
          equipment: s.equipment || [],
          totalRuns: s.totalRuns || 0, runsWon: s.runsWon || 0,
          bestBook: s.bestBook || 100, oreLifetime: s.oreLifetime || 0,
          settings: { muted: !!(s.settings && s.settings.muted), shake: s.settings ? s.settings.shake !== false : true },
          junior: s.junior || [false, false],
          insureNext: !!s.insureNext,
          loadout: s.loadout || { bombs: 3, ropes: 3 },
        };
      }
    } catch (e) { /* fresh books */ }
    return {
      cash: 100, equipment: [], totalRuns: 0, runsWon: 0, bestBook: 100, oreLifetime: 0,
      settings: { muted: false, shake: true }, junior: [false, false],
      insureNext: false, loadout: { bombs: 3, ropes: 3 },
    };
  }
  persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.holdco)); } catch (e) {}
  }
  bookValue() {
    let nbv = 0;
    for (const eq of this.holdco.equipment) nbv += Math.max(0, eq.cost - eq.accdep);
    return this.holdco.cash + nbv;
  }
  setMuted(m) { this.audio.setMuted(m); this.holdco.settings.muted = m; this.persist(); }
  setShake(v) { this.fx.shakeEnabled = v; this.holdco.settings.shake = v; this.persist(); }
  gearOwned() {
    const g = {};
    for (const eq of this.holdco.equipment) g[eq.id] = true;
    return g;
  }

  // ---------- run lifecycle ----------
  startRun(seed) {
    const led = new Ledger();
    this.run = {
      seed: (seed != null ? seed : Math.floor(Math.random() * 2 ** 31)) >>> 0,
      ledger: led,
      market: null,
      levelIndex: 0,
      fraud: false,
      rate: ECON.baseRatePerLevel,
      insured: this.holdco.insureNext,
      stats: { oreBanked: 0, oreValue: 0, bombsUsed: 0, damage: 0, rescues: 0, time: 0, secrets: 0 },
      cause: null,
      minerRescuedLevels: new Set(),
    };
    this.run.market = new Market(this.run.seed);
    this.rng = mulberry32(this.run.seed ^ 0xABCD);

    // Holdco funds the subsidiary.
    Post.incorporate(led, ECON.equityInjection, ECON.revolverDraw);
    this.holdco.cash -= ECON.equityInjection;
    this.holdco.totalRuns++;

    // Depreciate the fleet (straight-line; fully depreciated stays usable).
    let dep = 0;
    for (const eq of this.holdco.equipment) {
      const perRun = eq.cost / eq.life;
      const d = Math.min(perRun, eq.cost - eq.accdep);
      eq.accdep += d; dep += d;
    }
    Post.depreciation(led, dep);

    if (this.run.insured) Post.insurance(led, ECON.insurancePremium);

    // Loadout purchases at the shaft head.
    const lo = this.holdco.loadout;
    const bombs = Math.max(0, Math.min(9, lo.bombs));
    const ropes = Math.max(0, Math.min(9, lo.ropes));
    if (bombs) Post.buySupplies(led, bombs * ECON.bombCost, `${bombs} blasting charge(s)`);
    if (ropes) Post.buySupplies(led, ropes * ECON.ropeCost, `${ropes} climbing rope(s)`);

    // Players.
    this.players = [];
    const gear = this.gearOwned();
    const p1 = makePlayer(0, 0, 0, { junior: this.holdco.junior[0], gear });
    p1.bombs = bombs; p1.ropes = ropes;
    this.players.push(p1);
    if (this.input.deviceFor(1)) {
      const p2 = makePlayer(1, 0, 0, { junior: this.holdco.junior[1], gear });
      p2.bombs = Math.floor(bombs / 2); p2.ropes = Math.floor(ropes / 2);
      p1.bombs -= p2.bombs; p1.ropes -= p2.ropes;
      this.players.push(p2);
    }
    this.persist();
    this.startLevel(0);
  }

  startLevel(i) {
    const run = this.run;
    run.levelIndex = i;
    const zone = Math.floor(i / 4);
    const inZone = i % 4;
    const { world, spawnMarks } = generateLevel((run.seed + i * 7919) >>> 0, zone, inZone, {});
    this.world = world;
    world.game = this;
    run.market.step();
    Post.interest(run.ledger, run.rate + (run.fraud ? ECON.fraudRateBump : 0));

    // Interaction-context bridge (the matrix talks to the game through this).
    this.ictx = {
      world,
      fx: this.fx,
      audio: this.audio,
      pendingCollapses: [],
      shake: n => this.shake(n),
      damageEntity: (e, hp, cause) => this.damageEntity(e, hp, cause),
      spawnOreChunk: (x, y, k) => this.spawnOreChunk(x, y, k),
      spawnFallingRock: (x, y, k) => world.entities.push(OBJ.makeFallingRock(x, y, k)),
      onTileDestroyed: () => {},
    };

    // Boss level: cage the exit until the machine dies.
    const isBoss = i === 15;
    if (isBoss) {
      const ex = world.exit;
      for (let dy = -2; dy <= 0; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (tile(world, ex.x + dx, ex.y + dy) === T.AIR) setTile(world, ex.x + dx, ex.y + dy, T.HARD);
      }
      world.entities.push(OBJ.makeBoss(world.W * FEEL.TILE / 2, 6 * FEEL.TILE));
      this.audio.sfx('boss');
    }

    // Populate spawn marks.
    const flavor = ZONE_FLAVOR[zone];
    let minerPlaced = false, assayPlaced = false, depotPlaced = false;
    for (const m of spawnMarks) {
      const x = m.tx * FEEL.TILE + 12, y = m.ty * FEEL.TILE + 12;
      switch (m.kind) {
        case 'pot': world.entities.push(OBJ.makePot(x, y)); break;
        case 'ore': this.spawnOreChunk(x, y, 1 + Math.floor(this.rng() * 2)); break;
        case 'boulder': world.entities.push(OBJ.makeBoulder(x, y)); break;
        case 'enemy': {
          const pool = flavor.enemies;
          const kind = pool[Math.floor(this.rng() * pool.length)];
          if (kind === 'cart' && zone !== 0) break;
          world.entities.push(spawnEnemy(kind, x, y));
          break;
        }
        case 'miner':
          if (!minerPlaced && !isBoss) { world.entities.push(OBJ.makeMiner(x, y)); minerPlaced = true; }
          break;
        case 'assay':
          if (!assayPlaced && !isBoss) { world.entities.push(OBJ.makeAssay(x, y, zone)); assayPlaced = true; }
          break;
        case 'depot':
          if (!depotPlaced && !isBoss) { this.placeDepot(m.tx, m.ty); depotPlaced = true; }
          break;
      }
    }

    // Spawn players at the entrance.
    for (const p of this.players) {
      p.x = world.spawn.x + p.slot * 14;
      p.y = world.spawn.y;
      p.vx = 0; p.vy = 0; p.fallStart = p.y;
      p.climbing = false; p.hanging = null; p.riding = null;
      if (p.downed) { p.downed = false; p.hp = Math.max(2, Math.ceil(p.maxHp / 2)); this.fx.text(p.x, p.y - 20, 'back on shift!', '#7ec850', 12); }
    }
    this.camera.x = world.spawn.x;
    this.camera.y = world.spawn.y;

    // Receiver bookkeeping.
    run.insolventT = 0;
    this.receiver = null;
    this.audio.stopDrone();
    this.laborAcc = 0;
    this.state = 'run';
    this.paused = false;
    this.ui.levelBanner(LEVEL_NAMES[zone][inZone], zone);
  }

  placeDepot(tx, ty) {
    const w = this.world;
    // Find a floor row near the mark.
    let y = ty;
    while (y < w.H - 2 && !isSolid(w, tx, y + 1)) y++;
    const px = tx * FEEL.TILE + 12, py = y * FEEL.TILE + 10;
    const c = OBJ.makeContractor(px, py);
    if (this.run.fraud) c.hostile = true;
    w.entities.push(c);
    const items = [['bomb', ECON.bombCost], ['rope', ECON.ropeCost], ['medkit', ECON.medkitCost]];
    items.forEach(([item, price], k) => {
      const it = OBJ.makeDepotItem(px + (k + 1) * 26, py - 4, item, price);
      w.entities.push(it);
    });
  }

  // ---------- ledger event hooks ----------
  postBombUse() {
    Post.useSupply(this.run.ledger, ECON.bombUseExpense, 'blasting charge');
    this.run.stats.bombsUsed++;
  }
  postRopeUse() { Post.useSupply(this.run.ledger, ECON.ropeUseExpense, 'climbing rope'); }
  postDamage(hp) {
    Post.damage(this.run.ledger, hp, ECON.safetyPerHP);
    this.run.stats.damage += hp;
    this.fx.text(this.canvas ? VIEW_W / 2 : 0, 90, `-$${hp * ECON.safetyPerHP} incident`, '#e07b6a', 12);
  }

  flagFraud(how) {
    if (this.run.fraud) return;
    this.run.fraud = true;
    this.audio.sfx('deny');
    this.ui.toast('FRAUD FLAGGED — rates +400bps, depots hostile', '#e05c5c');
    for (const e of this.world.entities) if (e.kind === 'contractor') e.hostile = true;
  }
  contractorBark(e) {
    const pool = (e.hostile || this.run.fraud) ? CONTRACTOR_ANGRY : CONTRACTOR_BARKS;
    this.fx.text(e.x, e.y - 24, pool[Math.floor(Math.random() * pool.length)], '#d8c8a8', 9);
  }

  tryDepotBuy(p) {
    for (const e of this.world.entities) {
      if (e.kind !== 'depotitem' || e.dead || e.paid || e.carriedBy) continue;
      if (Math.abs(e.x - p.x) < 20 && Math.abs(e.y - p.y) < 26) {
        const led = this.run.ledger;
        if (led.cash() < e.price) { this.audio.sfx('deny'); this.fx.text(e.x, e.y - 16, 'insufficient funds!', '#e05c5c', 10); return true; }
        if (e.item === 'medkit') { Post.buyGear(led, e.price, 'first-aid kit'); p.hp = Math.min(p.maxHp, p.hp + 2); }
        else if (e.item === 'bomb') { Post.buySupplies(led, e.price, 'blasting charge'); p.bombs++; }
        else { Post.buySupplies(led, e.price, 'climbing rope'); p.ropes++; }
        e.paid = true; e.dead = true;
        this.audio.sfx('buy');
        this.fx.burst(e.x, e.y, 'cash', 5);
        return true;
      }
    }
    return false;
  }

  // ---------- entity helpers ----------
  spawnOreChunk(x, y, kind) { this.world.entities.push(OBJ.makeOreChunk(x, y, kind || 1)); }
  spawnBomb(x, y, vx, vy) { this.world.entities.push(OBJ.makeBomb(x, y, vx, vy)); }
  spawnEmber(x, y, vx, vy) { this.world.entities.push(OBJ.makeEmber(x, y, vx, vy)); }
  shake(n) { this.fx.shake(n); }

  damageEntity(e, hp, cause) {
    if (e.dead || e.unkillable) return;
    if (e.isPlayer) { damagePlayer(this, e, hp, cause); return; }
    if (e.kind === 'boss' && e.state !== 'overheat' && cause === 'pick') {
      this.fx.text(e.x, e.y - 30, 'CLANK (wait for the vents)', '#b8bec8', 10);
      this.audio.sfx('clank');
      return;
    }
    if (e.hp == null) return;
    e.hp -= hp;
    e.hitT = 0.15;
    if (e.kind === 'contractor' && !e.hostile) { e.hostile = true; this.flagFraud('assault'); }
    if (e.hp <= 0) {
      e.dead = true;
      this.fx.burst(e.x, e.y, 'dust', 6);
      this.audio.sfx('pop');
      if (e.kind === 'boss') this.onBossDead(e);
      if (e.kind === 'tommy' && e.loot) {
        const b = OBJ.makeBomb(e.x, e.y, 0, -80);
        b.fuse = 999; b.pickup = e.loot;
        if (e.loot === 'rope') { this.world.entities.push({ kind: 'ropepick', x: e.x, y: e.y, vx: 0, vy: -80, w: 6, h: 6, dead: false, pickup: 'rope' }); }
        else this.world.entities.push(b);
      }
      if (e.kind === 'pony' && e.rider) { e.rider.riding = null; }
    }
  }

  onBossDead(e) {
    Post.salvage(this.run.ledger, ECON.bossSalvage, 'Continuous Miner scrap');
    this.audio.sfx('fanfare');
    this.fx.burst(e.x, e.y, 'spark', 30);
    this.shake(0.8);
    // Open the exit cage.
    const ex = this.world.exit;
    for (let dy = -2; dy <= 0; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (tile(this.world, ex.x + dx, ex.y + dy) === T.HARD && !(dx === 0 && dy === 0)) {
        setTile(this.world, ex.x + dx, ex.y + dy, T.AIR);
      }
    }
    this.ui.toast('EXIT UNSEALED — salvage revenue booked', '#7ec850');
  }

  // Assay catastrophe: zone-flavored trouble, priced accordingly.
  triggerCatastrophe(zone) {
    this.shake(0.7);
    this.audio.sfx('rumble');
    this.ui.toast('THE MOUNTAIN OBJECTS.', '#e8a33a');
    const w = this.world;
    if (zone === 0) {
      for (let i = 0; i < 4; i++) {
        const b = OBJ.makeBoulder((4 + this.rng() * (w.W - 8)) * FEEL.TILE, 2 * FEEL.TILE);
        b.vy = 50;
        w.entities.push(b);
      }
    } else if (zone === 1) {
      // Collapse every visible timber. The Drifts disapprove.
      for (let y = 1; y < w.H - 1; y++) for (let x = 1; x < w.W - 1; x++) {
        if (tile(w, x, y) === T.TIMBER && this.rng() < 0.6) {
          setTile(w, x, y, T.AIR);
          import('./interactions.js').then(m => m.scheduleCollapse(this.ictx, x, y));
        }
      }
    } else if (zone === 2) {
      for (let x = 1; x < w.W - 1; x++) if (!isSolid(w, x, 1)) w.water[idx(w, x, 1)] = 8;
      this.ui.toast('FLOOD SURGE — the workings are filling', '#5aa9ff');
    } else {
      for (let i = 0; i < 3; i++) {
        w.entities.push(spawnEnemy('ashghoul', (3 + this.rng() * (w.W - 6)) * FEEL.TILE, 3 * FEEL.TILE));
      }
    }
  }

  // ---------- exits, quarters, endings ----------
  reachExit(p) {
    if (this.state !== 'run' || this._exiting) return;
    // Bank everyone's ore (partner hustles in behind you).
    this._exiting = true;
    const led = this.run.ledger;
    let total = 0, chunks = 0;
    for (const q of this.players) {
      if (q.dead) continue;
      for (const kind of q.ore) {
        const c = COMMODITIES[kind - 1];
        total += this.run.market.price(c.id);
        chunks++;
      }
      q.ore = [];
      if (q.carrying) {
        const c = q.carrying;
        if (c.kind === 'miner') {
          q.maxHp++; q.hp++;
          Post.salvage(led, ECON.minerAward, 'workplace safety award');
          this.run.stats.rescues++;
          this.fx.text(q.x, q.y - 24, '+1 MAX HP — nice.', '#7ec850', 12);
          c.dead = true; q.carrying = null;
        } else if (c.kind === 'assay') {
          Post.salvage(led, ECON.assayValue[this.world.zone], 'assay sample (high grade)');
          c.dead = true; q.carrying = null;
        }
      }
    }
    if (total > 0) {
      Post.bankOre(led, Math.round(total * 10) / 10, `${chunks} chunk(s)`);
      this.run.stats.oreBanked += chunks;
      this.run.stats.oreValue += total;
      this.holdco.oreLifetime += chunks;
      this.audio.sfx('ding');
      this.fx.burst(p.x, p.y - 10, 'cash', 12);
    }
    this.audio.stopDrone();
    if (this.run.levelIndex === 15) this.finishRun(true);
    else {
      this.state = 'quarter';
      this.ui.openQuarter();
    }
  }

  nextLevel() {
    this._exiting = false;
    this.startLevel(this.run.levelIndex + 1);
  }

  onPlayerDowned(p) {
    // Becomes a carryable stretcher case; revived at the next shaft head.
    p.carryable = true;
    this.ui.toast(`P${p.slot + 1} is a stretcher case — carry them to the exit!`, '#e8a33a');
    this.audio.sfx('sad');
  }

  onPlayerDead(p, cause) {
    if (this.players.some(q => !q.dead && !q.downed)) return; // partner fights on
    this.finishRun(false, cause);
  }

  finishRun(won, cause) {
    const led = this.run.ledger;
    this.audio.stopDrone();
    this.run.cause = cause || null;
    const before = led.cash();
    const res = Post.windUp(led, this.run.insured);
    this.holdco.cash += Math.max(0, led.cash());
    if (won) this.holdco.runsWon++;
    this.holdco.bestBook = Math.max(this.holdco.bestBook, this.bookValue());
    this.holdco.insureNext = false;
    this.persist();
    this.state = won ? 'victory' : 'death';
    this.audio.sfx(won ? 'fanfare' : 'gavel');
    this.ui.openEnd(won);
  }

  quitToTitle() {
    this.state = 'title';
    this.paused = false;
    this.audio.stopDrone();
    this.fx.clear();
  }

  // ---------- the fixed-step simulation ----------
  frame(dt) {
    this.input.update();
    if (this.input.anyPressed('pause') && this.state === 'run') {
      this.paused = !this.paused;
      this.pauseReason = '';
    }
    if (this.state === 'run' && !this.paused && this.input.disconnectedSlot() >= 0) {
      this.paused = true;
      this.pauseReason = 'controller disconnected';
    }
    this.ui.update(dt);

    if (this.state === 'run' && !this.paused) {
      this.acc += Math.min(dt, 0.1);
      let n = 0;
      while (this.acc >= STEP && n < 4) { this.tick(STEP); this.acc -= STEP; n++; }
    }
    if (this.ctx) this.render();
  }

  tick(dt) {
    const w = this.world;
    const run = this.run;
    run.stats.time += dt;

    // Labor & Overhead accrues every second — the actual clock pressure.
    this.laborAcc += ECON.laborPerSec * dt;
    if (this.laborAcc >= 1) {
      const amt = Math.floor(this.laborAcc * 10) / 10;
      Post.labor(run.ledger, amt);
      this.laborAcc -= amt;
    }

    // Players.
    for (const p of this.players) {
      if (p.dead) continue;
      if (p.downed) {
        if (p.carriedBy) { p.x = p.carriedBy.x; p.y = p.carriedBy.y - 22; p.vx = 0; p.vy = 0; }
        else {
          const { stepEntity } = physicsRef;
          p.vx *= 0.9;
          stepEntity(w, p, dt);
        }
        continue;
      }
      updatePlayer(p, dt, this, this.input.frame(p.slot));
    }

    // Entities.
    for (let i = w.entities.length - 1; i >= 0; i--) {
      const e = w.entities[i];
      if (e.dead) { w.entities.splice(i, 1); continue; }
      if (e.enemy) updateEnemy(e, dt, this);
      else OBJ.updateObject(e, dt, this);
    }

    // Systems at reduced rates.
    this.liquidT += dt;
    if (this.liquidT >= 0.08) { this.liquidT = 0; updateWater(w, (x, y) => this.fx.burst(x * 24 + 12, y * 24 + 12, 'steam', 2)); }
    this.fireT += dt;
    if (this.fireT >= 0.1) { this.fireT = 0; updateFire(this.ictx); }
    updateCollapses(this.ictx, dt);

    // The Receiver: appointed by insolvency, dismissed by solvency.
    const cash = run.ledger.cash();
    if (cash < ECON.receiverCashFloor) {
      run.insolventT += dt;
      const grace = this.players.some(p => p.junior) ? ECON.receiverGraceJunior : ECON.receiverGraceSec;
      if (run.insolventT > grace && !this.receiver) {
        this.receiver = OBJ.makeReceiver(this.camera.x - 200, this.camera.y - 100);
        w.entities.push(this.receiver);
        this.ui.toast(RECEIVER_LINES[Math.floor(Math.random() * RECEIVER_LINES.length)], '#c8ccd8');
        this.audio.startDrone();
      }
    } else {
      run.insolventT = 0;
      if (this.receiver && !this.receiver.withdrawing) {
        this.receiver.withdrawing = true;
        this.ui.toast(RECEIVER_WITHDRAW[Math.floor(Math.random() * RECEIVER_WITHDRAW.length)], '#c8ccd8');
        this.audio.stopDrone();
      }
      if (this.receiver && this.receiver.dead) this.receiver = null;
    }

    // Secret draft particles.
    if (w.secretSeal && Math.random() < 0.15) {
      this.fx.burst(w.secretSeal.x * 24 + 12, w.secretSeal.y * 24 + 12, 'draft', 1);
    }

    this.fx.update(dt);
    this.updateCamera(dt);
  }

  updateCamera(dt) {
    const alive = this.players.filter(p => !p.dead);
    if (!alive.length) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of alive) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const tx = (minX + maxX) / 2, ty = (minY + maxY) / 2;
    let zoom = 2;
    if (alive.length > 1) {
      const needW = (maxX - minX + 260), needH = (maxY - minY + 220);
      zoom = Math.max(FEEL.coopZoomMin * 2, Math.min(2, Math.min(VIEW_W / needW, VIEW_H / needH)));
    }
    const c = this.camera;
    c.zoom += (zoom - c.zoom) * Math.min(1, 4 * dt);
    c.x += (tx - c.x) * Math.min(1, FEEL.camLerp * dt);
    c.y += (ty - c.y) * Math.min(1, FEEL.camLerp * dt);
    const halfW = VIEW_W / (2 * c.zoom), halfH = VIEW_H / (2 * c.zoom);
    const wpx = this.world.W * FEEL.TILE, hpx = this.world.H * FEEL.TILE;
    c.x = Math.max(halfW, Math.min(wpx - halfW, c.x));
    c.y = Math.max(halfH, Math.min(hpx - halfH, c.y));
  }

  render() {
    const ctx = this.ctx;
    ctx.fillStyle = '#12100e';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (this.state === 'run' || (this.paused && this.world)) {
      this.ui.renderWorld(ctx);
      this.ui.renderHUD(ctx);
      if (this.paused) this.ui.renderPause(ctx);
    } else {
      this.ui.render(ctx);
    }
  }
}
