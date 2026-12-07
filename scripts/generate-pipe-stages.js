#!/usr/bin/env node
/*
 * Builds the 20 Pipe Flow stages into games/pipe-flow/stages.json.
 *
 *   node scripts/generate-pipe-stages.js
 *
 * A stage starts as a random pipe tree that grows from the water source (left edge) and
 * ends in exactly `drains` dead ends. The tree is then scrambled by rotating each pipe.
 * Par is the number of clicks needed to turn the scrambled pipes back into the tree.
 * Fixed pipes and decoy pipes are never rotated.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", "games", "pipe-flow", "stages.json");
// Bits: N=1, E=2, S=4, W=8. Clockwise rotation moves each bit one step: N→E→S→W→N.
const N = 1;
const E = 2;
const S = 4;
const W = 8;
const DIRS = [
  { bit: N, dr: -1, dc: 0 },
  { bit: E, dr: 0, dc: 1 },
  { bit: S, dr: 1, dc: 0 },
  { bit: W, dr: 0, dc: -1 },
];

const rotate = (mask, turns = 1) => {
  let m = mask;
  for (let t = 0; t < turns; t++) m = ((m << 1) | (m >> 3)) & 15;
  return m;
};
const opposite = (bit) => rotate(bit, 2);
const bitCount = (m) => [1, 2, 4, 8].filter((b) => m & b).length;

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

function parametersFor(stage) {
  const size = Math.min(3 + Math.floor((stage - 1) / 3), 7);
  const drains = Math.min(2 + Math.floor((stage - 1) / 3), 8);
  const locked = stage >= 14 ? 0.25 : stage >= 7 ? 0.12 : 0;
  const decoy = stage >= 10 ? 0.18 : 0;
  return { size, drains, locked, decoy };
}

function growTree(size, drains, rand) {
  const cells = size * size;
  const root = Math.floor(rand() * size) * size;
  const adj = new Map([[root, []]]);
  const inTree = new Set([root]);
  const link = (a, b) => {
    adj.get(a).push(b);
    adj.set(b, [a]);
    inTree.add(b);
  };
  const leaves = () => [...inTree].filter((x) => x !== root && adj.get(x).length === 1);
  const target = Math.floor(cells * (0.35 + rand() * 0.25));
  const openNeighbours = (u) => [N, E, S, W].map((b) => neighbour(u, b, size)).filter((v) => v !== null && !inTree.has(v));
  let guard = 0;
  while ((inTree.size < target || leaves().length !== drains) && guard++ < 5000) {
    const leafCount = leaves().length;
    // Once the drain count is reached, only grow from dead ends so it stays exact.
    const candidates = [...inTree].filter((u) => {
      if (!openNeighbours(u).length) return false;
      const isLeaf = u !== root && adj.get(u).length === 1;
      return leafCount < drains || isLeaf;
    });
    if (!candidates.length) break;
    const u = candidates[Math.floor(rand() * candidates.length)];
    const free = openNeighbours(u);
    link(u, free[Math.floor(rand() * free.length)]);
  }
  return { root, adj, leavesCount: leaves().length };
}

function neighbour(p, bit, size) {
  const r = Math.floor(p / size);
  const c = p % size;
  const d = DIRS.find((x) => x.bit === bit);
  const nr = r + d.dr;
  const nc = c + d.dc;
  if (nr < 0 || nc < 0 || nr >= size || nc >= size) return null;
  return nr * size + nc;
}

function generateStage(stage, index) {
  const { size, drains, locked, decoy } = parametersFor(stage);
  const rand = prng(7919 * stage + 101);
  for (let attempt = 0; attempt < 20000; attempt++) {
    const tree = growTree(size, drains, rand);
    if (tree.leavesCount !== drains) continue;
    const total = size * size;
    const solution = new Array(total).fill(0);
    const { root, adj } = tree;
    // Root mask: the water inlet (W) plus its connections.
    for (const [cell, nbrs] of adj) {
      for (const other of nbrs) {
        const bit = DIRS.find((d) => neighbour(cell, d.bit, size) === other).bit;
        solution[cell] |= bit;
      }
    }
    solution[root] |= W;
    const network = solution.map((m) => m !== 0);
    const isLeaf = (p) => p !== root && bitCount(solution[p]) === 1;
    // Only the dead ends are drains; a leaf that is not a dead end would be a bug.
    const drainCells = [];
    for (let p = 0; p < total; p++) if (network[p] && isLeaf(p)) drainCells.push(p);
    if (drainCells.length !== drains) continue;

    // Scramble and record the clicks needed to undo the scramble.
    const start = solution.slice();
    const fixed = new Array(total).fill(false);
    let par = 0;
    let decoys = 0;
    for (let p = 0; p < total; p++) {
      if (!network[p]) {
        if (rand() < decoy) {
          // Decorative pipe that is not connected to anything: fixed and dry.
          const kinds = [5, 10, 7, 13, 11, 14];
          start[p] = kinds[Math.floor(rand() * kinds.length)];
          fixed[p] = true;
          decoys++;
        }
        continue;
      }
      if (p === root || solution[p] === 15 || rand() < locked) {
        fixed[p] = true;
        start[p] = solution[p];
        continue;
      }
      const turns = Math.floor(rand() * 4);
      start[p] = rotate(solution[p], turns);
      for (let k = 0; k < 4; k++) {
        if (rotate(start[p], k) === solution[p]) {
          par += k;
          break;
        }
      }
    }
    // Reject boards that start solved, since there is nothing to do.
    if (par === 0) continue;

    return {
      stage,
      size,
      root,
      drains: drainCells,
      par,
      decoys,
      start,
      solution,
      fixed,
      attempts: attempt + 1,
    };
  }
  throw new Error(`stage ${stage}: no pipe layout found`);
}

const stages = [];
for (let s = 1; s <= 20; s++) {
  const built = generateStage(s, s - 1);
  console.log(`stage ${s}: ${built.size}x${built.size}, drains ${built.drains.length}, par ${built.par}, decoys ${built.decoys}, fixed ${built.fixed.filter(Boolean).length - built.decoys}`);
  stages.push(built);
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ version: 1, stages }, null, 1) + "\n");
console.log(`wrote ${stages.length} stages to ${path.relative(process.cwd(), OUT)}`);
