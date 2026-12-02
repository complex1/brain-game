(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.atomix.best";
  const LEVEL_KEY = "mental-game.atomix.level";

  // Levels are produced by scripts/generate-atomix-levels.js. Each one lists the
  // atom kinds (legend), the board (# wall, letters are atoms) and the target
  // molecule (goal). `par` is a known solution length.
  // <levels>
  const LEVELS = [
    {
      name: "Water", formula: "H₂O", par: 4,
      legend: { a: "H:d", b: "O:ur", c: "H:l" },
      goal: ["a ", "bc"],
      board: [
        "######",
        "# c  #",
        "# #ab#",
        "# #  #",
        "######",
      ],
    },
    {
      name: "Carbon dioxide", formula: "CO₂", par: 3,
      legend: { a: "O:r2", b: "C:r2l2", c: "O:l2" },
      goal: ["abc"],
      board: [
        "######",
        "# c  #",
        "# ab##",
        "#    #",
        "######",
      ],
    },
    {
      name: "Hydrogen cyanide", formula: "HCN", par: 4,
      legend: { a: "H:r", b: "C:r3l", c: "N:l3" },
      goal: ["abc"],
      board: [
        "######",
        "#b   #",
        "# #c #",
        "#  a #",
        "######",
      ],
    },
    {
      name: "Hydrogen sulfide", formula: "H₂S", par: 6,
      legend: { a: "H:r", b: "S:dl", c: "H:u" },
      goal: ["ab", " c"],
      board: [
        "######",
        "#b   #",
        "###ca#",
        "#    #",
        "#    #",
        "######",
      ],
    },
    {
      name: "Hypochlorous acid", formula: "HOCl", par: 6,
      legend: { a: "H:r", b: "O:rl", c: "Cl:l" },
      goal: ["abc"],
      board: [
        "#######",
        "# # a #",
        "#   # #",
        "#  cb #",
        "#######",
      ],
    },
    {
      name: "Ammonia", formula: "NH₃", par: 6,
      legend: { a: "H:d", b: "H:r", c: "N:url", d: "H:l" },
      goal: [" a ", "bcd"],
      board: [
        "#######",
        "#     #",
        "#a # b#",
        "#  ## #",
        "# c  d#",
        "#######",
      ],
    },
    {
      name: "Hydrogen peroxide", formula: "H₂O₂", par: 6,
      legend: { a: "H:r", b: "O:rl", c: "H:l" },
      goal: ["abbc"],
      board: [
        "########",
        "#b   ###",
        "### b c#",
        "#a     #",
        "########",
      ],
    },
    {
      name: "Acetylene", formula: "C₂H₂", par: 6,
      legend: { a: "H:r", b: "C:r3l", c: "C:rl3", d: "H:l" },
      goal: ["abcd"],
      board: [
        "########",
        "####c d#",
        "### a  #",
        "###   b#",
        "########",
      ],
    },
    {
      name: "Formaldehyde", formula: "CH₂O", par: 7,
      legend: { a: "O:d2", b: "H:r", c: "C:u2rl", d: "H:l" },
      goal: [" a ", "bcd"],
      board: [
        "#######",
        "# d a #",
        "#     #",
        "#   b #",
        "## c ##",
        "#######",
      ],
    },
    {
      name: "Methane", formula: "CH₄", par: 8,
      legend: { a: "H:d", b: "H:r", c: "C:urdl", d: "H:l", e: "H:u" },
      goal: [" a ", "bcd", " e "],
      board: [
        "#######",
        "##    #",
        "#dc #a#",
        "# be# #",
        "#    ##",
        "#     #",
        "#######",
      ],
    },
    {
      name: "Chloromethane", formula: "CH₃Cl", par: 8,
      legend: { a: "H:d", b: "H:r", c: "C:urdl", d: "Cl:l", e: "H:u" },
      goal: [" a ", "bcd", " e "],
      board: [
        "########",
        "# # b  #",
        "#   d a#",
        "#  ##  #",
        "#      #",
        "# c   e#",
        "########",
      ],
    },
    {
      name: "Carbon tetrafluoride", formula: "CF₄", par: 8,
      legend: { a: "F:d", b: "F:r", c: "C:urdl", d: "F:l", e: "F:u" },
      goal: [" a ", "bcd", " e "],
      board: [
        "########",
        "#  # # #",
        "# ca d #",
        "#      #",
        "#  # e #",
        "# b#   #",
        "########",
      ],
    },
    {
      name: "Formic acid", formula: "HCOOH", par: 9,
      legend: { a: "O:d2", b: "H:r", c: "C:u2rl", d: "O:rl", e: "H:l" },
      goal: [" a  ", "bcde"],
      board: [
        "########",
        "#da  # #",
        "#  e # #",
        "## b   #",
        "#  c  ##",
        "########",
      ],
    },
    {
      name: "Dichloromethane", formula: "CH₂Cl₂", par: 10,
      legend: { a: "Cl:d", b: "H:r", c: "C:urdl", d: "H:l", e: "Cl:u" },
      goal: [" a ", "bcd", " e "],
      board: [
        "########",
        "#  ##a #",
        "#   #  #",
        "###ed  #",
        "#   b  #",
        "# c  # #",
        "########",
      ],
    },
    {
      name: "Hydrazine", formula: "N₂H₄", par: 8,
      legend: { a: "H:d", b: "N:urd", c: "N:udl", d: "H:u" },
      goal: ["aa", "bc", "dd"],
      board: [
        "########",
        "##   d #",
        "#a #  a#",
        "#b     #",
        "#  d   #",
        "# c ## #",
        "########",
      ],
    },
    {
      name: "Ethene", formula: "C₂H₄", par: 8,
      legend: { a: "H:d", b: "C:ur2d", c: "C:udl2", d: "H:u" },
      goal: ["aa", "bc", "dd"],
      board: [
        "########",
        "#     ##",
        "# b # ##",
        "# a #  #",
        "#acd# d#",
        "#      #",
        "########",
      ],
    },
    {
      name: "Methanol", formula: "CH₃OH", par: 15,
      legend: { a: "H:d", b: "H:r", c: "C:urdl", d: "O:rl", e: "H:l", f: "H:u" },
      goal: [" a  ", "bcde", " f  "],
      board: [
        "#########",
        "#       #",
        "# a # ###",
        "# b   # #",
        "#df e c #",
        "#       #",
        "#########",
      ],
    },
    {
      name: "Methylamine", formula: "CH₃NH₂", par: 10,
      legend: { a: "H:d", b: "H:r", c: "C:urdl", d: "N:rdl", e: "H:l", f: "H:u" },
      goal: [" a  ", "bcde", " ff "],
      board: [
        "#########",
        "#a  f#  #",
        "#  c d e#",
        "#b      #",
        "## # f###",
        "#       #",
        "#########",
      ],
    },
    {
      name: "Urea", formula: "CH₄N₂O", par: 13,
      legend: { a: "H:d", b: "O:d2", c: "N:urd", d: "C:u2rl", e: "N:udl", f: "H:u" },
      goal: ["aba", "cde", "f f"],
      board: [
        "#########",
        "#  b #  #",
        "#a d a e#",
        "# #   f #",
        "# #     #",
        "#cf ##  #",
        "#       #",
        "#########",
      ],
    },
    {
      name: "Ethane", formula: "C₂H₆", par: 10,
      legend: { a: "H:d", b: "H:r", c: "C:urdl", d: "H:l", e: "H:u" },
      goal: [" aa ", "bccd", " ee "],
      board: [
        "#########",
        "# # #   #",
        "#   #aca#",
        "#    cd #",
        "# ## ee #",
        "#    # ##",
        "# b    ##",
        "#########",
      ],
    },
    {
      name: "Acetic acid", formula: "CH₃COOH", par: 15,
      legend: { a: "H:d", b: "O:d2", c: "H:r", d: "C:urdl", e: "C:u2rl", f: "O:rl", g: "H:l", h: "H:u" },
      goal: [" ab  ", "cdefg", " h   "],
      board: [
        "##########",
        "# a b #  #",
        "# c      #",
        "#     #  #",
        "# d  f   #",
        "#h e  g# #",
        "#  ## #  #",
        "##########",
      ],
    },
    {
      name: "Ethanol", formula: "C₂H₅OH", par: 12,
      legend: { a: "H:d", b: "H:r", c: "C:urdl", d: "O:rl", e: "H:l", f: "H:u" },
      goal: [" aa  ", "bccde", " ff  "],
      board: [
        "##########",
        "#  #     #",
        "#   a #  #",
        "####  #  #",
        "# b c #  #",
        "# fa fd e#",
        "# c   #  #",
        "##########",
      ],
    },
    {
      name: "Acetone", formula: "C₃H₆O", par: 12,
      legend: { a: "H:d", b: "O:d2", c: "H:r", d: "C:urdl", e: "C:u2rl", f: "H:l", g: "H:u" },
      goal: [" aba ", "cdedf", " g g "],
      board: [
        "##########",
        "##  d    #",
        "#  ##a b #",
        "#   # e  #",
        "# c  d af#",
        "#  ## #g #",
        "#    g   #",
        "##########",
      ],
    },
    {
      name: "Glycine", formula: "C₂H₅NO₂", par: 23,
      legend: { a: "H:d", b: "O:d2", c: "H:r", d: "N:rdl", e: "C:urdl", f: "C:u2rl", g: "O:rl", h: "H:l", i: "H:u" },
      goal: ["  ab  ", "cdefgh", " ii   "],
      board: [
        "###########",
        "###   a   #",
        "#### di fg#",
        "#     e   #",
        "# c  #i b #",
        "#     # h #",
        "#      ## #",
        "###########",
      ],
    },
    {
      name: "Propane", formula: "C₃H₈", par: 20,
      legend: { a: "H:d", b: "H:r", c: "C:urdl", d: "H:l", e: "H:u" },
      goal: [" aaa ", "bcccd", " eee "],
      board: [
        "##########",
        "#   bc a##",
        "#  a   a #",
        "#   #c e #",
        "#  ## c#d#",
        "#   #ee  #",
        "##       #",
        "##########",
      ],
    },
    {
      name: "Cyclobutane", formula: "C₄H₈", par: 24,
      legend: { a: "H:d", b: "H:r", c: "C:urdl", d: "H:l", e: "H:u" },
      goal: [" aa ", "bccd", "bccd", " ee "],
      board: [
        "##########",
        "# a a#  ##",
        "#c    #  #",
        "#  e##   #",
        "#bb d  # #",
        "#      ###",
        "#c  cc  ##",
        "#e # d  ##",
        "##########",
      ],
    },
  ];
  // </levels>

  const DIRS = { u: [0, -1], r: [1, 0], d: [0, 1], l: [-1, 0] };
  const DIR_NAMES = { u: "up", r: "right", d: "down", l: "left" };
  const ELEMENTS = { H: "Hydrogen", C: "Carbon", N: "Nitrogen", O: "Oxygen", S: "Sulfur", F: "Fluorine", Cl: "Chlorine" };

  // "C:u2lr" is a carbon with a double bond up and single bonds left and right.
  function parseKind(spec) {
    const [el, rest = ""] = String(spec).split(":");
    const bonds = {};
    let current = null;
    for (const ch of rest) {
      if (DIRS[ch]) {
        current = ch;
        bonds[ch] = 1;
      } else if (current && ch >= "1" && ch <= "3") {
        bonds[current] = Number(ch);
      }
    }
    return { el, bonds, spec };
  }

  function parseLevel(def) {
    if (!def || !Array.isArray(def.board) || !Array.isArray(def.goal) || !def.legend) return null;
    const chars = Object.keys(def.legend);
    const kinds = chars.map((ch) => parseKind(def.legend[ch]));
    const kindOf = Object.fromEntries(chars.map((ch, i) => [ch, i]));
    const height = def.board.length;
    const width = Math.max(0, ...def.board.map((row) => row.length));
    if (!width || !height) return null;
    const walls = new Uint8Array(width * height);
    const start = [];
    const startKinds = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const ch = def.board[y][x] || "#";
        if (ch === "#") walls[y * width + x] = 1;
        else if (ch !== " ") {
          if (!(ch in kindOf)) return null;
          start.push(y * width + x);
          startKinds.push(kindOf[ch]);
        }
      }
    }
    const goalCells = [];
    for (let y = 0; y < def.goal.length; y++) {
      for (let x = 0; x < def.goal[y].length; x++) {
        const ch = def.goal[y][x];
        if (ch === " ") continue;
        if (!(ch in kindOf)) return null;
        goalCells.push({ kind: kindOf[ch], x, y });
      }
    }
    if (!goalCells.length || goalCells.length !== start.length) return null;
    const minX = Math.min(...goalCells.map((g) => g.x));
    const minY = Math.min(...goalCells.map((g) => g.y));
    const goal = goalCells.map((g) => ({ kind: g.kind, dx: g.x - minX, dy: g.y - minY }));
    const counts = (list) => list.slice().sort((a, b) => a - b).join(",");
    if (counts(goal.map((g) => g.kind)) !== counts(startKinds)) return null;
    return {
      width,
      height,
      walls,
      kinds,
      start,
      atomKinds: startKinds,
      goal,
      goalWidth: Math.max(...goal.map((g) => g.dx)) + 1,
      goalHeight: Math.max(...goal.map((g) => g.dy)) + 1,
      name: def.name,
      formula: def.formula,
      par: def.par,
    };
  }

  // Slide atom `i` in direction `d` until something blocks it.
  function slide(level, pos, i, d) {
    const [dx, dy] = DIRS[d];
    const { width, height, walls } = level;
    let x = pos[i] % width;
    let y = (pos[i] / width) | 0;
    let steps = 0;
    for (;;) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) break;
      const cell = ny * width + nx;
      if (walls[cell] || pos.indexOf(cell) >= 0) break;
      x = nx;
      y = ny;
      steps++;
    }
    return { to: y * width + x, steps };
  }

  // The molecule can sit anywhere, but it cannot be rotated or mirrored.
  function isSolved(level, pos) {
    const { width, goal, atomKinds } = level;
    const at = new Map();
    pos.forEach((cell, i) => at.set(cell, atomKinds[i]));
    const anchor = goal[0];
    for (let i = 0; i < pos.length; i++) {
      if (atomKinds[i] !== anchor.kind) continue;
      const ax = (pos[i] % width) - anchor.dx;
      const ay = ((pos[i] / width) | 0) - anchor.dy;
      let ok = true;
      for (const g of goal) {
        const x = ax + g.dx;
        const y = ay + g.dy;
        if (x < 0 || y < 0 || x >= width || at.get(y * width + x) !== g.kind) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    return false;
  }

  if (typeof document === "undefined") {
    globalThis.__atomix = { LEVELS, parseKind, parseLevel, slide, isSolved, DIRS };
    return;
  }

  const parsed = LEVELS.map(parseLevel);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const settings = GameSettings.mount({
    id: "atomix",
    fields: [
      {
        id: "speed",
        label: "Slide speed",
        hint: "How fast atoms glide across the board.",
        type: "choice",
        default: "normal",
        options: [
          { value: "fast", label: "Fast" },
          { value: "normal", label: "Normal" },
          { value: "slow", label: "Slow" },
        ],
      },
      {
        id: "arrows",
        label: "Show move arrows",
        hint: "Shows an arrow next to the selected atom for each direction it can slide.",
        type: "toggle",
        default: true,
      },
    ],
    onChange() {
      renderArrows();
    },
  });

  const els = {
    level: document.getElementById("level"),
    moves: document.getElementById("moves"),
    par: document.getElementById("par"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    name: document.getElementById("mol-name"),
    formula: document.getElementById("mol-formula"),
    goal: document.getElementById("goal"),
    board: document.getElementById("board"),
    undo: document.getElementById("undo-btn"),
    reset: document.getElementById("reset-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
    next: document.getElementById("next-btn"),
    again: document.getElementById("again-btn"),
    picker: document.getElementById("level-grid"),
  };

  const state = {
    number: 1,
    level: null,
    pos: [],
    history: [],
    moves: 0,
    selected: -1,
    busy: false,
    done: false,
  };

  let atomEls = [];
  let arrowLayer = null;
  let drag = null;
  let suppressClick = false;
  let busyTimer = 0;

  function readBest(n) {
    try {
      const stored = Number(localStorage.getItem(`${BEST_PREFIX}.${n}`));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }
  function writeBest(n, moves) {
    try { localStorage.setItem(`${BEST_PREFIX}.${n}`, String(moves)); } catch { /* still finishes */ }
  }
  function saveLevel() {
    try { localStorage.setItem(LEVEL_KEY, String(state.number)); } catch { /* progress only lasts this visit */ }
  }
  function loadLevelNumber() {
    try {
      const n = Number(localStorage.getItem(LEVEL_KEY));
      return Number.isInteger(n) && n >= 1 && n <= LEVELS.length ? n : 1;
    } catch {
      return 1;
    }
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  function plural(n, word) {
    return `${n} ${word}${n === 1 ? "" : "s"}`;
  }

  function elementName(kind) {
    return ELEMENTS[kind.el] || kind.el;
  }

  function bondsText(kind) {
    const parts = Object.keys(kind.bonds).map((d) => `${DIR_NAMES[d]}${kind.bonds[d] > 1 ? ` (${kind.bonds[d] === 2 ? "double" : "triple"})` : ""}`);
    return parts.length ? `bonds ${parts.join(", ")}` : "no bonds";
  }

  // One atom: bonds first (drawn underneath), then the coloured core with the symbol.
  function createAtom(kind, interactive) {
    const el = document.createElement(interactive ? "button" : "span");
    if (interactive) el.type = "button";
    el.className = "atom";
    el.dataset.el = kind.el;
    for (const d of Object.keys(kind.bonds)) {
      const bond = document.createElement("span");
      bond.className = `bond bond--${d}`;
      for (let n = 0; n < kind.bonds[d]; n++) {
        const line = document.createElement("span");
        line.className = "bond__line";
        bond.append(line);
      }
      el.append(bond);
    }
    const core = document.createElement("span");
    core.className = "atom__core";
    core.textContent = kind.el;
    core.setAttribute("aria-hidden", "true");
    el.append(core);
    return el;
  }

  function placeAtom(i, ms) {
    const el = atomEls[i];
    const width = state.level.width;
    el.style.transitionDuration = ms ? `${ms}ms` : "0ms";
    el.style.setProperty("--x", String(state.pos[i] % width));
    el.style.setProperty("--y", String((state.pos[i] / width) | 0));
    const kind = state.level.kinds[state.level.atomKinds[i]];
    el.setAttribute(
      "aria-label",
      `${elementName(kind)} atom, ${bondsText(kind)}, row ${((state.pos[i] / width) | 0) + 1}, column ${(state.pos[i] % width) + 1}`
    );
  }

  function slideDuration(steps) {
    if (reduceMotion.matches) return 0;
    const factor = { fast: 0.55, normal: 1, slow: 1.7 }[settings.values.speed] || 1;
    return Math.round((50 + steps * 45) * factor);
  }

  function renderGoal() {
    const level = state.level;
    els.goal.style.setProperty("--cols", String(level.goalWidth));
    els.goal.style.setProperty("--rows", String(level.goalHeight));
    const frag = document.createDocumentFragment();
    for (const g of level.goal) {
      const el = createAtom(level.kinds[g.kind], false);
      el.style.setProperty("--x", String(g.dx));
      el.style.setProperty("--y", String(g.dy));
      frag.append(el);
    }
    els.goal.replaceChildren(frag);
    els.goal.setAttribute("aria-label", `Target molecule: ${level.name}, ${level.formula}`);
    els.name.textContent = level.name;
    els.formula.textContent = level.formula;
  }

  function buildBoard() {
    const level = state.level;
    els.board.style.setProperty("--cols", String(level.width));
    els.board.style.setProperty("--rows", String(level.height));
    els.board.classList.remove("is-solved");
    const frag = document.createDocumentFragment();
    for (let i = 0; i < level.width * level.height; i++) {
      const cell = document.createElement("div");
      cell.className = level.walls[i] ? "cell cell--wall" : "cell cell--floor";
      cell.setAttribute("aria-hidden", "true");
      frag.append(cell);
    }
    atomEls = state.pos.map((_, i) => {
      const el = createAtom(level.kinds[level.atomKinds[i]], true);
      el.dataset.i = String(i);
      return el;
    });
    arrowLayer = document.createElement("div");
    arrowLayer.className = "arrows";
    frag.append(...atomEls, arrowLayer);
    els.board.replaceChildren(frag);
    atomEls.forEach((_, i) => placeAtom(i, 0));
  }

  function renderPicker() {
    const frag = document.createDocumentFragment();
    parsed.forEach((level, index) => {
      const n = index + 1;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "level-chip";
      btn.dataset.level = String(n);
      const best = readBest(n);
      btn.textContent = String(n);
      btn.classList.toggle("is-solved", best > 0);
      btn.classList.toggle("is-current", n === state.number);
      btn.setAttribute(
        "aria-label",
        `Level ${n}, ${level ? level.name : "unavailable"}${best ? `, solved in ${plural(best, "move")}` : ""}`
      );
      if (n === state.number) btn.setAttribute("aria-current", "true");
      frag.append(btn);
    });
    els.picker.replaceChildren(frag);
  }

  function updateHud() {
    const best = readBest(state.number);
    els.level.textContent = `${state.number}/${LEVELS.length}`;
    els.moves.textContent = String(state.moves);
    els.par.textContent = String(state.level.par);
    els.best.textContent = best ? String(best) : "—";
    els.undo.disabled = state.busy || state.done || !state.history.length;
  }

  function clearArrows() {
    if (arrowLayer) arrowLayer.replaceChildren();
  }

  function select(i) {
    state.selected = i;
    atomEls.forEach((el, k) => {
      el.classList.toggle("is-selected", k === i);
      el.setAttribute("aria-pressed", k === i ? "true" : "false");
    });
    renderArrows();
    if (i >= 0) {
      const kind = state.level.kinds[state.level.atomKinds[i]];
      setStatus(`${elementName(kind)} selected. Choose a direction.`);
    }
  }

  function renderArrows() {
    if (!arrowLayer) return;
    clearArrows();
    const i = state.selected;
    if (i < 0 || state.busy || state.done || settings.values.arrows === false) return;
    const { width } = state.level;
    const x = state.pos[i] % width;
    const y = (state.pos[i] / width) | 0;
    const glyph = { u: "↑", r: "→", d: "↓", l: "←" };
    const frag = document.createDocumentFragment();
    for (const d of Object.keys(DIRS)) {
      const result = slide(state.level, state.pos, i, d);
      if (!result.steps) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "arrow";
      btn.dataset.dir = d;
      btn.textContent = glyph[d];
      btn.style.setProperty("--x", String(x + DIRS[d][0]));
      btn.style.setProperty("--y", String(y + DIRS[d][1]));
      btn.setAttribute("aria-label", `Slide ${DIR_NAMES[d]}, ${plural(result.steps, "cell")}`);
      frag.append(btn);
    }
    arrowLayer.append(frag);
  }

  function lockFor(ms, then) {
    state.busy = true;
    clearTimeout(busyTimer);
    busyTimer = setTimeout(() => {
      state.busy = false;
      then();
    }, ms + 25);
  }

  function move(i, d) {
    if (state.busy || state.done) return;
    const result = slide(state.level, state.pos, i, d);
    if (!result.steps) {
      setStatus(`Blocked: that atom cannot slide ${DIR_NAMES[d]}.`, "bad");
      return;
    }
    state.history.push({ i, from: state.pos[i] });
    state.pos[i] = result.to;
    state.moves++;
    clearArrows();
    const ms = slideDuration(result.steps);
    placeAtom(i, ms);
    setStatus(`Moves: ${state.moves}.`);
    updateHud();
    lockFor(ms, () => {
      if (isSolved(state.level, state.pos)) {
        finish();
        return;
      }
      updateHud();
      renderArrows();
      atomEls[i].focus({ preventScroll: true });
    });
  }

  function undo() {
    if (state.busy || state.done || !state.history.length) return;
    const last = state.history.pop();
    const from = state.pos[last.i];
    const width = state.level.width;
    const steps = Math.abs((from % width) - (last.from % width)) + Math.abs(((from / width) | 0) - ((last.from / width) | 0));
    state.pos[last.i] = last.from;
    state.moves--;
    clearArrows();
    const ms = slideDuration(steps);
    placeAtom(last.i, ms);
    setStatus("Move undone.");
    updateHud();
    lockFor(ms, () => {
      updateHud();
      renderArrows();
    });
  }

  function finish() {
    state.done = true;
    state.selected = -1;
    atomEls.forEach((el) => {
      el.classList.remove("is-selected");
      el.classList.add("is-done");
      el.disabled = true;
    });
    clearArrows();
    els.board.classList.add("is-solved");
    const previous = readBest(state.number);
    const record = !previous || state.moves < previous;
    if (record) writeBest(state.number, state.moves);
    const level = state.level;
    const last = state.number >= LEVELS.length;
    const beat = state.moves < level.par ? " That beats par." : state.moves === level.par ? " That matches par." : "";
    els.summaryTitle.textContent = last ? "Final molecule built" : "Molecule built";
    els.summaryText.textContent =
      `${level.name} (${level.formula}) in ${plural(state.moves, "move")}. Par is ${level.par}.${beat}` +
      `${record ? " New best." : ""}${last ? " That was the last level." : ""}`;
    els.next.hidden = last;
    els.summary.hidden = false;
    setStatus(`${level.name} complete.`, "ok");
    updateHud();
    renderPicker();
    (last ? els.again : els.next).focus({ preventScroll: true });
  }

  function loadLevel(n) {
    const level = parsed[n - 1];
    if (!level) return;
    clearTimeout(busyTimer);
    state.number = n;
    state.level = level;
    state.pos = level.start.slice();
    state.history = [];
    state.moves = 0;
    state.selected = -1;
    state.busy = false;
    state.done = false;
    drag = null;
    els.summary.hidden = true;
    renderGoal();
    buildBoard();
    renderPicker();
    updateHud();
    setStatus("Tap an atom, then an arrow. Atoms slide until something stops them.");
    saveLevel();
  }

  function dirFromDelta(dx, dy) {
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "r" : "l") : dy > 0 ? "d" : "u";
  }

  els.board.addEventListener("pointerdown", (event) => {
    suppressClick = false;
    const atom = event.target.closest(".atom");
    if (!atom || state.busy || state.done) return;
    drag = { i: Number(atom.dataset.i), x: event.clientX, y: event.clientY, fired: false };
    try { atom.setPointerCapture(event.pointerId); } catch { /* optional */ }
  });
  els.board.addEventListener("pointermove", (event) => {
    if (!drag || drag.fired || state.busy || state.done) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) < 14) return;
    drag.fired = true;
    suppressClick = true;
    if (state.selected !== drag.i) select(drag.i);
    move(drag.i, dirFromDelta(dx, dy));
  });
  const endDrag = () => { drag = null; };
  els.board.addEventListener("pointerup", endDrag);
  els.board.addEventListener("pointercancel", endDrag);

  els.board.addEventListener("click", (event) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (state.busy || state.done) return;
    const arrow = event.target.closest(".arrow");
    if (arrow && state.selected >= 0) {
      move(state.selected, arrow.dataset.dir);
      return;
    }
    const atom = event.target.closest(".atom");
    if (atom) {
      const i = Number(atom.dataset.i);
      if (state.selected === i) {
        select(-1);
        setStatus("Atom released.");
      } else {
        select(i);
      }
      return;
    }
    if (state.selected >= 0) {
      select(-1);
      setStatus("Tap an atom, then an arrow.");
    }
  });

  const KEY_DIRS = { ArrowUp: "u", ArrowRight: "r", ArrowDown: "d", ArrowLeft: "l", w: "u", d: "r", s: "d", a: "l", W: "u", D: "r", S: "d", A: "l" };

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea, summary, .level-grid")) return;
    const dir = KEY_DIRS[event.key];
    if (dir) {
      if (state.done) return;
      const active = document.activeElement;
      let i = state.selected;
      if (active && active.classList && active.classList.contains("atom") && active.dataset.i !== undefined) {
        i = Number(active.dataset.i);
      }
      if (i < 0) return;
      event.preventDefault();
      if (state.selected !== i) select(i);
      move(i, dir);
    } else if (event.key === "u" || event.key === "U" || event.key === "Backspace") {
      event.preventDefault();
      undo();
    } else if (event.key === "Escape" && state.selected >= 0) {
      select(-1);
      setStatus("Atom released.");
    }
  });

  els.undo.addEventListener("click", undo);
  els.reset.addEventListener("click", () => loadLevel(state.number));
  els.again.addEventListener("click", () => loadLevel(state.number));
  els.next.addEventListener("click", () => loadLevel(Math.min(LEVELS.length, state.number + 1)));
  els.picker.addEventListener("click", (event) => {
    const chip = event.target.closest(".level-chip");
    if (chip) loadLevel(Number(chip.dataset.level));
  });

  if (parsed.length && parsed.every(Boolean)) loadLevel(loadLevelNumber());
  else setStatus("Levels failed to load.", "bad");
})();
