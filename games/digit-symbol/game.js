(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.digit-symbol.best";
  const SYMBOLS = ["▲", "■", "◆", "★", "✚", "●", "♥", "☾", "✖"];
  const FLASH_MS = 260;

  function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // key[d - 1] is the symbol index for digit d. pad[p] is the symbol shown at pad position p.
  function makeRun(random = Math.random) {
    const indexes = SYMBOLS.map((_, i) => i);
    return { key: shuffle(indexes.slice(), random), pad: shuffle(indexes.slice(), random) };
  }

  function nextDigit(previous, random = Math.random) {
    let digit = 1 + Math.floor(random() * 9);
    while (digit === previous) digit = 1 + Math.floor(random() * 9);
    return digit;
  }

  function isCorrect(run, digit, symbolIndex) {
    return run.key[digit - 1] === symbolIndex;
  }

  if (typeof document === "undefined") {
    globalThis.__digitSymbol = { SYMBOLS, makeRun, nextDigit, isCorrect };
    return;
  }

  const settings = GameSettings.mount({
    id: "digit-symbol",
    fields: [
      {
        id: "duration",
        label: "Time limit",
        hint: "How long one run lasts. The best score is kept for each time limit.",
        type: "choice",
        options: [
          { value: "60", label: "1 min" },
          { value: "90", label: "1.5 min" },
          { value: "120", label: "2 min" },
        ],
        default: "90",
      },
      {
        id: "keepKey",
        label: "Keep the key visible",
        hint: "Off hides the key during a run, so you must remember the pairs. The key is always shown before you start.",
        type: "toggle",
        default: true,
      },
    ],
    onChange() {
      applyDisplaySettings();
    },
  });

  const els = {
    correct: document.getElementById("correct"),
    errors: document.getElementById("errors"),
    time: document.getElementById("time"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    key: document.getElementById("key"),
    digit: document.getElementById("digit"),
    pad: document.getElementById("pad"),
    start: document.getElementById("start-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
    again: document.getElementById("again-btn"),
  };

  const state = {
    phase: "idle",
    duration: 90,
    run: null,
    digit: 0,
    correct: 0,
    errors: 0,
    startedAt: 0,
    timer: 0,
  };

  let padEls = [];

  function readDuration() {
    const n = Number(settings.values.duration);
    return n === 60 || n === 120 ? n : 90;
  }

  function readBest() {
    try {
      const stored = Number(localStorage.getItem(`${BEST_PREFIX}.${state.duration}`));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }

  function writeBest(correct) {
    try {
      localStorage.setItem(`${BEST_PREFIX}.${state.duration}`, String(correct));
    } catch {
      /* the run still finishes */
    }
  }

  function clock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  function applyDisplaySettings() {
    els.key.hidden = settings.values.keepKey === false && state.phase === "play";
  }

  function buildKey() {
    els.key.replaceChildren(
      ...state.run.key.map((symbol, i) => {
        const item = document.createElement("li");
        item.className = "key__item";
        const digit = document.createElement("span");
        digit.className = "key__digit";
        digit.textContent = String(i + 1);
        const glyph = document.createElement("span");
        glyph.className = "key__symbol";
        glyph.textContent = SYMBOLS[symbol];
        item.append(digit, glyph);
        return item;
      })
    );
  }

  function buildPad() {
    padEls = state.run.pad.map((symbol, pos) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sym";
      button.dataset.pos = String(pos);
      button.textContent = SYMBOLS[symbol];
      button.setAttribute("aria-label", `Symbol ${pos + 1} of 9`);
      return button;
    });
    els.pad.replaceChildren(...padEls);
  }

  function render() {
    const live = state.phase === "play";
    padEls.forEach((button) => {
      button.disabled = !live;
    });
    els.digit.textContent = live ? String(state.digit) : "–";
    els.correct.textContent = String(state.correct);
    els.errors.textContent = String(state.errors);
    const best = readBest();
    els.best.textContent = best ? String(best) : "—";
    els.start.disabled = live;
    els.start.textContent = state.phase === "idle" ? "Start" : "Start again";
  }

  function flash(pos, kind) {
    const button = padEls[pos];
    button.classList.remove("is-right", "is-wrong");
    void button.offsetWidth;
    button.classList.add(kind);
    window.setTimeout(() => button.classList.remove(kind), FLASH_MS);
  }

  function tick() {
    const left = state.duration * 1000 - (performance.now() - state.startedAt);
    els.time.textContent = clock(left);
    if (left <= 0) finish();
  }

  function start() {
    window.clearInterval(state.timer);
    state.duration = readDuration();
    state.run = makeRun();
    state.digit = nextDigit(0);
    state.correct = 0;
    state.errors = 0;
    state.phase = "play";
    state.startedAt = performance.now();
    buildKey();
    buildPad();
    applyDisplaySettings();
    els.summary.hidden = true;
    els.time.textContent = clock(state.duration * 1000);
    state.timer = window.setInterval(tick, 200);
    render();
    setStatus("Match the digit to its symbol.");
  }

  function finish() {
    window.clearInterval(state.timer);
    state.phase = "done";
    els.time.textContent = "0:00";
    const attempts = state.correct + state.errors;
    const accuracy = attempts ? Math.round((state.correct / attempts) * 100) : 0;
    const previous = readBest();
    const record = state.correct > 0 && state.correct > previous;
    if (record) writeBest(state.correct);
    els.summaryTitle.textContent = "Time's up";
    els.summaryText.textContent =
      `${state.correct} correct and ${state.errors} ${state.errors === 1 ? "error" : "errors"} ` +
      `in ${state.duration / 60 === 1 ? "1 minute" : state.duration / 60 + " minutes"}. ` +
      `Accuracy ${accuracy}%.${record ? " New best." : ""}`;
    els.summary.hidden = false;
    render();
    setStatus("Done.", "ok");
    els.again.focus({ preventScroll: true });
  }

  function pressPad(pos) {
    if (state.phase !== "play" || pos < 0 || pos >= padEls.length) return;
    const symbol = state.run.pad[pos];
    const digit = state.digit;
    if (isCorrect(state.run, digit, symbol)) {
      state.correct++;
      flash(pos, "is-right");
      setStatus(`${digit} is right.`, "ok");
    } else {
      state.errors++;
      flash(pos, "is-wrong");
      setStatus(`Not that one. ${digit} is ${SYMBOLS[state.run.key[digit - 1]]}.`, "bad");
    }
    state.digit = nextDigit(digit);
    render();
  }

  els.pad.addEventListener("click", (event) => {
    const button = event.target.closest(".sym");
    if (button) pressPad(Number(button.dataset.pos));
  });
  els.start.addEventListener("click", start);
  els.again.addEventListener("click", start);

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea")) return;
    if (event.key >= "1" && event.key <= "9") {
      event.preventDefault();
      pressPad(Number(event.key) - 1);
    }
  });

  // Idle: show a key and a pad so the page reads clearly before the first run.
  state.run = makeRun();
  state.duration = readDuration();
  buildKey();
  buildPad();
  applyDisplaySettings();
  els.time.textContent = clock(state.duration * 1000);
  render();
})();
