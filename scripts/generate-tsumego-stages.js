#!/usr/bin/env node
/*
 * Builds the 20 Tsumego stages into games/tsumego/stages.json.
 *
 *   node scripts/generate-tsumego-stages.js
 *
 * Each stage is a capture problem: a white group sits near the corner, Black has a few
 * stones around it, and Black is to move. The solver proves the fewest Black moves that
 * capture every white stone whatever White does (par). A position is kept only when par
 * falls inside the stage's band. Positions are seeded per stage, so the file is stable.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", "games", "tsumego", "stages.json");
// The game file exposes its pure logic when there is no DOM.
globalThis.GameSettings = {};
require(path.join(__dirname, "..", "games", "tsumego", "game.js"));
const T = globalThis.__tsumego;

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
  const size = stage <= 10 ? 5 : 7;
  const band = stage <= 4 ? [1, 1] : stage <= 8 ? [2, 2] : stage <= 12 ? [2, 3] : stage <= 16 ? [3, 3] : [3, 4];
  const whites = stage <= 8 ? 2 : stage <= 14 ? 3 : 4;
  const blacks = stage <= 4 ? 2 : stage <= 10 ? 3 : 4;
  return { size, band, whites, blacks };
}

// A random connected blob of `count` cells inside the top-left `span` x `span` square.
function blob(size, count, span, rand) {
  const start = Math.floor(rand() * span) * size + Math.floor(rand() * span);
  const cells = new Set([start]);
  let guard = 0;
  while (cells.size < count && guard++ < 500) {
    const pick = [...cells][Math.floor(rand() * cells.size)];
    const r = Math.floor(pick / size);
    const c = pick % size;
    const options = [];
    if (r > 0) options.push(pick - size);
    if (r < size - 1) options.push(pick + size);
    if (c > 0) options.push(pick - 1);
    if (c < size - 1) options.push(pick + 1);
    const next = options[Math.floor(rand() * options.length)];
    if (Math.floor(next / size) < span && next % size < span) cells.add(next);
  }
  return [...cells];
}

function generateStage(stage) {
  const { size, band, whites, blacks } = parametersFor(stage);
  const rand = prng(12347 * stage + 5);
  const span = size === 5 ? 3 : 4;
  for (let attempt = 0; attempt < 4000; attempt++) {
    const board = T.emptyBoard(size);
    const white = blob(size, whites, span, rand);
    for (const p of white) board.c[p] = T.WHITE;
    board.targets = white;
    // Black stones go mostly beside the white group, where capture problems live.
    const libs = new Set();
    for (const p of white) {
      for (const q of T.neighbours(size, p)) if (!board.c[q]) libs.add(q);
    }
    const around = [...libs];
    let placed = 0;
    let guard = 0;
    while (placed < blacks && guard++ < 400) {
      const useLib = around.length && rand() < 0.75;
      const cell = useLib
        ? around[Math.floor(rand() * around.length)]
        : Math.floor(rand() * span * span / span) * size + Math.floor(rand() * span);
      if (board.c[cell]) continue;
      board.c[cell] = T.BLACK;
      placed++;
    }
    if (placed < blacks) continue;
    // Keep the white group short of liberties so the problem is a real capture problem.
    const group = T.groupAt(board, white[0]);
    if (group.liberties > 3) continue;
    const par = T.mateLength(board, band[1]);
    if (par < band[0] || par > band[1]) continue;
    return {
      stage,
      size,
      par,
      board: Array.from(board.c),
      targets: white.slice().sort((x, y) => x - y),
      attempts: attempt + 1,
    };
  }
  throw new Error(`stage ${stage}: no capture problem found in band ${band}`);
}

const stages = [];
for (let s = 1; s <= 20; s++) {
  const started = Date.now();
  const built = generateStage(s);
  console.log(`stage ${s}: ${built.size}x${built.size}, mate in ${built.par} (${built.attempts} tries, ${Date.now() - started} ms)`);
  stages.push(built);
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ version: 1, stages }, null, 1) + "\n");
console.log(`wrote ${stages.length} stages to ${path.relative(process.cwd(), OUT)}`);
