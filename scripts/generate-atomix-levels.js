#!/usr/bin/env node
/*
 * Generates the Atomix level pack and writes it into games/atomix/game.js
 * (between the `// <levels>` and `// </levels>` markers).
 *
 *   node scripts/generate-atomix-levels.js
 *
 * How a level is made
 *   1. A molecule is drawn as ASCII art (see MOLECULES) and checked for valence.
 *   2. A random room with interior walls is built and the finished molecule is
 *      placed somewhere inside it.
 *   3. The puzzle is scrambled with REVERSE moves. A reverse move takes an atom
 *      that is resting against something and pulls it back along a free line.
 *      Replaying those moves backwards is a valid solution, so every level is
 *      solvable by construction.
 *   4. Small levels are also solved exactly with a breadth-first search, so
 *      `par` is the true minimum number of moves. Larger levels use the length
 *      of the scramble path as par.
 *
 * Output is deterministic (seeded), so re-running produces the same pack.
 * Solutions are written to /tmp/atomix-solutions.json for the test script.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const GAME_FILE = path.join(__dirname, "..", "games", "atomix", "game.js");
const SOLUTIONS_FILE = "/tmp/atomix-solutions.json";

const VALENCE = { H: 1, C: 4, N: 3, O: 2, S: 2, F: 1, L: 1 }; // L = chlorine in the art
const SYMBOL = { L: "Cl" };
const BEST_BFS_ATOMS = 6; // up to this many atoms we try an exact solve
const BFS_CAP = 600000;

// Drawing grid: atoms sit on even rows/columns, bonds on the odd cells between.
// Horizontal bonds: - = ≡   Vertical bonds: | ‖   Chlorine is drawn as L.
// `size` is the board [columns, rows]; `walls` is the interior wall density;
// `steps` the minimum scramble length; `par` is [min, max] for exact levels.
const MOLECULES = [
  { name: "Water", formula: "H₂O", art: ["H", "|", "O-H"], size: [6, 5], walls: 0.06, steps: 4, par: [3, 5] },
  { name: "Carbon dioxide", formula: "CO₂", art: ["O=C=O"], size: [6, 5], walls: 0.08, steps: 4, par: [3, 6] },
  { name: "Hydrogen cyanide", formula: "HCN", art: ["H-C≡N"], size: [6, 5], walls: 0.08, steps: 5, par: [4, 7] },
  { name: "Hydrogen sulfide", formula: "H₂S", art: ["H-S", "  |", "  H"], size: [6, 6], walls: 0.08, steps: 5, par: [4, 7] },
  { name: "Hypochlorous acid", formula: "HOCl", art: ["H-O-L"], size: [7, 5], walls: 0.1, steps: 6, par: [5, 8] },
  { name: "Ammonia", formula: "NH₃", art: ["  H", "  |", "H-N-H"], size: [7, 6], walls: 0.1, steps: 6, par: [5, 9] },
  { name: "Hydrogen peroxide", formula: "H₂O₂", art: ["H-O-O-H"], size: [8, 5], walls: 0.1, steps: 6, par: [5, 9] },
  { name: "Acetylene", formula: "C₂H₂", art: ["H-C≡C-H"], size: [8, 5], walls: 0.1, steps: 7, par: [6, 10] },
  { name: "Formaldehyde", formula: "CH₂O", art: ["  O", "  ‖", "H-C-H"], size: [7, 6], walls: 0.1, steps: 7, par: [6, 10] },
  { name: "Methane", formula: "CH₄", art: ["  H", "  |", "H-C-H", "  |", "  H"], size: [7, 7], walls: 0.1, steps: 8, par: [7, 11] },
  { name: "Chloromethane", formula: "CH₃Cl", art: ["  H", "  |", "H-C-L", "  |", "  H"], size: [8, 7], walls: 0.11, steps: 9, par: [8, 12] },
  { name: "Carbon tetrafluoride", formula: "CF₄", art: ["  F", "  |", "F-C-F", "  |", "  F"], size: [8, 7], walls: 0.11, steps: 9, par: [8, 12] },
  { name: "Formic acid", formula: "HCOOH", art: ["  O", "  ‖", "H-C-O-H"], size: [8, 6], walls: 0.11, steps: 9, par: [8, 12] },
  { name: "Dichloromethane", formula: "CH₂Cl₂", art: ["  L", "  |", "H-C-H", "  |", "  L"], size: [8, 7], walls: 0.12, steps: 10, par: [7, 13] },
  { name: "Hydrazine", formula: "N₂H₄", art: ["H H", "| |", "N-N", "| |", "H H"], size: [8, 7], walls: 0.12, steps: 10, par: [7, 13] },
  { name: "Ethene", formula: "C₂H₄", art: ["H H", "| |", "C=C", "| |", "H H"], size: [8, 7], walls: 0.12, steps: 11, par: [8, 14] },
  { name: "Methanol", formula: "CH₃OH", art: ["  H", "  |", "H-C-O-H", "  |", "  H"], size: [9, 7], walls: 0.12, steps: 11, par: [8, 14] },
  { name: "Methylamine", formula: "CH₃NH₂", art: ["  H", "  |", "H-C-N-H", "  | |", "  H H"], size: [9, 7], walls: 0.12, steps: 12, par: [8, 15] },
  { name: "Urea", formula: "CH₄N₂O", art: ["H O H", "| ‖ |", "N-C-N", "|   |", "H   H"], size: [9, 8], walls: 0.12, steps: 14 },
  { name: "Ethane", formula: "C₂H₆", art: ["  H H", "  | |", "H-C-C-H", "  | |", "  H H"], size: [9, 8], walls: 0.12, steps: 14 },
  { name: "Acetic acid", formula: "CH₃COOH", art: ["  H O", "  | ‖", "H-C-C-O-H", "  |", "  H"], size: [10, 8], walls: 0.12, steps: 15 },
  { name: "Ethanol", formula: "C₂H₅OH", art: ["  H H", "  | |", "H-C-C-O-H", "  | |", "  H H"], size: [10, 8], walls: 0.13, steps: 16 },
  { name: "Acetone", formula: "C₃H₆O", art: ["  H O H", "  | ‖ |", "H-C-C-C-H", "  |   |", "  H   H"], size: [10, 8], walls: 0.13, steps: 18 },
  { name: "Glycine", formula: "C₂H₅NO₂", art: ["    H O", "    | ‖", "H-N-C-C-O-H", "  | |", "  H H"], size: [11, 8], walls: 0.13, steps: 18 },
  { name: "Propane", formula: "C₃H₈", art: ["  H H H", "  | | |", "H-C-C-C-H", "  | | |", "  H H H"], size: [10, 8], walls: 0.13, steps: 20 },
  { name: "Cyclobutane", formula: "C₄H₈", art: ["  H H", "  | |", "H-C-C-H", "  | |", "H-C-C-H", "  | |", "  H H"], size: [10, 9], walls: 0.14, steps: 22 },
];

// ---------------------------------------------------------------- utilities

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIRS = { u: [0, -1], r: [1, 0], d: [0, 1], l: [-1, 0] };
const DIR_KEYS = ["u", "r", "d", "l"];
const OPPOSITE = { u: "d", d: "u", l: "r", r: "l" };

function parseMolecule(mol) {
  const rows = mol.art.map((r) => r);
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const at = (r, c) => (rows[r] && rows[r][c]) || " ";
  const atoms = [];
  const index = new Map();
  for (let r = 0; r < height; r += 2) {
    for (let c = 0; c < width; c += 2) {
      const ch = at(r, c);
      if (ch === " ") continue;
      if (!VALENCE[ch]) throw new Error(`${mol.name}: unknown atom '${ch}'`);
      index.set(`${c / 2},${r / 2}`, atoms.length);
      atoms.push({ el: SYMBOL[ch] || ch, valence: VALENCE[ch], x: c / 2, y: r / 2, bonds: {} });
    }
  }
  const link = (a, b, dir, order) => {
    if (a === undefined || b === undefined) throw new Error(`${mol.name}: dangling bond`);
    atoms[a].bonds[dir] = order;
    atoms[b].bonds[OPPOSITE[dir]] = order;
  };
  const H = { "-": 1, "=": 2, "≡": 3 };
  const V = { "|": 1, "‖": 2 };
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const ch = at(r, c);
      if (r % 2 === 0 && c % 2 === 1 && H[ch]) {
        link(index.get(`${(c - 1) / 2},${r / 2}`), index.get(`${(c + 1) / 2},${r / 2}`), "r", H[ch]);
      } else if (r % 2 === 1 && c % 2 === 0 && V[ch]) {
        link(index.get(`${c / 2},${(r - 1) / 2}`), index.get(`${c / 2},${(r + 1) / 2}`), "d", V[ch]);
      }
    }
  }
  for (const a of atoms) {
    const total = Object.values(a.bonds).reduce((s, n) => s + n, 0);
    if (total !== a.valence) throw new Error(`${mol.name}: ${a.el} at ${a.x},${a.y} has ${total} bonds, needs ${a.valence}`);
    a.spec = a.el + ":" + DIR_KEYS.filter((d) => a.bonds[d]).map((d) => d + (a.bonds[d] > 1 ? a.bonds[d] : "")).join("");
  }
  const w = Math.max(...atoms.map((a) => a.x)) + 1;
  const h = Math.max(...atoms.map((a) => a.y)) + 1;
  // connected?
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) {
    const a = atoms[stack.pop()];
    for (const d of DIR_KEYS) {
      if (!a.bonds[d]) continue;
      const k = index.get(`${a.x + DIRS[d][0]},${a.y + DIRS[d][1]}`);
      if (!seen.has(k)) {
        seen.add(k);
        stack.push(k);
      }
    }
  }
  if (seen.size !== atoms.length) throw new Error(`${mol.name}: molecule is not connected`);
  return { atoms, w, h };
}

// ------------------------------------------------------------------- boards

function buildWalls(W, H, density, rng) {
  const walls = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) if (x === 0 || y === 0 || x === W - 1 || y === H - 1) walls[y * W + x] = 1;
  }
  const interior = (W - 2) * (H - 2);
  const seeds = Math.max(1, Math.round(interior * density));
  for (let s = 0; s < seeds; s++) {
    const x = 1 + Math.floor(rng() * (W - 2));
    const y = 1 + Math.floor(rng() * (H - 2));
    walls[y * W + x] = 1;
    if (rng() < 0.45) {
      const d = DIRS[DIR_KEYS[Math.floor(rng() * 4)]];
      const nx = x + d[0];
      const ny = y + d[1];
      if (nx > 0 && ny > 0 && nx < W - 1 && ny < H - 1) walls[ny * W + nx] = 1;
    }
  }
  // Keep one connected floor area: fill any pocket not joined to the biggest region.
  const region = new Int16Array(W * H).fill(-1);
  const sizes = [];
  for (let i = 0; i < W * H; i++) {
    if (walls[i] || region[i] >= 0) continue;
    const id = sizes.length;
    let count = 0;
    const stack = [i];
    region[i] = id;
    while (stack.length) {
      const cur = stack.pop();
      count++;
      const cx = cur % W;
      const cy = (cur / W) | 0;
      for (const d of DIR_KEYS) {
        const nx = cx + DIRS[d][0];
        const ny = cy + DIRS[d][1];
        const n = ny * W + nx;
        if (walls[n] || region[n] >= 0) continue;
        region[n] = id;
        stack.push(n);
      }
    }
    sizes.push(count);
  }
  const best = sizes.indexOf(Math.max(...sizes));
  for (let i = 0; i < W * H; i++) if (!walls[i] && region[i] !== best) walls[i] = 1;
  return walls;
}

// ------------------------------------------------------------ puzzle logic

function makeContext(W, H, walls, kinds, atomKinds, goal) {
  return { W, H, walls, kinds, atomKinds, goal };
}

function slide(ctx, pos, i, d) {
  const [dx, dy] = DIRS[d];
  let x = pos[i] % ctx.W;
  let y = (pos[i] / ctx.W) | 0;
  let steps = 0;
  for (;;) {
    const nx = x + dx;
    const ny = y + dy;
    const cell = ny * ctx.W + nx;
    if (ctx.walls[cell] || pos.indexOf(cell) >= 0) break;
    x = nx;
    y = ny;
    steps++;
  }
  return { to: y * ctx.W + x, steps };
}

function isSolved(ctx, pos) {
  const at = new Map();
  pos.forEach((cell, i) => at.set(cell, ctx.atomKinds[i]));
  const anchor = ctx.goal[0];
  for (let i = 0; i < pos.length; i++) {
    if (ctx.atomKinds[i] !== anchor.kind) continue;
    const ax = (pos[i] % ctx.W) - anchor.dx;
    const ay = ((pos[i] / ctx.W) | 0) - anchor.dy;
    let ok = true;
    for (const g of ctx.goal) {
      const x = ax + g.dx;
      const y = ay + g.dy;
      if (x < 0 || y < 0 || x >= ctx.W || at.get(y * ctx.W + x) !== g.kind) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function canonicalKey(ctx, pos) {
  // atoms of the same kind are interchangeable
  const groups = new Map();
  pos.forEach((cell, i) => {
    const k = ctx.atomKinds[i];
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(cell);
  });
  let key = "";
  for (const k of [...groups.keys()].sort((a, b) => a - b)) {
    key += String.fromCharCode(...groups.get(k).sort((a, b) => a - b)) + "|";
  }
  return key;
}

function solveBfs(ctx, start) {
  if (isSolved(ctx, start)) return 0;
  const seen = new Set([canonicalKey(ctx, start)]);
  let frontier = [start];
  let depth = 0;
  while (frontier.length) {
    depth++;
    const next = [];
    for (const pos of frontier) {
      for (let i = 0; i < pos.length; i++) {
        for (const d of DIR_KEYS) {
          const r = slide(ctx, pos, i, d);
          if (!r.steps) continue;
          const child = pos.slice();
          child[i] = r.to;
          const key = canonicalKey(ctx, child);
          if (seen.has(key)) continue;
          seen.add(key);
          if (isSolved(ctx, child)) return depth;
          next.push(child);
        }
      }
      if (seen.size > BFS_CAP) return null;
    }
    frontier = next;
  }
  return -1;
}

function applyMove(ctx, pos, cell, d) {
  const i = pos.indexOf(cell);
  const r = slide(ctx, pos, i, d);
  const next = pos.slice();
  next[i] = r.to;
  return next;
}

// Shortens a known solution by replacing stretches with shorter detours found
// by a small breadth-first search from each state on the path.
function shorten(ctx, start, solution, depthLimit) {
  let moves = solution.slice();
  for (let improved = true; improved; ) {
    improved = false;
    const states = [start];
    for (const m of moves) states.push(applyMove(ctx, states[states.length - 1], m.from, m.d));
    const index = new Map();
    states.forEach((st, k) => index.set(canonicalKey(ctx, st), k));
    search: for (let i = 0; i < moves.length; i++) {
      let frontier = [{ pos: states[i], seq: [] }];
      const seen = new Set([canonicalKey(ctx, states[i])]);
      for (let depth = 1; depth <= depthLimit; depth++) {
        const next = [];
        for (const node of frontier) {
          for (let a = 0; a < node.pos.length; a++) {
            for (const d of DIR_KEYS) {
              const r = slide(ctx, node.pos, a, d);
              if (!r.steps) continue;
              const child = node.pos.slice();
              child[a] = r.to;
              const key = canonicalKey(ctx, child);
              if (seen.has(key)) continue;
              seen.add(key);
              const seq = node.seq.concat({ from: node.pos[a], d });
              const j = index.get(key);
              if (j !== undefined && j - i > depth) {
                moves = moves.slice(0, i).concat(seq, moves.slice(j));
                improved = true;
                break search;
              }
              if (moves.length - i > depth && isSolved(ctx, child)) {
                moves = moves.slice(0, i).concat(seq);
                improved = true;
                break search;
              }
              next.push({ pos: child, seq });
            }
          }
        }
        frontier = next;
      }
    }
  }
  return moves;
}

function scramble(ctx, solved, steps, rng) {
  const pos = solved.slice();
  const n = pos.length;
  const moved = new Set();
  const path = []; // reverse moves
  let guard = 0;
  while ((path.length < steps || moved.size < n) && guard++ < 4000) {
    const i = Math.floor(rng() * n);
    const d = DIR_KEYS[Math.floor(rng() * 4)];
    const [dx, dy] = DIRS[d];
    const p = pos[i];
    const x = p % ctx.W;
    const y = (p / ctx.W) | 0;
    // the atom must be resting against something in direction d
    const ahead = (y + dy) * ctx.W + (x + dx);
    if (!(ctx.walls[ahead] || pos.indexOf(ahead) >= 0)) continue;
    // pull it back along -d through free cells
    let k = 0;
    for (;;) {
      const bx = x - dx * (k + 1);
      const by = y - dy * (k + 1);
      const cell = by * ctx.W + bx;
      if (bx < 0 || by < 0 || bx >= ctx.W || by >= ctx.H || ctx.walls[cell] || pos.indexOf(cell) >= 0) break;
      k++;
    }
    if (!k) continue;
    const back = 1 + Math.floor(rng() * k);
    const last = path[path.length - 1];
    const from = (y - dy * back) * ctx.W + (x - dx * back);
    if (last && last.i === i && last.from === from) continue; // would undo the previous step
    pos[i] = from;
    moved.add(i);
    path.push({ i, from: p, to: from, d });
  }
  return { pos, path };
}

// -------------------------------------------------------------- generation

function generate(mol, index) {
  const { atoms, w, h } = parseMolecule(mol);
  const kindSpecs = [];
  const atomKinds = atoms.map((a) => {
    let k = kindSpecs.indexOf(a.spec);
    if (k < 0) {
      kindSpecs.push(a.spec);
      k = kindSpecs.length - 1;
    }
    return k;
  });
  const goal = atoms.map((a, i) => ({ kind: atomKinds[i], dx: a.x, dy: a.y }));
  const [W, H] = mol.size;
  const exact = atoms.length <= BEST_BFS_ATOMS;

  for (let attempt = 0; attempt < 4000; attempt++) {
    const rng = mulberry32(index * 100003 + attempt * 7919 + 17);
    const walls = buildWalls(W, H, mol.walls, rng);
    const offsets = [];
    for (let oy = 1; oy + h <= H - 1; oy++) {
      for (let ox = 1; ox + w <= W - 1; ox++) {
        if (atoms.every((a) => !walls[(oy + a.y) * W + ox + a.x])) offsets.push([ox, oy]);
      }
    }
    if (!offsets.length) continue;
    const [ox, oy] = offsets[Math.floor(rng() * offsets.length)];
    const solved = atoms.map((a) => (oy + a.y) * W + ox + a.x);
    const ctx = makeContext(W, H, walls, kindSpecs, atomKinds, goal);
    const { pos, path } = scramble(ctx, solved, mol.steps, rng);
    if (isSolved(ctx, pos)) continue;
    let par = path.length;
    let solution = path
      .slice()
      .reverse()
      .map((st) => ({ from: st.to, d: st.d }));
    let optimal = false;
    if (exact) {
      const best = solveBfs(ctx, pos);
      if (best !== null) {
        if (best < 0) continue;
        if (mol.par && (best < mol.par[0] || best > mol.par[1])) continue;
        par = best;
        optimal = true;
      }
    }
    if (!optimal) {
      if (path.length > mol.steps * 1.6) continue; // keep the known solution close to the intended length
      solution = shorten(ctx, pos, solution, 3);
      par = solution.length;
      if (par < (mol.minPar || Math.max(6, Math.round(mol.steps * 0.5)))) continue;
    }
    return { atoms, w, h, W, H, walls, kindSpecs, atomKinds, goal, pos, par, solution, attempt, optimal };
  }
  throw new Error(`could not generate ${mol.name}`);
}

function legendChars(count) {
  return "abcdefghijklmnopqrstuvwxyz".slice(0, count).split("");
}

function render(level, mol) {
  const chars = legendChars(level.kindSpecs.length);
  const rows = [];
  for (let y = 0; y < level.H; y++) {
    let row = "";
    for (let x = 0; x < level.W; x++) {
      const cell = y * level.W + x;
      const atom = level.pos.indexOf(cell);
      row += level.walls[cell] ? "#" : atom >= 0 ? chars[level.atomKinds[atom]] : " ";
    }
    rows.push(row);
  }
  const goalRows = [];
  for (let y = 0; y < level.h; y++) {
    let row = "";
    for (let x = 0; x < level.w; x++) {
      const i = level.atoms.findIndex((a) => a.x === x && a.y === y);
      row += i >= 0 ? chars[level.atomKinds[i]] : " ";
    }
    goalRows.push(row);
  }
  const legend = chars.map((c, i) => `${c}: "${level.kindSpecs[i]}"`).join(", ");
  const list = (arr) => "[" + arr.map((r) => JSON.stringify(r)).join(", ") + "]";
  return [
    "    {",
    `      name: ${JSON.stringify(mol.name)}, formula: ${JSON.stringify(mol.formula)}, par: ${level.par},`,
    `      legend: { ${legend} },`,
    `      goal: ${list(goalRows)},`,
    "      board: [",
    ...rows.map((r) => `        ${JSON.stringify(r)},`),
    "      ],",
    "    },",
  ].join("\n");
}

function main() {
  const out = [];
  const solutions = [];
  MOLECULES.forEach((mol, index) => {
    const level = generate(mol, index + 1);
    out.push(render(level, mol));
    solutions.push({ name: mol.name, par: level.par, exact: level.optimal, solution: level.solution });
    console.log(`${String(index + 1).padStart(2)}. ${mol.name.padEnd(22)} atoms ${String(level.atoms.length).padStart(2)}  board ${level.W}x${level.H}  par ${level.par}${level.optimal ? " (exact)" : ""}  (attempt ${level.attempt})`);
  });
  const src = fs.readFileSync(GAME_FILE, "utf8");
  const start = src.indexOf("// <levels>");
  const end = src.indexOf("// </levels>");
  if (start < 0 || end < 0) throw new Error("level markers not found in game.js");
  const block = "// <levels>\n  const LEVELS = [\n" + out.join("\n") + "\n  ];\n  ";
  fs.writeFileSync(GAME_FILE, src.slice(0, start) + block + src.slice(end));
  fs.writeFileSync(SOLUTIONS_FILE, JSON.stringify(solutions));
  console.log(`wrote ${out.length} levels to games/atomix/game.js`);
}

main();
