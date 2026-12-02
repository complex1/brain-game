(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.trail-making.best";
  const PENALTY_SECONDS = 3;
  const MISS_MS = 320;

  // Version A is 1, 2, 3...; version B alternates 1, A, 2, B... with half numbers and half letters.
  function labelsFor(mode, count) {
    const labels = [];
    if (mode === "b") {
      for (let i = 0; i < count / 2; i++) labels.push(String(i + 1), String.fromCharCode(65 + i));
    } else {
      for (let i = 1; i <= count; i++) labels.push(String(i));
    }
    return labels;
  }

  // Random points in percent of the board, at least `gap` apart. Falls back to a grid.
  function scatter(count, gap, random = Math.random) {
    for (let tries = 0; tries < 40; tries++) {
      const min = gap * (1 - tries * 0.012);
      const points = [];
      let ok = true;
      for (let i = 0; i < count && ok; i++) {
        let placed = false;
        for (let attempt = 0; attempt < 400 && !placed; attempt++) {
          const x = 9 + random() * 82;
          const y = 9 + random() * 82;
          if (points.every((p) => Math.hypot(p.x - x, p.y - y) >= min)) {
            points.push({ x, y });
            placed = true;
          }
        }
        ok = placed;
      }
      if (ok) return points;
    }
    const side = Math.ceil(Math.sqrt(count));
    return Array.from({ length: count }, (_, i) => ({
      x: 14 + ((i % side) * 72) / Math.max(1, side - 1),
      y: 14 + (Math.floor(i / side) * 72) / Math.max(1, side - 1),
    }));
  }

  function scoreFor(seconds, errors) {
    return seconds + errors * PENALTY_SECONDS;
  }

  if (typeof document === "undefined") {
    globalThis.__trail = { labelsFor, scatter, scoreFor };
    return;
  }

  const settings = GameSettings.mount({
    id: "trail-making",
    fields: [
      {
        id: "mode",
        label: "Version",
        hint: "A joins numbers in order. B alternates numbers and letters, which is harder.",
        type: "choice",
        options: [
          { value: "a", label: "A · numbers" },
          { value: "b", label: "B · numbers and letters" },
        ],
        default: "a",
      },
      {
        id: "count",
        label: "Circles",
        hint: "How many circles appear. Version B uses half numbers and half letters.",
        type: "range",
        min: 8,
        max: 24,
        step: 2,
        default: "16",
      },
    ],
    onChange() {
      const next = readVariant();
      if (next.key !== state.variant.key) newLayout();
    },
  });

  const els = {
    next: document.getElementById("next"),
    time: document.getElementById("time"),
    errors: document.getElementById("errors"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    board: document.getElementById("board"),
    trail: document.getElementById("line"),
    start: document.getElementById("start-btn"),
    reset: document.getElementById("reset-btn"),
    fresh: document.getElementById("new-btn"),
    again: document.getElementById("again-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
  };

  const state = {
    variant: { mode: "a", count: 16, key: "a-16" },
    labels: [],
    points: [],
    buttons: [],
    path: [],
    next: 0,
    errors: 0,
    phase: "idle",
    startedAt: 0,
    elapsed: 0,
    timer: 0,
  };

  function readVariant() {
    const mode = settings.values.mode === "b" ? "b" : "a";
    const n = Number(settings.values.count);
    const count = Number.isInteger(n) && n >= 8 && n <= 24 && n % 2 === 0 ? n : 16;
    return { mode, count, key: `${mode}-${count}` };
  }

  function readBest() {
    try {
      const stored = Number(localStorage.getItem(`${BEST_PREFIX}.${state.variant.key}`));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }

  function writeBest(score) {
    try {
      localStorage.setItem(`${BEST_PREFIX}.${state.variant.key}`, String(score));
    } catch {
      /* the run still finishes */
    }
  }

  function seconds(value) {
    return `${value.toFixed(1)} s`;
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  // Circles are placed in percent, so the trail (in a 0–100 viewBox) lines up with them.
  function buildBoard() {
    const { count } = state.variant;
    const diameter = count > 18 ? 8 : 10;
    state.points = scatter(state.labels.length, diameter * 1.45);
    els.board.querySelectorAll(".target").forEach((node) => node.remove());
    state.buttons = state.labels.map((label, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "target";
      button.dataset.index = String(i);
      button.textContent = label;
      button.style.left = `${state.points[i].x}%`;
      button.style.top = `${state.points[i].y}%`;
      button.style.width = `${diameter}%`;
      return button;
    });
    els.board.append(...state.buttons);
  }

  function render() {
    const live = state.phase === "play";
    els.board.classList.toggle("is-live", live);
    state.buttons.forEach((button, i) => {
      button.classList.toggle("is-done", i < state.next);
      button.classList.toggle("is-next", live && i === state.next);
      button.disabled = !live;
    });
    els.next.textContent = live ? state.labels[state.next] : "—";
    els.errors.textContent = String(state.errors);
    els.start.disabled = state.phase !== "idle";
    const best = readBest();
    els.best.textContent = best ? seconds(best) : "—";
    const line = state.path.map((i) => `${state.points[i].x},${state.points[i].y}`).join(" ");
    els.trail.setAttribute("points", line);
  }

  function tick() {
    els.time.textContent = seconds((performance.now() - state.startedAt) / 1000);
  }

  // Starts the same layout again, with the timer reset.
  function resetRun() {
    window.clearInterval(state.timer);
    state.path = [];
    state.next = 0;
    state.errors = 0;
    state.phase = "idle";
    state.elapsed = 0;
    els.summary.hidden = true;
    els.time.textContent = seconds(0);
    buildBoard();
    render();
    setStatus("Press Start, then tap the first circle.");
  }

  function newLayout() {
    state.variant = readVariant();
    state.labels = labelsFor(state.variant.mode, state.variant.count);
    resetRun();
  }

  function start() {
    if (state.phase !== "idle") return;
    state.phase = "play";
    state.startedAt = performance.now();
    state.timer = window.setInterval(tick, 100);
    render();
    setStatus(`Tap ${state.labels[0]} to begin.`);
  }

  function finish() {
    window.clearInterval(state.timer);
    state.phase = "done";
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    tick();
    const score = scoreFor(state.elapsed, state.errors);
    const previous = readBest();
    const record = !previous || score < previous;
    if (record) writeBest(score);
    const n = state.labels.length;
    els.summaryTitle.textContent = state.errors ? "Trail complete" : "Clean trail";
    els.summaryText.textContent =
      `${n} circles in ${seconds(state.elapsed)} with ${state.errors} ${state.errors === 1 ? "error" : "errors"}. ` +
      `Score ${seconds(score)}.` +
      `${record ? " New best." : ""}`;
    els.summary.hidden = false;
    render();
    setStatus("Done.", "ok");
    els.again.focus({ preventScroll: true });
  }

  function flashMiss(index) {
    const button = state.buttons[index];
    button.classList.remove("is-miss");
    void button.offsetWidth;
    button.classList.add("is-miss");
    window.setTimeout(() => button.classList.remove("is-miss"), MISS_MS);
  }

  function tap(index) {
    if (state.phase !== "play" || index < 0) return;
    if (index < state.next) return;
    if (index === state.next) {
      state.path.push(index);
      state.next++;
      if (state.next === state.labels.length) {
        finish();
        return;
      }
      render();
      setStatus(`Next: ${state.labels[state.next]}.`);
      return;
    }
    state.errors++;
    flashMiss(index);
    render();
    setStatus(`Not that one. Next is ${state.labels[state.next]}.`, "bad");
  }

  els.board.addEventListener("click", (event) => {
    const button = event.target.closest(".target");
    if (button) tap(Number(button.dataset.index));
  });
  els.start.addEventListener("click", start);
  els.reset.addEventListener("click", resetRun);
  els.fresh.addEventListener("click", newLayout);
  els.again.addEventListener("click", newLayout);

  newLayout();
})();
