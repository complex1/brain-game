(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.color-sort.best";
  const COLOR_NAMES = ["Cyan", "Violet", "Green", "Yellow", "Pink", "Orange", "Blue", "Lime", "White", "Magenta"];
  const SYMBOLS = ["▲", "■", "◆", "★", "✚", "●", "♥", "☾", "✖", "⬢"];
  const LIMITS = {
    colors: { min: 3, max: 10, fallback: 6 },
    size: { min: 3, max: 6, fallback: 4 },
    spare: { min: 2, max: 3, fallback: 2 },
  };
  const SOLVER_NODES = 40000;

  // ---------- Pure logic ----------
  // tubes[i] lists color numbers from the bottom of the tube to the top.

  function topRun(tube) {
    if (!tube.length) return 0;
    const color = tube[tube.length - 1];
    let run = 1;
    while (run < tube.length && tube[tube.length - 1 - run] === color) run++;
    return run;
  }

  // How many balls would move if the top balls of `from` were poured into `to`.
  function pourAmount(tubes, from, to, cap) {
    if (from === to) return 0;
    const source = tubes[from];
    const dest = tubes[to];
    if (!source || !dest || !source.length || dest.length >= cap) return 0;
    if (dest.length && dest[dest.length - 1] !== source[source.length - 1]) return 0;
    return Math.min(topRun(source), cap - dest.length);
  }

  function pour(tubes, from, to, cap) {
    const count = pourAmount(tubes, from, to, cap);
    const next = tubes.map((tube) => tube.slice());
    for (let i = 0; i < count; i++) next[to].push(next[from].pop());
    return { tubes: next, count };
  }

  function isComplete(tube, cap) {
    return tube.length === cap && tube.every((ball) => ball === tube[0]);
  }

  function isSolved(tubes, cap) {
    return tubes.every((tube) => !tube.length || isComplete(tube, cap));
  }

  function countComplete(tubes, cap) {
    return tubes.filter((tube) => isComplete(tube, cap)).length;
  }

  function keyOf(tubes) {
    return tubes
      .map((tube) => tube.map((ball) => String.fromCharCode(97 + ball)).join(""))
      .sort()
      .join("|");
  }

  // Balls that still have to move: everything above the uniform bottom run of a tube.
  function estimate(tubes) {
    let total = 0;
    for (const tube of tubes) {
      if (!tube.length) continue;
      let base = 1;
      while (base < tube.length && tube[base] === tube[0]) base++;
      total += tube.length - base;
    }
    return total;
  }

  class MinHeap {
    constructor() { this.items = []; }
    get size() { return this.items.length; }
    push(item) {
      const items = this.items;
      items.push(item);
      let i = items.length - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (items[parent].f <= items[i].f) break;
        [items[parent], items[i]] = [items[i], items[parent]];
        i = parent;
      }
    }
    pop() {
      const items = this.items;
      const top = items[0];
      const last = items.pop();
      if (items.length) {
        items[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < items.length && items[l].f < items[m].f) m = l;
          if (r < items.length && items[r].f < items[m].f) m = r;
          if (m === i) break;
          [items[m], items[i]] = [items[i], items[m]];
          i = m;
        }
      }
      return top;
    }
  }

  // Weighted A*: finds a short (not always shortest) list of {from, to} moves, or null.
  function solve(start, cap, maxNodes = SOLVER_NODES) {
    if (isSolved(start, cap)) return [];
    const heap = new MinHeap();
    const seen = new Map([[keyOf(start), 0]]);
    heap.push({ f: estimate(start) * 2.5, g: 0, tubes: start, parent: null, move: null });
    let expanded = 0;
    while (heap.size && expanded < maxNodes) {
      const node = heap.pop();
      expanded++;
      if (isSolved(node.tubes, cap)) {
        const moves = [];
        for (let n = node; n.parent; n = n.parent) moves.push(n.move);
        return moves.reverse();
      }
      const { tubes } = node;
      for (let from = 0; from < tubes.length; from++) {
        const source = tubes[from];
        if (!source.length) continue;
        const run = topRun(source);
        for (let to = 0; to < tubes.length; to++) {
          if (!pourAmount(tubes, from, to, cap)) continue;
          // Moving a one-color tube into an empty tube changes nothing useful.
          if (!tubes[to].length && run === source.length) continue;
          const result = pour(tubes, from, to, cap).tubes;
          const key = keyOf(result);
          const g = node.g + 1;
          if (seen.has(key) && seen.get(key) <= g) continue;
          seen.set(key, g);
          heap.push({ f: g + estimate(result) * 2.5, g, tubes: result, parent: node, move: { from, to } });
        }
      }
    }
    return null;
  }

  function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // A random deal that the solver can finish, so a puzzle is never impossible.
  function makeDeal(colors, cap, spare, random = Math.random) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const balls = [];
      for (let c = 0; c < colors; c++) for (let i = 0; i < cap; i++) balls.push(c);
      shuffle(balls, random);
      const tubes = [];
      for (let t = 0; t < colors; t++) tubes.push(balls.slice(t * cap, (t + 1) * cap));
      for (let s = 0; s < spare; s++) tubes.push([]);
      if (tubes.some((tube) => isComplete(tube, cap))) continue;
      const plan = solve(tubes, cap);
      if (plan) return { tubes, plan };
    }
    // Practically unreachable; a one-move puzzle beats an unsolvable one.
    const tubes = [];
    for (let c = 0; c < colors; c++) tubes.push(new Array(cap).fill(c));
    for (let s = 0; s < spare; s++) tubes.push([]);
    const last = tubes[colors - 1];
    last.pop();
    tubes[colors] = [colors - 1];
    return { tubes, plan: solve(tubes, cap) || [] };
  }

  if (typeof document === "undefined") {
    globalThis.__colorSort = { topRun, pourAmount, pour, isSolved, isComplete, countComplete, solve, makeDeal };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: "color-sort",
    fields: [
      {
        id: "colors",
        label: "Colors",
        hint: "More colors means more tubes and longer plans.",
        type: "range",
        min: LIMITS.colors.min,
        max: LIMITS.colors.max,
        step: 1,
        default: String(LIMITS.colors.fallback),
      },
      {
        id: "size",
        label: "Tube size",
        hint: "How many balls fit in a tube, and how many of each color there are.",
        type: "range",
        min: LIMITS.size.min,
        max: LIMITS.size.max,
        step: 1,
        default: String(LIMITS.size.fallback),
      },
      {
        id: "spare",
        label: "Empty tubes",
        hint: "Two spare tubes is the classic setup. Three makes it easier.",
        type: "range",
        min: LIMITS.spare.min,
        max: LIMITS.spare.max,
        step: 1,
        default: String(LIMITS.spare.fallback),
      },
      {
        id: "symbols",
        label: "Show symbols",
        hint: "Prints a shape on every ball, for telling similar colors apart.",
        type: "toggle",
        default: false,
      },
      {
        id: "hints",
        label: "Allow hints",
        hint: "Adds a Hint button. A result that used a hint is not saved as a personal best.",
        type: "toggle",
        default: true,
      },
    ],
    onChange() {
      const next = readVariant();
      if (next.key !== state.variant.key) newPuzzle();
      else applyDisplaySettings();
    },
  });

  const els = {
    colors: document.getElementById("colors"),
    sorted: document.getElementById("sorted"),
    moves: document.getElementById("moves"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    tubes: document.getElementById("tubes"),
    undo: document.getElementById("undo-btn"),
    hint: document.getElementById("hint-btn"),
    reset: document.getElementById("reset-btn"),
    again: document.getElementById("again-btn"),
    fresh: document.getElementById("new-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
  };

  const state = {
    variant: { colors: 0, size: 0, spare: 0, key: "" },
    start: [],
    tubes: [],
    history: [],
    moves: 0,
    selected: -1,
    hinted: false,
    hint: null,
    plan: null,
    par: 0,
    last: null,
    done: false,
  };

  let tubeEls = [];

  function clampSetting(value, limit) {
    const n = Number(value);
    return Number.isInteger(n) && n >= limit.min && n <= limit.max ? n : limit.fallback;
  }

  function readVariant() {
    const colors = clampSetting(settings.values.colors, LIMITS.colors);
    const size = clampSetting(settings.values.size, LIMITS.size);
    const spare = clampSetting(settings.values.spare, LIMITS.spare);
    return { colors, size, spare, key: `${colors}x${size}x${spare}` };
  }

  function readBest() {
    try {
      const stored = Number(localStorage.getItem(`${BEST_PREFIX}.${state.variant.key}`));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }

  function writeBest(moves) {
    try {
      localStorage.setItem(`${BEST_PREFIX}.${state.variant.key}`, String(moves));
    } catch {
      /* the puzzle still finishes */
    }
  }

  function plural(n, word) {
    return `${n} ${word}${n === 1 ? "" : "s"}`;
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  function applyDisplaySettings() {
    els.tubes.classList.toggle("show-symbols", settings.values.symbols === true);
    els.hint.hidden = settings.values.hints === false;
  }

  function buildTubes() {
    const { size } = state.variant;
    els.tubes.style.setProperty("--cap", String(size));
    els.tubes.style.setProperty("--count", String(state.tubes.length));
    const frag = document.createDocumentFragment();
    tubeEls = state.tubes.map((_, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tube";
      button.dataset.tube = String(i);
      frag.append(button);
      return button;
    });
    els.tubes.replaceChildren(frag);
  }

  function tubeLabel(i) {
    const tube = state.tubes[i];
    if (!tube.length) return `Tube ${i + 1}, empty`;
    const top = COLOR_NAMES[tube[tube.length - 1]].toLowerCase();
    const note = isComplete(tube, state.variant.size) ? ", sorted" : `, top ${top}`;
    return `Tube ${i + 1}, ${plural(tube.length, "ball")}${note}`;
  }

  function paint() {
    const cap = state.variant.size;
    const lift = state.selected >= 0 ? topRun(state.tubes[state.selected]) : 0;
    state.tubes.forEach((tube, i) => {
      const button = tubeEls[i];
      const balls = tube.map((color, height) => {
        const ball = document.createElement("span");
        ball.className = "ball";
        ball.dataset.color = String(color);
        ball.textContent = SYMBOLS[color];
        if (state.selected === i && height >= tube.length - lift) ball.classList.add("is-lifted");
        if (state.last && state.last.to === i && height >= tube.length - state.last.count) ball.classList.add("is-new");
        return ball;
      });
      button.replaceChildren(...balls);
      button.setAttribute("aria-label", tubeLabel(i));
      button.setAttribute("aria-pressed", state.selected === i ? "true" : "false");
      button.classList.toggle("is-selected", state.selected === i);
      button.classList.toggle("is-done", isComplete(tube, cap));
      button.classList.toggle("is-hint-from", !!state.hint && state.hint.from === i);
      button.classList.toggle("is-hint-to", !!state.hint && state.hint.to === i);
      button.disabled = state.done;
    });
    els.colors.textContent = String(state.variant.colors);
    els.sorted.textContent = `${countComplete(state.tubes, cap)}/${state.variant.colors}`;
    els.moves.textContent = String(state.moves);
    const best = readBest();
    els.best.textContent = best ? String(best) : "—";
    els.undo.disabled = state.done || !state.history.length;
    els.hint.disabled = state.done;
  }

  function loadDeal(tubes) {
    state.start = tubes.map((tube) => tube.slice());
    state.tubes = tubes.map((tube) => tube.slice());
    state.history = [];
    state.moves = 0;
    state.selected = -1;
    state.hinted = false;
    state.hint = null;
    state.last = null;
    state.done = false;
    els.summary.hidden = true;
    buildTubes();
    applyDisplaySettings();
    paint();
    setStatus("Tap a tube to lift its top balls, then tap where they should go.");
  }

  function newPuzzle() {
    state.variant = readVariant();
    const { colors, size, spare } = state.variant;
    const deal = makeDeal(colors, size, spare);
    state.par = deal.plan.length;
    state.plan = deal.plan.slice();
    loadDeal(deal.tubes);
  }

  function restart() {
    loadDeal(state.start);
    state.plan = null;
  }

  function finish() {
    state.done = true;
    state.selected = -1;
    state.hint = null;
    const previous = readBest();
    const record = !state.hinted && (!previous || state.moves < previous);
    if (record) writeBest(state.moves);
    const { colors, size } = state.variant;
    els.summaryTitle.textContent = "All sorted";
    els.summaryText.textContent =
      `${plural(colors, "color")} of ${size} in ${plural(state.moves, "move")}. ` +
      `A solver finished this puzzle in ${plural(state.par, "move")}.` +
      `${record ? " New best." : ""}` +
      `${state.hinted ? " Hints were used, so this is not saved as a best." : ""}`;
    els.summary.hidden = false;
    paint();
    setStatus("Every tube holds one color.", "ok");
    els.again.focus({ preventScroll: true });
  }

  function shake(i) {
    const button = tubeEls[i];
    button.classList.remove("is-shake");
    void button.offsetWidth;
    button.classList.add("is-shake");
  }

  function pressTube(i) {
    if (state.done || i < 0 || i >= state.tubes.length) return;
    state.hint = null;
    const cap = state.variant.size;
    if (state.selected < 0) {
      if (!state.tubes[i].length) {
        setStatus(`Tube ${i + 1} is empty. Pick a tube that has balls.`, "bad");
        shake(i);
        return;
      }
      state.selected = i;
      state.last = null;
      paint();
      const tube = state.tubes[i];
      setStatus(`${plural(topRun(tube), COLOR_NAMES[tube[tube.length - 1]].toLowerCase() + " ball")} lifted. Tap a tube to place them.`);
      return;
    }
    const from = state.selected;
    if (from === i) {
      state.selected = -1;
      paint();
      setStatus("Balls put back.");
      return;
    }
    const result = pour(state.tubes, from, i, cap);
    if (!result.count) {
      const dest = state.tubes[i];
      setStatus(dest.length >= cap ? `Tube ${i + 1} is full.` : "Balls only go on the same color, or into an empty tube.", "bad");
      shake(i);
      return;
    }
    const color = COLOR_NAMES[state.tubes[from][state.tubes[from].length - 1]].toLowerCase();
    state.history.push({ tubes: state.tubes, plan: state.plan });
    if (state.plan && state.plan.length && state.plan[0].from === from && state.plan[0].to === i) {
      state.plan = state.plan.slice(1);
    } else {
      state.plan = null;
    }
    state.tubes = result.tubes;
    state.moves++;
    state.selected = -1;
    state.last = { to: i, count: result.count };
    paint();
    if (isSolved(state.tubes, cap)) {
      finish();
      return;
    }
    setStatus(`${plural(result.count, color + " ball")} moved to tube ${i + 1}. Moves: ${state.moves}.`);
  }

  function undo() {
    if (state.done || !state.history.length) return;
    const previous = state.history.pop();
    state.tubes = previous.tubes;
    state.plan = previous.plan;
    state.moves--;
    state.selected = -1;
    state.hint = null;
    state.last = null;
    paint();
    setStatus("Move undone.");
  }

  function showHint() {
    if (state.done) return;
    state.selected = -1;
    const cap = state.variant.size;
    if (!state.plan) state.plan = solve(state.tubes, cap);
    if (!state.plan || !state.plan.length) {
      setStatus("No hint found from here. Try Undo or Restart.", "bad");
      paint();
      return;
    }
    const move = state.plan[0];
    state.hinted = true;
    state.hint = move;
    state.last = null;
    paint();
    setStatus(`Hint: pour tube ${move.from + 1} into tube ${move.to + 1}.`);
  }

  els.tubes.addEventListener("click", (event) => {
    const button = event.target.closest(".tube");
    if (button) pressTube(Number(button.dataset.tube));
  });
  els.undo.addEventListener("click", undo);
  els.hint.addEventListener("click", showHint);
  els.reset.addEventListener("click", restart);
  els.fresh.addEventListener("click", newPuzzle);
  els.again.addEventListener("click", newPuzzle);

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea")) return;
    if (event.key >= "0" && event.key <= "9") {
      event.preventDefault();
      pressTube(event.key === "0" ? 9 : Number(event.key) - 1);
    } else if (event.key === "u" || event.key === "U" || event.key === "Backspace") {
      event.preventDefault();
      undo();
    } else if ((event.key === "h" || event.key === "H") && settings.values.hints !== false) {
      event.preventDefault();
      showHint();
    } else if (event.key === "Escape" && state.selected >= 0) {
      state.selected = -1;
      paint();
      setStatus("Balls put back.");
    }
  });

  newPuzzle();
})();
