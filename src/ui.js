// ui.js — world rendering (tiles, water, gas shimmer, headlamp lighting),
// HUD with the live cash ticker, and every screen: title, holdco office,
// quarter close, liquidation notice, victory filing, help, pause.

import { FEEL } from './feel.js';
import { T, tile, idx } from './physics.js';
import { waterFrac } from './liquids.js';
import { COMMODITIES } from './market.js';
import { ECON, CAPEX } from './data/accounts.js';
import { AUDITOR_COMMENTS, LIQUIDATION_NOTES, VICTORY_NOTES, TIPS, DEATH_CAUSES, LEVEL_NAMES } from './data/flavor.js';
import { drawPlayer } from './entities/player.js';
import { drawEnemy } from './entities/enemies.js';
import { drawObject } from './entities/objects.js';
import { ZONE_FLAVOR } from './data/rooms.js';

export const VIEW_W = 1280, VIEW_H = 720;
const TL = FEEL.TILE;
const FONT = 'monospace';

const ZONE_PAL = [
  { bg: '#2a3038', rock: '#6a6258', rockD: '#57504a', sky: true },
  { bg: '#1c1a20', rock: '#5a5048', rockD: '#463e38' },
  { bg: '#141c22', rock: '#4a5258', rockD: '#3a4248' },
  { bg: '#1e1412', rock: '#5c4a42', rockD: '#483832' },
];

export class UI {
  constructor(game) {
    this.g = game;
    this.t = 0;
    this.menuIdx = 0;
    this.officeIdx = 0;
    this.pauseIdx = 0;
    this.toasts = [];
    this.banner = null;
    this.quarterT = 0;
    this.quarterLine = '';
    this.endLine = '';
    this.tip = TIPS[Math.floor(Math.random() * TIPS.length)];
    this.dark = null;
    this.lastCash = 0;
    this.cashFlashT = 0;
  }

  toast(text, color) {
    this.toasts.push({ text, color: color || '#fff', t: 3.5 });
    if (this.toasts.length > 3) this.toasts.shift();
  }
  levelBanner(name, zone) { this.banner = { name, zone, t: 2.6 }; }
  openQuarter() {
    this.quarterT = 5;
    this.quarterLine = AUDITOR_COMMENTS[Math.floor(Math.random() * AUDITOR_COMMENTS.length)];
  }
  openEnd(won) {
    const pool = won ? VICTORY_NOTES : LIQUIDATION_NOTES;
    this.endLine = pool[Math.floor(Math.random() * pool.length)];
    this.g.fx.clear();
  }

