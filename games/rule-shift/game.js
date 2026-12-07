(() => {
  "use strict";

  const ID = "rule-shift";
  const COLOURS = [
    { name: "red", fill: "var(--color-danger)" },
    { name: "green", fill: "var(--color-success)" },
    { name: "yellow", fill: "var(--color-warning)" },
    { name: "blue", fill: "var(--color-accent)" },
  ];
  const SHAPES = ["triangle", "star", "cross", "circle"];
  const RULES = ["colour", "shape", "count"];

  // The four key cards: one of each colour, shape and count, so every rule picks exactly one key.
  const KEYS = [0, 1, 2, 3].map((i) => ({ count: i + 1, colour: i, shape: i }));

  // ---------- Pure logic ----------

  // The key a card belongs with under a rule.
  // Rules are named after the card fields they compare: colour, shape or count.
  function keyFor(card, rule) {
    return KEYS.findIndex((key) => key[rule] === card[rule]);
  }

  function nextRule(current, random) {
    const choices = RULES.filter((rule) => rule !== current);
    return choices[Math.floor(random() * choices.length)];
  }

  function randomCard(random) {
    return {
      count: 1 + Math.floor(random() * 4),
      colour: Math.floor(random() * 4),
      shape: Math.floor(random() * 4),
    };
  }

  // Stage settings: categories to finish, correct answers in a row needed to finish one.
  function stageConfig(stage) {
    return {
      categories: 3 + Math.floor((stage - 1) / 4),
      streak: stage <= 6 ? 10 : stage <= 13 ? 8 : 6,
    };
  }

  function starsFor(errors, par) {
    if (errors <= par) return 3;
    if (errors <= par + 3) return 2;
    return 1;
  }

  if (typeof document === "undefined") {
    globalThis.__ruleShift = { KEYS, keyFor, nextRule, randomCard, stageConfig, starsFor, RULES };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: ID,
    fields: [
      {
        id: "streak",
        label: "Show streak",
        hint: "Counts correct answers in a row since the last category was finished.",
        type: "toggle",
        default: true,
      },
      {
        id: "par",
        label: "Show par",
        hint: "Par is one error per category. Turn it off to play without seeing it.",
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
    categories: document.getElementById("categories"),
    errors: document.getElementById("errors"),
    streak: document.getElementById("streak"),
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
    stimulus: document.getElementById("stimulus"),
    keys: document.getElementById("keys"),
    stages: document.getElementById("stages-btn"),
  };

  const STAGE_COUNT = 20;
  const count = () => STAGE_COUNT;

  const state = {
    progress: [],
    phase: "loading",
    index: 0,
    config: null,
    rule: "colour",
    card: null,
    categories: 0,
    streak: 0,
    errors: 0,
    locked: false,
    trials: 0,
  };

  const random = Math.random;

  function shapeEl(shape, colourName, size) {
    const node = document.createElementNS(SVG, "svg");
    node.setAttribute("viewBox", "0 0 20 20");
    node.setAttribute("width", size);
    node.setAttribute("height", size);
    node.setAttribute("class", "shape");
    node.style.setProperty("--colour", COLOURS.find((c) => c.name === colourName).fill);
    const paths = {
      triangle: "M10 2 L18.5 17.5 L1.5 17.5 Z",
      star: "M10 1.5 L12.6 7.2 L18.8 7.8 L14.1 12 L15.5 18.2 L10 15 L4.5 18.2 L5.9 12 L1.2 7.8 L7.4 7.2 Z",
      cross: "M7.5 2 H12.5 V7.5 H18 V12.5 H12.5 V18 H7.5 V12.5 H2 V7.5 H7.5 Z",
      circle: null,
    };
    if (paths[shape]) {
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("d", paths[shape]);
      node.append(path);
    } else {
      const circle = document.createElementNS(SVG, "circle");
      circle.setAttribute("cx", "10");
      circle.setAttribute("cy", "10");
      circle.setAttribute("r", "8");
      node.append(circle);
    }
    return node;
  }

  function cardEl(card, size) {
    const wrap = document.createElement("div");
    wrap.className = "pips";
    wrap.setAttribute("aria-hidden", "true");
    for (let i = 0; i < card.count; i++) {
      wrap.append(shapeEl(SHAPES[card.shape], COLOURS[card.colour].name, size));
    }
    return wrap;
  }

  function describe(card) {
    return `${card.count} ${COLOURS[card.colour].name} ${SHAPES[card.shape]}${card.count > 1 ? "s" : ""}`;
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  function applyDisplaySettings() {
    els.streak.parentElement.hidden = settings.values.streak === false;
  }

  function showMap() {
    state.phase = "map";
    els.play.hidden = true;
    els.summary.hidden = true;
    els.mapPanel.hidden = false;
    els.stageLabel.textContent = "—";
    els.categories.textContent = "0";
    els.errors.textContent = "0";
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
    state.config = stageConfig(index + 1);
    state.rule = RULES[Math.floor(random() * RULES.length)];
    state.categories = 0;
    state.streak = 0;
    state.errors = 0;
    state.trials = 0;
    state.phase = "play";
    els.mapPanel.hidden = true;
    els.summary.hidden = true;
    els.play.hidden = false;
    els.stageLabel.textContent = `${index + 1} / ${count()}`;
    buildKeys();
    applyDisplaySettings();
    nextCard();
    setStatus(`Stage ${index + 1}. Match each card to a key. You are not told the rule; work it out from the feedback.`);
  }

  function buildKeys() {
    els.keys.replaceChildren(
      ...KEYS.map((key, k) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "key btn btn--ghost";
        button.dataset.key = String(k);
        button.setAttribute("aria-label", `Key ${k + 1}: ${describe(key)}`);
        button.append(cardEl(key, 22));
        const num = document.createElement("span");
        num.className = "key__num";
        num.textContent = String(k + 1);
        button.append(num);
        return button;
      })
    );
  }

  function nextCard() {
    state.card = randomCard(random);
    state.locked = false;
    render();
  }

  function render() {
    const { card } = state;
    els.stimulus.replaceChildren(cardEl(card, 36));
    els.stimulus.setAttribute("aria-label", `Card: ${describe(card)}`);
    els.categories.textContent = `${state.categories}/${state.config.categories}`;
    els.errors.textContent = String(state.errors);
    els.streak.textContent = `${state.streak}/${state.config.streak}`;
  }

  function choose(k) {
    if (state.phase !== "play" || state.locked) return;
    const right = keyFor(state.card, state.rule);
    state.trials++;
    if (k === right) {
      state.streak++;
      if (state.streak >= state.config.streak) {
        state.categories++;
        state.streak = 0;
        state.rule = nextRule(state.rule, random);
        if (state.categories >= state.config.categories) {
          render();
          finish();
          return;
        }
        setStatus(`Category ${state.categories} complete. Keep going.`, "ok");
      } else {
        setStatus("Correct.", "ok");
      }
    } else {
      state.streak = 0;
      state.errors++;
      setStatus("Wrong.", "bad");
    }
    nextCard();
  }

  function finish() {
    state.phase = "done";
    const { index, config, errors } = state;
    const par = config.categories;
    const stars = starsFor(errors, par);
    state.progress = Stages.record(ID, count(), index, stars);
    els.play.hidden = true;
    els.summary.hidden = false;
    els.summaryTitle.textContent = `Stage ${index + 1} complete`;
    els.summaryStars.textContent = Stages.starText(stars);
    els.summaryText.textContent =
      `${config.categories} categories with ${errors} error${errors === 1 ? "" : "s"}. Par is ${par}.` +
      (stars === 3 ? " Perfect." : stars === 2 ? " A few more errors than par, still two stars." : " Try to make fewer errors.");
    const hasNext = index + 1 < count();
    els.next.hidden = !hasNext;
    if (hasNext) els.next.disabled = !Stages.isOpen(state.progress, index + 1);
    setStatus("All categories done.", "ok");
    (hasNext && !els.next.disabled ? els.next : els.replay).focus({ preventScroll: true });
  }

  // ----- Input -----
  els.keys.addEventListener("click", (event) => {
    const button = event.target.closest(".key");
    if (button) choose(Number(button.dataset.key));
  });
  els.menu.addEventListener("click", showMap);
  els.stages.addEventListener("click", showMap);
  els.replay.addEventListener("click", () => startStage(state.index));
  els.next.addEventListener("click", () => startStage(state.index + 1));

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea")) return;
    if (state.phase !== "play") return;
    if (/^[1-4]$/.test(event.key)) choose(Number(event.key) - 1);
  });

  // ----- Start -----
  state.progress = Stages.load(ID, count());
  showMap();
})();
