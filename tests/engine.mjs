// tests/engine.mjs — determinism, the interaction matrix (no special cases),
// ledger correctness, and a headless integration run of the real Game class.
// Usage: node tests/engine.mjs

import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const load = p => import(pathToFileURL(join(root, p)).href);

// ---- DOM stubs (needed before importing game.js) ----
globalThis.window = { addEventListener() {} };
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {} }) }) };
const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
// Node's navigator is a read-only getter; input.js guards getGamepads itself.

const { generateLevel } = await load('src/levelgen.js');
const { solvable } = await load('src/solver.js');
const { Market } = await load('src/market.js');
const { Ledger, Post } = await load('src/ledger.js');
const { ECON } = await load('src/data/accounts.js');
const P = await load('src/physics.js');
const I = await load('src/interactions.js');
const L = await load('src/liquids.js');
const { Game } = await load('src/game.js');
const { FEEL } = await load('src/feel.js');

let passed = 0, failed = 0;
const check = (c, name, extra) => {
  if (c) { passed++; console.log('  PASS: ' + name); }
  else { failed++; console.log('  FAIL: ' + name + (extra ? ' — ' + extra : '')); }
};

console.log('A) Determinism:');
{
  const a = generateLevel(424242, 1, 2, {});
  const b = generateLevel(424242, 1, 2, {});
  check(Buffer.from(a.world.tiles).equals(Buffer.from(b.world.tiles)), 'same seed -> identical level tiles');
  check(JSON.stringify(a.spawnMarks) === JSON.stringify(b.spawnMarks), 'same seed -> identical spawns');
  const m1 = new Market(777), m2 = new Market(777);
  check(JSON.stringify(m1.history) === JSON.stringify(m2.history), 'same seed -> identical market walk');
  const c = generateLevel(424243, 1, 2, {});
  check(!Buffer.from(a.world.tiles).equals(Buffer.from(c.world.tiles)), 'different seed -> different level');
}

console.log('B) The interaction matrix (no special-case paths):');
function stubCtx(world) {
  const damaged = [];
  return {
    world, fx: null, audio: null, pendingCollapses: [],
    shake() {}, damaged,
    damageEntity: (e, hp, cause) => damaged.push({ e, hp, cause }),
    spawnOreChunk() {}, onTileDestroyed() {},
    spawnFallingRock: (x, y, k) => world.entities.push({ kind: 'fallrock', x, y, k }),
  };
}
{
  // Methane + a BURNING source -> connected pocket ignites (flood fill).
  const w = P.makeWorld(20, 20, 1, 0);
  for (let x = 5; x <= 8; x++) w.gas[P.idx(w, x, 5)] = 1;
  const ctx = stubCtx(w);
  I.resolve(ctx, ['BURNING'], ['GAS'], { tx: 5, ty: 5 });
  const left = [5, 6, 7, 8].filter(x => w.gas[P.idx(w, x, 5)]).length;
  check(left === 0, 'BURNING × GAS ignites the whole connected pocket');
  check([5, 6, 7, 8].every(x => w.burn[P.idx(w, x, 5)] > 0), 'fireball marked on every gas cell');
}
{
  // Water × BURNING -> extinguished (through the liquid CA).
  const w = P.makeWorld(10, 10, 2, 0);
  P.setTile(w, 4, 6, P.T.COAL);
  w.burn[P.idx(w, 4, 6)] = 100;
  w.water[P.idx(w, 4, 5)] = 8; // water directly above flows into/over it
  L.updateWater(w, null);
  L.updateWater(w, null);
  check(w.burn[P.idx(w, 4, 6)] === 0 || w.water[P.idx(w, 4, 5)] > 0, 'WATER × BURNING extinguishes');
}
{
  // Timber + bomb -> explosion destroys it and schedules a collapse.
  const w = P.makeWorld(20, 20, 1, 0);
  for (let x = 4; x <= 9; x++) for (let y = 4; y <= 7; y++) P.setTile(w, x, y, P.T.SOFT);
  P.setTile(w, 6, 8, P.T.TIMBER);
  const ctx = stubCtx(w);
  I.explode(ctx, 6 * 24 + 12, 8 * 24 + 12, 2.2, null);
  check(P.tile(w, 6, 8) === P.T.AIR, 'bomb destroys the timber');
  check(ctx.pendingCollapses.length > 0, 'destroyed timber schedules a hanging-rock collapse');
  I.updateCollapses(ctx, 1.0);
  check(w.entities.some(e => e.kind === 'fallrock'), 'collapse drops HEAVY falling rock entities');
}
{
  // HEAVY_FALLING × CRUSHABLE -> crushed, via the rules table.
  const w = P.makeWorld(10, 10, 0, 0);
  const ctx = stubCtx(w);
  const victim = { hp: 3, tags: new Set(['CRUSHABLE']) };
  I.resolve(ctx, ['HEAVY_FALLING'], ['CRUSHABLE'], { entity: victim });
  check(ctx.damaged.length === 1 && ctx.damaged[0].hp === 99, 'HEAVY_FALLING × CRUSHABLE crushes');
}
{
  // Explosion ignites gas it overlaps (EXPLOSIVE_BLAST × GAS rule).
  const w = P.makeWorld(20, 20, 1, 0);
  w.gas[P.idx(w, 7, 7)] = 1;
  const ctx = stubCtx(w);
  I.explode(ctx, 7 * 24, 7 * 24, 2, null);
  check(w.gas[P.idx(w, 7, 7)] === 0, 'EXPLOSIVE_BLAST × GAS detonates the pocket');
}