  // ================== UPDATE ==================
  update(dt) {
    this.t += dt;
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].t -= dt;
      if (this.toasts[i].t <= 0) this.toasts.splice(i, 1);
    }
    if (this.banner) { this.banner.t -= dt; if (this.banner.t <= 0) this.banner = null; }
    this.cashFlashT = Math.max(0, this.cashFlashT - dt);

    const g = this.g, inp = g.input;
    switch (g.state) {
      case 'title': {
        const n = 3;
        if (inp.menuPressed('up')) { this.menuIdx = (this.menuIdx + n - 1) % n; g.audio.sfx('clink'); }
        if (inp.menuPressed('down')) { this.menuIdx = (this.menuIdx + 1) % n; g.audio.sfx('clink'); }
        if (inp.menuPressed('confirm') || inp.keys && inp.keys.has && inp.keys.has('Enter')) {
          g.audio.ensure();
          if (this.menuIdx === 0) { g.state = 'office'; this.officeIdx = 0; }
          else if (this.menuIdx === 1) g.state = 'help';
          else g.setMuted(!g.audio.muted);
          g.audio.sfx('coin');
        }
        break;
      }
      case 'help':
        if (inp.menuPressed('confirm') || inp.menuPressed('back')) g.state = 'title';
        break;
      case 'office': this.updateOffice(); break;
      case 'quarter': {
        this.quarterT -= dt;
        if (this.quarterT <= 0 || inp.menuPressed('confirm')) g.nextLevel();
        break;
      }
      case 'death': case 'victory':
        if (inp.menuPressed('confirm')) { g.state = 'office'; this.officeIdx = 0; }
        break;
      case 'run':
        if (g.paused) this.updatePause();
        break;
    }
  }

  officeItems() {
    const g = this.g;
    const items = [];
    for (const c of CAPEX) items.push({ id: 'capex-' + c.id, capex: c });
    items.push({ id: 'bombs' }, { id: 'ropes' }, { id: 'insurance' }, { id: 'junior1' }, { id: 'junior2' }, { id: 'descend' });
    return items;
  }

  updateOffice() {
    const g = this.g, inp = g.input;
    const items = this.officeItems();
    if (inp.menuPressed('up')) { this.officeIdx = (this.officeIdx + items.length - 1) % items.length; g.audio.sfx('clink'); }
    if (inp.menuPressed('down')) { this.officeIdx = (this.officeIdx + 1) % items.length; g.audio.sfx('clink'); }
    const it = items[this.officeIdx];
    const owned = g.gearOwned();
    const adjust = (dir) => {
      if (it.id === 'bombs') g.holdco.loadout.bombs = Math.max(0, Math.min(9, g.holdco.loadout.bombs + dir));
      if (it.id === 'ropes') g.holdco.loadout.ropes = Math.max(0, Math.min(9, g.holdco.loadout.ropes + dir));
      g.audio.sfx('clink');
      g.persist();
    };
    if (inp.menuPressed('left')) adjust(-1);
    if (inp.menuPressed('right')) adjust(1);
    if (inp.menuPressed('confirm')) {
      g.audio.ensure();
      if (it.capex) {
        if (!owned[it.capex.id] && g.holdco.cash >= it.capex.cost) {
          g.holdco.cash -= it.capex.cost;
          g.holdco.equipment.push({ id: it.capex.id, cost: it.capex.cost, accdep: 0, life: it.capex.life });
          g.audio.sfx('buy'); g.persist();
        } else g.audio.sfx('deny');
      }
      else if (it.id === 'insurance') { g.holdco.insureNext = !g.holdco.insureNext; g.audio.sfx('coin'); g.persist(); }
      else if (it.id === 'junior1') { g.holdco.junior[0] = !g.holdco.junior[0]; g.audio.sfx('coin'); g.persist(); }
      else if (it.id === 'junior2') { g.holdco.junior[1] = !g.holdco.junior[1]; g.audio.sfx('coin'); g.persist(); }
      else if (it.id === 'bombs' || it.id === 'ropes') adjust(1);
      else if (it.id === 'descend') { g.startRun(); }
    }
    if (inp.menuPressed('back')) g.state = 'title';
    // Press-to-join for P2; P1 binds automatically on first input.
    if (!g.input.deviceFor(0)) {
      for (const dev of g.input.devices.values()) {
        if (dev.connected && (dev.pressed('jump') || dev.pressed('attack'))) { g.input.assign(0, dev.id); break; }
      }
      if (!g.input.deviceFor(0)) g.input.assign(0, 'kb1');
    }
    const joinId = g.input.joinPress();
    if (joinId) { g.input.assign(1, joinId); g.audio.sfx('fanfare'); this.toast('P2 ON SHIFT — welcome to the org chart', '#7ec850'); }
  }

  updatePause() {
    const g = this.g, inp = g.input;
    const n = 4;
    if (inp.menuPressed('up')) { this.pauseIdx = (this.pauseIdx + n - 1) % n; g.audio.sfx('clink'); }
    if (inp.menuPressed('down')) { this.pauseIdx = (this.pauseIdx + 1) % n; g.audio.sfx('clink'); }
    if (inp.menuPressed('confirm')) {
      if (this.pauseIdx === 0) g.paused = false;
      else if (this.pauseIdx === 1) g.setMuted(!g.audio.muted);
      else if (this.pauseIdx === 2) g.setShake(!g.fx.shakeEnabled);
      else { g.finishRun(false, 'quit'); g.paused = false; }
      g.audio.sfx('coin');
    }
  }

  // ================== WORLD RENDER ==================
  renderWorld(ctx) {
    const g = this.g, w = g.world, cam = g.camera;
    const pal = ZONE_PAL[w.zone];
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.save();
    ctx.translate(VIEW_W / 2 + g.fx.shakeX, VIEW_H / 2 + g.fx.shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    const x0 = Math.max(0, Math.floor((cam.x - VIEW_W / (2 * cam.zoom)) / TL) - 1);
    const x1 = Math.min(w.W - 1, Math.ceil((cam.x + VIEW_W / (2 * cam.zoom)) / TL) + 1);
    const y0 = Math.max(0, Math.floor((cam.y - VIEW_H / (2 * cam.zoom)) / TL) - 1);
    const y1 = Math.min(w.H - 1, Math.ceil((cam.y + VIEW_H / (2 * cam.zoom)) / TL) + 1);

    // Tiles.
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const t = w.tiles[y * w.W + x];
        const px = x * TL, py = y * TL;
        const h = ((x * 7 + y * 13) % 5) - 2; // cheap texture hash
        switch (t) {
          case T.SOFT:
            ctx.fillStyle = pal.rock;
            ctx.fillRect(px, py, TL, TL);
            ctx.fillStyle = pal.rockD;
            ctx.fillRect(px + (h + 2) * 3, py + ((x + y) % 2) * 12, 5, 5);
            if (w.hits[y * w.W + x]) {
              ctx.strokeStyle = 'rgba(20,15,10,0.6)';
              ctx.beginPath(); ctx.moveTo(px + 4, py + 6); ctx.lineTo(px + 18, py + 16); ctx.moveTo(px + 14, py + 4); ctx.lineTo(px + 8, py + 19); ctx.stroke();
            }
            break;
          case T.HARD:
            ctx.fillStyle = '#3c3a42';
            ctx.fillRect(px, py, TL, TL);
            ctx.fillStyle = '#4a4854';
            ctx.fillRect(px + 2, py + 2, TL - 4, 4);
            break;
          case T.ORE: {
            ctx.fillStyle = pal.rock;
            ctx.fillRect(px, py, TL, TL);
            const c = COMMODITIES[(w.oreKind[y * w.W + x] || 1) - 1];
            ctx.fillStyle = c.color;
            ctx.fillRect(px + 5 + h, py + 6, 5, 5);
            ctx.fillRect(px + 13, py + 13 + h, 4, 4);
            ctx.fillRect(px + 8, py + 16, 3, 3);
            break;
          }
          case T.TIMBER:
            ctx.fillStyle = '#8a6b45';
            ctx.fillRect(px + 3, py, 6, TL);
            ctx.fillRect(px + 15, py, 6, TL);
            ctx.fillRect(px, py + 2, TL, 5);
            ctx.fillStyle = '#6a5335';
            ctx.fillRect(px + 3, py + 12, 6, 3);
            ctx.fillRect(px + 15, py + 8, 6, 3);
            break;
          case T.LADDER:
            ctx.strokeStyle = '#a58a5a';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(px + 5, py); ctx.lineTo(px + 5, py + TL);
            ctx.moveTo(px + 19, py); ctx.lineTo(px + 19, py + TL);
            for (let r = 4; r < TL; r += 8) { ctx.moveTo(px + 5, py + r); ctx.lineTo(px + 19, py + r); }
            ctx.stroke();
            break;
          case T.SPIKES:
            ctx.fillStyle = '#9aa0ac';
            for (let s = 0; s < 3; s++) {
              ctx.beginPath();
              ctx.moveTo(px + s * 8 + 1, py + TL);
              ctx.lineTo(px + s * 8 + 4, py + 6);
              ctx.lineTo(px + s * 8 + 7, py + TL);
              ctx.fill();
            }
            break;
          case T.COAL: {
            ctx.fillStyle = '#2e2b30';
            ctx.fillRect(px, py, TL, TL);
            ctx.fillStyle = '#1c1a20';
            ctx.fillRect(px + 4 + h, py + 5, 6, 6);
            ctx.fillRect(px + 14, py + 12, 5, 5);
            break;
          }
          case T.RAIL:
            ctx.strokeStyle = '#7a7268';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(px, py + TL - 4); ctx.lineTo(px + TL, py + TL - 4); ctx.stroke();
            ctx.fillStyle = '#5a5348';
            ctx.fillRect(px + 3, py + TL - 3, 4, 3); ctx.fillRect(px + 15, py + TL - 3, 4, 3);
            break;
          case T.EXIT: {
            ctx.fillStyle = '#2a2320';
            ctx.fillRect(px - 2, py - 2, TL + 4, TL + 4);
            ctx.fillStyle = '#e8c33a';
            ctx.fillRect(px + 2, py + 2, TL - 4, 4);
            ctx.fillStyle = '#c9a05a';
            const bob = Math.sin(this.t * 3) * 2;
            ctx.beginPath();
            ctx.moveTo(px + 12, py + 14 + bob); ctx.lineTo(px + 6, py + 8 + bob); ctx.lineTo(px + 18, py + 8 + bob);
            ctx.fill();
            ctx.font = 'bold 7px monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#e8c33a';
            ctx.fillText('BANK', px + 12, py - 4);
            break;
          }
          case T.ENTRANCE:
            ctx.fillStyle = '#4a4238';
            ctx.fillRect(px + 2, py + 4, TL - 4, TL - 4);
            ctx.fillStyle = '#2a2320';
            ctx.fillRect(px + 5, py + 7, TL - 10, TL - 10);
            break;
        }
        // Fire overlay.
        const b = w.burn[y * w.W + x];
        if (b) {
          const fl = Math.sin(this.t * 12 + x * 3 + y) * 3;
          ctx.fillStyle = 'rgba(255,140,50,0.75)';
          ctx.fillRect(px + 2, py - 4 + fl, TL - 4, 10);
          ctx.fillStyle = 'rgba(255,220,120,0.8)';
          ctx.fillRect(px + 7, py - 1 + fl, 10, 6);
        }
        // Rope overlay.
        if (w.rope[y * w.W + x]) {
          ctx.strokeStyle = '#c9a05a';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(px + 12, py); ctx.lineTo(px + 12, py + TL); ctx.stroke();
          ctx.fillStyle = '#a5824a';
          ctx.fillRect(px + 9, py + 10, 6, 3);
        }
        // Gas shimmer (subtle — you were warned).
        if (w.gas[y * w.W + x] && Math.sin(this.t * 5 + x * 7 + y * 5) > 0.55) {
          ctx.fillStyle = 'rgba(180,255,190,0.10)';
          ctx.fillRect(px, py, TL, TL);
          ctx.fillStyle = 'rgba(210,255,220,0.25)';
          ctx.fillRect(px + ((x * 13 + Math.floor(this.t * 4)) % 18), py + ((y * 7 + Math.floor(this.t * 6)) % 18), 3, 3);
        }
        // Water.
        const wf = waterFrac(w, x, y);
        if (wf > 0) {
          ctx.fillStyle = 'rgba(60,130,200,0.55)';
          ctx.fillRect(px, py + TL * (1 - wf), TL, TL * wf);
          if (wf < 1) {
            ctx.fillStyle = 'rgba(160,210,245,0.5)';
            ctx.fillRect(px, py + TL * (1 - wf), TL, 2);
          }
        }
      }
    }

    // Entities.
    for (const e of w.entities) {
      if (e.dead) continue;
      if (e.enemy) drawEnemy(ctx, e);
      else drawObject(ctx, e, g);
    }
    for (const p of g.players) drawPlayer(ctx, p, g);
    g.fx.render(ctx);
    ctx.restore();

    // Lighting pass (dark zones): headlamps, fires, wisps punch holes.
    const dark = ZONE_FLAVOR[w.zone].dark;
    if (dark > 0) this.renderDarkness(ctx, dark);
    if (g.fx.flash > 0) {
      ctx.fillStyle = `rgba(255,240,200,${g.fx.flash * 2})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  renderDarkness(ctx, amount) {
    const g = this.g, cam = g.camera, w = g.world;
    if (!this.dark) {
      this.dark = document.createElement('canvas');
      this.dark.width = VIEW_W; this.dark.height = VIEW_H;
    }
    const d = this.dark.getContext('2d');
    d.clearRect(0, 0, VIEW_W, VIEW_H);
    d.fillStyle = `rgba(4,4,10,${amount})`;
    d.fillRect(0, 0, VIEW_W, VIEW_H);
    d.globalCompositeOperation = 'destination-out';
    const toScreen = (x, y) => [
      (x - cam.x) * cam.zoom + VIEW_W / 2,
      (y - cam.y) * cam.zoom + VIEW_H / 2,
    ];
    const hole = (x, y, r, a) => {
      const [sx, sy] = toScreen(x, y);
      const grd = d.createRadialGradient(sx, sy, r * 0.25, sx, sy, r);
      grd.addColorStop(0, `rgba(0,0,0,${a})`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = grd;
      d.beginPath(); d.arc(sx, sy, r, 0, Math.PI * 2); d.fill();
    };
    for (const p of g.players) {
      if (p.dead) continue;
      const r = (p.gear.lamp ? 300 : 165) * cam.zoom / 2;
      hole(p.x, p.y, r, 1);
      // Headlamp cone.
      const [sx, sy] = toScreen(p.x, p.y);
      d.save();
      d.translate(sx, sy);
      d.rotate(p.dir > 0 ? 0 : Math.PI);
      const cone = d.createLinearGradient(0, 0, r * 1.8, 0);
      cone.addColorStop(0, 'rgba(0,0,0,0.9)');
      cone.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = cone;
      d.beginPath();
      d.moveTo(0, 0); d.lineTo(r * 1.8, -r * 0.7); d.lineTo(r * 1.8, r * 0.7);
      d.closePath(); d.fill();
      d.restore();
    }
    for (const e of w.entities) {
      if (e.dead) continue;
      if (e.kind === 'wisp' || e.kind === 'ember') hole(e.x, e.y, 60, 0.9);
      if (e.kind === 'receiver') hole(e.x, e.y, 50, 0.5);
      if (e.kind === 'boss') hole(e.x, e.y, 120, 0.8);
    }
    // Burning tiles glow.
    for (let y = 0; y < w.H; y++) for (let x = 0; x < w.W; x++) {
      if (w.burn[y * w.W + x]) hole(x * TL + 12, y * TL + 12, 80, 0.85);
    }
    d.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.dark, 0, 0);
  }

  // ================== HUD ==================
  renderHUD(ctx) {
    const g = this.g, run = g.run;
    // Player chips.
    g.players.forEach((p, i) => {
      const x = i === 0 ? 14 : VIEW_W - 220;
      ctx.fillStyle = 'rgba(10,10,14,0.65)';
      ctx.fillRect(x, 10, 206, 54);
      // Hearts.
      for (let h = 0; h < p.maxHp; h++) {
        ctx.fillStyle = h < p.hp ? (p.junior ? '#7ec850' : '#e05c5c') : '#3a3a42';
        const hx = x + 10 + h * 15;
        ctx.fillRect(hx, 16, 11, 10);
        ctx.fillRect(hx + 2, 13, 3, 3); ctx.fillRect(hx + 6, 13, 3, 3);
      }
      // Tools.
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#e0d8c8';
      ctx.fillText(`⬤${p.bombs}`, x + 10, 44);
      ctx.fillStyle = '#c9a05a';
      ctx.fillText(`∫${p.ropes}`, x + 52, 44);
      // Ore load + weight.
      ctx.fillStyle = '#d1722f';
      ctx.fillText(`◆${p.ore.length}`, x + 94, 44);
      if (p.ore.length > 0) {
        const pen = Math.min(FEEL.maxWeightPenalty, p.ore.length * FEEL.weightSpeedPenalty);
        ctx.fillStyle = pen > 0.25 ? '#e05c5c' : '#8a9a7a';
        ctx.fillText(`${Math.round(pen * 100)}% heavy`, x + 132, 44);
      }
      ctx.fillStyle = '#8a8a96';
      ctx.fillText(p.downed ? 'STRETCHER CASE' : `P${i + 1}`, x + 10, 58);
    });

    // Cash ticker — the ambient ledger.
    const cash = run.ledger.cash();
    if (Math.abs(cash - this.lastCash) > 0.05) { this.cashFlashT = 0.5; this.lastCash = cash; }
    ctx.fillStyle = 'rgba(10,10,14,0.7)';
    ctx.fillRect(VIEW_W / 2 - 130, 8, 260, 46);
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    const flash = this.cashFlashT > 0 && Math.floor(this.cashFlashT * 10) % 2 === 0;
    ctx.fillStyle = cash < 0 ? (flash ? '#ff8a8a' : '#e05c5c') : (flash ? '#b8f0a0' : '#7ec850');
    ctx.fillText(`CASH $${cash.toFixed(0)}`, VIEW_W / 2, 32);
    ctx.font = '11px monospace';
    ctx.fillStyle = '#8a8a96';
    const rev = run.ledger.get('revolver');
    ctx.fillText(`revolver $${rev.toFixed(0)} · L${run.levelIndex + 1}/16 · seed ${run.seed}`, VIEW_W / 2, 48);
    if (cash < ECON.receiverCashFloor) {
      ctx.fillStyle = '#e05c5c';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('⚠ INSOLVENT — bank ore! ⚠', VIEW_W / 2, 66);
    }
    if (run.fraud) {
      ctx.save();
      ctx.translate(VIEW_W / 2 + 160, 30);
      ctx.rotate(0.12);
      ctx.strokeStyle = '#e05c5c';
      ctx.lineWidth = 2;
      ctx.strokeRect(-34, -12, 68, 22);
      ctx.fillStyle = '#e05c5c';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('FRAUD', 0, 4);
      ctx.restore();
    }

    // Toasts.
    this.toasts.forEach((t, i) => {
      ctx.globalAlpha = Math.min(1, t.t);
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10,10,14,0.75)';
      const w = ctx.measureText(t.text).width + 20;
      ctx.fillRect(VIEW_W / 2 - w / 2, 80 + i * 26, w, 20);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, VIEW_W / 2, 94 + i * 26);
      ctx.globalAlpha = 1;
    });

    // Level banner.
    if (this.banner) {
      const a = Math.min(1, this.banner.t);
      ctx.globalAlpha = a;
      ctx.font = 'bold 30px monospace';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(10,8,6,0.8)'; ctx.lineWidth = 5;
      ctx.strokeText(this.banner.name, VIEW_W / 2, VIEW_H * 0.3);
      ctx.fillStyle = '#e8c33a';
      ctx.fillText(this.banner.name, VIEW_W / 2, VIEW_H * 0.3);
      ctx.globalAlpha = 1;
    }
  }

  renderPause(ctx) {
    const g = this.g;
    ctx.fillStyle = 'rgba(8,8,12,0.75)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.h1(ctx, g.pauseReason ? '⏸ ' + g.pauseReason.toUpperCase() : '⏸ OPERATIONS SUSPENDED', VIEW_H * 0.22);
    const items = ['Resume shift', `Sound: ${g.audio.muted ? 'OFF' : 'on'}`, `Screen shake: ${g.fx.shakeEnabled ? 'on' : 'off'}`, 'Abandon subsidiary (quit)'];
    items.forEach((s, i) => {
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = this.pauseIdx === i ? '#e8c33a' : '#c8c0b0';
      ctx.fillText((this.pauseIdx === i ? '▶ ' : '') + s, VIEW_W / 2, VIEW_H * 0.38 + i * 42);
    });
    this.hint(ctx, VIEW_H - 40, `${g.input.glyph('confirm')} select · ${g.input.glyph('pause')} resume`);
  }

  // ================== SCREENS ==================
  h1(ctx, s, y, color) {
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(10,8,6,0.9)'; ctx.lineWidth = 6;
    ctx.strokeText(s, VIEW_W / 2, y);
    ctx.fillStyle = color || '#e8c33a';
    ctx.fillText(s, VIEW_W / 2, y);
  }
  hint(ctx, y, s) {
    ctx.font = '13px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8a8a96';
    ctx.fillText(s, VIEW_W / 2, y);
  }

  render(ctx) {
    const g = this.g;
    switch (g.state) {
      case 'title': this.renderTitle(ctx); break;
      case 'help': this.renderHelp(ctx); break;
      case 'office': this.renderOffice(ctx); break;
      case 'quarter': this.renderQuarter(ctx); break;
      case 'death': this.renderEnd(ctx, false); break;
      case 'victory': this.renderEnd(ctx, true); break;
    }
  }

  renderTitle(ctx) {
    const g = this.g;
    // Strata background.
    const strata = ['#3a4048', '#35313a', '#2e2a32', '#28222a', '#221c24', '#1c161e'];
    strata.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, i * 120, VIEW_W, 120);
      ctx.fillStyle = 'rgba(210,150,60,0.12)';
      for (let x = (i * 173) % 200; x < VIEW_W; x += 200) ctx.fillRect(x, i * 120 + 40 + (x % 60), 8, 8);
    });
    ctx.font = 'bold 84px monospace';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#0e0c10'; ctx.lineWidth = 10;
    ctx.strokeText('OVERBURDEN', VIEW_W / 2, 180);
    ctx.fillStyle = '#e8c33a';
    ctx.fillText('OVERBURDEN', VIEW_W / 2, 180);
    ctx.font = 'italic 20px monospace';
    ctx.fillStyle = '#c8c0b0';
    ctx.fillText('a fiscally responsible roguelike', VIEW_W / 2, 218);

    const items = ['CLOCK IN (to the office)', 'HOW TO MINE', `SOUND: ${g.audio.muted ? 'OFF' : 'ON'}`];
    items.forEach((s, i) => {
      ctx.font = 'bold 24px monospace';
      ctx.fillStyle = this.menuIdx === i ? '#e8c33a' : '#a8a096';
      ctx.fillText((this.menuIdx === i ? '⛏ ' : '') + s, VIEW_W / 2, 330 + i * 52);
    });
    ctx.font = '14px monospace';
    ctx.fillStyle = '#8a8a96';
    ctx.fillText(`holdco book value: $${g.bookValue().toFixed(0)} · best: $${g.holdco.bestBook.toFixed(0)} · runs: ${g.holdco.totalRuns} · solvent exits: ${g.holdco.runsWon}`, VIEW_W / 2, 520);
    ctx.fillStyle = '#6a6a76';
    ctx.fillText('tip: ' + this.tip, VIEW_W / 2, 560);
    this.hint(ctx, VIEW_H - 30, `${g.input.glyph('confirm')} select · M mute · works with keyboard or Xbox controller`);
  }

  renderHelp(ctx) {
    ctx.fillStyle = '#1c1a20';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.h1(ctx, 'EMPLOYEE ONBOARDING', 90);
    const rows = [
      ['MOVE', 'WASD / left stick — arrows+numpad for P2'],
      ['JUMP', 'Space / A — hold for higher, tap for hop'],
      ['PICKAXE', 'J / X — 2 hits breaks soft rock, also throws carried stuff'],
      ['BOMB', 'K / B — 3 second fuse, blasting expense, respect it'],
      ['ROPE', 'L / Y — deploys a climbable line'],
      ['INTERACT', 'E / RB — pick up, buy, ride the pony'],
      ['', ''],
      ['ORE', 'grab chunks, they are HEAVY. bank at the exit chute for $$'],
      ['CASH', 'wages tick, interest accrues. go too broke = the Receiver comes'],
      ['THE RULE', 'the balance sheet always balances. always.'],
    ];
    rows.forEach(([k, v], i) => {
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#e8c33a';
      ctx.fillText(k, 360, 150 + i * 40);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#c8c0b0';
      ctx.fillText(v, 390, 150 + i * 40);
    });
    this.hint(ctx, VIEW_H - 40, 'press confirm to return');
  }

  renderOffice(ctx) {
    const g = this.g;
    ctx.fillStyle = '#221e24';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Wood paneling. Very corporate.
    ctx.fillStyle = '#2e2630';
    for (let x = 0; x < VIEW_W; x += 90) ctx.fillRect(x, 0, 4, VIEW_H);
    this.h1(ctx, 'OVERBURDEN HOLDCO — HEAD OFFICE', 58, '#e8c33a');
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    const bv = g.bookValue();
    ctx.fillStyle = bv >= 100 ? '#7ec850' : '#e07b6a';
    ctx.fillText(`BOOK VALUE: $${bv.toFixed(0)}`, VIEW_W / 2, 96);
    ctx.font = '13px monospace';
    ctx.fillStyle = '#8a8a96';
    ctx.fillText(`cash $${g.holdco.cash.toFixed(0)} · runs ${g.holdco.totalRuns} · solvent exits ${g.holdco.runsWon} · lifetime ore ${g.holdco.oreLifetime}`, VIEW_W / 2, 118);

    const items = this.officeItems();
    const owned = g.gearOwned();
    // Left column: capex.
    ctx.textAlign = 'left';
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#c8c0b0';
    ctx.fillText('CAPEX (depreciates. still works after. that’s the joke.)', 60, 160);
    CAPEX.forEach((c, i) => {
      const sel = items[this.officeIdx] && items[this.officeIdx].id === 'capex-' + c.id;
      const eq = g.holdco.equipment.find(e => e.id === c.id);
      ctx.font = 'bold 15px monospace';
      ctx.fillStyle = sel ? '#e8c33a' : eq ? '#7ec850' : '#a8a096';
      let line = `${sel ? '▶ ' : '  '}${c.name} — $${c.cost}`;
      if (eq) {
        const nbv = Math.max(0, eq.cost - eq.accdep);
        line = `${sel ? '▶ ' : '  '}${c.name} — NBV $${nbv.toFixed(0)}${nbv === 0 ? ' (fully depreciated, still works)' : ''}`;
      }
      ctx.fillText(line, 60, 192 + i * 30);
      ctx.font = '12px monospace';
      ctx.fillStyle = '#7a7a86';
      ctx.fillText('   ' + c.desc, 60, 208 + i * 30);
    });

    // Middle: market sparklines.
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#c8c0b0';
    ctx.fillText('COMMODITY DESK', 60, 400);
    const mk = g.run ? g.run.market : null;
    COMMODITIES.forEach((c, i) => {
      const y = 425 + i * 46;
      ctx.font = 'bold 13px monospace';
      ctx.fillStyle = c.color;
      ctx.fillText(c.name.toUpperCase(), 60, y + 12);
      const hist = mk ? mk.history[c.id] : null;
      ctx.strokeStyle = c.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const H = hist || Array.from({ length: 20 }, (_, k) => c.base * (1 + 0.2 * Math.sin(k * 0.5 + i)));
      H.forEach((v, k) => {
        const px = 150 + k * 6, py = y + 24 - Math.min(24, v / (c.base * 2) * 24);
        k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.fillStyle = '#c8c0b0';
      ctx.fillText(`$${(H[H.length - 1]).toFixed(1)}`, 150 + H.length * 6 + 10, y + 16);
    });

    // Right column: loadout + toggles + descend.
    const rx = 760;
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#c8c0b0';
    ctx.fillText('NEXT SUBSIDIARY (equity $60 + revolver $40)', rx, 160);
    const rows = [
      { id: 'bombs', label: `Blasting charges: ${g.holdco.loadout.bombs}  ($${ECON.bombCost} ea)` },
      { id: 'ropes', label: `Climbing ropes:   ${g.holdco.loadout.ropes}  ($${ECON.ropeCost} ea)` },
      { id: 'insurance', label: `Run insurance: ${g.holdco.insureNext ? 'YES' : 'no'}  ($${ECON.insurancePremium}, halves the write-off)` },
      { id: 'junior1', label: `P1 Junior Miner mode: ${g.holdco.junior[0] ? 'ON' : 'off'}` },
      { id: 'junior2', label: `P2 Junior Miner mode: ${g.holdco.junior[1] ? 'ON' : 'off'}` },
      { id: 'descend', label: '⛏  DESCEND (incorporate & go)' },
    ];
    rows.forEach((r, i) => {
      const sel = items[this.officeIdx] && items[this.officeIdx].id === r.id;
      ctx.font = r.id === 'descend' ? 'bold 20px monospace' : 'bold 15px monospace';
      ctx.fillStyle = sel ? '#e8c33a' : r.id === 'descend' ? '#7ec850' : '#a8a096';
      ctx.fillText((sel ? '▶ ' : '  ') + r.label, rx, 196 + i * 38 + (r.id === 'descend' ? 14 : 0));
    });
    const cost = g.holdco.loadout.bombs * ECON.bombCost + g.holdco.loadout.ropes * ECON.ropeCost + (g.holdco.insureNext ? ECON.insurancePremium : 0);
    ctx.font = '13px monospace';
    ctx.fillStyle = cost > 100 ? '#e05c5c' : '#8a8a96';
    ctx.fillText(`loadout cost: $${cost} of $100 starting cash`, rx, 456);
    // Co-op status.
    ctx.fillStyle = g.input.deviceFor(1) ? '#7ec850' : '#8a8a96';
    ctx.fillText(g.input.deviceFor(1) ? `P2 on shift: ${g.input.deviceFor(1).label}` : 'P2: press JUMP on a free device to join', rx, 490);
    ctx.fillStyle = '#8a8a96';
    ctx.fillText(`P1: ${g.input.deviceFor(0) ? g.input.deviceFor(0).label : '—'}`, rx, 510);

    this.hint(ctx, VIEW_H - 30, `↑↓ browse · ←→ adjust · ${g.input.glyph('confirm')} buy/toggle/descend · ${g.input.glyph('back')} title`);
  }

  renderQuarter(ctx) {
    const g = this.g, led = g.run.ledger;
    const st = led.statement();
    ctx.fillStyle = 'rgba(12,10,14,0.92)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const x = VIEW_W / 2 - 260, y = 90;
    ctx.fillStyle = '#f5f0e0';
    ctx.fillRect(x, y, 520, 500);
    ctx.fillStyle = '#2a2622';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('QUARTER CLOSE', VIEW_W / 2, y + 40);
    ctx.font = '13px monospace';
    ctx.fillText(`${LEVEL_NAMES[Math.floor(g.run.levelIndex / 4)][g.run.levelIndex % 4]} — unaudited, obviously`, VIEW_W / 2, y + 62);
    let yy = y + 100;
    const line = (label, amt, bold, color) => {
      ctx.font = (bold ? 'bold ' : '') + '15px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = color || '#2a2622';
      ctx.fillText(label, x + 40, yy);
      ctx.textAlign = 'right';
      ctx.fillText(`$${amt.toFixed(1)}`, x + 480, yy);
      yy += 24;
    };
    line('Revenue', st.revenue, true, '#2a7a3a');
    for (const e of st.expenses) line('  ' + e.name, -e.amt, false, '#8a3a2a');
    yy += 6;
    line('NET INCOME', st.netIncome, true, st.netIncome >= 0 ? '#2a7a3a' : '#a52a2a');
    yy += 8;
    line('Cash position', st.cash, true, st.cash >= 0 ? '#2a2622' : '#a52a2a');
    line('Revolver outstanding', -st.revolver, false, '#5a5652');
    yy += 14;
    ctx.font = 'italic 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5a5652';
    this.wrapText(ctx, '“' + this.quarterLine + '”', VIEW_W / 2, yy, 440, 18);
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = '#2a2622';
    ctx.fillText(`continuing in ${Math.ceil(this.quarterT)}… (confirm to skip)`, VIEW_W / 2, y + 470);
  }

  renderEnd(ctx, won) {
    const g = this.g, run = g.run;
    ctx.fillStyle = won ? '#1c2418' : '#201a1a';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const x = VIEW_W / 2 - 300, y = 60;
    ctx.fillStyle = '#f5f0e0';
    ctx.fillRect(x, y, 600, 560);
    ctx.strokeStyle = won ? '#7ec850' : '#a52a2a';
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 8, y + 8, 584, 544);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2a2622';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(won ? '★ SOLVENT EXIT ★' : 'NOTICE OF LIQUIDATION', VIEW_W / 2, y + 56);
    ctx.font = '13px monospace';
    ctx.fillText(won ? 'Subsidiary wound up VOLUNTARILY. Unheard of.' : 'In the matter of your subsidiary (in receivership):', VIEW_W / 2, y + 82);

    let yy = y + 124;
    ctx.font = 'bold 15px monospace';
    if (!won && run.cause) {
      ctx.fillStyle = '#a52a2a';
      this.wrapText(ctx, DEATH_CAUSES[run.cause] || 'Cause of wind-up: circumstances.', VIEW_W / 2, yy, 520, 20);
      yy += 44;
    }
    const led = run.ledger;
    const rows = [
      ['Levels reached', `${run.levelIndex + 1} / 16`],
      ['Ore banked', `${run.stats.oreBanked} chunks ($${run.stats.oreValue.toFixed(0)})`],
      ['Blasting charges expensed', `${run.stats.bombsUsed}`],
      ['Safety incidents', `${run.stats.damage} HP ($${(run.stats.damage * ECON.safetyPerHP).toFixed(0)})`],
      ['Miners rescued', `${run.stats.rescues}`],
      ['Net income (final)', `$${led.netIncome().toFixed(1)}`],
      ['Cash returned to holdco', `$${Math.max(0, led.cash()).toFixed(1)}`],
      ['Holdco book value', `$${g.bookValue().toFixed(0)}`],
      ['Run seed', `${run.seed}`],
    ];
    ctx.font = '14px monospace';
    for (const [k, v] of rows) {
      ctx.textAlign = 'left'; ctx.fillStyle = '#5a5652';
      ctx.fillText(k, x + 60, yy);
      ctx.textAlign = 'right'; ctx.fillStyle = '#2a2622';
      ctx.fillText(v, x + 540, yy);
      yy += 26;
    }
    yy += 12;
    ctx.font = 'italic 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5a5652';
    this.wrapText(ctx, '“' + this.endLine + '”', VIEW_W / 2, yy, 500, 19);
    ctx.font = 'bold 15px monospace';
    ctx.fillStyle = '#2a2622';
    ctx.fillText('press confirm — the holdco is already drafting the next one', VIEW_W / 2, y + 530);
  }

  wrapText(ctx, str, cx, y, maxW, lh) {
    const words = str.split(' ');
    let line = '', yy = y;
    for (const w2 of words) {
      const test = line ? line + ' ' + w2 : w2;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, cx, yy);
        line = w2; yy += lh;
      } else line = test;
    }
    if (line) ctx.fillText(line, cx, yy);
    return yy;
  }
}
