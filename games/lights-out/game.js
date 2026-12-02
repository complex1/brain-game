(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.lights-out.best";
  const MAX_FREE_FOR_PAR = 12;

  // Tapping cell i flips it and its orthogonal neighbours.
  function neighbourhood(n, i) {
    const r = (i / n) | 0;
    const c = i % n;
    const cells = [i];
    if (r > 0) cells.push(i - n);
    if (r < n - 1) cells.push(i + n);
    if (c > 0) cells.push(i - 1);
    if (c < n - 1) cells.push(i + 1);
    return cells;
  }

  function tapped(n, lit, i) {
    const next = lit.slice();
    for (const j of neighbourhood(n, i)) next[j] ^= 1;
    return next;
  }

  // Each cell is pressed at random, so the result always comes from some sequence of taps.
  function randomPuzzle(n, random = Math.random) {
    for (;;) {
      let lit = new Uint8Array(n * n);
      for (let i = 0; i < n * n; i++) if (random() < 0.5) lit = tapped(n, lit, i);
      if (lit.some(Boolean)) return lit;
    }
  }

  // Gaussian elimination over GF(2). Returns one solution (`base`) and the free directions
  // (`basis`), so every solution is base XOR some combination of basis vectors.
  function solveAll(n, lit) {
    const size = n * n;
    const rows = [];
    for (let i = 0; i < size; i++) {
      const row = new Uint8Array(size + 1);
      for (const j of neighbourhood(n, i)) row[j] = 1;
      row[size] = lit[i];
      rows.push(row);
    }
    const pivots = [];
    let r = 0;
    for (let c = 0; c < size && r < size; c++) {
      let p = r;
      while (p < size && !rows[p][c]) p++;
      if (p === size) continue;
      [rows[r], rows[p]] = [rows[p], rows[r]];
      for (let k = 0; k < size; k++) {
        if (k !== r && rows[k][c]) for (let j = c; j <= size; j++) rows[k][j] ^= rows[r][j];
      }
      pivots.push(c);
      r++;
    }
    for (let k = r; k < size; k++) if (rows[k][size]) return null;
    const isPivot = new Uint8Array(size);
    pivots.forEach((c) => (isPivot[c] = 1));
    const free = [];
    for (let c = 0; c < size; c++) if (!isPivot[c]) free.push(c);
    const base = new Uint8Array(size);
    pivots.forEach((c, idx) => (base[c] = rows[idx][size]));
    const basis = free.map((f) => {
      const v = new Uint8Array(size);
      v[f] = 1;
      pivots.forEach((c, idx) => (v[c] = rows[idx][f]));
      return v;
    });
    return { base, basis };
  }

  // The fewest taps that solve the board, plus the taps themselves. Null if unsolvable.
  function solveMinimal(n, lit) {
    const sys = solveAll(n, lit);
    if (!sys) return null;
    const { base, basis } = sys;
    let best = base;
    let bestWeight = base.reduce((sum, v) => sum + v, 0);
    if (basis.length <= MAX_FREE_FOR_PAR) {
      for (let mask = 1; mask < 1 << basis.length; mask++) {
        const candidate = base.slice();
        for (let k = 0; k < basis.length; k++) {
          if (mask & (1 << k)) for (let j = 0; j < candidate.length; j++) candidate[j] ^= basis[k][j];
        }
        const weight = candidate.reduce((sum, v) => sum + v, 0);
        if (weight < bestWeight) {
          best = candidate;
          bestWeight = weight;
        }
      }
    }
    const presses = [];
    best.forEach((v, i) => v && presses.push(i));
    return { presses, par: presses.length };
  }

  const isSolved = (lit) => lit.every((v) => v === 0);

  if (typeof document === "undefined") {
    globalThis.__lightsOut = { neighbourhood, tapped, randomPuzzle, solveMinimal, isSolved };
    return;
  }

  const settings = GameSettings.mount({
    id: "lights-out",
    fields: [
      {
        id: "size",
        label: "Board size",
        hint: "A bigger board has more lights and a higher par.",
        type: "range",
        min: 3,
        max: 7,
        step: 1,
        default: "5",
      },
      {
        id: "hints",
        label: "Allow hints",
        hint: "Adds a Hint button that highlights a tap that keeps you on the shortest path. Hinted runs are not saved as a best.",
        type: "toggle",
        default: true,
      },
    ],
    onChange(values) {
      const n = readSize();
      if (n !== state.n) newPuzzle();
      else applyDisplaySettings();
    },
  });

  const els = {
    moves: document.getElementById("moves"),
    par: document.getElementById("par"),
    lit: document.getElementById("lit"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    grid: document.getElementById("grid"),
    reset: document.getElementById("reset-btn"),
    hint: document.getElementById("hint-btn"),
    fresh: document.getElementById("new-btn"),
    again: document.getElementById("again-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
  };

  const state = {
    n: 5,
    start: new Uint8Array(25),
    lit: new Uint8Array(25),
    moves: 0,
    par: 0,
    hintCell: -1,
    hinted: false,
    done: false,
  };

  let cells = [];

  function readSize() {
    const n = Number(settings.values.size);
    return Number.isInteger(n) && n >= 3 && n <= 7 ? n : 5;
  }

  function readBest(n) {
    try {
      const stored = Number(localStorage.getItem(`${BEST_PREFIX}.${n}`));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }

  function writeBest(n, moves) {
    try {
      localStorage.setItem(`${BEST_PREFIX}.${n}`, String(moves));
    } catch {
      /* the puzzle still finishes */
    }
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  function applyDisplaySettings() {
    els.hint.hidden = settings.values.hints === false;
  }

  function buildGrid() {
    const n = state.n;
    els.grid.style.setProperty("--n", String(n));
    cells = Array.from({ length: n * n }, (_, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "light";
      button.dataset.index = String(i);
      button.setAttribute("aria-label", `Row ${((i / n) | 0) + 1}, column ${(i % n) + 1}`);
      return button;
    });
    els.grid.replaceChildren(...cells);
  }

  function render() {
    cells.forEach((button, i) => {
      button.classList.toggle("is-on", state.lit[i] === 1);
      button.classList.toggle("is-hint", state.hintCell === i);
      button.setAttribute("aria-pressed", state.lit[i] ? "true" : "false");
      button.disabled = state.done;
    });
    const lit = state.lit.reduce((sum, v) => sum + v, 0);
    els.moves.textContent = String(state.moves);
    els.par.textContent = state.par ? String(state.par) : "—";
    els.lit.textContent = String(lit);
    const best = readBest(state.n);
    els.best.textContent = best ? String(best) : "—";
    els.hint.disabled = state.done;
  }

  // Keeps the same puzzle, back to where it started.
  function restart() {
    state.lit = state.start.slice();
    state.moves = 0;
    state.hintCell = -1;
    state.hinted = false;
    state.done = false;
    els.summary.hidden = true;
    render();
    setStatus("Switch every light off.");
  }

  function newPuzzle() {
    state.n = readSize();
    state.start = randomPuzzle(state.n);
    state.par = solveMinimal(state.n, state.start).par;
    buildGrid();
    applyDisplaySettings();
    restart();
  }

  function finish() {
    state.done = true;
    state.hintCell = -1;
    const previous = readBest(state.n);
    const record = !state.hinted && (!previous || state.moves < previous);
    if (record) writeBest(state.n, state.moves);
    const perfect = state.moves === state.par && !state.hinted;
    els.summaryTitle.textContent = perfect ? "Perfect" : "Lights out";
    els.summaryText.textContent =
      `Solved in ${state.moves} ${state.moves === 1 ? "tap" : "taps"}. The par is ${state.par}.` +
      `${perfect ? " You found the shortest solution." : ""}` +
      `${record ? " New best." : ""}` +
      `${state.hinted ? " Hints were used, so this is not saved as a best." : ""}`;
    els.summary.hidden = false;
    render();
    setStatus(perfect ? "Perfect: the fewest taps possible." : "All lights off.", "ok");
    els.again.focus({ preventScroll: true });
  }

  function tap(i) {
    if (state.done || i < 0 || i >= state.lit.length) return;
    state.lit = tapped(state.n, state.lit, i);
    state.moves++;
    state.hintCell = -1;
    if (isSolved(state.lit)) {
      finish();
      return;
    }
    render();
    const left = state.lit.reduce((sum, v) => sum + v, 0);
    setStatus(`${left} ${left === 1 ? "light is" : "lights are"} still on.`);
  }

  function showHint() {
    if (state.done) return;
    const plan = solveMinimal(state.n, state.lit);
    if (!plan || !plan.presses.length) return;
    state.hinted = true;
    state.hintCell = plan.presses[0];
    render();
    const r = (state.hintCell / state.n) | 0;
    const c = (state.hintCell % state.n) + 1;
    setStatus(`Hint: tap row ${r + 1}, column ${c}.`);
  }

  els.grid.addEventListener("click", (event) => {
    const button = event.target.closest(".light");
    if (button) tap(Number(button.dataset.index));
  });
  els.reset.addEventListener("click", restart);
  els.hint.addEventListener("click", showHint);
  els.fresh.addEventListener("click", newPuzzle);
  els.again.addEventListener("click", newPuzzle);

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea")) return;
    const moves = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1 };
    const focused = cells.indexOf(document.activeElement);
    if (focused >= 0 && moves[event.key] !== undefined) {
      event.preventDefault();
      const n = state.n;
      const vertical = event.key === "ArrowUp" || event.key === "ArrowDown";
      let next = focused;
      if (vertical) {
        const row = (focused / n) | 0;
        const target = row + moves[event.key];
        if (target >= 0 && target < n) next = focused + moves[event.key] * n;
      } else {
        const col = focused % n;
        const target = col + moves[event.key];
        if (target >= 0 && target < n) next = focused + moves[event.key];
      }
      cells[next].focus();
      return;
    }
    if (event.key === "h" || event.key === "H") {
      if (settings.values.hints === false) return;
      event.preventDefault();
      showHint();
    } else if (event.key === "r" || event.key === "R") {
      event.preventDefault();
      restart();
    } else if (event.key === "n" || event.key === "N") {
      event.preventDefault();
      newPuzzle();
    }
  });

  newPuzzle();
})();
