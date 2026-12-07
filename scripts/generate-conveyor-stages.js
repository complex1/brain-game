#!/usr/bin/env node
/*
 * Builds the 20 Conveyor Logic stages into games/conveyor-logic/stages.json.
 *
 *   node scripts/generate-conveyor-stages.js
 *
 * A stage is a binary tree of diverters ("junctions") with 2^depth bins at the bottom.
 * Every junction holds one bit per colour: 0 sends that colour left, 1 sends it right.
 * A colour drops from the top and follows the bits down to exactly one bin.
 * The generator picks an intended setting, reads off where each colour lands, and uses
 * those landings as the stage targets. Par is the number of bit flips from the scrambled
 * start back to the intended setting. Locked junctions never change.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", "games", "conveyor-logic", "stages.json");
const COLOURS = ["red", "blue", "green", "yellow"];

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
  const colours = stage <= 6 ? 2 : stage <= 14 ? 3 : 4;
  const depth = stage <= 4 ? 2 : 3;
  const locked = stage >= 15 ? 0.35 : stage >= 9 ? 0.2 : 0;
  // Par band for the stage; it rises as the stages go on.
  const par = stage <= 6 ? [2, 5] : stage <= 14 ? [5, 9] : [6, 10];
  return { colours, depth, locked, par };
}

// Junction ids are heap-ordered: level d, index i -> 2^d - 1 + i.
function routeBin(depth, masks, colour) {
  let index = 0;
  for (let d = 0; d < depth; d++) {
    const junction = (1 << d) - 1 + index;
    const bit = (masks[junction] >> colour) & 1;
    index = index * 2 + bit;
  }
  return index;
}

// The junctions a colour passes through on its way down.
function routeJunctions(depth, masks, colour) {
  const visited = new Set();
  let index = 0;
  for (let d = 0; d < depth; d++) {
    const junction = (1 << d) - 1 + index;
    visited.add(junction);
    index = index * 2 + ((masks[junction] >> colour) & 1);
  }
  return visited;
}

function generateStage(stage, index) {
  const { colours, depth, locked, par: band } = parametersFor(stage);
  const junctions = (1 << depth) - 1;
  const rand = prng(3571 * stage + 29);
  for (let attempt = 0; attempt < 5000; attempt++) {
    const solution = Array.from({ length: junctions }, () => Math.floor(rand() * (1 << colours)));
    const isLocked = Array.from({ length: junctions }, () => rand() < locked);
    // Only junctions a colour actually visits can matter for it, so only those bits are scrambled.
    const onRoute = Array.from({ length: colours }, (_, c) => routeJunctions(depth, solution, c));
    const start = solution.map((mask, j) => {
      if (isLocked[j]) return mask;
      let scrambled = mask;
      for (let c = 0; c < colours; c++) {
        if (!onRoute[c].has(j)) continue;
        const bit = Math.floor(rand() * 2) << c;
        scrambled = (scrambled & ~(1 << c)) | bit;
      }
      return scrambled;
    });
    const targets = Array.from({ length: colours }, (_, c) => routeBin(depth, solution, c));
    const solvedAtStart = Array.from({ length: colours }, (_, c) => routeBin(depth, start, c) === targets[c]).every(Boolean);
    if (solvedAtStart) continue;
    // Each colour can only be steered by bits, so par is a plain bit-count.
    let par = 0;
    for (let j = 0; j < junctions; j++) {
      if (isLocked[j]) continue;
      for (let c = 0; c < colours; c++) par += ((start[j] ^ solution[j]) >> c) & 1;
    }
    if (par < band[0] || par > band[1]) continue;
    return {
      stage,
      colours: COLOURS.slice(0, colours),
      depth,
      bins: 1 << depth,
      targets,
      start,
      solution,
      locked: isLocked,
      par,
      attempts: attempt + 1,
    };
  }
  throw new Error(`stage ${stage}: no layout found`);
}

const stages = [];
for (let s = 1; s <= 20; s++) {
  const built = generateStage(s, s - 1);
  console.log(`stage ${s}: ${built.colours.length} colours, ${built.bins} bins, ${built.locked.filter(Boolean).length} locked, par ${built.par}`);
  stages.push(built);
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ version: 1, colours: COLOURS, stages }, null, 1) + "\n");
console.log(`wrote ${stages.length} stages to ${path.relative(process.cwd(), OUT)}`);
