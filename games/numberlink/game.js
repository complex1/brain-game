(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.numberlink.best";
  const SIZES = [5, 6, 7];
  const START_COLOURS = { 5: 4, 6: 5, 7: 6 };
  const MAX_COLOURS = 12;
  const BUDGET_MS = 8000;
  const MIN_PATH = 3;
  const NODE_CAP = 120000;
  
  // ---------- Pure logic ----------
  // Cells are numbered 0..n*n-1 in reading order. A puzzle is a list of pairs { a, b } of
  // end points; the answer joins every pair with a path and covers every cell.

  function neighboursOf(n, i) {
    const r = (i / n) | 0;
    const c = i % n;
    const list = [];
    if (r > 0) list.push(i - n);
    if (c > 0) list.push(i - 1);
    if (c < n - 1) list.push(i + 1);
    if (r < n - 1) list.push(i + n);
    return list;
  }

  function adjacent(n, i, j) {
    return neighboursOf(n, i).includes(j);
  }

  // A random path through every cell, built by repeatedly "backbiting" a snake.
  function hamiltonianPath(n, random = Math.random) {
    let path = [];
    for (let r = 0; r < n; r++) {
      for (let k = 0; k < n; k++) path.push(r * n + (r % 2 ? n - 1 - k : k));
    }
    const index = new Int16Array(n * n);
    const reindex = () => path.forEach((cell, at) => { index[cell] = at; });
    reindex();
    const steps = n * n * 40;
    for (let s = 0; s < steps; s++) {
      if (random() < 0.5) {
        path.reverse();
        reindex();
      }
      const head = path[path.length - 1];
      const options = neighboursOf(n, head).filter((cell) => index[cell] < path.length - 2);
      if (!options.length) continue;
      const pick = options[Math.floor(random() * options.length)];
      const at = index[pick];
      path = path.slice(0, at + 1).concat(path.slice(at + 1).reverse());
      reindex();
    }
    return path;
  }

  function randomLengths(total, count, minimum, random) {
    const spare = total - count * minimum;
    const cuts = [];
    for (let k = 0; k < count - 1; k++) cuts.push(Math.floor(random() * (spare + 1)));
    cuts.sort((x, y) => x - y);
    const lengths = [];
    let previous = 0;
    for (const cut of cuts.concat([spare])) {
      lengths.push(minimum + cut - previous);
      previous = cut;
    }
    return lengths;
  }

  // Counts the ways to join every pair so that all cells are used. Returns -1 if it gave up.
  function countSolutions(n, pairs, limit = 2, nodeCap = NODE_CAP) {
    const size = n * n;
    const nbrs = Array.from({ length: size }, (_, i) => neighboursOf(n, i));
    const owner = new Int8Array(size).fill(-1);
    const head = [];
    const end = [];
    const done = [];
    pairs.forEach((pair, k) => {
      owner[pair.a] = k;
      owner[pair.b] = k;
      head.push(pair.a);
      end.push(pair.b);
      done.push(false);
    });
    let found = 0;
    let nodes = 0;
    let aborted = false;

    const open = (j) => {
      const k = owner[j];
      return k === -1 || (!done[k] && (j === head[k] || j === end[k]));
    };

    function viable() {
      for (let i = 0; i < size; i++) {
        if (owner[i] === -1) {
          let count = 0;
          for (const j of nbrs[i]) if (open(j)) count++;
          if (count < 2) return false;
        }
      }
      for (let k = 0; k < pairs.length; k++) {
        if (done[k]) continue;
        let ok = false;
        for (const j of nbrs[end[k]]) if (owner[j] === -1 || j === head[k]) ok = true;
        if (!ok) return false;
      }
      return true;
    }

    function dfs(empty) {
      if (aborted || found >= limit) return;
      if (++nodes > nodeCap) {
        aborted = true;
        return;
      }
      let pick = -1;
      let moves = null;
      for (let k = 0; k < pairs.length; k++) {
        if (done[k]) continue;
        const options = [];
        for (const j of nbrs[head[k]]) if (owner[j] === -1 || j === end[k]) options.push(j);
        if (!options.length) return;
        if (!moves || options.length < moves.length) {
          pick = k;
          moves = options;
          if (options.length === 1) break;
        }
      }
      if (pick < 0) {
        if (empty === 0) found++;
        return;
      }
      const previous = head[pick];
      for (const move of moves) {
        if (move === end[pick]) {
          done[pick] = true;
          if (viable()) dfs(empty);
          done[pick] = false;
        } else {
          owner[move] = pick;
          head[pick] = move;
          if (viable()) dfs(empty - 1);
          owner[move] = -1;
          head[pick] = previous;
        }
        if (aborted || found >= limit) return;
      }
    }

    if (viable()) dfs(size - pairs.length * 2);
    return aborted && found < limit ? -1 : found;
  }

  // Starts with a few long paths. If the puzzle has several answers, one path is split in two,
  // which adds clues, until the answer is unique.
  function makePuzzle(n, colours = START_COLOURS[n], random = Math.random, budgetMs = BUDGET_MS, maxColours = MAX_COLOURS) {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      const path = hamiltonianPath(n, random);
      const lengths = randomLengths(n * n, colours, MIN_PATH, random);
      let paths = [];
      let at = 0;
      for (const length of lengths) {
        paths.push(path.slice(at, at + length));
        at += length;
      }
      while (paths.length <= maxColours) {
        const pairs = paths.map((cells) => ({ a: cells[0], b: cells[cells.length - 1] }));
        const count = countSolutions(n, pairs, 2);
        if (count === 1) return { n, pairs, solution: paths };
        if (count < 0) break;
        const splittable = paths.map((cells, k) => k).filter((k) => paths[k].length >= MIN_PATH * 2);
        if (!splittable.length) break;
        const k = splittable[Math.floor(random() * splittable.length)];
        const cells = paths[k];
        const cut = MIN_PATH + Math.floor(random() * (cells.length - 2 * MIN_PATH + 1));
        paths = paths.slice(0, k).concat([cells.slice(0, cut), cells.slice(cut)], paths.slice(k + 1));
      }
    }
    return null;
  }

  // Validates a set of drawn paths against a puzzle.
  function isSolved(n, pairs, paths) {
    const seen = new Set();
    for (let k = 0; k < pairs.length; k++) {
      const path = paths[k] || [];
      if (path.length < 2) return false;
      const first = path[0];
      const last = path[path.length - 1];
      const joined = (first === pairs[k].a && last === pairs[k].b) || (first === pairs[k].b && last === pairs[k].a);
      if (!joined) return false;
      for (let s = 0; s < path.length; s++) {
        if (seen.has(path[s])) return false;
        seen.add(path[s]);
        if (s > 0 && !adjacent(n, path[s - 1], path[s])) return false;
      }
    }
    return seen.size === n * n;
  }

  if (typeof document === "undefined") {
    globalThis.__numberlink = { neighboursOf, hamiltonianPath, countSolutions, makePuzzle, isSolved };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: "numberlink",
    fields: [
      {
        id: "size",
        label: "Grid size",
        hint: "A larger grid has more pairs to link.",
        type: "choice",
        options: SIZES.map((n) => ({ value: String(n), label: `${n} × ${n}` })),
        default: "6",
      },
      {
        id: "hints",
        label: "Allow hints",
        hint: "Adds a Hint button that draws one correct path. A solve that used a hint is not saved as a best time.",
        type: "toggle",
        default: true,
      },
    ],
    onChange() {
      if (readSize() !== state.n) showIdle();
      else applyDisplaySettings();
    },
  });

  const els = {
    linked: document.getElementById("linked"),
    time: document.getElementById("time"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    board: document.getElementById("board"),
    tools: document.getElementById("tools"),
    reset: document.getElementById("reset-btn"),
    hint: document.getElementById("hint-btn"),
    start: document.getElementById("start-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
    again: document.getElementById("again-btn"),
  };

  const SVG = "http://www.w3.org/2000/svg";

  const state = {
    n: 6,
    phase: "idle",
    puzzle: null,
    paths: [],
    owner: new Int8Array(0),
    terminal: new Int8Array(0),
    drawing: -1,
    cursor: 0,
    keyDrawing: false,
    hinted: false,
    startedAt: 0,
    elapsed: 0,
    timer: 0,
  };

  function readSize() {
    const n = Number(settings.values.size);
    return SIZES.includes(n) ? n : 6;
  }

  function readBest() {
    try {
      const stored = Number(localStorage.getItem(`${BEST_PREFIX}.${state.n}`));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }

  function writeBest(seconds) {
    try {
      localStorage.setItem(`${BEST_PREFIX}.${state.n}`, String(seconds));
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

  function svg(tag, attrs = {}, parent) {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (parent) parent.append(node);
    return node;
  }

  const centre = (cell) => [(cell % state.n) + 0.5, Math.floor(cell / state.n) + 0.5];

  function rebuildOwner() {
    state.owner.fill(-1);
    state.paths.forEach((path, k) => path.forEach((cell) => { state.owner[cell] = k; }));
  }

  function isComplete(k) {
    const path = state.paths[k];
    if (path.length < 2) return false;
    const { a, b } = state.puzzle.pairs[k];
    const first = path[0];
    const last = path[path.length - 1];
    return (first === a && last === b) || (first === b && last === a);
  }

  function render() {
    const n = state.n;
    const root = svg("svg", { viewBox: `0 0 ${n} ${n}`, class: "board__svg", role: "img", "aria-label": "Numberlink grid" });
    svg("rect", { x: 0, y: 0, width: n, height: n, class: "board__bg" }, root);
    state.paths.forEach((path, k) => {
      for (const cell of path) {
        const [cx, cy] = centre(cell);
        svg("rect", { x: cx - 0.5, y: cy - 0.5, width: 1, height: 1, class: `tile col-${k}` }, root);
      }
    });
    for (let i = 1; i < n; i++) {
      svg("line", { x1: i, y1: 0, x2: i, y2: n, class: "board__line" }, root);
      svg("line", { x1: 0, y1: i, x2: n, y2: i, class: "board__line" }, root);
    }
    state.paths.forEach((path, k) => {
      if (path.length > 1) {
        const points = path.map((cell) => centre(cell).join(",")).join(" ");
        svg("polyline", { points, class: `wire col-${k}${isComplete(k) ? " is-done" : ""}` }, root);
      }
    });
    state.puzzle.pairs.forEach((pair, k) => {
      for (const cell of [pair.a, pair.b]) {
        const [cx, cy] = centre(cell);
        svg("circle", { cx, cy, r: 0.34, class: `dot col-${k}` }, root);
        const label = svg("text", { x: cx, y: cy, class: "dot__label" }, root);
        label.textContent = String(k + 1);
      }
    });
    if (state.phase === "play") {
      const [cx, cy] = centre(state.cursor);
      svg("rect", { x: cx - 0.46, y: cy - 0.46, width: 0.92, height: 0.92, rx: 0.08, class: `cursor${state.keyDrawing ? " is-drawing" : ""}` }, root);
    }
    els.board.replaceChildren(root);
    const linked = state.paths.filter((_, k) => isComplete(k)).length;
    els.linked.textContent = `${linked}/${state.puzzle.pairs.length}`;
    const best = readBest();
    els.best.textContent = best ? clock(best) : "—";
  }

  function showIdle() {
    window.clearInterval(state.timer);
    state.n = readSize();
    state.phase = "idle";
    state.puzzle = null;
    state.drawing = -1;
    state.keyDrawing = false;
    els.board.replaceChildren();
    els.board.style.setProperty("--n", String(state.n));
    els.tools.hidden = true;
    els.summary.hidden = true;
    els.start.hidden = false;
    els.start.disabled = false;
    els.start.textContent = "Start";
    els.time.textContent = "0:00";
    els.linked.textContent = "0";
    const best = readBest();
    els.best.textContent = best ? clock(best) : "—";
    applyDisplaySettings();
    setStatus("Press Start. Link every pair and fill every square.");
  }

  function tick() {
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    els.time.textContent = clock(state.elapsed);
  }

  function begin() {
    window.clearInterval(state.timer);
    state.n = readSize();
    state.phase = "building";
    els.start.disabled = true;
    els.summary.hidden = true;
    setStatus("Generating a puzzle with one solution…");
    window.setTimeout(() => {
      const puzzle = makePuzzle(state.n);
      if (!puzzle) {
        state.phase = "idle";
        els.start.disabled = false;
        setStatus("Could not build a puzzle this time. Press Start to try again.", "bad");
        return;
      }
      state.puzzle = puzzle;
      state.paths = puzzle.pairs.map(() => []);
      state.owner = new Int8Array(state.n * state.n).fill(-1);
      state.terminal = new Int8Array(state.n * state.n).fill(-1);
      puzzle.pairs.forEach((pair, k) => {
        state.terminal[pair.a] = k;
        state.terminal[pair.b] = k;
      });
      state.drawing = -1;
      state.keyDrawing = false;
      state.cursor = puzzle.pairs[0].a;
      state.hinted = false;
      state.phase = "play";
      state.startedAt = performance.now();
      state.elapsed = 0;
      els.board.style.setProperty("--n", String(state.n));
      els.tools.hidden = false;
      els.start.hidden = true;
      applyDisplaySettings();
      els.time.textContent = "0:00";
      state.timer = window.setInterval(tick, 500);
      render();
      setStatus("Drag from a number to the matching number.");
    }, 30);
  }

  function finish() {
    window.clearInterval(state.timer);
    state.phase = "done";
    state.drawing = -1;
    state.keyDrawing = false;
    tick();
    const previous = readBest();
    const record = !state.hinted && (!previous || state.elapsed < previous);
    if (record) writeBest(state.elapsed);
    els.summaryTitle.textContent = "Solved";
    els.summaryText.textContent =
      `${state.n} × ${state.n} puzzle with ${state.puzzle.pairs.length} pairs in ${clock(state.elapsed)}.` +
      `${record ? " New best." : ""}` +
      `${state.hinted ? " Hints were used, so this is not saved as a best time." : ""}`;
    els.summary.hidden = false;
    els.tools.hidden = true;
    render();
    setStatus("Every pair is linked and every square is filled.", "ok");
    els.again.focus({ preventScroll: true });
  }

  function afterChange() {
    rebuildOwner();
    render();
    if (isSolved(state.n, state.puzzle.pairs, state.paths)) {
      finish();
      return;
    }
    const filled = state.owner.reduce((count, k) => count + (k >= 0 ? 1 : 0), 0);
    const linked = state.paths.filter((_, k) => isComplete(k)).length;
    if (linked === state.puzzle.pairs.length && filled < state.n * state.n) {
      setStatus("All pairs are linked, but some squares are empty. Reroute the paths.", "bad");
    } else {
      setStatus(`${filled}/${state.n * state.n} squares filled.`);
    }
  }

  // Start drawing from a number, or pick up an existing path at the square touched.
  function startDraw(cell) {
    if (state.phase !== "play") return false;
    state.cursor = cell;
    const end = state.terminal[cell];
    if (end >= 0) {
      state.paths[end] = [cell];
      state.drawing = end;
    } else if (state.owner[cell] >= 0) {
      const k = state.owner[cell];
      state.paths[k] = state.paths[k].slice(0, state.paths[k].indexOf(cell) + 1);
      state.drawing = k;
    } else {
      return false;
    }
    afterChange();
    return true;
  }

  function stepTo(cell) {
    const k = state.drawing;
    const path = state.paths[k];
    const head = path[path.length - 1];
    if (cell === head || !adjacent(state.n, head, cell)) return false;
    const at = path.indexOf(cell);
    if (at >= 0) {
      // Back over the path just drawn.
      state.paths[k] = path.slice(0, at + 1);
      return true;
    }
    if (isComplete(k)) return false;
    const other = state.terminal[cell];
    if (other >= 0 && other !== k) return false;
    const owner = state.owner[cell];
    if (owner >= 0 && owner !== k) {
      // Cut the path being crossed just before this square.
      state.paths[owner] = state.paths[owner].slice(0, state.paths[owner].indexOf(cell));
    }
    path.push(cell);
    return true;
  }

  // Moves toward a square one step at a time, so fast drags do not skip squares.
  function dragTo(target) {
    if (state.drawing < 0) return;
    let changed = false;
    for (let guard = 0; guard < state.n * 2; guard++) {
      const path = state.paths[state.drawing];
      const head = path[path.length - 1];
      if (head === target) break;
      const dr = Math.floor(target / state.n) - Math.floor(head / state.n);
      const dc = (target % state.n) - (head % state.n);
      const next = Math.abs(dr) >= Math.abs(dc) ? head + Math.sign(dr) * state.n : head + Math.sign(dc);
      if (!stepTo(next)) break;
      changed = true;
      rebuildOwner();
    }
    if (changed) {
      state.cursor = state.paths[state.drawing][state.paths[state.drawing].length - 1];
      afterChange();
    }
  }

  function cellAt(event) {
    const rect = els.board.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * state.n;
    const y = ((event.clientY - rect.top) / rect.height) * state.n;
    if (x < 0 || y < 0 || x >= state.n || y >= state.n) return -1;
    return Math.floor(y) * state.n + Math.floor(x);
  }

  els.board.addEventListener("pointerdown", (event) => {
    if (state.phase !== "play" || event.button > 0) return;
    const cell = cellAt(event);
    if (cell < 0) return;
    if (startDraw(cell)) {
      els.board.setPointerCapture(event.pointerId);
      event.preventDefault();
    }
  });
  els.board.addEventListener("pointermove", (event) => {
    if (state.phase !== "play" || state.drawing < 0 || state.keyDrawing) return;
    const cell = cellAt(event);
    if (cell >= 0) dragTo(cell);
  });
  const endPointer = () => {
    if (!state.keyDrawing) state.drawing = -1;
  };
  els.board.addEventListener("pointerup", endPointer);
  els.board.addEventListener("pointercancel", endPointer);

  els.reset.addEventListener("click", () => {
    if (state.phase !== "play") return;
    state.paths = state.puzzle.pairs.map(() => []);
    state.drawing = -1;
    state.keyDrawing = false;
    afterChange();
    setStatus("Paths cleared.");
  });

  els.hint.addEventListener("click", () => {
    if (state.phase !== "play") return;
    const wrong = state.puzzle.solution
      .map((solution, k) => k)
      .filter((k) => {
        const have = state.paths[k];
        const want = state.puzzle.solution[k];
        const same = have.length === want.length && (have.every((c, i) => c === want[i]) || have.every((c, i) => c === want[want.length - 1 - i]));
        return !same;
      });
    if (!wrong.length) return;
    const k = wrong[Math.floor(Math.random() * wrong.length)];
    const want = state.puzzle.solution[k];
    want.forEach((cell) => {
      const owner = state.owner[cell];
      if (owner >= 0 && owner !== k) {
        const path = state.paths[owner];
        state.paths[owner] = path.slice(0, path.indexOf(cell));
        rebuildOwner();
      }
    });
    state.paths[k] = want.slice();
    state.drawing = -1;
    state.keyDrawing = false;
    state.hinted = true;
    afterChange();
    if (state.phase === "play") setStatus(`Hint: pair ${k + 1} is drawn for you.`);
  });

  els.start.addEventListener("click", begin);
  els.again.addEventListener("click", begin);

  els.board.addEventListener("keydown", (event) => {
    if (state.phase !== "play" || event.ctrlKey || event.metaKey || event.altKey) return;
    const arrows = { ArrowUp: -state.n, ArrowDown: state.n, ArrowLeft: -1, ArrowRight: 1 };
    if (event.key in arrows) {
      event.preventDefault();
      const delta = arrows[event.key];
      const row = Math.floor(state.cursor / state.n);
      const col = state.cursor % state.n;
      if ((event.key === "ArrowLeft" && col === 0) || (event.key === "ArrowRight" && col === state.n - 1)) return;
      const next = state.cursor + delta;
      if (next < 0 || next >= state.n * state.n || (event.key === "ArrowUp" && row === 0)) return;
      if (state.keyDrawing && state.drawing >= 0) {
        dragTo(next);
      } else {
        state.cursor = next;
        render();
      }
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (state.keyDrawing) {
        state.keyDrawing = false;
        state.drawing = -1;
        render();
      } else if (startDraw(state.cursor)) {
        state.keyDrawing = true;
        render();
      }
    } else if (event.key === "Escape") {
      state.keyDrawing = false;
      state.drawing = -1;
      render();
    }
  });

  showIdle();
})();
