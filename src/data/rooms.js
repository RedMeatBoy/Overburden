// data/rooms.js — room templates as 10×8 ASCII grids. Adding rooms is
// data-only. Types: SIDE (off-path), LR (corridor), LRD (path drops out the
// bottom), LRU (path lands from above — keep headroom clear).
// Chars:
//   . air     # soft rock   H hard rock   O ore-or-soft   ? 50% soft
//   T timber  L ladder      S spikes      C coal seam     G gas-chance void
//   P pot     E enemy       B boulder     * loose ore chunk
//   M trapped-miner chance  A assay pedestal chance  D depot chance
//   ~ water (flooded zone only; elsewhere becomes air)

export const ROOMS = {
  LR: [
    [
      '..........',
      '..........',
      '....?.....',
      '..??###...',
      '......... ',
      '#?..P..?##',
      '##O####O##',
      '##########',
    ].map(r => r.replace(' ', '.')),
    [
      '..........',
      '...HH.....',
      '..........',
      '?##....##?',
      '..........',
      '..E....P..',
      '####SS####',
      '##########',
    ],
    [
      '..........',
      '..........',
      '..######..',
      '..#OOOO#..',
      '..T....T..',
      '.....E....',
      '#?######?#',
      '##########',
    ],
    [
      '..........',
      '.......?..',
      '..??......',
      '.####L####',
      '.....L....',
      '..P..L..E.',
      '##?##L##?#',
      '##########',
    ],
  ],
  LRD: [
    [
      '..........',
      '..........',
      '...?##?...',
      '..........',
      '..#....#..',
      '..#.E..#..',
      '###....###',
      '###....###',
    ],
    [
      '..........',
      '..??......',
      '.....##O..',
      '.##.......',
      '......##..',
      '.P........',
      '####..####',
      '####..####',
    ],
    [
      '..........',
      '..........',
      '..T....T..',
      '..######..',
      '..O....O..',
      '..........',
      '##?....?##',
      '###....###',
    ],
  ],
  LRU: [
    [
      '..........',
      '..........',
      '..........',
      '.....E....',
      '..??..??..',
      '..........',
      '#?##..##?#',
      '##########',
    ],
    [
      '..........',
      '..........',
      '.P........',
      '.##L......',
      '...L...O##',
      '...L......',
      '###L##?###',
      '##########',
    ],
    [
      '..........',
      '..........',
      '..........',
      '..........',
      '.?#....#?.',
      '....EE....',
      '##??##??##',
      '##########',
    ],
  ],
  SIDE: [
    [
      '##########',
      '#OO....?##',
      '#?..P...##',
      '#....E..O#',
      '#O##..##O#',
      '#....P...#',
      '#?G....G?#',
      '##########',
    ],
    [
      '##########',
      '#........#',
      '#.D......#',
      '#.####...#',
      '#....#.*.#',
      '#..E.T.###',
      '#?##?#?##?',
      '##########',
    ],
    [
      '##########',
      '#?O?##?O?#',
      '#..M.....#',
      '#.###?##.#',
      '#..A.....#',
      '#.....B..#',
      '#?#?##?#?#',
      '##########',
    ],
    [
      '##########',
      '#C?....?C#',
      '#.C.PP.C.#',
      '#..####..#',
      '#..O..O..#',
      '#.E....E.#',
      '#?##??##?#',
      '##########',
    ],
    [
      '##########',
      '#..~~~~..#',
      '#.~~~~~~.#',
      '#?##~~##?#',
      '#O.~~~~.O#',
      '#..~~~~..#',
      '#?######?#',
      '##########',
    ],
  ],
};

// Zone flavor: substitution tweaks applied after template stamping.
// (levelgen consumes these; adding a zone = adding a row here.)
export const ZONE_FLAVOR = [
  { gasChance: 0.0, timberChance: 0.05, coalChance: 0.05, waterFill: false, dark: 0,    enemies: ['gull', 'rat', 'cart'] },
  { gasChance: 0.5, timberChance: 0.30, coalChance: 0.10, waterFill: false, dark: 0.72, enemies: ['rat', 'tommy', 'wisp', 'pony', 'drillbot'] },
  { gasChance: 0.15, timberChance: 0.20, coalChance: 0.05, waterFill: true, dark: 0.78, enemies: ['eel', 'rat', 'tommy', 'wisp'] },
  { gasChance: 0.35, timberChance: 0.15, coalChance: 0.45, waterFill: false, dark: 0.84, enemies: ['ashghoul', 'drillbot', 'wisp', 'rat'] },
];
