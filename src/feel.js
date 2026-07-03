// feel.js — every movement constant in one place. This file IS the M1 gate:
// tune here, nowhere else. Units: pixels, seconds. Tile = 24px.

export const FEEL = {
  TILE: 24,

  // Run
  runAccel: 1400,
  runMax: 168,          // ~7 tiles/sec
  groundFriction: 1600,
  airAccel: 1000,
  airFriction: 200,
  crawlMax: 70,

  // Jump: variable height via early-release gravity boost
  jumpVel: -340,        // ~3.2 tile apex
  gravity: 1150,
  fallMax: 520,
  releaseGravityMult: 2.6, // extra gravity while rising with button released
  coyoteTime: 0.085,       // ~80ms
  jumpBuffer: 0.10,        // ~100ms

  // Ledge grab
  grabReach: 6,          // px past hand to detect ledge
  climbTime: 0.22,

  // Fall damage
  safeFallTiles: 4,
  fallDmgPerTile: 1,     // 1 HP per tile beyond safe

  // Ore weight: each carried ore chunk multiplies these
  weightSpeedPenalty: 0.045,  // -4.5% run speed per chunk
  weightJumpPenalty: 0.030,   // -3% jump velocity per chunk
  maxWeightPenalty: 0.45,     // floor at 55% mobility

  // Tools
  pickCooldown: 0.28,
  pickRange: 20,
  pickArc: 0.9,
  bombFuse: 3.0,
  bombRadius: 2.6,       // tiles
  bombThrow: 260,
  ropeLength: 8,         // tiles

  // Mount (pit pony)
  ponyMax: 230,
  ponyJumpVel: -400,

  // Camera
  camLerp: 6,
  coopZoomMin: 0.72,

  // Misc
  invulnTime: 1.0,
  carrySlow: 0.85,       // carrying miner/stretcher
};
