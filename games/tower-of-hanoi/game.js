(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.tower-of-hanoi.best";
  const MIN_DISKS = 3;
  const MAX_DISKS = 8;
  const TARGET = 2;

  const optimalMoves = (n) => 2 ** n - 1;

  // pegs[p] lists disk sizes bottom to top; the biggest disk is n, the smallest 1.
  function startPegs(n) {
    return [Array.from({ length: n }, (_, i) => n - i), [], []];
  }

  function legalMove(pegs, from, to) {
    if (from === to || from < 0 || to < 0 || from > 2 || to > 2) return false;
    const source = pegs[from];
    if (!source.length) return false;
    const disk = source[source.length - 1];
    const dest = pegs[to];
    return !dest.length || dest[dest.length - 1] > disk;
  }

  function applyMove(pegs, from, to) {
    const next = pegs.map((p) => p.slice());
    next[to].push(next[from].pop());
    return next;
  }

  function isSolved(pegs, n) {
    return pegs[TARGET].length === n;
  }

  // The best next move from any legal position to a full stack on the last peg.
  function hintMove(pegs, n) {
    const pos = new Array(n + 1);
    pegs.forEach((peg, p) => peg.forEach((disk) => { pos[disk] = p; }));
    function next(k, dest) {
      if (k === 0) return null;
      if (pos[k] === dest) return next(k - 1, dest);
      const other = 3 - pos[k] - dest;
      for (let d = 1; d < k; d++) {
        if (pos[d] !== other) return next(k - 1, other);
      }
      return { disk: k, from: pos[k], to: dest };
    }
    return next(n, TARGET);
  }

  if (typeof document === "undefined") {
    globalThis.__hanoi = { optimalMoves, startPegs, legalMove, applyMove, isSolved, hintMove };
    return;
  }

  const settings = GameSettings.mount({
    id: "tower-of-hanoi",
    fields: [
      {
        id: "disks",
        label: "Disks",
        hint: "More disks need many more moves. Each extra disk doubles the work.",
        type: "range",
        min: MIN_DISKS,
        max: MAX_DISKS,
        step: 1,
        default: "4",
      },
      {
        id: "numbers",
        label: "Show disk numbers",
        hint: "Prints the size on every disk. 1 is the smallest.",
        type: "toggle",
        default: true,
      },
      {
        id: "hints",
        label: "Allow hints",
        hint: "Adds a Hint button. A result that used a hint is not saved as a personal best.",
        type: "toggle",
        default: true,
      },
    ],
    onChange(values) {
      const n = diskCount(values.disks);
      if (n !== state.n) newGame(n);
      else applyDisplaySettings();
    },
  });

  const els = {
    disks: document.getElementById("disks"),
    moves: document.getElementById("moves"),
    optimal: document.getElementById("optimal"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    towers: document.getElementById("towers"),
    layer: document.getElementById("disks-layer"),
    pegs: [...document.querySelectorAll(".peg")],
    undo: document.getElementById("undo-btn"),
    hint: document.getElementById("hint-btn"),
    reset: document.getElementById("reset-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
    again: document.getElementById("again-btn"),
  };

  const state = {
    n: 0,
    pegs: [],
    history: [],
    moves: 0,
    selected: -1,
    hinted: false,
    hint: null,
    done: false,
  };

  let diskEls = [];

  function diskCount(value) {
    const n = Number(value);
    return Number.isInteger(n) && n >= MIN_DISKS && n <= MAX_DISKS ? n : 4;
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
    try { localStorage.setItem(`${BEST_PREFIX}.${n}`, String(moves)); } catch { /* still finishes */ }
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  function plural(n, word) {
    return `${n} ${word}${n === 1 ? "" : "s"}`;
  }

  function applyDisplaySettings() {
    els.towers.classList.toggle("show-numbers", settings.values.numbers !== false);
    els.hint.hidden = settings.values.hints === false;
  }

  function buildDisks() {
    els.towers.style.setProperty("--n", String(state.n));
    const frag = document.createDocumentFragment();
    diskEls = [];
    for (let size = 1; size <= state.n; size++) {
      const el = document.createElement("div");
      el.className = "disk";
      el.dataset.size = String(size);
      el.style.setProperty("--w", String(0.36 + (0.6 * (size - 1)) / (state.n - 1)));
      el.textContent = String(size);
      diskEls[size] = el;
      frag.append(el);
    }
    els.layer.replaceChildren(frag);
  }

  function pegLabel(p) {
    const stack = state.pegs[p];
    if (!stack.length) return `Peg ${p + 1}, empty`;
    return `Peg ${p + 1}, ${plural(stack.length, "disk")}, top disk ${stack[stack.length - 1]}`;
  }

  function paint() {
    state.pegs.forEach((stack, p) => {
      stack.forEach((size, height) => {
        const el = diskEls[size];
        el.style.setProperty("--peg", String(p));
        el.style.setProperty("--h", String(height));
        el.classList.toggle("is-lifted", state.selected === p && height === stack.length - 1);
      });
    });
    els.pegs.forEach((btn, p) => {
      btn.setAttribute("aria-label", pegLabel(p));
      btn.setAttribute("aria-pressed", state.selected === p ? "true" : "false");
      btn.classList.toggle("is-selected", state.selected === p);
      btn.classList.toggle("is-target", p === TARGET);
      btn.classList.toggle("is-hint-from", !!state.hint && state.hint.from === p);
      btn.classList.toggle("is-hint-to", !!state.hint && state.hint.to === p);
      btn.disabled = state.done;
    });
    els.disks.textContent = String(state.n);
    els.moves.textContent = String(state.moves);
    els.optimal.textContent = String(optimalMoves(state.n));
    const best = readBest(state.n);
    els.best.textContent = best ? String(best) : "—";
    els.undo.disabled = state.done || !state.history.length;
    els.hint.disabled = state.done;
  }

  function newGame(n) {
    state.n = n;
    state.pegs = startPegs(n);
    state.history = [];
    state.moves = 0;
    state.selected = -1;
    state.hinted = false;
    state.hint = null;
    state.done = false;
    els.summary.hidden = true;
    buildDisks();
    applyDisplaySettings();
    paint();
    setStatus("Tap a peg to lift its top disk, then tap where it should go.");
  }

  function finish() {
    state.done = true;
    state.selected = -1;
    state.hint = null;
    const opt = optimalMoves(state.n);
    const previous = readBest(state.n);
    const record = !state.hinted && (!previous || state.moves < previous);
    if (record) writeBest(state.n, state.moves);
    const perfect = state.moves === opt && !state.hinted;
    els.summaryTitle.textContent = perfect ? "Perfect tower" : "Tower moved";
    els.summaryText.textContent =
      `${plural(state.n, "disk")} in ${plural(state.moves, "move")}. The minimum is ${opt}.` +
      `${perfect ? " You found the shortest possible solution." : ""}` +
      `${record ? " New best." : ""}` +
      `${state.hinted ? " Hints were used, so this is not saved as a best." : ""}`;
    els.summary.hidden = false;
    paint();
    setStatus(perfect ? "Perfect: the shortest solution." : "Solved.", "ok");
    els.again.focus({ preventScroll: true });
  }

  function shake(p) {
    const btn = els.pegs[p];
    btn.classList.remove("is-shake");
    void btn.offsetWidth;
    btn.classList.add("is-shake");
  }

  function pressPeg(p) {
    if (state.done) return;
    state.hint = null;
    if (state.selected < 0) {
      if (!state.pegs[p].length) {
        setStatus(`Peg ${p + 1} is empty. Pick a peg that has a disk.`, "bad");
        shake(p);
        return;
      }
      state.selected = p;
      paint();
      const top = state.pegs[p][state.pegs[p].length - 1];
      setStatus(`Disk ${top} lifted. Tap a peg to place it.`);
      return;
    }
    const from = state.selected;
    if (from === p) {
      state.selected = -1;
      paint();
      setStatus("Disk put back.");
      return;
    }
    if (!legalMove(state.pegs, from, p)) {
      setStatus("A larger disk cannot go on a smaller one.", "bad");
      shake(p);
      return;
    }
    const disk = state.pegs[from][state.pegs[from].length - 1];
    state.pegs = applyMove(state.pegs, from, p);
    state.history.push({ from, to: p });
    state.moves++;
    state.selected = -1;
    paint();
    if (isSolved(state.pegs, state.n)) {
      finish();
      return;
    }
    setStatus(`Disk ${disk} moved to peg ${p + 1}. Moves: ${state.moves}.`);
  }

  function undo() {
    if (state.done || !state.history.length) return;
    const last = state.history.pop();
    state.pegs = applyMove(state.pegs, last.to, last.from);
    state.moves--;
    state.selected = -1;
    state.hint = null;
    paint();
    setStatus("Move undone.");
  }

  function showHint() {
    if (state.done) return;
    // A lifted disk is put back first so the hint is for the real position.
    state.selected = -1;
    const move = hintMove(state.pegs, state.n);
    if (!move) return;
    state.hinted = true;
    state.hint = move;
    paint();
    setStatus(`Hint: move disk ${move.disk} from peg ${move.from + 1} to peg ${move.to + 1}.`);
  }

  els.pegs.forEach((btn) => btn.addEventListener("click", () => pressPeg(Number(btn.dataset.peg))));
  els.undo.addEventListener("click", undo);
  els.hint.addEventListener("click", showHint);
  els.reset.addEventListener("click", () => newGame(state.n));
  els.again.addEventListener("click", () => newGame(state.n));

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea")) return;
    if (event.key >= "1" && event.key <= "3") {
      event.preventDefault();
      pressPeg(Number(event.key) - 1);
    } else if (event.key === "u" || event.key === "U" || event.key === "Backspace") {
      event.preventDefault();
      undo();
    } else if ((event.key === "h" || event.key === "H") && settings.values.hints !== false) {
      event.preventDefault();
      showHint();
    } else if (event.key === "Escape" && state.selected >= 0) {
      state.selected = -1;
      paint();
      setStatus("Disk put back.");
    }
  });

  newGame(diskCount(settings.values.disks));
})();
