(() => {
  "use strict";

  const ID = "pipe-flow";
  // Bits: N=1, E=2, S=4, W=8. A pipe's mask lists the sides it connects to.
  const BIT = { N: 1, E: 2, S: 4, W: 8 };
  const SIDES = [
    { bit: BIT.N, dr: -1, dc: 0 },
    { bit: BIT.E, dr: 0, dc: 1 },
    { bit: BIT.S, dr: 1, dc: 0 },
    { bit: BIT.W, dr: 0, dc: -1 },
  ];

  // ---------- Pure logic ----------

  const rotate = (mask, turns = 1) => {
    let m = mask;
    for (let t = 0; t < turns; t++) m = ((m << 1) | (m >> 3)) & 15;
    return m;
  };
  const opposite = (bit) => rotate(bit, 2);

  // Index of the neighbour of cell p on side `bit`, or -1 at the edge.
  function neighbour(size, p, bit) {
    const side = SIDES.find((s) => s.bit === bit);
    const r = Math.floor(p / size) + side.dr;
    const c = (p % size) + side.dc;
    if (r < 0 || c < 0 || r >= size || c >= size) return -1;
    return r * size + c;
  }

  // Which cells receive water: the source cell is lit, and water passes through any side
  // where both neighbours have a matching connection.
  function litCells(size, root, tiles) {
    const lit = new Uint8Array(size * size);
    const queue = [root];
    lit[root] = 1;
    while (queue.length) {
      const p = queue.pop();
      for (const side of SIDES) {
        if (!(tiles[p] & side.bit)) continue;
        const q = neighbour(size, p, side.bit);
        if (q < 0 || lit[q] || !(tiles[q] & opposite(side.bit))) continue;
        lit[q] = 1;
        queue.push(q);
      }
    }
    return lit;
  }

  function isSolved(size, root, drains, tiles) {
    const lit = litCells(size, root, tiles);
    return drains.every((p) => lit[p]);
  }

  // Clicks needed to turn `from` into `to`, rotating clockwise one click at a time.
  function clicksBetween(from, to) {
    for (let k = 0; k < 4; k++) if (rotate(from, k) === to) return k;
    return -1;
  }

  function starsFor(turns, par) {
    if (turns <= par) return 3;
    if (turns <= par + 2) return 2;
    return 1;
  }

  if (typeof document === "undefined") {
    globalThis.__pipeFlow = { rotate, opposite, neighbour, litCells, isSolved, clicksBetween, starsFor, BIT };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: ID,
    fields: [
      {
        id: "par",
        label: "Show par",
        hint: "Par is the number of clicks the intended pipe layout needs. Turn it off to play without seeing it.",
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
    turns: document.getElementById("turns"),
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
    tiles: [],
    history: [],
    turns: 0,
    cursor: 0,
    svg: null,
  };

  const count = () => state.data.stages.length;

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
    els.turns.textContent = "0";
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

  function startStage(index) {
    state.index = index;
    state.stage = state.data.stages[index];
    state.tiles = state.stage.start.slice();
    state.history = [];
    state.turns = 0;
    state.cursor = state.stage.root;
    state.phase = "play";
    els.mapPanel.hidden = true;
    els.summary.hidden = true;
    els.play.hidden = false;
    els.stageLabel.textContent = `${index + 1} / ${count()}`;
    buildBoard();
    applyDisplaySettings();
    render();
    setStatus(`Stage ${index + 1}. Click a pipe to turn it. Water must reach every drain.`);
  }

  function buildBoard() {
    const { size } = state.stage;
    els.board.replaceChildren();
    els.board.style.setProperty("--size", String(size));
    const root = svg("svg", { viewBox: `-0.6 0 ${size + 0.6} ${size}`, class: "board__svg", role: "img", "aria-label": "Pipe grid" });
    els.board.append(root);
    state.svg = root;
  }

  function render() {
    const root = state.svg;
    const { size, root: source, drains, fixed } = state.stage;
    root.replaceChildren();
    const lit = litCells(size, source, state.tiles);
    svg("rect", { x: -0.6, y: 0, width: size + 0.6, height: size, class: "board__bg" }, root);
    for (let p = 0; p < size * size; p++) {
      const r = Math.floor(p / size);
      const c = p % size;
      const group = svg("g", { class: `tile${lit[p] ? " is-lit" : ""}${fixed[p] ? " is-fixed" : ""}${p === state.cursor ? " is-cursor" : ""}`, "data-tile": String(p) }, root);
      svg("rect", { x: c, y: r, width: 1, height: 1, class: "tile__cell" }, group);
      const mask = state.tiles[p];
      const cx = c + 0.5;
      const cy = r + 0.5;
      if (mask) {
        for (const side of SIDES) {
          if (!(mask & side.bit)) continue;
          const ex = cx + side.dc * 0.5;
          const ey = cy + side.dr * 0.5;
          svg("line", { x1: cx, y1: cy, x2: ex, y2: ey, class: "pipe" }, group);
        }
        svg("circle", { cx, cy, r: 0.12, class: "pipe__joint" }, group);
      }
      if (drains.includes(p)) svg("circle", { cx, cy, r: 0.22, class: "drain" }, group);
      svg("rect", { x: c, y: r, width: 1, height: 1, class: "tile__hit" }, group);
    }
    // Water inlet on the left of the source cell.
    const sr = Math.floor(source / size) + 0.5;
    svg("line", { x1: -0.55, y1: sr, x2: 0, y2: sr, class: `inlet${lit[source] ? " is-lit" : ""}` }, root);
    els.turns.textContent = String(state.turns);
    els.undo.disabled = state.phase !== "play" || !state.history.length;
  }

  function turn(p) {
    if (state.phase !== "play") return;
    if (state.stage.fixed[p]) {
      setStatus("That pipe is fixed in place.", "bad");
      return;
    }
    if (!state.tiles[p]) return;
    state.history.push(state.tiles.slice());
    state.tiles[p] = rotate(state.tiles[p], 1);
    state.turns++;
    state.cursor = p;
    render();
    if (isSolved(state.stage.size, state.stage.root, state.stage.drains, state.tiles)) {
      finish();
      return;
    }
    setStatus(`${state.turns} turn${state.turns === 1 ? "" : "s"} so far.`);
  }

  function undo() {
    if (state.phase !== "play" || !state.history.length) return;
    state.tiles = state.history.pop();
    state.turns--;
    render();
    setStatus("Undone.");
  }

  function reset() {
    if (state.phase !== "play") return;
    state.tiles = state.stage.start.slice();
    state.history = [];
    state.turns = 0;
    render();
    setStatus("Back to the start.");
  }

  function finish() {
    state.phase = "done";
    const { index, stage, turns } = state;
    const stars = starsFor(turns, stage.par);
    state.progress = Stages.record(ID, count(), index, stars);
    els.play.hidden = true;
    els.summary.hidden = false;
    els.summaryTitle.textContent = `Stage ${index + 1} complete`;
    els.summaryStars.textContent = Stages.starText(stars);
    els.summaryText.textContent =
      `Water reaches every drain in ${turns} turn${turns === 1 ? "" : "s"}. Par is ${stage.par}.` +
      (stars === 3 ? " Perfect." : stars === 2 ? " Two turns over par gets two stars." : " Try for fewer turns to earn more stars.");
    const hasNext = index + 1 < count();
    els.next.hidden = !hasNext;
    if (hasNext) els.next.disabled = !Stages.isOpen(state.progress, index + 1);
    setStatus("Water is flowing.", "ok");
    render();
    (hasNext && !els.next.disabled ? els.next : els.replay).focus({ preventScroll: true });
  }

  // ----- Input -----
  els.board.addEventListener("click", (event) => {
    const tile = event.target.closest("[data-tile]");
    if (tile) turn(Number(tile.dataset.tile));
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
    const { size } = state.stage;
    const moves = { ArrowUp: -size, ArrowDown: size, ArrowLeft: -1, ArrowRight: 1 };
    if (event.key in moves) {
      event.preventDefault();
      const r = Math.floor(state.cursor / size);
      const c = state.cursor % size;
      if ((event.key === "ArrowUp" && r === 0) || (event.key === "ArrowDown" && r === size - 1)) return;
      if ((event.key === "ArrowLeft" && c === 0) || (event.key === "ArrowRight" && c === size - 1)) return;
      state.cursor += moves[event.key];
      render();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      turn(state.cursor);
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
