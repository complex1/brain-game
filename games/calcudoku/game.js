(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.calcudoku.best";
  const SIZES = [4, 5, 6];
  const LEVELS = ["easy", "medium", "hard"];
  const NODE_CAP = 150000;
  const MAX_ATTEMPTS = 400;

  // ---------- Pure logic ----------
  // Cells are numbered 0..n*n-1 in reading order. A cage is { cells, op, target } with
  // op one of "=", "+", "×", "−", "÷".

  function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // A random Latin square: a cyclic square with its rows, columns and symbols shuffled.
  function randomLatin(n, random = Math.random) {
    const rows = shuffle(Array.from({ length: n }, (_, i) => i), random);
    const cols = shuffle(Array.from({ length: n }, (_, i) => i), random);
    const symbols = shuffle(Array.from({ length: n }, (_, i) => i + 1), random);
    const grid = new Array(n * n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) grid[r * n + c] = symbols[(rows[r] + cols[c]) % n];
    }
    return grid;
  }

  function neighbours(n, i) {
    const r = (i / n) | 0;
    const c = i % n;
    const list = [];
    if (r > 0) list.push(i - n);
    if (r < n - 1) list.push(i + n);
    if (c > 0) list.push(i - 1);
    if (c < n - 1) list.push(i + 1);
    return list;
  }

  const SIZE_WEIGHTS = {
    easy: [[1, 0.22], [2, 0.5], [3, 0.28]],
    medium: [[1, 0.1], [2, 0.42], [3, 0.36], [4, 0.12]],
    hard: [[1, 0.04], [2, 0.34], [3, 0.4], [4, 0.22]],
  };

  function pickSize(level, random) {
    let roll = random();
    for (const [size, weight] of SIZE_WEIGHTS[level]) {
      roll -= weight;
      if (roll <= 0) return size;
    }
    return 2;
  }

  function describe(cells, solution, random) {
    const values = cells.map((i) => solution[i]);
    if (values.length === 1) return { cells, op: "=", target: values[0] };
    if (values.length === 2) {
      const [a, b] = values;
      const hi = Math.max(a, b);
      const lo = Math.min(a, b);
      const options = [
        { op: "+", target: a + b },
        { op: "×", target: a * b },
      ];
      if (hi !== lo) options.push({ op: "−", target: hi - lo });
      if (hi !== lo && hi % lo === 0) options.push({ op: "÷", target: hi / lo });
      const pick = options[Math.floor(random() * options.length)];
      return { cells, ...pick };
    }
    if (random() < 0.5) return { cells, op: "+", target: values.reduce((s, v) => s + v, 0) };
    return { cells, op: "×", target: values.reduce((p, v) => p * v, 1) };
  }

  function makeCages(n, solution, level, random = Math.random) {
    const owner = new Int16Array(n * n).fill(-1);
    const cages = [];
    for (const start of shuffle(Array.from({ length: n * n }, (_, i) => i), random)) {
      if (owner[start] !== -1) continue;
      const want = pickSize(level, random);
      const cells = [start];
      owner[start] = cages.length;
      while (cells.length < want) {
        const frontier = [];
        for (const cell of cells) {
          for (const nb of neighbours(n, cell)) if (owner[nb] === -1 && !frontier.includes(nb)) frontier.push(nb);
        }
        if (!frontier.length) break;
        const pick = frontier[Math.floor(random() * frontier.length)];
        owner[pick] = cages.length;
        cells.push(pick);
      }
      cells.sort((a, b) => a - b);
      cages.push(describe(cells, solution, random));
    }
    return cages;
  }

  function cageOf(n, cages) {
    const map = new Int16Array(n * n);
    cages.forEach((cage, k) => cage.cells.forEach((i) => { map[i] = k; }));
    return map;
  }

  // Can this cage still work, given the digits placed so far (0 = empty)?
  function cageOk(cage, grid, n) {
    const vals = [];
    let sum = 0;
    let prod = 1;
    for (const i of cage.cells) {
      const v = grid[i];
      if (v) {
        vals.push(v);
        sum += v;
        prod *= v;
      }
    }
    const rest = cage.cells.length - vals.length;
    const t = cage.target;
    switch (cage.op) {
      case "=":
        return !vals.length || sum === t;
      case "+":
        if (sum > t) return false;
        if (!rest) return sum === t;
        return sum + rest <= t && sum + rest * n >= t;
      case "×":
        if (t % prod !== 0) return false;
        if (!rest) return prod === t;
        return t / prod <= Math.pow(n, rest);
      case "−":
        if (vals.length === 2) return Math.abs(vals[0] - vals[1]) === t;
        if (vals.length === 1) return vals[0] + t <= n || vals[0] - t >= 1;
        return true;
      case "÷":
        if (vals.length === 2) {
          const hi = Math.max(vals[0], vals[1]);
          const lo = Math.min(vals[0], vals[1]);
          return hi % lo === 0 && hi / lo === t;
        }
        if (vals.length === 1) return vals[0] * t <= n || vals[0] % t === 0;
        return true;
      default:
        return false;
    }
  }

  // Counts solutions up to `limit`. Returns -1 if the search gave up.
  function countSolutions(n, cages, limit = 2, nodeCap = NODE_CAP) {
    const size = n * n;
    const owner = cageOf(n, cages);
    const grid = new Int8Array(size);
    const rowMask = new Int32Array(n);
    const colMask = new Int32Array(n);
    const full = (1 << (n + 1)) - 2;
    let found = 0;
    let nodes = 0;
    let aborted = false;

    function dfs(pos) {
      if (aborted || found >= limit) return;
      if (pos === size) {
        found++;
        return;
      }
      if (++nodes > nodeCap) {
        aborted = true;
        return;
      }
      const r = (pos / n) | 0;
      const c = pos % n;
      let avail = full & ~rowMask[r] & ~colMask[c];
      while (avail && found < limit && !aborted) {
        const bit = avail & -avail;
        avail ^= bit;
        grid[pos] = 31 - Math.clz32(bit);
        rowMask[r] |= bit;
        colMask[c] |= bit;
        if (cageOk(cages[owner[pos]], grid, n)) dfs(pos + 1);
        grid[pos] = 0;
        rowMask[r] &= ~bit;
        colMask[c] &= ~bit;
      }
    }

    dfs(0);
    return aborted && found < limit ? -1 : found;
  }

  // A puzzle whose answer is proven to be the only one.
  function makePuzzle(n, level, random = Math.random, attempts = MAX_ATTEMPTS) {
    for (let attempt = 0; attempt < attempts; attempt++) {
      const solution = randomLatin(n, random);
      const cages = makeCages(n, solution, level, random);
      if (countSolutions(n, cages, 2) === 1) return { n, level, solution, cages };
    }
    return null;
  }

  // Row/column repeats and finished cages that miss their target.
  function problems(n, cages, values) {
    const bad = new Set();
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = values[r * n + c];
        if (!v) continue;
        for (let k = 0; k < n; k++) {
          if (k !== c && values[r * n + k] === v) bad.add(r * n + c);
          if (k !== r && values[k * n + c] === v) bad.add(r * n + c);
        }
      }
    }
    for (const cage of cages) {
      if (cage.cells.every((i) => values[i]) && !cageOk(cage, values, n)) cage.cells.forEach((i) => bad.add(i));
    }
    return bad;
  }

  if (typeof document === "undefined") {
    globalThis.__calcudoku = { randomLatin, makeCages, cageOk, countSolutions, makePuzzle, problems, cageOf };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: "calcudoku",
    fields: [
      {
        id: "size",
        label: "Grid size",
        hint: "A larger grid uses more numbers and takes longer to build.",
        type: "choice",
        options: SIZES.map((n) => ({ value: String(n), label: `${n} × ${n}` })),
        default: "5",
      },
      {
        id: "level",
        label: "Difficulty",
        hint: "Harder puzzles use bigger cages and fewer single-cell clues.",
        type: "choice",
        options: [
          { value: "easy", label: "Easy" },
          { value: "medium", label: "Medium" },
          { value: "hard", label: "Hard" },
        ],
        default: "medium",
      },
      {
        id: "hints",
        label: "Allow hints",
        hint: "Adds a Hint button that fills in one cell. A solve that used a hint is not saved as a best time.",
        type: "toggle",
        default: true,
      },
    ],
    onChange() {
      const next = readVariant();
      if (next.key !== state.variant.key) showIdle();
      else applyDisplaySettings();
    },
  });

  const els = {
    filled: document.getElementById("filled"),
    time: document.getElementById("time"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    board: document.getElementById("board"),
    pad: document.getElementById("pad"),
    padNums: document.getElementById("pad-nums"),
    notes: document.getElementById("notes-btn"),
    undo: document.getElementById("undo-btn"),
    hint: document.getElementById("hint-btn"),
    clear: document.getElementById("clear-btn"),
    start: document.getElementById("start-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
    again: document.getElementById("again-btn"),
  };

  const state = {
    variant: { n: 5, level: "medium", key: "5-medium" },
    phase: "idle",
    puzzle: null,
    owner: null,
    values: new Int8Array(0),
    notes: new Uint16Array(0),
    history: [],
    selected: -1,
    notesMode: false,
    hinted: false,
    startedAt: 0,
    elapsed: 0,
    timer: 0,
  };

  let cellEls = [];

  function readVariant() {
    const n = SIZES.includes(Number(settings.values.size)) ? Number(settings.values.size) : 5;
    const level = LEVELS.includes(settings.values.level) ? settings.values.level : "medium";
    return { n, level, key: `${n}-${level}` };
  }

  function readBest() {
    try {
      const stored = Number(localStorage.getItem(`${BEST_PREFIX}.${state.variant.key}`));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }

  function writeBest(seconds) {
    try {
      localStorage.setItem(`${BEST_PREFIX}.${state.variant.key}`, String(seconds));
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

  function buildPad() {
    const { n } = state.variant;
    els.padNums.style.setProperty("--n", String(n));
    els.padNums.replaceChildren(
      ...Array.from({ length: n }, (_, k) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn btn--ghost";
        button.dataset.digit = String(k + 1);
        button.textContent = String(k + 1);
        return button;
      })
    );
  }

  function buildBoard() {
    const { n } = state.variant;
    const { cages } = state.puzzle;
    els.board.style.setProperty("--n", String(n));
    cellEls = Array.from({ length: n * n }, (_, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cell";
      button.dataset.index = String(i);
      button.setAttribute("role", "gridcell");
      const r = (i / n) | 0;
      const c = i % n;
      const mine = state.owner[i];
      // Thick lines only where the cage changes (top and left) and at the board's far edges.
      if (r === 0 || state.owner[i - n] !== mine) button.classList.add("cut-t");
      if (c === 0 || state.owner[i - 1] !== mine) button.classList.add("cut-l");
      if (r === n - 1) button.classList.add("cut-b");
      if (c === n - 1) button.classList.add("cut-r");
      const cage = cages[mine];
      if (cage.cells[0] === i) {
        const label = document.createElement("span");
        label.className = "cage";
        label.textContent = cage.op === "=" ? String(cage.target) : `${cage.target}${cage.op}`;
        button.append(label);
      }
      return button;
    });
    els.board.replaceChildren(...cellEls);
  }

  function noteDigits(mask, n) {
    const digits = [];
    for (let d = 1; d <= n; d++) if (mask & (1 << d)) digits.push(d);
    return digits;
  }

  function render() {
    const { n } = state.variant;
    const bad = state.phase === "play" || state.phase === "done" ? problems(n, state.puzzle.cages, state.values) : new Set();
    const sel = state.selected;
    const selRow = sel >= 0 ? (sel / n) | 0 : -1;
    const selCol = sel >= 0 ? sel % n : -1;
    const selVal = sel >= 0 ? state.values[sel] : 0;
    let filled = 0;
    cellEls.forEach((button, i) => {
      const value = state.values[i];
      if (value) filled++;
      const r = (i / n) | 0;
      const c = i % n;
      button.classList.toggle("is-selected", i === sel);
      button.classList.toggle("is-peer", sel >= 0 && i !== sel && (r === selRow || c === selCol));
      button.classList.toggle("is-same", selVal > 0 && i !== sel && value === selVal);
      button.classList.toggle("is-bad", bad.has(i));
      button.disabled = state.phase !== "play";
      // Keep the cage label; replace only the value or notes element.
      let body = button.querySelector(".body");
      if (!body) {
        body = document.createElement("span");
        body.className = "body";
        button.append(body);
      }
      if (value) {
        body.className = "body body--value";
        body.textContent = String(value);
      } else if (state.notes[i]) {
        body.className = "body body--notes";
        body.replaceChildren(
          ...noteDigits(state.notes[i], n).map((d) => {
            const note = document.createElement("span");
            note.textContent = String(d);
            return note;
          })
        );
      } else {
        body.className = "body";
        body.textContent = "";
      }
      const cage = state.puzzle.cages[state.owner[i]];
      const where = `Row ${r + 1}, column ${c + 1}`;
      const cageText = cage.op === "=" ? `given ${cage.target}` : `cage ${cage.target} ${cage.op}`;
      button.setAttribute("aria-label", `${where}, ${cageText}, ${value ? `value ${value}` : "empty"}`);
    });
    els.filled.textContent = `${filled}/${n * n}`;
    els.undo.disabled = state.phase !== "play" || !state.history.length;
    els.notes.setAttribute("aria-pressed", String(state.notesMode));
    els.notes.classList.toggle("is-on", state.notesMode);
    const best = readBest();
    els.best.textContent = best ? clock(best) : "—";
  }

  function showIdle() {
    window.clearInterval(state.timer);
    state.variant = readVariant();
    state.phase = "idle";
    state.puzzle = null;
    state.selected = -1;
    cellEls = [];
    els.board.replaceChildren();
    els.pad.hidden = true;
    els.summary.hidden = true;
    els.start.hidden = false;
    els.start.disabled = false;
    els.start.textContent = "Start";
    els.time.textContent = "0:00";
    els.filled.textContent = "0";
    const best = readBest();
    els.best.textContent = best ? clock(best) : "—";
    applyDisplaySettings();
    setStatus("Press Start. Each cage must reach its target.");
  }

  function tick() {
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    els.time.textContent = clock(state.elapsed);
  }

  function begin() {
    window.clearInterval(state.timer);
    state.variant = readVariant();
    state.phase = "building";
    els.start.disabled = true;
    els.summary.hidden = true;
    setStatus("Generating a puzzle with one solution…");
    // Give the browser a moment to paint the message before the search starts.
    window.setTimeout(() => {
      const { n, level } = state.variant;
      const puzzle = makePuzzle(n, level);
      if (!puzzle) {
        state.phase = "idle";
        els.start.disabled = false;
        setStatus("Could not build a puzzle this time. Press Start to try again.", "bad");
        return;
      }
      state.puzzle = puzzle;
      state.owner = cageOf(n, puzzle.cages);
      state.values = new Int8Array(n * n);
      state.notes = new Uint16Array(n * n);
      state.history = [];
      state.selected = 0;
      state.notesMode = false;
      state.hinted = false;
      state.phase = "play";
      state.startedAt = performance.now();
      state.elapsed = 0;
      buildBoard();
      buildPad();
      applyDisplaySettings();
      els.pad.hidden = false;
      els.start.hidden = true;
      els.time.textContent = "0:00";
      state.timer = window.setInterval(tick, 500);
      render();
      setStatus("Select a cell, then enter a number.");
    }, 30);
  }

  function snapshot() {
    state.history.push({ values: state.values.slice(), notes: state.notes.slice() });
    if (state.history.length > 200) state.history.shift();
  }

  function checkSolved() {
    const { n } = state.variant;
    if (state.values.some((v) => !v)) return false;
    return problems(n, state.puzzle.cages, state.values).size === 0;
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
      `${state.variant.n} × ${state.variant.n} ${state.variant.level} puzzle in ${clock(state.elapsed)}.` +
      `${record ? " New best." : ""}` +
      `${state.hinted ? " Hints were used, so this is not saved as a best time." : ""}`;
    els.summary.hidden = false;
    els.pad.hidden = true;
    els.start.hidden = true;
    render();
    setStatus("Every cage is correct.", "ok");
    els.again.focus({ preventScroll: true });
  }

  function placeDigit(digit) {
    if (state.phase !== "play" || state.selected < 0) return;
    const i = state.selected;
    const { n } = state.variant;
    if (digit < 1 || digit > n) return;
    snapshot();
    if (state.notesMode) {
      if (state.values[i]) {
        state.history.pop();
        setStatus("Clear the cell first to add notes.", "bad");
        return;
      }
      state.notes[i] ^= 1 << digit;
      render();
      return;
    }
    state.values[i] = state.values[i] === digit ? 0 : digit;
    state.notes[i] = 0;
    if (state.values[i]) {
      // Remove the digit from the notes of its row and column.
      const r = (i / n) | 0;
      const c = i % n;
      for (let k = 0; k < n; k++) {
        state.notes[r * n + k] &= ~(1 << digit);
        state.notes[k * n + c] &= ~(1 << digit);
      }
    }
    render();
    if (checkSolved()) finish();
    else setStatus(state.values[i] ? "" : "Cell cleared.");
  }

  function clearCell() {
    if (state.phase !== "play" || state.selected < 0) return;
    const i = state.selected;
    if (!state.values[i] && !state.notes[i]) return;
    snapshot();
    state.values[i] = 0;
    state.notes[i] = 0;
    render();
    setStatus("Cell cleared.");
  }

  function undo() {
    if (state.phase !== "play" || !state.history.length) return;
    const last = state.history.pop();
    state.values = last.values;
    state.notes = last.notes;
    render();
    setStatus("Undone.");
  }

  function giveHint() {
    if (state.phase !== "play") return;
    const { n } = state.variant;
    const sol = state.puzzle.solution;
    const wrong = (i) => state.values[i] !== sol[i];
    let target = state.selected >= 0 && wrong(state.selected) ? state.selected : -1;
    if (target < 0) target = Array.from({ length: n * n }, (_, i) => i).find(wrong) ?? -1;
    if (target < 0) return;
    snapshot();
    state.values[target] = sol[target];
    state.notes[target] = 0;
    state.selected = target;
    state.hinted = true;
    render();
    if (checkSolved()) finish();
    else setStatus("Hint: that cell is filled in.");
  }

  function moveSelection(dr, dc) {
    if (state.phase !== "play") return;
    const { n } = state.variant;
    const sel = state.selected < 0 ? 0 : state.selected;
    const r = Math.min(n - 1, Math.max(0, ((sel / n) | 0) + dr));
    const c = Math.min(n - 1, Math.max(0, (sel % n) + dc));
    state.selected = r * n + c;
    render();
    cellEls[state.selected].focus({ preventScroll: true });
  }

  els.board.addEventListener("click", (event) => {
    const button = event.target.closest(".cell");
    if (!button || state.phase !== "play") return;
    state.selected = Number(button.dataset.index);
    render();
  });
  els.padNums.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-digit]");
    if (button) placeDigit(Number(button.dataset.digit));
  });
  els.notes.addEventListener("click", () => {
    state.notesMode = !state.notesMode;
    render();
  });
  els.undo.addEventListener("click", undo);
  els.hint.addEventListener("click", giveHint);
  els.clear.addEventListener("click", clearCell);
  els.start.addEventListener("click", begin);
  els.again.addEventListener("click", begin);

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea, .settings")) return;
    if (state.phase !== "play") return;
    const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (arrows[event.key]) {
      event.preventDefault();
      moveSelection(...arrows[event.key]);
    } else if (event.key >= "1" && event.key <= "9") {
      event.preventDefault();
      placeDigit(Number(event.key));
    } else if (event.key === "Backspace" || event.key === "Delete" || event.key === "0") {
      event.preventDefault();
      clearCell();
    } else if (event.key === "n" || event.key === "N") {
      event.preventDefault();
      state.notesMode = !state.notesMode;
      render();
    } else if (event.key === "u" || event.key === "U") {
      event.preventDefault();
      undo();
    } else if ((event.key === "h" || event.key === "H") && settings.values.hints !== false) {
      event.preventDefault();
      giveHint();
    }
  });

  showIdle();
})();
