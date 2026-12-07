(() => {
  "use strict";

  const ID = "tsumego";
  const BLACK = 1;
  const WHITE = 2;

  // ---------- Pure logic ----------
  // A board is { n, c, ko }: c is a Uint8Array of n*n points (0 empty, 1 black, 2 white),
  // ko is the point that may not be retaken yet, or -1.

  const neighbourCache = new Map();

  function neighbours(n, p) {
    let table = neighbourCache.get(n);
    if (!table) {
      table = [];
      for (let q = 0; q < n * n; q++) {
        const r = Math.floor(q / n);
        const c = q % n;
        const list = [];
        if (r > 0) list.push(q - n);
        if (r < n - 1) list.push(q + n);
        if (c > 0) list.push(q - 1);
        if (c < n - 1) list.push(q + 1);
        table.push(list);
      }
      neighbourCache.set(n, table);
    }
    return table[p];
  }

  // targets: the points of the white group Black must capture. White stones elsewhere
  // (new moves White makes far away) do not count towards the win.
  function emptyBoard(n) {
    return { n, c: new Uint8Array(n * n), ko: -1, targets: [] };
  }

  function cloneBoard(board) {
    return { n: board.n, c: board.c.slice(), ko: board.ko, targets: board.targets };
  }

  function targetsAlive(board) {
    return board.targets.some((p) => board.c[p] === WHITE);
  }

  // Stones of the group containing p, and its liberty count.
  function groupAt(board, p) {
    const colour = board.c[p];
    const seen = new Set([p]);
    const stack = [p];
    let liberties = 0;
    const libSeen = new Set();
    while (stack.length) {
      const q = stack.pop();
      for (const r of neighbours(board.n, q)) {
        if (board.c[r] === 0) {
          if (!libSeen.has(r)) {
            libSeen.add(r);
            liberties++;
          }
        } else if (board.c[r] === colour && !seen.has(r)) {
          seen.add(r);
          stack.push(r);
        }
      }
    }
    return { stones: [...seen], liberties };
  }

  // Plays colour at p if legal. Returns the new board or null. Captured stones are removed.
  function play(board, colour, p) {
    if (p < 0 || board.c[p] !== 0 || p === board.ko) return null;
    const next = cloneBoard(board);
    next.c[p] = colour;
    const enemy = 3 - colour;
    let captured = [];
    for (const q of neighbours(board.n, p)) {
      if (next.c[q] === enemy) {
        const group = groupAt(next, q);
        if (group.liberties === 0) {
          for (const s of group.stones) {
            next.c[s] = 0;
            captured.push(s);
          }
        }
      }
    }
    const own = groupAt(next, p);
    if (own.liberties === 0) return null;
    next.ko = captured.length === 1 && own.stones.length === 1 && groupAt(next, p).liberties === 1 ? captured[0] : -1;
    return next;
  }

  function stoneCount(board, colour) {
    let total = 0;
    for (let i = 0; i < board.c.length; i++) if (board.c[i] === colour) total++;
    return total;
  }

  // Points worth considering: empty points within two steps of a stone.
  function candidates(board, colour) {
    const n = board.n;
    const near = new Set();
    for (let p = 0; p < n * n; p++) {
      if (!board.c[p]) continue;
      const r = Math.floor(p / n);
      const c = p % n;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < n && cc < n && !board.c[rr * n + cc]) near.add(rr * n + cc);
        }
      }
    }
    const list = [];
    for (const p of near) if (play(board, colour, p)) list.push(p);
    return list;
  }

  // Can Black capture every white stone within `depth` Black moves, whatever White does?
  // White may answer with any nearby move or pass.
  function blackWins(board, depth) {
    if (!targetsAlive(board)) return true;
    if (depth === 0) return false;
    for (const p of candidates(board, BLACK)) {
      const after = play(board, BLACK, p);
      if (!targetsAlive(after)) return true;
      const replies = candidates(after, WHITE).map((q) => play(after, WHITE, q));
      replies.push(after); // White passes: the board is unchanged and Black moves again
      if (replies.every((reply) => blackWins(reply, depth - 1))) return true;
    }
    return false;
  }

  // Fewest Black moves that force a capture, or Infinity if none within maxDepth.
  function mateLength(board, maxDepth) {
    for (let d = 1; d <= maxDepth; d++) if (blackWins(board, d)) return d;
    return Infinity;
  }

  // Empty points next to the target stones: the target group's liberties.
  function targetLiberties(board) {
    const seen = new Set();
    for (const t of board.targets) {
      if (board.c[t] !== WHITE) continue;
      for (const q of neighbours(board.n, t)) if (!board.c[q]) seen.add(q);
    }
    return seen.size;
  }

  // White's answer during play: the legal move that leaves the target group the most liberties.
  // It is a cheap, fixed defender, so the game never searches while the player is moving.
  // The stage's par was proven against every White reply, so Black can still finish within
  // par against this one.
  function defenderReply(board) {
    let best = null;
    let bestScore = -1;
    for (const q of candidates(board, WHITE)) {
      const next = play(board, WHITE, q);
      const score = targetLiberties(next);
      if (score > bestScore) {
        bestScore = score;
        best = { point: q, board: next };
      }
    }
    return best;
  }

  function starsFor(moves, par) {
    if (moves <= par) return 3;
    if (moves <= par + 2) return 2;
    return 1;
  }

  if (typeof document === "undefined") {
    globalThis.__tsumego = {
      BLACK,
      WHITE,
      emptyBoard,
      cloneBoard,
      neighbours,
      targetsAlive,
      play,
      groupAt,
      stoneCount,
      candidates,
      blackWins,
      mateLength,
      defenderReply,
      targetLiberties,
      starsFor,
    };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: ID,
    fields: [
      {
        id: "par",
        label: "Show par",
        hint: "Par is the fewest Black moves that capture the marked stones against the best defence. Turn it off to play without seeing it.",
        type: "toggle",
        default: true,
      },
    ],
    onChange() {
      applyDisplaySettings();
      if (state.phase === "play") render();
    },
  });

  const SVG = "http://www.w3.org/2000/svg";

  const els = {
    status: document.getElementById("status"),
    stageLabel: document.getElementById("stage-label"),
    moves: document.getElementById("moves"),
    par: document.getElementById("par"),
    mapPanel: document.getElementById("map-panel"),
    stageMap: document.getElementById("stage-map"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryStars: document.getElementById("summary-stars"),
    summaryText: document.getElementById("summary-text"),
    next: document.getElementById("next-btn"),
    replay: document.getElementById("replay-btn"),
    menu: document.getElementById("menu-btn"),
    play: document.getElementById("play"),
    board: document.getElementById("board"),
    undo: document.getElementById("undo-btn"),
    reset: document.getElementById("reset-btn"),
    stages: document.getElementById("stages-btn"),
  };

  const state = {
    data: null,
    progress: [],
    phase: "loading",
    index: 0,
    stage: null,
    board: null,
    history: [],
    moves: 0,
    last: -1,
    cursor: 0,
    svg: null,
  };

  const count = () => state.data.stages.length;
  // Black may spend par + 3 moves; one more without capturing and the group escapes.
  const limitFor = (stage) => stage.par + 3;

  function svg(tag, attrs = {}, parent) {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (parent) parent.append(node);
    return node;
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  function applyDisplaySettings() {
    els.par.textContent = settings.values.par === false || !state.stage ? "—" : String(state.stage.par);
  }

  function showMap() {
    state.phase = "map";
    els.play.hidden = true;
    els.summary.hidden = true;
    els.mapPanel.hidden = false;
    els.stageLabel.textContent = "—";
    els.moves.textContent = "0";
    els.par.textContent = "—";
    Stages.mountMap(els.stageMap, {
      count: count(),
      progress: state.progress,
      current: -1,
      label: "Stage",
      onPick: (i) => startStage(i),
    });
    setStatus("Pick a stage to begin. Each one unlocks when the stage before it is solved.");
  }

  function boardFrom(stage) {
    const board = emptyBoard(stage.size);
    board.c.set(stage.board);
    board.targets = stage.targets.slice();
    return board;
  }

  function startStage(index) {
    state.index = index;
    state.stage = state.data.stages[index];
    state.board = boardFrom(state.stage);
    state.history = [];
    state.moves = 0;
    state.last = -1;
    state.cursor = Math.floor(state.stage.size / 2) * state.stage.size + Math.floor(state.stage.size / 2);
    state.phase = "play";
    els.mapPanel.hidden = true;
    els.summary.hidden = true;
    els.play.hidden = false;
    els.stageLabel.textContent = `${index + 1} / ${count()}`;
    buildBoard();
    applyDisplaySettings();
    render();
    setStatus(`Stage ${index + 1}. You are Black. Capture the ringed white stones.`);
  }

  function buildBoard() {
    const { size } = state.stage;
    els.board.replaceChildren();
    els.board.style.setProperty("--size", String(size));
    const root = svg("svg", {
      viewBox: `-0.5 -0.5 ${size} ${size}`,
      class: "board__svg",
      role: "img",
      "aria-label": `${size} by ${size} board`,
    });
    els.board.append(root);
    state.svg = root;
  }

  function render() {
    const root = state.svg;
    const { board } = state;
    const n = board.n;
    root.replaceChildren();
    svg("rect", { x: -0.5, y: -0.5, width: n, height: n, class: "board__bg" }, root);
    for (let i = 0; i < n; i++) {
      svg("line", { x1: 0, y1: i, x2: n - 1, y2: i, class: "grid" }, root);
      svg("line", { x1: i, y1: 0, x2: i, y2: n - 1, class: "grid" }, root);
    }
    for (let p = 0; p < n * n; p++) {
      const r = Math.floor(p / n);
      const c = p % n;
      const colour = board.c[p];
      if (!colour) continue;
      const isTarget = colour === WHITE && board.targets.includes(p);
      const classes = ["stone", colour === BLACK ? "stone--black" : "stone--white"];
      if (isTarget) classes.push("is-target");
      svg("circle", { cx: c, cy: r, r: 0.44, class: classes.join(" ") }, root);
      if (p === state.last) svg("circle", { cx: c, cy: r, r: 0.12, class: "last-dot" }, root);
    }
    if (state.phase === "play") {
      const cursorPoint = state.cursor;
      for (let p = 0; p < n * n; p++) {
        if (board.c[p]) continue;
        const r = Math.floor(p / n);
        const c = p % n;
        const cls = `point${p === cursorPoint ? " is-cursor" : ""}`;
        svg("rect", { x: c - 0.5, y: r - 0.5, width: 1, height: 1, class: cls, "data-point": String(p) }, root);
      }
    }
    els.moves.textContent = String(state.moves);
    els.undo.disabled = state.phase !== "play" || !state.history.length;
  }

  function playBlack(p) {
    if (state.phase !== "play") return;
    if (state.board.c[p]) {
      setStatus("That point already has a stone.", "bad");
      return;
    }
    const next = play(state.board, BLACK, p);
    if (!next) {
      setStatus("That move is not allowed here: it would leave Black's stone with no liberties.", "bad");
      return;
    }
    state.history.push({ board: state.board, moves: state.moves, last: state.last });
    state.board = next;
    state.moves++;
    state.last = -1;
    state.cursor = p;

    if (!targetsAlive(next)) {
      render();
      finish(true);
      return;
    }
    if (state.moves >= limitFor(state.stage)) {
      render();
      finish(false);
      return;
    }

    const answer = defenderReply(next);
    if (answer) {
      state.board = answer.board;
      state.last = answer.point;
    }
    render();
    const left = limitFor(state.stage) - state.moves;
    setStatus(`White answered. ${left} move${left === 1 ? "" : "s"} left before the group escapes.`);
  }

  function undo() {
    if (state.phase !== "play" || !state.history.length) return;
    const previous = state.history.pop();
    state.board = previous.board;
    state.moves = previous.moves;
    state.last = previous.last;
    render();
    setStatus("Undone.");
  }

  function reset() {
    if (state.phase !== "play") return;
    state.board = boardFrom(state.stage);
    state.history = [];
    state.moves = 0;
    state.last = -1;
    render();
    setStatus("Back to the start.");
  }

  function finish(captured) {
    state.phase = "done";
    const { index, stage, moves } = state;
    els.play.hidden = true;
    els.summary.hidden = false;
    els.summaryTitle.textContent = `Stage ${index + 1} ${captured ? "complete" : "failed"}`;
    if (captured) {
      const stars = starsFor(moves, stage.par);
      state.progress = Stages.record(ID, count(), index, stars);
      els.summaryStars.textContent = Stages.starText(stars);
      els.summaryText.textContent =
        `The white group is captured in ${moves} move${moves === 1 ? "" : "s"}. Par is ${stage.par}.` +
        (stars === 3 ? " Perfect." : stars === 2 ? " Two moves over par gets two stars." : " Look for the shorter capture to earn more stars.");
      const hasNext = index + 1 < count();
      els.next.hidden = !hasNext;
      if (hasNext) els.next.disabled = !Stages.isOpen(state.progress, index + 1);
      setStatus("Captured.", "ok");
      render();
      (hasNext && !els.next.disabled ? els.next : els.replay).focus({ preventScroll: true });
    } else {
      els.summaryStars.textContent = "";
      els.summaryText.textContent = `The group got away after ${moves} moves. Par is ${stage.par}, so look for the capture before White can extend.`;
      els.next.hidden = true;
      setStatus("The group got away.", "bad");
      render();
      els.replay.focus({ preventScroll: true });
    }
  }

  // ----- Input -----
  els.board.addEventListener("click", (event) => {
    const point = event.target.closest("[data-point]");
    if (point) playBlack(Number(point.dataset.point));
  });
  els.undo.addEventListener("click", undo);
  els.reset.addEventListener("click", reset);
  els.stages.addEventListener("click", showMap);
  els.menu.addEventListener("click", showMap);
  els.replay.addEventListener("click", () => startStage(state.index));
  els.next.addEventListener("click", () => startStage(state.index + 1));

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea")) return;
    if (state.phase !== "play") return;
    const n = state.board.n;
    const moves = { ArrowUp: -n, ArrowDown: n, ArrowLeft: -1, ArrowRight: 1 };
    if (event.key in moves) {
      event.preventDefault();
      const r = Math.floor(state.cursor / n);
      const c = state.cursor % n;
      if ((event.key === "ArrowUp" && r === 0) || (event.key === "ArrowDown" && r === n - 1)) return;
      if ((event.key === "ArrowLeft" && c === 0) || (event.key === "ArrowRight" && c === n - 1)) return;
      state.cursor += moves[event.key];
      render();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      playBlack(state.cursor);
    } else if (event.key === "u" || event.key === "U") {
      undo();
    } else if (event.key === "r" || event.key === "R") {
      reset();
    }
  });

  // ----- Start -----
  fetch("stages.json")
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((data) => {
      state.data = data;
      state.progress = Stages.load(ID, count());
      showMap();
    })
    .catch(() => {
      setStatus("Could not load the stages. Check the connection and reload.", "bad");
    });
})();
