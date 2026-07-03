// fx.js — particles, floating text, screen shake, explosion flashes, and the
// draft particles that hint at secret walls. Pooled-ish (capped arrays).

export class FX {
  constructor() {
    this.parts = [];
    this.texts = [];
    this.trauma = 0;
    this.shakeX = 0; this.shakeY = 0;
    this.shakeEnabled = true;
    this.flash = 0;
  }
  clear() { this.parts.length = 0; this.texts.length = 0; this.trauma = 0; this.flash = 0; }
  shake(n) { this.trauma = Math.min(1, this.trauma + n); }

  burst(x, y, kind, count) {
    if (this.parts.length > 500) return;
    const conf = {
      dust:  { colors: ['#a89880', '#c0b098', '#8a7a66'], sp: 50, life: 0.5, size: 3, grav: 60 },
      spark: { colors: ['#fff2b0', '#ffd966', '#fff'], sp: 140, life: 0.3, size: 2, grav: 200 },
      fire:  { colors: ['#ffb350', '#ff8433', '#ffe08a'], sp: 40, life: 0.5, size: 4, grav: -80 },
      steam: { colors: ['#e8f0f5', '#cfe0ea'], sp: 30, life: 0.7, size: 4, grav: -100 },
      shard: { colors: ['#b58a5a', '#8a6540'], sp: 120, life: 0.6, size: 3, grav: 300 },
      paper: { colors: ['#f0f0f0', '#e0e5ea'], sp: 20, life: 1.2, size: 3, grav: 20 },
      draft: { colors: ['#d8e8f0'], sp: 12, life: 1.4, size: 2, grav: -18 },
      cash:  { colors: ['#7ec850', '#a8e070'], sp: 80, life: 0.7, size: 3, grav: -60 },
      splash:{ colors: ['#6ab8e8', '#9ad4f0'], sp: 90, life: 0.5, size: 3, grav: 260 },
    }[kind] || { colors: ['#fff'], sp: 60, life: 0.5, size: 3, grav: 100 };
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = conf.sp * (0.4 + Math.random());
      this.parts.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - conf.sp * 0.3,
        life: conf.life * (0.6 + Math.random() * 0.7), maxLife: conf.life,
        size: conf.size * (0.6 + Math.random() * 0.8),
        color: conf.colors[Math.floor(Math.random() * conf.colors.length)],
        grav: conf.grav, kind,
      });
    }
  }
  explosion(x, y, r) {
    this.flash = 0.18;
    this.burst(x, y, 'fire', 14);
    this.burst(x, y, 'dust', 12);
    this.burst(x, y, 'spark', 10);
    this.parts.push({ x, y, vx: 0, vy: 0, life: 0.25, maxLife: 0.25, size: r, color: '#fff2b0', grav: 0, kind: 'ring' });
  }
  text(x, y, str, color, size) {
    if (this.texts.length > 40) this.texts.shift();
    this.texts.push({ x, y, str, color: color || '#fff', size: size || 12, life: 1, vy: -30 });
  }
  update(dt) {
    this.flash = Math.max(0, this.flash - dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    if (this.shakeEnabled && this.trauma > 0) {
      const m = this.trauma * this.trauma * 10;
      this.shakeX = (Math.random() - 0.5) * 2 * m;
      this.shakeY = (Math.random() - 0.5) * 2 * m;
    } else { this.shakeX = 0; this.shakeY = 0; }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= (1 - 1.5 * dt);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) { this.texts.splice(i, 1); continue; }
      t.y += t.vy * dt;
      t.vy *= (1 - 2 * dt);
    }
  }
  render(ctx) {
    for (const p of this.parts) {
      const a = Math.min(1, p.life / p.maxLife * 2);
      ctx.globalAlpha = a;
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        const t = 1 - p.life / p.maxLife;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.3 + t), 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      ctx.globalAlpha = Math.min(1, t.life * 2.5);
      ctx.font = `bold ${t.size}px monospace`;
      ctx.strokeStyle = 'rgba(20,15,10,0.7)';
      ctx.lineWidth = 3;
      ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }
}