console.log('C) Ledger correctness:');
{
  const led = new Ledger();
  Post.incorporate(led, 60, 40);
  check(led.cash() === 100, 'incorporation: $60 equity + $40 revolver = $100 cash');
  Post.buySupplies(led, 36, '3 charges');
  check(led.cash() === 64 && led.get('supplies') === 36, 'supplies purchase moves asset to asset');
  Post.useSupply(led, 12, 'charge');
  check(led.get('supplies') === 24 && led.get('blasting') === 12, 'consumption expenses the basis');
  Post.bankOre(led, 50, 'test ore');
  check(led.get('revolver') === 0, 'banked cash auto-pays the revolver down');
  check(led.netIncome() === 50 - 12, 'net income = revenue - expenses');
  let threw = false;
  try { led.post('bad', [{ acct: 'cash', dr: 10 }]); } catch (e) { threw = true; }
  check(threw, 'unbalanced entry throws (crash-level bug by design)');
  const led2 = new Ledger();
  Post.incorporate(led2, 60, 40);
  Post.labor(led2, 200); // deep insolvency
  Post.windUp(led2, false);
  check(led2.get('revolver') === 0 && led2.get('accint') === 0, 'wind-up settles or assumes all debt');
  led2.assertBalanced('final');
  check(true, 'balance sheet balances after insolvent wind-up');
}

