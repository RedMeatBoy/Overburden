// tools/validate.js — generation acceptance: 1,000 consecutive levels per
// zone must pass the headless solvability validator, have exit + entrance,
// and never spawn gas adjacent to the entrance.
//
// Usage: node tools/validate.js [perZone=1000]

import { generateLevel } from '../src/levelgen.js';
import { solvable } from '../src/solver.js';
import { T, tile, idx } from '../src/physics.js';

const PER = parseInt(process.argv[2], 10) || 1000;
let fail = 0, attempts = 0;
const t0 = Date.now();

for (let zone = 0; zone < 4; zone++) {
  for (let i = 0; i < PER; i++) {
    const seed = (zone * 1_000_003 + i * 37 + 1) >>> 0;
    const { world } = generateLevel(seed, zone, i % 4, {});
    attempts += world.attempts || 1;
    let entrance = null, exit = null;
    for (let y = 0; y < world.H; y++) for (let x = 0; x < world.W; x++) {
      if (tile(world, x, y) === T.ENTRANCE) entrance = [x, y];
      if (tile(world, x, y) === T.EXIT) exit = [x, y];
    }
    const problems = [];
    if (!entrance) problems.push('no entrance');
    if (!exit) problems.push('no exit chute');
    if (!solvable(world)) problems.push('unsolvable');
    if (entrance) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const x = entrance[0] + dx, y = entrance[1] + dy;
        if (x >= 0 && y >= 0 && x < world.W && y < world.H && world.gas[idx(world, x, y)]) {
          problems.push('gas adjacent to entrance');
        }
      }
    }
    if (problems.length) {
      fail++;
      console.error(`zone ${zone} seed ${seed}: ${problems.join(', ')}`);
      if (fail > 10) { console.error('...too many failures, stopping'); process.exit(1); }
    }
  }
  console.log(`zone ${zone + 1}: ${PER}/${PER - fail} passed`);
}

console.log(`\n${PER * 4} levels, ${fail} failures, avg gen attempts ${(attempts / (PER * 4)).toFixed(2)}, ${Date.now() - t0}ms`);
process.exit(fail ? 1 : 0);
