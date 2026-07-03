// input.js — device slots: kb1 (WASD+Space, J/K/L pick/bomb/rope, E interact),
// kb2 (arrows + numpad), Xbox pads (A jump, X pick, B bomb, Y rope, RB interact).
// Any device binds to a player slot via press-to-join. Pad loss pauses the run.

const PAD = { A: 0, B: 1, X: 2, Y: 3, RB: 5, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const DEAD = 0.18;

const KB = {
  kb1: {
    left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS',
    jump: 'Space', attack: 'KeyJ', bomb: 'KeyK', rope: 'KeyL', interact: 'KeyE',
    pause: 'Escape', label: 'WASD+JKL',
    glyphs: { jump: 'Space', attack: 'J', bomb: 'K', rope: 'L', interact: 'E', pause: 'Esc', confirm: 'Enter/Space', back: 'Esc' },
  },
  kb2: {
    left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown',
    jump: 'Numpad0', attack: 'Numpad1', bomb: 'Numpad2', rope: 'Numpad3', interact: 'NumpadEnter',
    pause: 'Escape', label: 'Arrows+Numpad',
    glyphs: { jump: 'Num0', attack: 'Num1', bomb: 'Num2', rope: 'Num3', interact: 'NumEnter', pause: 'Esc', confirm: 'Enter', back: 'Esc' },
  },
};
const PAD_GLYPHS = { jump: 'A', attack: 'X', bomb: 'B', rope: 'Y', interact: 'RB', pause: 'Start', confirm: 'A', back: 'B' };
const ACTS = ['left', 'right', 'up', 'down', 'jump', 'attack', 'bomb', 'rope', 'interact', 'pause'];

class Device {
  constructor(id, type, padIndex) {
    this.id = id; this.type = type; this.padIndex = padIndex;
    this.connected = true;
    this.state = {}; this.prev = {};
    for (const a of ACTS) { this.state[a] = false; this.prev[a] = false; }
    this.mx = 0; this.my = 0;
  }
  pressed(a) { return this.state[a] && !this.prev[a]; }
  glyph(a) { return this.type === 'kb' ? (KB[this.id].glyphs[a] || a) : (PAD_GLYPHS[a] || a); }
  get label() { return this.type === 'kb' ? KB[this.id].label : 'Controller ' + (this.padIndex + 1); }
}

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.devices = new Map([['kb1', new Device('kb1', 'kb')], ['kb2', new Device('kb2', 'kb')]]);
    this.slots = [null, null];
    window.addEventListener('keydown', e => {
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  update() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && !this.devices.has('pad' + i)) this.devices.set('pad' + i, new Device('pad' + i, 'pad', i));
    }
    for (const dev of this.devices.values()) {
      for (const a of ACTS) dev.prev[a] = dev.state[a];
      if (dev.type === 'kb') {
        const m = KB[dev.id];
        for (const a of ACTS) dev.state[a] = this.keys.has(m[a]);
        dev.mx = (dev.state.right ? 1 : 0) - (dev.state.left ? 1 : 0);
        dev.my = (dev.state.down ? 1 : 0) - (dev.state.up ? 1 : 0);
      } else {
        const gp = pads[dev.padIndex];
        if (!gp || !gp.connected) {
          dev.connected = false;
          for (const a of ACTS) dev.state[a] = false;
          dev.mx = 0; dev.my = 0;
          continue;
        }
        dev.connected = true;
        const bd = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
        let ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
        const mag = Math.hypot(ax, ay);
        if (mag < DEAD) { ax = 0; ay = 0; }
        else { const s = Math.min(1, (mag - DEAD) / (1 - DEAD)); ax = ax / mag * s; ay = ay / mag * s; }
        if (bd(PAD.LEFT)) ax = -1; if (bd(PAD.RIGHT)) ax = 1;
        if (bd(PAD.UP)) ay = -1; if (bd(PAD.DOWN)) ay = 1;
        dev.mx = ax; dev.my = ay;
        dev.state.left = ax < -0.4; dev.state.right = ax > 0.4;
        dev.state.up = ay < -0.4; dev.state.down = ay > 0.4;
        dev.state.jump = bd(PAD.A);
        dev.state.attack = bd(PAD.X);
        dev.state.bomb = bd(PAD.B);
        dev.state.rope = bd(PAD.Y);
        dev.state.interact = bd(PAD.RB);
        dev.state.pause = bd(PAD.START);
      }
    }
  }

  assign(slot, id) {
    const other = 1 - slot;
    if (this.slots[other] === id) this.slots[other] = null;
    this.slots[slot] = id;
  }
  deviceFor(slot) { return this.slots[slot] ? this.devices.get(this.slots[slot]) : null; }
  joinPress(excludeSlot) {
    for (const dev of this.devices.values()) {
      if (!dev.connected || this.slots.includes(dev.id)) continue;
      if (dev.pressed('jump') || (dev.type === 'pad' && dev.pressed('pause'))) return dev.id;
    }
    return null;
  }
  // Per-slot frame snapshot for the player update.
  frame(slot) {
    const d = this.deviceFor(slot);
    if (!d || !d.connected) {
      return { mx: 0, my: 0, jump: false, jumpP: false, attackP: false, bombP: false, ropeP: false, interactP: false };
    }
    return {
      mx: d.mx, my: d.my,
      jump: d.state.jump, jumpP: d.pressed('jump'),
      attackP: d.pressed('attack'), bombP: d.pressed('bomb'),
      ropeP: d.pressed('rope'), interactP: d.pressed('interact'),
    };
  }
  anyPressed(a) {
    for (const dev of this.devices.values()) if (dev.connected && dev.pressed(a)) return true;
    return false;
  }
  assignedPressed(a) {
    for (const id of this.slots) {
      if (!id) continue;
      const d = this.devices.get(id);
      if (d && d.connected && d.pressed(a)) return true;
    }
    return false;
  }
  menuDevice() {
    // First assigned device, else kb1 (menus always reachable).
    return this.deviceFor(0) || this.deviceFor(1) || this.devices.get('kb1');
  }
  menuPressed(a) {
    for (const dev of this.devices.values()) {
      if (!dev.connected) continue;
      if (a === 'confirm' && (dev.pressed('jump') || (dev.type === 'kb' && this.keys.has('Enter') && !this._entPrev))) return true;
      if (a === 'back' && (dev.pressed('bomb') || dev.pressed('pause'))) return true;
      if (dev.pressed(a)) return true;
    }
    return false;
  }
  disconnectedSlot() {
    for (let s = 0; s < 2; s++) {
      const d = this.deviceFor(s);
      if (d && d.type === 'pad' && !d.connected) return s;
    }
    return -1;
  }
  glyph(action) {
    const d = this.menuDevice();
    return d ? d.glyph(action) : action;
  }
}