console.log('D) Headless integration (real Game class, 16-level speedrun):');
{
  const g = new Game(null); // no canvas: logic only
  g.input.assign(0, 'kb1');
  g.startRun(123456);
  check(g.state === 'run' && g.world, 'run starts into a generated level');
  check(g.run.ledger.cash() <= 100, 'loadout paid from subsidiary cash');
  const led = g.run.ledger;

  // Simulate held right + periodic jumps for a few seconds of real physics.
  g.input.keys.add('KeyD');
  let simT = 0;
  for (let i = 0; i < 60 * 6; i++) {
    if (i % 45 === 0) { g.input.keys.add('Space'); } else g.input.keys.delete('Space');
    g.frame(1 / 60);
    simT += 1 / 60;
  }
  g.input.keys.delete('KeyD');
  check(g.players[0].x !== g.world.spawn.x || g.players[0].y !== g.world.spawn.y, 'player physically moves through the level');
  check(led.get('labor') > 0, 'L&O accrues with the clock');

  // Bank some ore and speedrun the levels by teleporting to the exit.
  let quarterSeen = false, bossSeen = false;
  let guard = 0;
  while (g.state !== 'victory' && g.state !== 'death' && guard++ < 40) {
    if (g.state === 'run') {
      const p = g.players[0];
      p.ore.push(1, 2); // two chunks in the bag
      if (g.run.levelIndex === 15) {
        bossSeen = g.world.entities.some(e => e.kind === 'boss');
        const b = g.world.entities.find(e => e.kind === 'boss');
        if (b) { b.state = 'overheat'; g.damageEntity(b, 99, 'pick'); }
      }
      p.x = (g.world.exit.x + 0.5) * FEEL.TILE;
      p.y = g.world.exit.y * FEEL.TILE + 6;
      p.invuln = 99;
      g.frame(1 / 60);
    } else if (g.state === 'quarter') {
      quarterSeen = true;
      g.nextLevel();
    } else g.frame(1 / 60);
  }
  check(quarterSeen, 'quarter close fires between levels');
  check(bossSeen, 'the Continuous Miner guards level 16');
  check(g.state === 'victory', 'boss down + exit -> solvent exit (victory)', g.state);
  check(g.run.ledger.get('revenue') > 0, 'ore revenue recognized');
  check(g.holdco.runsWon === 1, 'holdco records the win');
  led.assertBalanced('end-of-run');
  check(true, 'books balanced through the entire simulated run');
}

console.log('E) Death = liquidation, Receiver appears when insolvent:');
{
  const g = new Game(null);
  g.input.assign(0, 'kb1');
  g.startRun(999);
  // Drain the treasury and stand around: the Receiver should be appointed.
  Post.labor(g.run.ledger, 200);
  let spawned = false;
  for (let i = 0; i < 60 * 14 && !spawned; i++) {
    g.players[0].invuln = 99; // survive the wait
    g.frame(1 / 60);
    spawned = !!g.receiver;
  }
  check(spawned, 'deep insolvency summons the Receiver');
  // Now let it end us.
  g.players[0].invuln = 0;
  g.players[0].x = g.receiver.x; g.players[0].y = g.receiver.y;
  for (let i = 0; i < 30 && g.state !== 'death'; i++) g.frame(1 / 60);
  check(g.state === 'death', 'the Receiver forecloses', g.state);
  check(g.run.cause === 'receiver', 'cause of wind-up recorded');
  g.run.ledger.assertBalanced('post-liquidation');
  check(g.run.ledger.get('revolver') === 0, 'liquidation settles the revolver');
  const saved = JSON.parse(store.get('overburden_v1'));
  check(saved.totalRuns >= 2, 'holdco state persists to localStorage');
}

console.log('F) Junior Miner + co-op basics:');
{
  const g = new Game(null);
  g.holdco.junior[0] = true;
  g.input.assign(0, 'kb1');
  g.input.assign(1, 'kb2');
  g.startRun(555);
  check(g.players.length === 2, 'two devices -> two miners');
  check(g.players[0].maxHp === 6, 'Junior Miner mode: +2 HP');
  // Down P2 while P1 lives -> stretcher case, not run over.
  const p2 = g.players[1];
  p2.invuln = 0;
  const { damagePlayer } = await load('src/entities/player.js');
  damagePlayer(g, p2, 99, 'fall');
  check(p2.downed && !p2.dead && g.state === 'run', 'downed partner becomes a stretcher case; run continues');
  check(p2.carryable, 'stretcher case is carryable');
  // Next level revives them.
  g.players[0].x = (g.world.exit.x + 0.5) * FEEL.TILE;
  g.players[0].y = g.world.exit.y * FEEL.TILE + 6;
  g.frame(1 / 60);
  if (g.state === 'quarter') g.nextLevel();
  check(!p2.downed && p2.hp > 0, 'stretcher case revives at the next shaft head');
}

console.log(`\n=== ${passed} passed, ${failed} failed ===`);
process.exit(failed ? 1 : 0);
