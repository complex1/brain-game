#!/usr/bin/env node
/*
 * Builds the 20 Ricochet Robots stages into games/ricochet-robots/stages.json.
 *
 *   node scripts/generate-ricochet-stages.js
 *
 * Each stage is generated from a fixed seed, so re-running gives the same file.
 * A board is kept only when the shortest solution (par) falls inside the stage's
 * range; the search is an exact breadth-first search over robot positions.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", "games", "ricochet-robots", "stages.json");
const COLOURS = ["red", "blue", "green", "yellow"];
// Directions: [dr, dc, name]
const DIRS = [
  [-1, 0, "up"],
  [1, 0, "down"],
  [0, -1, "left"],
  [0, 1, "right"],
];

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stage difficulty table. Bigger boards and more robots as the stages go on.
function parametersFor(stage) {
  const size = stage <= 4 ? 6 : stage <= 8 ? 8 : stage <= 14 ? 10 : 12;
  const robots = stage <= 4 ? 2 : stage <= 10 ? 3 : 4;
  // Par climbs in steps of about one move every four stages.
  const range = stage <= 4 ? [1, 2] : stage <= 8 ? [2, 3] : stage <= 12 ? [3, 4] : stage <= 16 ? [4, 5] : [5, 6];
  return { size, robots, range };
}

function makeBoard(size, rand) {
  const cells = size * size;
  // down[p] = wall on the south side of cell p; right[p] = wall on the east side.
  const down = new Uint8Array(cells);
  const right = new Uint8Array(cells);
  const p = 0.16;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const i = r * size + c;
      if (r < size - 1 && rand() < p) down[i] = 1;
      if (c < size - 1 && rand() < p) right[i] = 1;
    }
  }
  return { size, down, right };
}

// Can a robot at p (moving in direction d) step to the next cell?
function canStep(board, p, dr, dc) {
  const { size, down, right } = board;
  const r = Math.floor(p / size);
  const c = p % size;
  if (dr === -1) return r > 0 && !down[p - size];
  if (dr === 1) return r < size - 1 && !down[p];
  if (dc === -1) return c > 0 && !right[p - 1];
  return c < size - 1 && !right[p];
}

// Slide a robot as far as it goes. `others` are occupied cells.
function slide(board, p, dr, dc, occupied) {
  let at = p;
  const step = dr * board.size + dc;
  while (canStep(board, at, dr, dc)) {
    const next = at + step;
    if (occupied.has(next)) break;
    at = next;
  }
  return at;
}

// Exact shortest solution by breadth-first search. Returns the number of moves or -1.
function par(board, robots, target, limit) {
  const start = robots.slice();
  const goal = (state) => state[target.robot] === target.cell;
  if (goal(start)) return 0;
  const key = (state) => state.join(",");
  const seen = new Set([key(start)]);
  let frontier = [start];
  for (let depth = 1; depth <= limit; depth++) {
    const next = [];
    for (const state of frontier) {
      const occupied = new Set(state);
      for (let k = 0; k < state.length; k++) {
        for (const [dr, dc] of DIRS) {
          const to = slide(board, state[k], dr, dc, new Set([...occupied].filter((x) => x !== state[k])));
          if (to === state[k]) continue;
          const child = state.slice();
          child[k] = to;
          if (goal(child)) return depth;
          const id = key(child);
          if (!seen.has(id)) {
            seen.add(id);
            next.push(child);
          }
        }
      }
    }
    frontier = next;
    if (!frontier.length) break;
  }
  return -1;
}

function generateStage(stage, index) {
  const { size, robots: count, range } = parametersFor(stage);
  const rand = prng(1009 * stage + 17);
  for (let attempt = 0; attempt < 200000; attempt++) {
    const board = makeBoard(size, rand);
    const used = new Set();
    const pick = () => {
      let cell;
      do cell = Math.floor(rand() * size * size);
      while (used.has(cell));
      used.add(cell);
      return cell;
    };
    const robots = Array.from({ length: count }, pick);
    const targetCell = pick();
    const targetRobot = Math.floor(rand() * count);
    // Keep the target robot off the target cell so the start is never solved.
    if (robots[targetRobot] === targetCell) continue;
    const found = par(board, robots, { robot: targetRobot, cell: targetCell }, range[1] + 1);
    if (found < range[0] || found > range[1]) continue;
    return {
      stage: index + 1,
      size,
      par: found,
      walls: { down: Array.from(board.down), right: Array.from(board.right) },
      robots: robots.map((cell, k) => ({ id: COLOURS[k], cell })),
      target: { robot: targetRobot, cell: targetCell },
      attempts: attempt + 1,
    };
  }
  throw new Error(`stage ${stage}: no board found in range ${range}`);
}

const stages = [];
for (let s = 1; s <= 20; s++) {
  const built = generateStage(s, s - 1);
  console.log(`stage ${s}: size ${built.size}, robots ${built.robots.length}, par ${built.par} (after ${built.attempts} boards)`);
  stages.push(built);
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ version: 1, colours: COLOURS, stages }, null, 1) + "\n");
console.log(`wrote ${stages.length} stages to ${path.relative(process.cwd(), OUT)}`);
