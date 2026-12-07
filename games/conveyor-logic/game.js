(() => {
  "use strict";

  const ID = "conveyor-logic";
  const COLOUR_FILL = {
    red: "var(--color-danger)",
    blue: "var(--color-accent)",
    green: "var(--color-success)",
    yellow: "var(--color-warning)",
  };

  // ---------- Pure logic ----------
  // Junctions are numbered heap-style: level d, index i -> 2^d - 1 + i. Each junction's mask
  // has one bit per colour: 0 sends that colour left, 1 sends it right.

  function routeJunctions(depth, masks, colour) {
    const visited = [];
    let index = 0;
    for (let d = 0; d < depth; d++) {
      const junction = (1 << d) - 1 + index;
      visited.push({ junction, level: d, index });
      index = index * 2 + ((masks[junction] >> colour) & 1);
    }
    return { visited, bin: index };
  }

  function routeBin(depth, masks, colour) {
    return routeJunctions(depth, masks, colour).bin;
  }

  function flip(masks, junction, colour) {
    const next = masks.slice();
    next[junction] ^= 1 << colour;
    return next;
  }

  function isSolved(depth, masks, targets) {
    return targets.every((bin, c) => routeBin(depth, masks, c) === bin);
  }

  function starsFor(flips, par) {
    if (flips <= par) return 3;
    if (flips <= par + 2) return 2;
    return 1;
  }

  if (typeof document === "undefined") {
    globalThis.__conveyor = { routeJunctions, routeBin, flip, isSolved, starsFor };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: ID,
    fields: [
      {
        id: "par",
        label: "Show par",
        hint: "Par is the number of switch flips the intended setup needs. Turn it off to play without seeing it.",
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
    flips: document.getElementById("flips"),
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
    targets: document.getElementById("targets"),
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
    masks: [],
    history: [],
    flips: 0,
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
    els.flips.textContent = "0";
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

  // Chips the player can flip, in the order the arrow keys walk through them.
  function chipList() {
    const { stage } = state;
    const list = [];
    for (let j = 0; j < (1 << stage.depth) - 1; j++) {
      if (stage.locked[j]) continue;
      for (let c = 0; c < stage.colours.length; c++) list.push({ j, c });
    }
    return list;
  }

  function startStage(index) {
    state.index = index;
    state.stage = state.data.stages[index];
    state.masks = state.stage.start.slice();
    state.history = [];
    state.flips = 0;
    const chips = chipList();
    state.cursor = 0;
    state.chips = chips;
    state.phase = "play";
    els.mapPanel.hidden = true;
    els.summary.hidden = true;
    els.play.hidden = false;
    els.stageLabel.textContent = `${index + 1} / ${count()}`;
    buildLegend();
    buildBoard();
    applyDisplaySettings();
    render();
    setStatus(`Stage ${index + 1}. Flip the switches so each colour drops into its target bin.`);
  }

  function buildLegend() {
    const { stage } = state;
    els.targets.replaceChildren(
      ...stage.colours.map((name, c) => {
        const chip = document.createElement("span");
        chip.className = "target-chip";
        chip.dataset.colour = String(c);
        chip.style.setProperty("--colour", COLOUR_FILL[name]);
        chip.textContent = `${name} → bin ${stage.targets[c] + 1}`;
        return chip;
      })
    );
  }

  function buildBoard() {
    els.board.replaceChildren();
    const root = svg("svg", { viewBox: "0 0 100 112", class: "board__svg", role: "img", "aria-label": "Conveyor diverters" });
    els.board.append(root);
    state.svg = root;
  }

  // Layout helpers. Junctions spread evenly over the width of their level.
  const junctionX = (level, index) => ((index + 0.5) * 100) / (1 << level);
  const junctionY = (level) => 18 + level * 22;
  const BIN_TOP = 84;
  const binX = (b) => ((b + 0.5) * 100) / state.stage.bins;

  function render() {
    const root = state.svg;
    const { stage } = state;
    const { depth, colours, bins, targets, locked } = stage;
    const k = colours.length;
    root.replaceChildren();

    // Input and tree edges.
    svg("rect", { x: 0, y: 0, width: 100, height: 112, class: "board__bg" }, root);
    svg("line", { x1: 50, y1: 4, x2: 50, y2: junctionY(0) - 6, class: "feed" }, root);
    for (let d = 0; d < depth; d++) {
      for (let i = 0; i < 1 << d; i++) {
        for (let side = 0; side < 2; side++) {
          const childLevel = d + 1;
          const childIndex = i * 2 + side;
          const x2 = childLevel === depth ? binX(childIndex) : junctionX(childLevel, childIndex);
          const y2 = childLevel === depth ? BIN_TOP : junctionY(childLevel);
          svg("line", { x1: junctionX(d, i), y1: junctionY(d), x2, y2: y2 - (childLevel === depth ? 0 : 6), class: "edge" }, root);
        }
      }
    }

    // Each colour's route, offset a little so the colours stay apart.
    colours.forEach((name, c) => {
      const { visited, bin } = routeJunctions(depth, state.masks, c);
      const shift = (c - (k - 1) / 2) * 1.6;
      const points = [[50 + shift, 6]];
      for (const step of visited) points.push([junctionX(step.level, step.index) + shift, junctionY(step.level)]);
      points.push([binX(bin) + shift, BIN_TOP - 2]);
      const route = svg("polyline", { points: points.map((p) => p.join(",")).join(" "), class: "route", style: `--colour:${COLOUR_FILL[name]}` }, root);
      route.setAttribute("data-colour", String(c));
    });

    // Bins with target markers. A target dot is filled when its colour lands there.
    for (let b = 0; b < bins; b++) {
      const x = (b * 100) / bins + 1;
      const w = 100 / bins - 2;
      svg("rect", { x, y: BIN_TOP, width: w, height: 22, rx: 1.2, class: "bin" }, root);
      svg("text", { x: x + w / 2, y: BIN_TOP + 19, class: "bin__label" }, root).textContent = String(b + 1);
      targets.forEach((target, c) => {
        if (target !== b) return;
        const landed = routeBin(depth, state.masks, c) === target;
        svg(
          "circle",
          { cx: x + w / 2 + (c - (k - 1) / 2) * 3.6, cy: BIN_TOP + 6, r: 1.6, class: `target-dot${landed ? " is-landed" : ""}`, style: `--colour:${COLOUR_FILL[colours[c]]}` },
          root
        );
      });
    }

    // Junctions and their switch chips.
    const chips = state.chips;
    for (let d = 0; d < depth; d++) {
      for (let i = 0; i < 1 << d; i++) {
        const j = (1 << d) - 1 + i;
        const x = junctionX(d, i);
        const y = junctionY(d);
        svg("circle", { cx: x, cy: y, r: 4.2, class: `junction${locked[j] ? " is-locked" : ""}` }, root);
        for (let c = 0; c < k; c++) {
          const cx = x + (c - (k - 1) / 2) * 5.6;
          const cy = y + 9.5;
          const bit = (state.masks[j] >> c) & 1;
          const index = chips.findIndex((chip) => chip.j === j && chip.c === c);
          const group = svg(
            "g",
            {
              class: `switch${locked[j] ? " is-locked" : ""}${index === state.cursor ? " is-cursor" : ""}`,
              "data-junction": String(j),
              "data-colour": String(c),
              style: `--colour:${COLOUR_FILL[colours[c]]}`,
            },
            root
          );
          svg("circle", { cx, cy, r: 2.3, class: "switch__body" }, group);
          const label = svg("text", { x: cx, y: cy, class: "switch__label" }, group);
          label.textContent = bit ? "R" : "L";
        }
      }
    }

    els.flips.textContent = String(state.flips);
    els.undo.disabled = state.phase !== "play" || !state.history.length;
    els.targets.querySelectorAll(".target-chip").forEach((chip) => {
      const c = Number(chip.dataset.colour);
      chip.classList.toggle("is-done", routeBin(depth, state.masks, c) === targets[c]);
    });
  }

  function flipSwitch(j, c) {
    if (state.phase !== "play") return;
    if (state.stage.locked[j]) {
      setStatus("That junction is locked.", "bad");
      return;
    }
    state.history.push(state.masks.slice());
    state.masks = flip(state.masks, j, c);
    state.flips++;
    render();
    if (isSolved(state.stage.depth, state.masks, state.stage.targets)) {
      finish();
      return;
    }
    setStatus(`${state.flips} flip${state.flips === 1 ? "" : "s"} so far.`);
  }

  function undo() {
    if (state.phase !== "play" || !state.history.length) return;
    state.masks = state.history.pop();
    state.flips--;
    render();
    setStatus("Undone.");
  }

  function reset() {
    if (state.phase !== "play") return;
    state.masks = state.stage.start.slice();
    state.history = [];
    state.flips = 0;
    render();
    setStatus("Back to the start.");
  }

  function finish() {
    state.phase = "done";
    const { index, stage, flips } = state;
    const stars = starsFor(flips, stage.par);
    state.progress = Stages.record(ID, count(), index, stars);
    els.play.hidden = true;
    els.summary.hidden = false;
    els.summaryTitle.textContent = `Stage ${index + 1} complete`;
    els.summaryStars.textContent = Stages.starText(stars);
    els.summaryText.textContent =
      `Every colour lands in its bin after ${flips} flip${flips === 1 ? "" : "s"}. Par is ${stage.par}.` +
      (stars === 3 ? " Perfect." : stars === 2 ? " Two flips over par gets two stars." : " Try for fewer flips to earn more stars.");
    const hasNext = index + 1 < count();
    els.next.hidden = !hasNext;
    if (hasNext) els.next.disabled = !Stages.isOpen(state.progress, index + 1);
    setStatus("Every colour is in its bin.", "ok");
    render();
    (hasNext && !els.next.disabled ? els.next : els.replay).focus({ preventScroll: true });
  }

  // ----- Input -----
  els.board.addEventListener("click", (event) => {
    const group = event.target.closest(".switch");
    if (!group) return;
    const j = Number(group.dataset.junction);
    const c = Number(group.dataset.colour);
    state.cursor = state.chips.findIndex((chip) => chip.j === j && chip.c === c);
    flipSwitch(j, c);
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
    const last = state.chips.length - 1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      state.cursor = Math.min(last, state.cursor + 1);
      render();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      state.cursor = Math.max(0, state.cursor - 1);
      render();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const chip = state.chips[state.cursor];
      if (chip) flipSwitch(chip.j, chip.c);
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
