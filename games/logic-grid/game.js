(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.logic-grid.best";
  // houses × categories. The first grid group is always "House" (position 1..N, left to right).
  const SIZES = {
    "3x3": { houses: 3, cats: 3, label: "Easy · 3 houses, 3 categories" },
    "4x3": { houses: 4, cats: 3, label: "Medium · 4 houses, 3 categories" },
    "5x3": { houses: 5, cats: 3, label: "Hard · 5 houses, 3 categories" },
    "5x4": { houses: 5, cats: 4, label: "Expert · 5 houses, 4 categories" },
  };
  const NODE_CAP = 300000;
  const BUDGET_MS = 6000;

  const THEMES = [
    {
      name: "Nationality",
      items: [
        ["Brit", "the Brit"],
        ["Swede", "the Swede"],
        ["Dane", "the Dane"],
        ["Norwegian", "the Norwegian"],
        ["German", "the German"],
        ["Italian", "the Italian"],
        ["Spaniard", "the Spaniard"],
      ],
    },
    {
      name: "Colour",
      items: [
        ["red", "the red-house resident"],
        ["green", "the green-house resident"],
        ["blue", "the blue-house resident"],
        ["yellow", "the yellow-house resident"],
        ["white", "the white-house resident"],
        ["purple", "the purple-house resident"],
      ],
    },
    {
      name: "Pet",
      items: [
        ["dog", "the dog owner"],
        ["cat", "the cat owner"],
        ["bird", "the bird owner"],
        ["fish", "the fish owner"],
        ["horse", "the horse owner"],
        ["rabbit", "the rabbit owner"],
      ],
    },
    {
      name: "Drink",
      items: [
        ["tea", "the tea drinker"],
        ["coffee", "the coffee drinker"],
        ["milk", "the milk drinker"],
        ["juice", "the juice drinker"],
        ["water", "the water drinker"],
        ["cocoa", "the cocoa drinker"],
      ],
    },
    {
      name: "Hobby",
      items: [
        ["chess", "the chess player"],
        ["painting", "the painter"],
        ["garden", "the gardener"],
        ["cycling", "the cyclist"],
        ["reading", "the reader"],
        ["cooking", "the cook"],
      ],
    },
  ];

  // ---------- Pure logic ----------
  // A solution gives every item a house number 0..houses-1. Items are variables numbered
  // cat * houses + i, with cat in 0..cats-1 (house numbers themselves are not variables).
  // A clue is { type, a, b, c, p } over those variables.

  function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  function holds(clue, pos) {
    const a = pos[clue.a];
    switch (clue.type) {
      case "at":
        return a < 0 || a === clue.p;
      case "either": {
        const b = pos[clue.b];
        const c = pos[clue.c];
        if (a < 0 || b < 0 || c < 0) return true;
        return a === b || a === c;
      }
      default: {
        const b = pos[clue.b];
        if (a < 0 || b < 0) return true;
        switch (clue.type) {
          case "is":
            return a === b;
          case "isnot":
            return a !== b;
          case "next":
            return Math.abs(a - b) === 1;
          case "left":
            return a + 1 === b;
          case "before":
            return a < b;
          default:
            return false;
        }
      }
    }
  }

  function involves(clue) {
    return clue.type === "at" ? [clue.a] : clue.type === "either" ? [clue.a, clue.b, clue.c] : [clue.a, clue.b];
  }

  // Counts the arrangements that satisfy every clue, up to `limit`. Returns -1 if it gave up.
  function countSolutions(houses, cats, clues, limit = 2, nodeCap = NODE_CAP) {
    const total = houses * cats;
    const pos = new Int8Array(total).fill(-1);
    const used = new Array(cats).fill(0);
    const byVar = Array.from({ length: total }, () => []);
    clues.forEach((clue) => involves(clue).forEach((v) => byVar[v].push(clue)));
    let found = 0;
    let nodes = 0;
    let aborted = false;

    function allowed(v) {
      const cat = (v / houses) | 0;
      let mask = 0;
      for (let p = 0; p < houses; p++) {
        if (used[cat] & (1 << p)) continue;
        pos[v] = p;
        let good = true;
        for (const clue of byVar[v]) {
          if (!holds(clue, pos)) {
            good = false;
            break;
          }
        }
        pos[v] = -1;
        if (good) mask |= 1 << p;
      }
      return mask;
    }

    function dfs(assigned) {
      if (aborted || found >= limit) return;
      if (assigned === total) {
        found++;
        return;
      }
      if (++nodes > nodeCap) {
        aborted = true;
        return;
      }
      let bestVar = -1;
      let bestMask = 0;
      let bestCount = 99;
      for (let v = 0; v < total; v++) {
        if (pos[v] >= 0) continue;
        const mask = allowed(v);
        let count = 0;
        for (let m = mask; m; m &= m - 1) count++;
        if (count === 0) return;
        if (count < bestCount) {
          bestVar = v;
          bestMask = mask;
          bestCount = count;
          if (count === 1) break;
        }
      }
      const cat = (bestVar / houses) | 0;
      for (let p = 0; p < houses; p++) {
        if (!(bestMask & (1 << p))) continue;
        pos[bestVar] = p;
        used[cat] |= 1 << p;
        dfs(assigned + 1);
        pos[bestVar] = -1;
        used[cat] &= ~(1 << p);
        if (aborted || found >= limit) return;
      }
    }

    dfs(0);
    return aborted && found < limit ? -1 : found;
  }

  const WEIGHTS = { is: 3, next: 3, left: 3, before: 2.5, either: 2.5, isnot: 1.4, at: 0.6 };

  function allTrueClues(houses, cats, solution) {
    const total = houses * cats;
    const catOf = (v) => (v / houses) | 0;
    const clues = [];
    for (let a = 0; a < total; a++) {
      clues.push({ type: "at", a, p: solution[a] });
      for (let b = 0; b < total; b++) {
        if (catOf(a) === catOf(b)) continue;
        if (a < b) clues.push({ type: solution[a] === solution[b] ? "is" : "isnot", a, b });
        if (a < b && Math.abs(solution[a] - solution[b]) === 1) clues.push({ type: "next", a, b });
        if (solution[a] + 1 === solution[b]) clues.push({ type: "left", a, b });
        if (solution[a] < solution[b]) clues.push({ type: "before", a, b });
        for (let c = b + 1; c < total; c++) {
          if (catOf(c) !== catOf(b) || catOf(a) === catOf(c)) continue;
          if (solution[a] === solution[b] || solution[a] === solution[c]) clues.push({ type: "either", a, b, c });
        }
      }
    }
    return clues;
  }

  function makePuzzle(houses, cats, random = Math.random, budgetMs = BUDGET_MS) {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      const solution = [];
      for (let cat = 0; cat < cats; cat++) {
        solution.push(...shuffle(Array.from({ length: houses }, (_, i) => i), random));
      }
      const pool = allTrueClues(houses, cats, solution)
        .map((clue) => ({ clue, key: Math.pow(random(), 1 / WEIGHTS[clue.type]) }))
        .sort((x, y) => y.key - x.key)
        .map((entry) => entry.clue);
      const chosen = [];
      let unique = false;
      for (const clue of pool) {
        // Skip a clue that repeats the same fact about the same variables.
        chosen.push(clue);
        if (chosen.length < houses) continue;
        const count = countSolutions(houses, cats, chosen, 2);
        if (count === 1) {
          unique = true;
          break;
        }
        if (count < 0) break;
        if (Date.now() > deadline) break;
      }
      if (!unique) continue;
      // Drop clues that are not needed.
      for (const clue of shuffle(chosen.slice(), random)) {
        const rest = chosen.filter((other) => other !== clue);
        if (countSolutions(houses, cats, rest, 2) === 1) chosen.splice(chosen.indexOf(clue), 1);
      }
      return { houses, cats, solution, clues: chosen };
    }
    return null;
  }

  function sentence(clue, names) {
    const np = (v) => names[v];
    const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
    switch (clue.type) {
      case "is":
        return `${cap(np(clue.a))} is ${np(clue.b)}.`;
      case "isnot":
        return `${cap(np(clue.a))} is not ${np(clue.b)}.`;
      case "next":
        return `${cap(np(clue.a))} lives next to ${np(clue.b)}.`;
      case "left":
        return `${cap(np(clue.a))} lives directly left of ${np(clue.b)}.`;
      case "before":
        return `${cap(np(clue.a))} lives somewhere left of ${np(clue.b)}.`;
      case "either":
        return `${cap(np(clue.a))} is either ${np(clue.b)} or ${np(clue.c)}.`;
      case "at":
        return `${cap(np(clue.a))} lives in house ${clue.p + 1}.`;
      default:
        return "";
    }
  }

  if (typeof document === "undefined") {
    globalThis.__logicGrid = { shuffle, holds, countSolutions, allTrueClues, makePuzzle, sentence, THEMES, SIZES };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: "logic-grid",
    fields: [
      {
        id: "size",
        label: "Puzzle size",
        hint: "More houses and categories mean more clues to combine.",
        type: "choice",
        options: Object.entries(SIZES).map(([value, info]) => ({ value, label: info.label })),
        default: "4x3",
      },
      {
        id: "autocross",
        label: "Auto-cross rows and columns",
        hint: "When a square is confirmed (●), the rest of its row and column in that block is crossed out for you.",
        type: "toggle",
        default: true,
      },
      {
        id: "hints",
        label: "Allow hints",
        hint: "Adds a Hint button that confirms one correct house. A solve that used a hint is not saved as a best time.",
        type: "toggle",
        default: true,
      },
    ],
    onChange() {
      if (readSize() !== state.sizeKey) showIdle();
      else {
        applyDisplaySettings();
        if (state.phase === "play") render();
      }
    },
  });

  const els = {
    placed: document.getElementById("placed"),
    time: document.getElementById("time"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    logic: document.getElementById("logic"),
    legend: document.getElementById("legend"),
    clues: document.getElementById("clues"),
    grid: document.getElementById("grid"),
    tools: document.getElementById("tools"),
    undo: document.getElementById("undo-btn"),
    check: document.getElementById("check-btn"),
    hint: document.getElementById("hint-btn"),
    clear: document.getElementById("clear-btn"),
    start: document.getElementById("start-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
    again: document.getElementById("again-btn"),
  };

  const MARK_LABEL = ["empty", "crossed out", "confirmed"];

  const state = {
    sizeKey: "4x3",
    phase: "idle",
    puzzle: null,
    chosen: [],
    labels: [],
    nouns: [],
    marks: new Int8Array(0),
    history: [],
    struck: [],
    bad: new Set(),
    cellEls: new Map(),
    hinted: false,
    startedAt: 0,
    elapsed: 0,
    timer: 0,
  };

  function readSize() {
    return Object.hasOwn(SIZES, settings.values.size) ? settings.values.size : "4x3";
  }

  function readBest() {
    try {
      const stored = Number(localStorage.getItem(`${BEST_PREFIX}.${state.sizeKey}`));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }

  function writeBest(seconds) {
    try {
      localStorage.setItem(`${BEST_PREFIX}.${state.sizeKey}`, String(seconds));
    } catch {
      /* the puzzle still finishes */
    }
  }

  function clock(seconds) {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  function applyDisplaySettings() {
    els.hint.hidden = settings.values.hints === false;
  }

  // ----- Grid geometry -----
  // Rows are the items of the theme categories 0..cats-1. Columns are House, then categories
  // 0..cats-2. A block (row category r, column group g) exists when g <= r.
  const dims = () => {
    const { houses, cats } = SIZES[state.sizeKey];
    return { n: houses, cats, t: houses * cats };
  };

  function truth(r, c) {
    const { n } = dims();
    const rowVar = r;
    const g = Math.floor(c / n);
    const i = c % n;
    const rowPos = state.puzzle.solution[rowVar];
    const colPos = g === 0 ? i : state.puzzle.solution[(g - 1) * n + i];
    return rowPos === colPos;
  }

  function blockExists(r, c) {
    const { n } = dims();
    return Math.floor(c / n) <= Math.floor(r / n);
  }

  function derivedCross(r, c) {
    if (settings.values.autocross === false) return false;
    const { n } = dims();
    const { t } = dims();
    const rowStart = Math.floor(r / n) * n;
    const rowEnd = rowStart + n;
    const colStart = Math.floor(c / n) * n;
    const colEnd = colStart + n;
    for (let k = colStart; k < colEnd; k++) if (k !== c && state.marks[r * t + k] === 2) return true;
    for (let k = rowStart; k < rowEnd; k++) if (k !== r && state.marks[k * t + c] === 2) return true;
    return false;
  }

  function colLabel(c) {
    const { n } = dims();
    const g = Math.floor(c / n);
    return g === 0 ? String(c % n + 1) : state.labels[(g - 1) * n + (c % n)];
  }

  function groupName(g) {
    return g === 0 ? "House" : state.chosen[g - 1].name;
  }

  function buildGrid() {
    const { n, cats, t } = dims();
    state.cellEls = new Map();
    const nodes = [];
    els.grid.style.setProperty("--t", String(t));
    const corner = document.createElement("div");
    corner.className = "grid__corner";
    corner.style.gridRow = "1";
    corner.style.gridColumn = "1";
    nodes.push(corner);
    for (let c = 0; c < t; c++) {
      const g = Math.floor(c / n);
      const head = document.createElement("div");
      head.className = `grid__col grid__head g-${g}`;
      head.style.gridRow = "1";
      head.style.gridColumn = String(c + 2);
      const span = document.createElement("span");
      span.textContent = colLabel(c);
      head.append(span);
      head.setAttribute("role", "columnheader");
      head.title = `${groupName(g)}: ${colLabel(c)}`;
      nodes.push(head);
    }
    for (let r = 0; r < t; r++) {
      const cat = Math.floor(r / n);
      const head = document.createElement("div");
      head.className = `grid__row grid__head g-${cat + 1}`;
      head.style.gridRow = String(r + 2);
      head.style.gridColumn = "1";
      head.textContent = state.labels[r];
      head.setAttribute("role", "rowheader");
      nodes.push(head);
      for (let c = 0; c < t; c++) {
        if (!blockExists(r, c)) continue;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "mark";
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.style.gridRow = String(r + 2);
        cell.style.gridColumn = String(c + 2);
        cell.tabIndex = -1;
        if (c % n === 0) cell.classList.add("edge-l");
        if (c % n === n - 1) cell.classList.add("edge-r");
        if (r % n === 0) cell.classList.add("edge-t");
        if (r % n === n - 1) cell.classList.add("edge-b");
        state.cellEls.set(r * t + c, cell);
        nodes.push(cell);
      }
    }
    els.grid.replaceChildren(...nodes);
    const first = state.cellEls.get(0 * t + 0);
    if (first) first.tabIndex = 0;
    els.legend.replaceChildren(
      ...Array.from({ length: cats + 1 }, (_, g) => {
        const chip = document.createElement("span");
        chip.className = `chip g-${g}`;
        chip.textContent = g === 0 ? `House (1–${n}, left to right)` : state.chosen[g - 1].name;
        return chip;
      })
    );
  }

  function buildClues() {
    els.clues.replaceChildren(
      ...state.puzzle.clues.map((clue, k) => {
        const li = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "clue";
        button.dataset.index = String(k);
        button.textContent = sentence(clue, state.nouns);
        button.setAttribute("aria-pressed", "false");
        li.append(button);
        return li;
      })
    );
  }

  function placedCount() {
    const { n, cats, t } = dims();
    let count = 0;
    for (let r = 0; r < t; r++) for (let c = 0; c < n; c++) if (state.marks[r * t + c] === 2) count++;
    return Math.min(count, n * cats);
  }

  function render() {
    const { n, t } = dims();
    for (const [key, cell] of state.cellEls) {
      const r = (key / t) | 0;
      const c = key % t;
      const mark = state.marks[key];
      const auto = mark === 0 && derivedCross(r, c);
      cell.classList.toggle("is-no", mark === 1 || auto);
      cell.classList.toggle("is-auto", auto);
      cell.classList.toggle("is-yes", mark === 2);
      cell.classList.toggle("is-bad", state.bad.has(key));
      cell.textContent = mark === 2 ? "●" : mark === 1 || auto ? "×" : "";
      cell.setAttribute(
        "aria-label",
        `${state.labels[r]} and ${colLabel(c)} ${groupName(Math.floor(c / n))}: ${auto ? "crossed out automatically" : MARK_LABEL[mark]}`
      );
    }
    state.struck.forEach((done, k) => {
      const button = els.clues.querySelectorAll(".clue")[k];
      button.classList.toggle("is-done", done);
      button.setAttribute("aria-pressed", String(done));
    });
    els.placed.textContent = `${placedCount()}/${n * dims().cats}`;
    els.undo.disabled = state.phase !== "play" || !state.history.length;
    const best = readBest();
    els.best.textContent = best ? clock(best) : "—";
  }

  function showIdle() {
    window.clearInterval(state.timer);
    state.sizeKey = readSize();
    state.phase = "idle";
    state.puzzle = null;
    els.logic.hidden = true;
    els.summary.hidden = true;
    els.start.hidden = false;
    els.start.disabled = false;
    els.time.textContent = "0:00";
    els.placed.textContent = "0";
    const best = readBest();
    els.best.textContent = best ? clock(best) : "—";
    applyDisplaySettings();
    setStatus("Press Start. Work out who owns what.");
  }

  function tick() {
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    els.time.textContent = clock(state.elapsed);
  }

  function pickThemes(cats, n) {
    return shuffle(THEMES.slice(), Math.random)
      .slice(0, cats)
      .map((theme) => ({
        name: theme.name,
        items: shuffle(theme.items.slice(), Math.random).slice(0, n),
      }));
  }

  function begin() {
    window.clearInterval(state.timer);
    state.sizeKey = readSize();
    state.phase = "building";
    els.start.disabled = true;
    els.summary.hidden = true;
    setStatus("Writing clues with exactly one answer…");
    window.setTimeout(() => {
      const { houses, cats, t } = (() => {
        const info = SIZES[state.sizeKey];
        return { houses: info.houses, cats: info.cats, t: info.houses * info.cats };
      })();
      const puzzle = makePuzzle(houses, cats);
      if (!puzzle) {
        state.phase = "idle";
        els.start.disabled = false;
        setStatus("Could not build a puzzle this time. Press Start to try again.", "bad");
        return;
      }
      state.puzzle = puzzle;
      state.chosen = pickThemes(cats, houses);
      state.labels = state.chosen.flatMap((theme) => theme.items.map((item) => item[0]));
      state.nouns = state.chosen.flatMap((theme) => theme.items.map((item) => item[1]));
      state.marks = new Int8Array(t * t);
      state.history = [];
      state.struck = puzzle.clues.map(() => false);
      state.bad = new Set();
      state.hinted = false;
      state.phase = "play";
      state.startedAt = performance.now();
      state.elapsed = 0;
      els.logic.hidden = false;
      els.tools.hidden = false;
      els.start.hidden = true;
      applyDisplaySettings();
      buildGrid();
      buildClues();
      els.time.textContent = "0:00";
      state.timer = window.setInterval(tick, 500);
      render();
      setStatus("Tap a square once to cross it out, twice to confirm a match.");
    }, 30);
  }

  function solved() {
    const { n, t } = dims();
    for (let r = 0; r < t; r++) {
      for (let c = 0; c < n; c++) {
        const yes = state.marks[r * t + c] === 2;
        if (yes !== truth(r, c)) return false;
      }
    }
    return true;
  }

  function finish() {
    window.clearInterval(state.timer);
    state.phase = "done";
    tick();
    const previous = readBest();
    const record = !state.hinted && (!previous || state.elapsed < previous);
    if (record) writeBest(state.elapsed);
    els.summaryTitle.textContent = "Solved";
    els.summaryText.textContent =
      `${SIZES[state.sizeKey].houses} houses, ${SIZES[state.sizeKey].cats} categories in ${clock(state.elapsed)}.` +
      `${record ? " New best." : ""}` +
      `${state.hinted ? " Hints were used, so this is not saved as a best time." : ""}`;
    els.summary.hidden = false;
    els.start.hidden = true;
    els.tools.hidden = true;
    state.cellEls.forEach((cell) => { cell.disabled = true; });
    render();
    setStatus("Every item is in the right house.", "ok");
    els.again.focus({ preventScroll: true });
  }

  function snapshot() {
    state.history.push(state.marks.slice());
    if (state.history.length > 300) state.history.shift();
  }

  function afterChange() {
    state.bad = new Set();
    render();
    if (solved()) finish();
  }

  function cycle(r, c) {
    if (state.phase !== "play") return;
    const { t } = dims();
    const key = r * t + c;
    const current = state.marks[key];
    snapshot();
    if (current === 0) state.marks[key] = derivedCross(r, c) ? 2 : 1;
    else if (current === 1) state.marks[key] = 2;
    else state.marks[key] = 0;
    afterChange();
    if (state.phase === "play") setStatus("");
  }

  function mistakes() {
    const { t } = dims();
    const bad = new Set();
    for (const [key] of state.cellEls) {
      const mark = state.marks[key];
      if (!mark) continue;
      const r = (key / t) | 0;
      const c = key % t;
      if ((mark === 2) !== truth(r, c)) bad.add(key);
    }
    return bad;
  }

  els.grid.addEventListener("click", (event) => {
    const cell = event.target.closest(".mark");
    if (!cell) return;
    cycle(Number(cell.dataset.r), Number(cell.dataset.c));
  });

  els.grid.addEventListener("keydown", (event) => {
    const cell = event.target.closest(".mark");
    if (!cell) return;
    const { t } = dims();
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    let r = Number(cell.dataset.r) + move[0];
    let c = Number(cell.dataset.c) + move[1];
    while (r >= 0 && r < t && c >= 0 && c < t && !state.cellEls.has(r * t + c)) {
      r += move[0];
      c += move[1];
    }
    const next = state.cellEls.get(r * t + c);
    if (!next) return;
    cell.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });

  els.clues.addEventListener("click", (event) => {
    const button = event.target.closest(".clue");
    if (!button || state.phase !== "play") return;
    const k = Number(button.dataset.index);
    state.struck[k] = !state.struck[k];
    render();
  });

  els.undo.addEventListener("click", () => {
    if (state.phase !== "play" || !state.history.length) return;
    state.marks = state.history.pop();
    state.bad = new Set();
    render();
    setStatus("Undone.");
  });

  els.check.addEventListener("click", () => {
    if (state.phase !== "play") return;
    state.bad = mistakes();
    render();
    if (state.bad.size) setStatus(`${state.bad.size} mark${state.bad.size === 1 ? " is" : "s are"} wrong. They are outlined in red.`, "bad");
    else setStatus("No mistakes so far.", "ok");
  });

  els.hint.addEventListener("click", () => {
    if (state.phase !== "play") return;
    const { n, t } = dims();
    const open = [];
    for (let r = 0; r < t; r++) {
      for (let c = 0; c < n; c++) if (truth(r, c) && state.marks[r * t + c] !== 2) open.push([r, c]);
    }
    if (!open.length) return;
    const [r, c] = open[Math.floor(Math.random() * open.length)];
    snapshot();
    for (let k = 0; k < n; k++) if (state.marks[r * t + k] === 2) state.marks[r * t + k] = 0;
    state.marks[r * t + c] = 2;
    state.hinted = true;
    afterChange();
    if (state.phase === "play") setStatus(`Hint: ${state.labels[r]} is in house ${c + 1}.`);
  });

  els.clear.addEventListener("click", () => {
    if (state.phase !== "play") return;
    snapshot();
    state.marks.fill(0);
    state.struck = state.struck.map(() => false);
    afterChange();
    setStatus("Grid cleared.");
  });

  els.start.addEventListener("click", begin);
  els.again.addEventListener("click", begin);

  showIdle();
})();
