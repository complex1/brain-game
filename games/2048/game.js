(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.2048.best";
  const TARGET = 2048;
  const UNDO_LIMIT = 50;
  const SWIPE_PX = 24;

  // Slides one row to the left, merging equal neighbours once per move.
  function slideRow(row) {
    const tiles = row.filter(Boolean);
    const out = [];
    let gained = 0;
    for (let i = 0; i < tiles.length; i++) {
      if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
        const merged = tiles[i] * 2;
        out.push(merged);
        gained += merged;
        i++;
      } else {
        out.push(tiles[i]);
      }
    }
    while (out.length < row.length) out.push(0);
    return { row: out, gained, moved: out.some((v, i) => v !== row[i]) };
  }

  const transpose = (g) => g[0].map((_, c) => g.map((r) => r[c]));
  const reverse = (g) => g.map((r) => r.slice().reverse());

  // Moves every tile in one direction. Returns the new grid, the points gained and whether anything moved.
  function moveGrid(grid, dir) {
    let work = grid.map((r) => r.slice());
    if (dir === "right") work = reverse(work);
    if (dir === "up") work = transpose(work);
    if (dir === "down") work = reverse(transpose(work));
    let gained = 0;
    let moved = false;
    work = work.map((row) => {
      const result = slideRow(row);
      gained += result.gained;
      moved = moved || result.moved;
      return result.row;
    });
    if (dir === "right") work = reverse(work);
    if (dir === "up") work = transpose(work);
    if (dir === "down") work = transpose(reverse(work));
    return { grid: work, gained, moved };
  }

  function spawn(grid, random = Math.random) {
    const empty = [];
    grid.forEach((row, r) => row.forEach((v, c) => { if (!v) empty.push([r, c]); }));
    if (!empty.length) return { grid, index: -1 };
    const [r, c] = empty[Math.floor(random() * empty.length)];
    const next = grid.map((row) => row.slice());
    next[r][c] = random() < 0.9 ? 2 : 4;
    return { grid: next, index: r * grid.length + c };
  }

  function canMove(grid) {
    const n = grid.length;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = grid[r][c];
        if (!v) return true;
        if (c + 1 < n && grid[r][c + 1] === v) return true;
        if (r + 1 < n && grid[r + 1][c] === v) return true;
      }
    }
    return false;
  }

  function maxTile(grid) {
    return Math.max(...grid.flat());
  }

  function emptyGrid(n) {
    return Array.from({ length: n }, () => new Array(n).fill(0));
  }

  if (typeof document === "undefined") {
    globalThis.__2048 = { slideRow, moveGrid, spawn, canMove, maxTile, emptyGrid, TARGET };
    return;
  }

  const settings = GameSettings.mount({
    id: "2048",
    fields: [
      {
        id: "size",
        label: "Board",
        hint: "The usual board is 4 × 4. A 5 × 5 board is more forgiving.",
        type: "choice",
        options: [
          { value: "4", label: "4 × 4" },
          { value: "5", label: "5 × 5" },
        ],
        default: "4",
      },
    ],
    onChange() {
      const n = readSize();
      if (n !== state.n) newGame();
    },
  });

  const els = {
    score: document.getElementById("score"),
    best: document.getElementById("best"),
    top: document.getElementById("top"),
    moves: document.getElementById("moves"),
    status: document.getElementById("status"),
    board: document.getElementById("board"),
    undo: document.getElementById("undo-btn"),
    fresh: document.getElementById("new-btn"),
    again: document.getElementById("again-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
  };

  const state = {
    n: 4,
    grid: emptyGrid(4),
    score: 0,
    moves: 0,
    spawned: -1,
    history: [],
    phase: "play",
    reached: false,
  };

  function readSize() {
    return settings.values.size === "5" ? 5 : 4;
  }

  function readBest(n) {
    try {
      const stored = Number(localStorage.getItem(`${BEST_PREFIX}.${n}`));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }

  function writeBest(n, score) {
    try {
      localStorage.setItem(`${BEST_PREFIX}.${n}`, String(score));
    } catch {
      /* the game still plays */
    }
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  function buildBoard() {
    els.board.style.setProperty("--n", String(state.n));
  }

  function render() {
    const n = state.n;
    const tiles = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const index = r * n + c;
        const value = state.grid[r][c];
        const tile = document.createElement("div");
        tile.className = "tile";
        if (value) {
          tile.dataset.v = String(value);
          tile.textContent = String(value);
          if (index === state.spawned) tile.classList.add("is-new");
        } else {
          tile.classList.add("is-empty");
        }
        tiles.push(tile);
      }
    }
    els.board.replaceChildren(...tiles);
    els.score.textContent = String(state.score);
    const best = Math.max(readBest(n), state.score);
    els.best.textContent = String(best);
    els.top.textContent = String(maxTile(state.grid));
    els.moves.textContent = String(state.moves);
    els.undo.disabled = state.phase !== "play" || !state.history.length;
  }

  function newGame() {
    state.n = readSize();
    state.grid = emptyGrid(state.n);
    state.score = 0;
    state.moves = 0;
    state.history = [];
    state.phase = "play";
    state.reached = false;
    state.spawned = -1;
    els.summary.hidden = true;
    let placed = spawn(state.grid);
    state.grid = placed.grid;
    placed = spawn(state.grid);
    state.grid = placed.grid;
    state.spawned = placed.index;
    buildBoard();
    render();
    setStatus("Use the arrow keys, WASD, or swipe the board.");
  }

  function finish() {
    state.phase = "over";
    const previous = readBest(state.n);
    const record = state.score > 0 && state.score > previous;
    if (record) writeBest(state.n, state.score);
    els.summaryTitle.textContent = "Game over";
    els.summaryText.textContent =
      `Score ${state.score}. Highest tile ${maxTile(state.grid)}, after ${state.moves} ${state.moves === 1 ? "move" : "moves"}.` +
      `${record ? " New best." : ""}`;
    els.summary.hidden = false;
    render();
    setStatus("No moves left.", "bad");
    els.again.focus({ preventScroll: true });
  }

  function slide(dir) {
    if (state.phase !== "play") return;
    const result = moveGrid(state.grid, dir);
    if (!result.moved) {
      setStatus("That way does not move any tile.", "bad");
      return;
    }
    state.history.push({ grid: state.grid, score: state.score, moves: state.moves });
    if (state.history.length > UNDO_LIMIT) state.history.shift();
    const placed = spawn(result.grid);
    state.grid = placed.grid;
    state.spawned = placed.index;
    state.score += result.gained;
    state.moves++;
    if (!state.reached && maxTile(state.grid) >= TARGET) {
      state.reached = true;
      setStatus(`${TARGET}! Keep going for a higher score.`, "ok");
    } else if (result.gained) {
      setStatus(`+${result.gained}`);
    } else {
      setStatus("Keep sliding.");
    }
    const best = readBest(state.n);
    if (state.score > best) writeBest(state.n, state.score);
    render();
    if (!canMove(state.grid)) finish();
  }

  function undo() {
    if (state.phase !== "play" || !state.history.length) return;
    const last = state.history.pop();
    state.grid = last.grid;
    state.score = last.score;
    state.moves = last.moves;
    state.spawned = -1;
    render();
    setStatus("Move undone.");
  }

  const KEYS = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
    w: "up",
    s: "down",
    a: "left",
    d: "right",
    W: "up",
    S: "down",
    A: "left",
    D: "right",
  };

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea")) return;
    const dir = KEYS[event.key];
    if (dir) {
      event.preventDefault();
      slide(dir);
    } else if (event.key === "u" || event.key === "U") {
      event.preventDefault();
      undo();
    } else if (event.key === "n" || event.key === "N") {
      event.preventDefault();
      newGame();
    }
  });

  // Swipe: take the dominant direction once the finger has moved far enough.
  let origin = null;
  els.board.addEventListener("pointerdown", (event) => {
    origin = { x: event.clientX, y: event.clientY };
  });
  els.board.addEventListener("pointerup", (event) => {
    if (!origin) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    origin = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    if (Math.abs(dx) > Math.abs(dy)) slide(dx > 0 ? "right" : "left");
    else slide(dy > 0 ? "down" : "up");
  });
  els.board.addEventListener("pointercancel", () => {
    origin = null;
  });

  els.undo.addEventListener("click", undo);
  els.fresh.addEventListener("click", newGame);
  els.again.addEventListener("click", newGame);

  newGame();
})();
