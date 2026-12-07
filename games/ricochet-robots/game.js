(() => {
  "use strict";

  const ID = "ricochet-robots";
  const DIRS = {
    up: [-1, 0],
    down: [1, 0],
    left: [0, -1],
    right: [0, 1],
  };
  const KEY_DIRS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
  const ROBOT_FILL = {
    red: "var(--color-danger)",
    blue: "var(--color-accent)",
    green: "var(--color-success)",
    yellow: "var(--color-warning)",
  };

  // ---------- Pure logic ----------
  // A board is { size, down, right }: down[p] is a wall on the south side of cell p,
  // right[p] a wall on its east side. Cells are numbered row by row from the top left.

  function canStep(board, p, dr, dc) {
    const { size, down, right } = board;
    const r = Math.floor(p / size);
    const c = p % size;
    if (dr === -1) return r > 0 && !down[p - size];
    if (dr === 1) return r < size - 1 && !down[p];
    if (dc === -1) return c > 0 && !right[p - 1];
    return c < size - 1 && !right[p];
  }

  // Cell where a robot at `from` stops when it slides in (dr, dc). `blocked` lists occupied cells.
  function slide(board, from, dr, dc, blocked) {
    const step = dr * board.size + dc;
    let at = from;
    while (canStep(board, at, dr, dc)) {
      const next = at + step;
      if (blocked.includes(next)) break;
      at = next;
    }
    return at;
  }

  // Returns the robot positions after sliding robot `k` in `dir`, or null if it cannot move.
  function moveRobot(board, robots, k, dir) {
    const [dr, dc] = DIRS[dir];
    const blocked = robots.filter((_, i) => i !== k);
    const to = slide(board, robots[k], dr, dc, blocked);
    if (to === robots[k]) return null;
    const next = robots.slice();
    next[k] = to;
    return next;
  }

  function isSolved(robots, target) {
    return robots[target.robot] === target.cell;
  }

  function starsFor(moves, par) {
    if (moves <= par) return 3;
    if (moves <= par + 2) return 2;
    return 1;
  }

  if (typeof document === "undefined") {
    globalThis.__ricochet = { canStep, slide, moveRobot, isSolved, starsFor, DIRS };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: ID,
    fields: [
      {
        id: "par",
        label: "Show par",
        hint: "Par is the fewest moves that solve the stage. Turn it off to play without seeing it.",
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
    legend: document.getElementById("legend"),
    dpad: document.querySelector(".dpad"),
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
    start: [],
    robots: [],
    selected: 0,
    history: [],
    moves: 0,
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

  function startStage(index) {
    state.index = index;
    state.stage = state.data.stages[index];
    const { stage } = state;
    state.board = { size: stage.size, down: Uint8Array.from(stage.walls.down), right: Uint8Array.from(stage.walls.right) };
    state.start = stage.robots.map((r) => r.cell);
    state.robots = state.start.slice();
    state.selected = 0;
    state.history = [];
    state.moves = 0;
    state.phase = "play";
    els.mapPanel.hidden = true;
    els.summary.hidden = true;
    els.play.hidden = false;
    els.stageLabel.textContent = `${index + 1} / ${count()}`;
    buildLegend();
    buildBoard();
    applyDisplaySettings();
    render();
    setStatus(`Stage ${index + 1}. Move the ${stage.robots[stage.target.robot].id} robot onto its target.`);
  }

  function buildLegend() {
    els.legend.replaceChildren(
      ...state.stage.robots.map((robot, k) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "robot-chip";
        button.dataset.robot = String(k);
        button.style.setProperty("--robot", ROBOT_FILL[robot.id]);
        const isTarget = k === state.stage.target.robot;
        button.textContent = `${k + 1} ${robot.id}${isTarget ? " · target" : ""}`;
        button.setAttribute("aria-label", `Select ${robot.id} robot${isTarget ? " (the target robot)" : ""}`);
        return button;
      })
    );
  }

  function buildBoard() {
    const { size } = state.board;
    els.board.replaceChildren();
    els.board.style.setProperty("--size", String(size));
    const root = svg("svg", { viewBox: `0 0 ${size} ${size}`, class: "board__svg", role: "img", "aria-label": "Grid" });
    els.board.append(root);
    state.svg = root;
  }

  function render() {
    const root = state.svg;
    const { size, down, right } = state.board;
    const { stage } = state;
    root.replaceChildren();
    svg("rect", { x: 0, y: 0, width: size, height: size, class: "board__bg" }, root);
    for (let i = 1; i < size; i++) {
      svg("line", { x1: i, y1: 0, x2: i, y2: size, class: "grid-line" }, root);
      svg("line", { x1: 0, y1: i, x2: size, y2: i, class: "grid-line" }, root);
    }
    // Target square, tinted in the target robot's colour.
    const tr = Math.floor(stage.target.cell / size);
    const tc = stage.target.cell % size;
    const targetRobot = stage.robots[stage.target.robot].id;
    svg("rect", { x: tc + 0.08, y: tr + 0.08, width: 0.84, height: 0.84, rx: 0.1, class: "target", style: `--robot:${ROBOT_FILL[targetRobot]}` }, root);
    svg("path", { d: `M${tc + 0.3} ${tr + 0.5}h0.4M${tc + 0.5} ${tr + 0.3}v0.4`, class: "target__mark", style: `--robot:${ROBOT_FILL[targetRobot]}` }, root);
    // Walls: thick lines along the south and east edges where a wall stands.
    for (let p = 0; p < size * size; p++) {
      const r = Math.floor(p / size);
      const c = p % size;
      if (down[p]) svg("line", { x1: c, y1: r + 1, x2: c + 1, y2: r + 1, class: "wall" }, root);
      if (right[p]) svg("line", { x1: c + 1, y1: r, x2: c + 1, y2: r + 1, class: "wall" }, root);
    }
    svg("rect", { x: 0, y: 0, width: size, height: size, class: "board__frame" }, root);
    state.robots.forEach((cell, k) => {
      const cx = (cell % size) + 0.5;
      const cy = Math.floor(cell / size) + 0.5;
      const group = svg("g", { class: `robot${k === state.selected ? " is-selected" : ""}`, "data-robot": String(k), style: `--robot:${ROBOT_FILL[stage.robots[k].id]}` }, root);
      if (k === state.selected) svg("circle", { cx, cy, r: 0.46, class: "robot__ring" }, group);
      svg("circle", { cx, cy, r: 0.36, class: "robot__body" }, group);
      const label = svg("text", { x: cx, y: cy, class: "robot__label" }, group);
      label.textContent = String(k + 1);
    });
    els.moves.textContent = String(state.moves);
    els.undo.disabled = state.phase !== "play" || !state.history.length;
    document.querySelectorAll(".robot-chip").forEach((chip) => {
      chip.classList.toggle("is-selected", Number(chip.dataset.robot) === state.selected);
    });
  }

  function select(k) {
    if (state.phase !== "play") return;
    state.selected = k;
    render();
  }

  function move(dir) {
    if (state.phase !== "play") return;
    const next = moveRobot(state.board, state.robots, state.selected, dir);
    if (!next) {
      setStatus("That robot cannot move that way.", "bad");
      return;
    }
    state.history.push(state.robots.slice());
    state.robots = next;
    state.moves++;
    render();
    if (isSolved(state.robots, state.stage.target)) {
      finish();
      return;
    }
    setStatus(`${state.moves} move${state.moves === 1 ? "" : "s"} so far.`);
  }

  function undo() {
    if (state.phase !== "play" || !state.history.length) return;
    state.robots = state.history.pop();
    state.moves--;
    render();
    setStatus("Undone.");
  }

  function reset() {
    if (state.phase !== "play") return;
    state.robots = state.start.slice();
    state.history = [];
    state.moves = 0;
    render();
    setStatus("Back to the start.");
  }

  function finish() {
    state.phase = "done";
    const { index, stage, moves } = state;
    const stars = starsFor(moves, stage.par);
    state.progress = Stages.record(ID, count(), index, stars);
    els.play.hidden = true;
    els.summary.hidden = false;
    els.summaryTitle.textContent = `Stage ${index + 1} complete`;
    els.summaryStars.textContent = Stages.starText(stars);
    els.summaryText.textContent =
      `Solved in ${moves} move${moves === 1 ? "" : "s"}. Par is ${stage.par}.` +
      (stars === 3 ? " Perfect." : stars === 2 ? " Two moves over par gets two stars." : " Try for fewer moves to earn more stars.");
    const hasNext = index + 1 < count();
    els.next.hidden = !hasNext;
    if (hasNext) els.next.disabled = !Stages.isOpen(state.progress, index + 1);
    setStatus("Solved.", "ok");
    applyDisplaySettings();
    render();
    (hasNext && !els.next.disabled ? els.next : els.replay).focus({ preventScroll: true });
  }

  // ----- Input -----
  els.board.addEventListener("click", (event) => {
    const robot = event.target.closest("[data-robot]");
    if (robot) select(Number(robot.dataset.robot));
  });
  els.legend.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-robot]");
    if (chip) select(Number(chip.dataset.robot));
  });
  els.dpad.addEventListener("click", (event) => {
    const button = event.target.closest("[data-dir]");
    if (button) move(button.dataset.dir);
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
    if (event.key in KEY_DIRS) {
      event.preventDefault();
      move(KEY_DIRS[event.key]);
    } else if (/^[1-9]$/.test(event.key) && Number(event.key) <= state.robots.length) {
      select(Number(event.key) - 1);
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
