(() => {
  "use strict";

  const BEST_PREFIX = "mental-game.go.best";
  const SIZES = [5, 7, 9];
  const KOMI = { 5: 0.5, 7: 9, 9: 7 };
  const BLACK = 1;
  const WHITE = 2;
  const PASS = -1;
  const LEVELS = {
    easy: { iterations: 300, maxMs: 700, label: "Easy" },
    medium: { iterations: 5000, maxMs: 2500, label: "Medium" },
    hard: { iterations: 25000, maxMs: 4500, label: "Hard" },
  };

  // ---------- Engine ----------
  // Boards are flat arrays of n*n points, row by row. 0 = empty, 1 = black, 2 = white.
  // Stones are tracked as chains with a bitset of liberties so a move costs little.

  const geometryCache = new Map();

  function geometry(n) {
    if (geometryCache.has(n)) return geometryCache.get(n);
    const size = n * n;
    const nb = [];
    const diag = [];
    for (let p = 0; p < size; p++) {
      const r = (p / n) | 0;
      const c = p % n;
      const orth = [];
      const corner = [];
      if (r > 0) orth.push(p - n);
      if (c > 0) orth.push(p - 1);
      if (c < n - 1) orth.push(p + 1);
      if (r < n - 1) orth.push(p + n);
      for (const dr of [-1, 1]) {
        for (const dc of [-1, 1]) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && rr < n && cc >= 0 && cc < n) corner.push(rr * n + cc);
        }
      }
      nb.push(Int16Array.from(orth));
      diag.push(Int16Array.from(corner));
    }
    const geo = {
      n,
      size,
      nb,
      diag,
      words: Math.ceil(size / 32),
      stamp: new Int32Array(size),
      stampNow: 0,
      queue: new Int16Array(size),
    };
    geometryCache.set(n, geo);
    return geo;
  }

  function popcount(x) {
    x -= (x >>> 1) & 0x55555555;
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    x = (x + (x >>> 4)) & 0x0f0f0f0f;
    return Math.imul(x, 0x01010101) >>> 24;
  }

  class Position {
    constructor(n) {
      const geo = geometry(n);
      this.geo = geo;
      this.n = n;
      this.size = geo.size;
      this.words = geo.words;
      this.color = new Uint8Array(geo.size);
      this.chainOf = new Int16Array(geo.size);
      this.next = new Int16Array(geo.size);
      this.chainSize = new Int16Array(geo.size);
      this.libs = new Uint32Array(geo.size * geo.words);
      this.empties = new Int16Array(geo.size);
      this.emptyPos = new Int16Array(geo.size);
      for (let p = 0; p < geo.size; p++) {
        this.empties[p] = p;
        this.emptyPos[p] = p;
      }
      this.emptyCount = geo.size;
      this.ko = -1;
      this.passes = 0;
      this.captured = [0, 0, 0];
      this.lastMove = -2;
    }

    clone() {
      const copy = new Position(this.n);
      copy.color.set(this.color);
      copy.chainOf.set(this.chainOf);
      copy.next.set(this.next);
      copy.chainSize.set(this.chainSize);
      copy.libs.set(this.libs);
      copy.empties.set(this.empties);
      copy.emptyPos.set(this.emptyPos);
      copy.emptyCount = this.emptyCount;
      copy.ko = this.ko;
      copy.passes = this.passes;
      copy.captured = this.captured.slice();
      copy.lastMove = this.lastMove;
      return copy;
    }

    libertyCount(root) {
      let total = 0;
      const base = root * this.words;
      for (let w = 0; w < this.words; w++) total += popcount(this.libs[base + w]);
      return total;
    }

    isLegal(c, p) {
      if (this.color[p] !== 0 || p === this.ko) return false;
      for (const q of this.geo.nb[p]) {
        const k = this.color[q];
        if (k === 0) return true;
        const libs = this.libertyCount(this.chainOf[q]);
        if (k === c ? libs > 1 : libs === 1) return true;
      }
      return false;
    }

    // True when playing here would fill one of the player's own eyes.
    isOwnEye(c, p) {
      const nbs = this.geo.nb[p];
      for (const q of nbs) if (this.color[q] !== c) return false;
      const corners = this.geo.diag[p];
      let bad = 0;
      for (const q of corners) if (this.color[q] === 3 - c) bad++;
      return corners.length === 4 ? bad <= 1 : bad === 0;
    }

    merge(a, b) {
      let big = a;
      let small = b;
      if (this.chainSize[small] > this.chainSize[big]) [big, small] = [small, big];
      let s = small;
      do {
        this.chainOf[s] = big;
        s = this.next[s];
      } while (s !== small);
      const tmp = this.next[big];
      this.next[big] = this.next[small];
      this.next[small] = tmp;
      this.chainSize[big] += this.chainSize[small];
      const bigBase = big * this.words;
      const smallBase = small * this.words;
      for (let w = 0; w < this.words; w++) this.libs[bigBase + w] |= this.libs[smallBase + w];
    }

    capture(root) {
      const stones = [];
      let s = root;
      do {
        stones.push(s);
        s = this.next[s];
      } while (s !== root);
      for (const stone of stones) {
        this.color[stone] = 0;
        this.emptyPos[stone] = this.emptyCount;
        this.empties[this.emptyCount++] = stone;
      }
      for (const stone of stones) {
        for (const t of this.geo.nb[stone]) {
          if (this.color[t] !== 0) {
            const base = this.chainOf[t] * this.words;
            this.libs[base + (stone >> 5)] |= 1 << (stone & 31);
          }
        }
      }
      return stones;
    }

    // Plays a legal move. Returns the number of stones captured.
    play(c, p) {
      const words = this.words;
      const libs = this.libs;
      const index = this.emptyPos[p];
      const last = this.empties[--this.emptyCount];
      this.empties[index] = last;
      this.emptyPos[last] = index;
      this.color[p] = c;
      this.chainOf[p] = p;
      this.next[p] = p;
      this.chainSize[p] = 1;
      const base = p * words;
      for (let w = 0; w < words; w++) libs[base + w] = 0;
      const nbs = this.geo.nb[p];
      for (const q of nbs) if (this.color[q] === 0) libs[base + (q >> 5)] |= 1 << (q & 31);
      let taken = 0;
      let takenCell = -1;
      for (const q of nbs) {
        const k = this.color[q];
        if (k === 0) continue;
        const root = this.chainOf[q];
        if (k === c) {
          const mine = this.chainOf[p];
          if (root !== mine) {
            libs[root * words + (p >> 5)] &= ~(1 << (p & 31));
            this.merge(mine, root);
          }
        } else {
          libs[root * words + (p >> 5)] &= ~(1 << (p & 31));
          if (this.libertyCount(root) === 0) {
            const stones = this.capture(root);
            taken += stones.length;
            takenCell = stones[0];
          }
        }
      }
      this.captured[c] += taken;
      const mine = this.chainOf[p];
      this.ko = taken === 1 && this.chainSize[mine] === 1 && this.libertyCount(mine) === 1 ? takenCell : -1;
      this.passes = 0;
      this.lastMove = p;
      return taken;
    }

    pass() {
      this.ko = -1;
      this.passes++;
      this.lastMove = PASS;
    }

    key() {
      return String.fromCharCode(...this.color);
    }
  }

  // Area scoring on a plain colour array. Returns { black, white, owner } where owner marks
  // each point as 1, 2 or 0 (neutral). Dead stones can be removed from `colors` first.
  function areaScore(geo, colors, owner) {
    let black = 0;
    let white = 0;
    const { nb, size, stamp, queue } = geo;
    geo.stampNow++;
    const mark = geo.stampNow;
    for (let p = 0; p < size; p++) {
      const k = colors[p];
      if (k === BLACK) {
        black++;
        if (owner) owner[p] = BLACK;
      } else if (k === WHITE) {
        white++;
        if (owner) owner[p] = WHITE;
      }
    }
    for (let p = 0; p < size; p++) {
      if (colors[p] !== 0 || stamp[p] === mark) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = p;
      stamp[p] = mark;
      let touches = 0;
      while (head < tail) {
        const cell = queue[head++];
        for (const q of nb[cell]) {
          const k = colors[q];
          if (k === 0) {
            if (stamp[q] !== mark) {
              stamp[q] = mark;
              queue[tail++] = q;
            }
          } else {
            touches |= k;
          }
        }
      }
      const who = touches === BLACK ? BLACK : touches === WHITE ? WHITE : 0;
      if (who === BLACK) black += tail;
      else if (who === WHITE) white += tail;
      if (owner) for (let i = 0; i < tail; i++) owner[queue[i]] = who;
    }
    return { black, white };
  }

  function pickRandomMove(pos, c, random) {
    const count = pos.emptyCount;
    if (!count) return PASS;
    const start = Math.floor(random() * count);
    for (let i = 0; i < count; i++) {
      const p = pos.empties[(start + i) % count];
      if (pos.isLegal(c, p) && !pos.isOwnEye(c, p)) return p;
    }
    return PASS;
  }

  // Plays random moves (never filling an own eye) until both sides pass, then scores.
  function playout(pos, toMove, komi, random) {
    let c = toMove;
    const limit = pos.size * 3;
    for (let moves = 0; moves < limit && pos.passes < 2; moves++) {
      const move = pickRandomMove(pos, c, random);
      if (move === PASS) pos.pass();
      else pos.play(c, move);
      c = 3 - c;
    }
    const score = areaScore(pos.geo, pos.color, null);
    return score.black - score.white - komi;
  }

  function legalMoves(pos, c) {
    const moves = [];
    for (let i = 0; i < pos.emptyCount; i++) {
      const p = pos.empties[i];
      if (pos.isLegal(c, p) && !pos.isOwnEye(c, p)) moves.push(p);
    }
    return moves;
  }

  function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // Monte Carlo tree search. Runs in short slices so the page stays responsive.
  function chooseMove(root, toMove, options) {
    const { komi, iterations, maxMs, random = Math.random, forbidden = () => false, rootPassed = false } = options;
    const tree = { move: -2, parent: null, children: [], untried: null, wins: 0, visits: 0, mover: 3 - toMove };

    function candidates(pos, c, atRoot) {
      let moves = legalMoves(pos, c);
      if (atRoot) moves = moves.filter((m) => !forbidden(m));
      shuffle(moves, random);
      if (!moves.length || (atRoot && rootPassed)) moves.push(PASS);
      return moves;
    }

    function iterate() {
      const pos = root.clone();
      let c = toMove;
      let node = tree;
      const path = [node];
      while (true) {
        if (pos.passes >= 2) break;
        if (node.untried === null) node.untried = candidates(pos, c, node === tree);
        if (node.untried.length) {
          const move = node.untried.pop();
          if (move === PASS) pos.pass();
          else pos.play(c, move);
          const child = { move, parent: node, children: [], untried: null, wins: 0, visits: 0, mover: c };
          node.children.push(child);
          node = child;
          path.push(node);
          c = 3 - c;
          break;
        }
        if (!node.children.length) break;
        const logParent = Math.log(node.visits + 1);
        let best = node.children[0];
        let bestScore = -Infinity;
        for (const child of node.children) {
          const value = child.wins / child.visits + 0.7 * Math.sqrt(logParent / child.visits);
          if (value > bestScore) {
            bestScore = value;
            best = child;
          }
        }
        if (best.move === PASS) pos.pass();
        else pos.play(c, best.move);
        node = best;
        path.push(node);
        c = 3 - c;
      }
      const margin = playout(pos, c, komi, random);
      const winner = margin > 0 ? BLACK : margin < 0 ? WHITE : 0;
      for (const visited of path) {
        visited.visits++;
        if (winner === visited.mover) visited.wins++;
        else if (winner === 0) visited.wins += 0.5;
      }
    }

    function finish() {
      let best = null;
      for (const child of tree.children) if (!best || child.visits > best.visits) best = child;
      if (!best) return { move: PASS, winrate: 0.5, visits: 0 };
      return { move: best.move, winrate: best.wins / best.visits, visits: tree.visits };
    }

    return new Promise((resolve) => {
      const started = Date.now();
      let done = 0;
      const slice = () => {
        const until = Date.now() + 14;
        while (done < iterations && Date.now() < until) {
          iterate();
          done++;
        }
        if (done >= iterations || Date.now() - started > maxMs) resolve(finish());
        else setTimeout(slice, 0);
      };
      slice();
    });
  }

  // Estimates which stones are dead by sampling many random finishes from the position.
  function estimateDead(pos, toMove, komi, rounds = 240, random = Math.random) {
    const { size } = pos;
    const blackShare = new Float32Array(size);
    const owner = new Uint8Array(size);
    for (let r = 0; r < rounds; r++) {
      const copy = pos.clone();
      copy.passes = 0;
      let c = toMove;
      const limit = size * 3;
      for (let moves = 0; moves < limit && copy.passes < 2; moves++) {
        const move = pickRandomMove(copy, c, random);
        if (move === PASS) copy.pass();
        else copy.play(c, move);
        c = 3 - c;
      }
      areaScore(copy.geo, copy.color, owner);
      for (let p = 0; p < size; p++) if (owner[p] === BLACK) blackShare[p]++;
    }
    const dead = new Uint8Array(size);
    for (let p = 0; p < size; p++) {
      const share = blackShare[p] / rounds;
      if (pos.color[p] === BLACK && share < 0.3) dead[p] = 1;
      if (pos.color[p] === WHITE && share > 0.7) dead[p] = 1;
    }
    // Whole chains live or die together.
    const seen = new Uint8Array(size);
    for (let p = 0; p < size; p++) {
      if (!pos.color[p] || seen[p]) continue;
      const stones = [];
      let s = pos.chainOf[p];
      const start = s;
      do {
        stones.push(s);
        s = pos.next[s];
      } while (s !== start);
      const votes = stones.reduce((sum, stone) => sum + dead[stone], 0);
      const verdict = votes * 2 > stones.length ? 1 : 0;
      for (const stone of stones) {
        dead[stone] = verdict;
        seen[stone] = 1;
      }
    }
    return dead;
  }

  function finalScore(pos, dead, komi) {
    const colors = pos.color.slice();
    for (let p = 0; p < pos.size; p++) if (dead && dead[p]) colors[p] = 0;
    const owner = new Uint8Array(pos.size);
    const { black, white } = areaScore(pos.geo, colors, owner);
    return { black, white, owner, margin: black - white - komi };
  }

  if (typeof document === "undefined") {
    globalThis.__go = {
      Position,
      areaScore,
      playout,
      legalMoves,
      chooseMove,
      estimateDead,
      finalScore,
      geometry,
      pickRandomMove,
      PASS,
      BLACK,
      WHITE,
      KOMI,
    };
    return;
  }

  // ---------- Settings ----------
  const settings = GameSettings.mount({
    id: "go",
    fields: [
      {
        id: "size",
        label: "Board size",
        hint: "Komi for White: 0.5 on 5 × 5, 9 on 7 × 7 and 7 on 9 × 9.",
        type: "choice",
        options: SIZES.map((n) => ({ value: String(n), label: `${n} × ${n}` })),
        default: "9",
      },
      {
        id: "level",
        label: "Computer strength",
        hint: "A stronger computer thinks for longer before it moves.",
        type: "choice",
        options: Object.entries(LEVELS).map(([value, info]) => ({ value, label: info.label })),
        default: "medium",
      },
      {
        id: "side",
        label: "You play",
        hint: "Black moves first.",
        type: "choice",
        options: [
          { value: "black", label: "Black (first)" },
          { value: "white", label: "White (second)" },
        ],
        default: "black",
      },
      {
        id: "lastmove",
        label: "Mark the last move",
        hint: "Draws a small ring on the stone just played.",
        type: "toggle",
        default: true,
      },
    ],
    onChange() {
      const next = readVariant();
      if (next.key !== state.variant.key) showIdle();
      else if (state.pos) render();
    },
  });

  const els = {
    turn: document.getElementById("turn"),
    captured: document.getElementById("captured"),
    best: document.getElementById("best"),
    status: document.getElementById("status"),
    board: document.getElementById("board"),
    tools: document.getElementById("tools"),
    scoreTools: document.getElementById("score-tools"),
    pass: document.getElementById("pass-btn"),
    undo: document.getElementById("undo-btn"),
    resign: document.getElementById("resign-btn"),
    accept: document.getElementById("accept-btn"),
    resume: document.getElementById("resume-btn"),
    start: document.getElementById("start-btn"),
    summary: document.getElementById("summary"),
    summaryTitle: document.getElementById("summary-title"),
    summaryText: document.getElementById("summary-text"),
    again: document.getElementById("again-btn"),
    scoreLine: document.getElementById("score-line"),
  };

  const SVG = "http://www.w3.org/2000/svg";

  const state = {
    variant: { n: 9, level: "medium", human: BLACK, key: "9-medium-black" },
    phase: "idle",
    pos: null,
    toMove: BLACK,
    history: [],
    keys: [],
    seen: new Set(),
    dead: null,
    final: null,
    cursor: 0,
    ghost: -1,
    token: 0,
  };

  function readVariant() {
    const n = SIZES.includes(Number(settings.values.size)) ? Number(settings.values.size) : 9;
    const level = Object.hasOwn(LEVELS, settings.values.level) ? settings.values.level : "medium";
    const human = settings.values.side === "white" ? WHITE : BLACK;
    return { n, level, human, key: `${n}-${level}-${human === BLACK ? "black" : "white"}` };
  }

  const bestKey = () => `${BEST_PREFIX}.${state.variant.n}-${state.variant.level}`;

  function readBest() {
    try {
      const stored = Number(localStorage.getItem(bestKey()));
      return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch {
      return 0;
    }
  }

  function writeBest(margin) {
    try {
      localStorage.setItem(bestKey(), String(margin));
    } catch {
      /* the game still finishes */
    }
  }

  function setStatus(text, kind) {
    els.status.textContent = text;
    els.status.classList.toggle("is-ok", kind === "ok");
    els.status.classList.toggle("is-bad", kind === "bad");
  }

  const colourName = (c) => (c === BLACK ? "Black" : "White");
  const opponent = () => 3 - state.variant.human;

  function svg(tag, attrs = {}, parent) {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (parent) parent.append(node);
    return node;
  }

  function starPoints(n) {
    if (n === 9) return [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]];
    if (n === 7) return [[2, 2], [4, 2], [3, 3], [2, 4], [4, 4]];
    return [[2, 2]];
  }

  let ghostEl = null;

  function render() {
    const { n } = state.variant;
    const pos = state.pos;
    const root = svg("svg", { viewBox: `0 0 ${n + 1} ${n + 1}`, class: "board__svg", role: "img", "aria-label": "Go board" });
    svg("rect", { x: 0.1, y: 0.1, width: n + 0.8, height: n + 0.8, rx: 0.25, class: "board__bg" }, root);
    for (let i = 1; i <= n; i++) {
      svg("line", { x1: 1, y1: i, x2: n, y2: i, class: "board__line" }, root);
      svg("line", { x1: i, y1: 1, x2: i, y2: n, class: "board__line" }, root);
    }
    for (const [c, r] of starPoints(n)) svg("circle", { cx: c + 1, cy: r + 1, r: 0.09, class: "board__star" }, root);
    const scoring = state.phase === "scoring" || state.phase === "done";
    if (scoring && state.final) {
      for (let p = 0; p < pos.size; p++) {
        const who = state.final.owner[p];
        const stone = pos.color[p];
        if (who && (!stone || (state.dead && state.dead[p]))) {
          svg("rect", { x: (p % n) + 1 - 0.17, y: Math.floor(p / n) + 1 - 0.17, width: 0.34, height: 0.34, class: `area area--${who === BLACK ? "black" : "white"}` }, root);
        }
      }
    }
    for (let p = 0; p < pos.size; p++) {
      const colour = pos.color[p];
      if (!colour) continue;
      const dead = scoring && state.dead && state.dead[p];
      svg("circle", { cx: (p % n) + 1, cy: Math.floor(p / n) + 1, r: 0.46, class: `stone stone--${colour === BLACK ? "black" : "white"}${dead ? " is-dead" : ""}` }, root);
    }
    if (settings.values.lastmove !== false && pos.lastMove >= 0 && state.phase !== "scoring") {
      const p = pos.lastMove;
      svg("circle", { cx: (p % n) + 1, cy: Math.floor(p / n) + 1, r: 0.17, class: "last" }, root);
    }
    if (state.phase === "play" || state.phase === "thinking") {
      const p = state.cursor;
      svg("rect", { x: (p % n) + 1 - 0.5, y: Math.floor(p / n) + 1 - 0.5, width: 1, height: 1, rx: 0.12, class: "cursor" }, root);
    }
    ghostEl = svg("circle", { cx: 0, cy: 0, r: 0.44, class: `stone stone--${state.variant.human === BLACK ? "black" : "white"} ghost`, visibility: "hidden" }, root);
    els.board.replaceChildren(root);
    const { human } = state.variant;
    els.captured.textContent = `${pos.captured[human]} · ${pos.captured[3 - human]}`;
    els.undo.disabled = state.phase !== "play" || !state.history.length;
    els.pass.disabled = state.phase !== "play";
    els.resign.disabled = state.phase !== "play";
    const best = readBest();
    els.best.textContent = best ? `+${best}` : "—";
    els.turn.textContent =
      state.phase === "play" ? "You" : state.phase === "thinking" ? "Computer" : state.phase === "scoring" ? "Scoring" : state.phase === "done" ? "Done" : "—";
  }

  function showIdle() {
    state.token++;
    state.variant = readVariant();
    state.phase = "idle";
    state.pos = null;
    state.dead = null;
    state.final = null;
    els.board.replaceChildren();
    els.tools.hidden = true;
    els.scoreTools.hidden = true;
    els.summary.hidden = true;
    els.start.hidden = false;
    els.start.disabled = false;
    els.turn.textContent = "—";
    els.captured.textContent = "0 · 0";
    els.scoreLine.textContent = "";
    const best = readBest();
    els.best.textContent = best ? `+${best}` : "—";
    setStatus("Press Start to play. Click a point to place a stone.");
  }

  function begin() {
    state.token++;
    state.variant = readVariant();
    const { n, human } = state.variant;
    state.pos = new Position(n);
    state.toMove = BLACK;
    state.history = [];
    state.keys = [state.pos.key()];
    state.seen = new Set(state.keys);
    state.dead = null;
    state.final = null;
    state.cursor = Math.floor((n * n) / 2);
    state.phase = "play";
    els.summary.hidden = true;
    els.scoreTools.hidden = true;
    els.tools.hidden = false;
    els.start.hidden = true;
    els.scoreLine.textContent = "";
    render();
    if (human === BLACK) setStatus("Your move. You are Black.");
    else aiTurn();
  }

  function repeatsPosition(c, p) {
    const trial = state.pos.clone();
    trial.play(c, p);
    return state.seen.has(trial.key());
  }

  function record() {
    state.keys.push(state.pos.key());
    state.seen.add(state.keys[state.keys.length - 1]);
  }

  function snapshot() {
    state.history.push({ pos: state.pos.clone(), toMove: state.toMove, keys: state.keys.slice() });
  }

  function humanMove(p) {
    if (state.phase !== "play" || state.toMove !== state.variant.human) return;
    const pos = state.pos;
    const { human } = state.variant;
    if (pos.color[p]) {
      setStatus("That point is already taken.", "bad");
      return;
    }
    if (p === pos.ko) {
      setStatus("Ko: you cannot retake that stone straight away. Play elsewhere first.", "bad");
      return;
    }
    if (!pos.isLegal(human, p)) {
      setStatus("That move would capture itself, so it is not allowed.", "bad");
      return;
    }
    if (repeatsPosition(human, p)) {
      setStatus("That would repeat an earlier board position, which is not allowed.", "bad");
      return;
    }
    snapshot();
    const taken = pos.play(human, p);
    record();
    state.toMove = 3 - human;
    state.cursor = p;
    render();
    aiTurn(taken ? `You captured ${taken}.` : "");
  }

  function humanPass() {
    if (state.phase !== "play" || state.toMove !== state.variant.human) return;
    snapshot();
    state.pos.pass();
    state.toMove = 3 - state.variant.human;
    render();
    if (state.pos.passes >= 2) enterScoring();
    else aiTurn("You passed.");
  }

  async function aiTurn(prefix = "") {
    const token = ++state.token;
    const { n, level, human } = state.variant;
    const ai = 3 - human;
    const komi = KOMI[n];
    state.phase = "thinking";
    state.toMove = ai;
    render();
    setStatus(`${prefix ? `${prefix} ` : ""}Computer is thinking…`);
    await new Promise((resolve) => setTimeout(resolve, 30));
    const pos = state.pos;
    const cfg = LEVELS[level];
    const forbidden = (m) => {
      const trial = pos.clone();
      trial.play(ai, m);
      return state.seen.has(trial.key());
    };
    const result = await chooseMove(pos, ai, { komi, iterations: cfg.iterations, maxMs: cfg.maxMs, forbidden });
    if (token !== state.token || state.phase !== "thinking") return;
    let move = result.move;
    const humanPassed = pos.passes >= 1;
    if (move !== PASS && humanPassed) {
      // The opponent passed. Pass back if the estimated score already favours the computer.
      const dead = estimateDead(pos, ai, komi);
      const margin = finalScore(pos, dead, komi).margin;
      if ((ai === BLACK ? margin : -margin) > 0) move = PASS;
    }
    if (move === PASS) {
      pos.pass();
      state.toMove = human;
      if (pos.passes >= 2) {
        enterScoring();
        return;
      }
      state.phase = "play";
      render();
      setStatus("Computer passes. Pass too to finish, or keep playing.");
      return;
    }
    const taken = pos.play(ai, move);
    record();
    state.toMove = human;
    state.phase = "play";
    state.cursor = move;
    render();
    setStatus(`Computer played ${String.fromCharCode(65 + (move % n))}${n - Math.floor(move / n)}.${taken ? ` It captured ${taken}.` : ""} Your move.`);
  }

  function summaryLine() {
    const { n } = state.variant;
    const f = state.final;
    const komi = KOMI[n];
    const sign = f.margin > 0 ? "Black" : "White";
    return `Black ${f.black} · White ${f.white} + komi ${komi} = ${(f.white + komi).toFixed(1)}. ${sign} leads by ${Math.abs(f.margin).toFixed(1)}.`;
  }

  function enterScoring() {
    const token = ++state.token;
    state.phase = "scoring";
    const { n, human } = state.variant;
    els.tools.hidden = true;
    els.scoreTools.hidden = false;
    setStatus("Both players passed. Estimating which stones are dead…");
    render();
    window.setTimeout(() => {
      if (token !== state.token || state.phase !== "scoring") return;
      state.dead = estimateDead(state.pos, human, KOMI[n]);
      state.final = finalScore(state.pos, state.dead, KOMI[n]);
      render();
      els.scoreLine.textContent = summaryLine();
      setStatus("Tap a group to mark it dead or alive, then accept the score.");
    }, 40);
  }

  function toggleDead(p) {
    const pos = state.pos;
    if (!pos.color[p] || !state.dead) return;
    const root = pos.chainOf[p];
    const flip = state.dead[p] ? 0 : 1;
    let s = root;
    do {
      state.dead[s] = flip;
      s = pos.next[s];
    } while (s !== root);
    state.final = finalScore(pos, state.dead, KOMI[state.variant.n]);
    render();
    els.scoreLine.textContent = summaryLine();
  }

  function finish(resigned) {
    state.token++;
    state.phase = "done";
    const { n, human } = state.variant;
    let humanMargin;
    if (resigned) humanMargin = -1;
    else humanMargin = (human === BLACK ? 1 : -1) * state.final.margin;
    els.tools.hidden = true;
    els.scoreTools.hidden = true;
    els.start.hidden = true;
    els.summary.hidden = false;
    let text;
    if (resigned) {
      els.summaryTitle.textContent = "You resigned";
      text = "The computer wins this game.";
    } else if (humanMargin > 0) {
      const margin = Math.round(humanMargin * 10) / 10;
      const record = margin > readBest();
      if (record) writeBest(margin);
      els.summaryTitle.textContent = "You win";
      text = `You win by ${margin.toFixed(1)} points.${record ? " New best margin." : ""}`;
    } else if (humanMargin < 0) {
      els.summaryTitle.textContent = "Computer wins";
      text = `The computer wins by ${Math.abs(humanMargin).toFixed(1)} points.`;
    } else {
      els.summaryTitle.textContent = "Draw";
      text = "Both sides scored the same.";
    }
    els.summaryText.textContent = resigned ? text : `${text} ${summaryLine()}`;
    render();
    els.scoreLine.textContent = "";
    setStatus(resigned ? "Game over." : "Game over. Final score shown on the board.", resigned ? "bad" : "ok");
    els.again.focus({ preventScroll: true });
  }

  function pointFromEvent(event) {
    const { n } = state.variant;
    const rect = els.board.getBoundingClientRect();
    const x = Math.round(((event.clientX - rect.left) / rect.width) * (n + 1) - 1);
    const y = Math.round(((event.clientY - rect.top) / rect.height) * (n + 1) - 1);
    if (x < 0 || y < 0 || x >= n || y >= n) return -1;
    return y * n + x;
  }

  els.board.addEventListener("click", (event) => {
    if (!state.pos) return;
    const p = pointFromEvent(event);
    if (p < 0) return;
    if (state.phase === "scoring") toggleDead(p);
    else if (state.phase === "play") humanMove(p);
  });

  els.board.addEventListener("pointermove", (event) => {
    if (state.phase !== "play" || !ghostEl || event.pointerType === "touch") return;
    const p = pointFromEvent(event);
    const { n, human } = state.variant;
    if (p < 0 || state.pos.color[p] || !state.pos.isLegal(human, p) || state.toMove !== human) {
      ghostEl.setAttribute("visibility", "hidden");
      return;
    }
    ghostEl.setAttribute("cx", String((p % n) + 1));
    ghostEl.setAttribute("cy", String(Math.floor(p / n) + 1));
    ghostEl.setAttribute("visibility", "visible");
  });
  els.board.addEventListener("pointerleave", () => ghostEl && ghostEl.setAttribute("visibility", "hidden"));

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest && event.target.closest("dialog, input, select, textarea")) return;
    if (state.phase !== "play") return;
    const { n } = state.variant;
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[event.key]) {
      event.preventDefault();
      const r = Math.min(n - 1, Math.max(0, Math.floor(state.cursor / n) + moves[event.key][0]));
      const c = Math.min(n - 1, Math.max(0, (state.cursor % n) + moves[event.key][1]));
      state.cursor = r * n + c;
      render();
    } else if (event.key === "Enter" || event.key === " ") {
      if (event.target.closest && event.target.closest("button, a")) return;
      event.preventDefault();
      humanMove(state.cursor);
    } else if (event.key === "p" || event.key === "P") {
      humanPass();
    } else if (event.key === "u" || event.key === "U") {
      undo();
    }
  });

  function undo() {
    if (state.phase !== "play" || !state.history.length) return;
    const last = state.history.pop();
    state.pos = last.pos;
    state.toMove = last.toMove;
    state.keys = last.keys;
    state.seen = new Set(last.keys);
    render();
    setStatus("Move taken back. Your move.");
  }

  els.pass.addEventListener("click", humanPass);
  els.undo.addEventListener("click", undo);
  els.resign.addEventListener("click", () => {
    if (state.phase === "play") finish(true);
  });
  els.accept.addEventListener("click", () => {
    if (state.phase === "scoring" && state.final) finish(false);
  });
  els.resume.addEventListener("click", () => {
    if (state.phase !== "scoring") return;
    state.token++;
    state.phase = "play";
    state.pos.passes = 0;
    state.toMove = state.variant.human;
    state.dead = null;
    state.final = null;
    els.scoreTools.hidden = true;
    els.tools.hidden = false;
    els.scoreLine.textContent = "";
    render();
    setStatus("Play continues. Your move.");
  });
  els.start.addEventListener("click", begin);
  els.again.addEventListener("click", begin);

  showIdle();
})();
