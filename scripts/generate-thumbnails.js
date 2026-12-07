#!/usr/bin/env node
/*
 * Renders every game in data/games.json in headless Chrome, starts it, and saves a
 * thumbnail of the play area to assets/thumbs/<id>.webp (used by the catalog cards).
 *
 *   npm i --no-save puppeteer-core            # once, anywhere on NODE_PATH
 *   python3 -m http.server 8765 &             # serve the project root
 *   node scripts/generate-thumbnails.js            # all games
 *   node scripts/generate-thumbnails.js chess sudoku   # only these ids
 *
 * Environment: CHROME_PATH (defaults to the macOS Google Chrome), BASE_URL
 * (defaults to http://localhost:8765/).
 *
 * The play area (everything between the status line and the action buttons) is
 * captured at phone width, then centred on a 480x300 dark frame so every card
 * has the same shape. Games that need a nudge to look good are listed in SETUP.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer-core");

const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "assets", "thumbs");
const BASE_URL = process.env.BASE_URL || "http://localhost:8765/";
const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FRAME = { width: 480, height: 300 };
const BG = (/--color-bg:\s*(#[0-9a-fA-F]{3,8})/.exec(fs.readFileSync(path.join(ROOT, "assets/css/tokens.css"), "utf8")) || [])[1] || "#0a0c11";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Per-game tweaks:
//   delay     ms to wait after starting before the shot
//   after     runs once the game is on screen, to make the picture more telling
//   target    CSS selector to capture instead of the whole play area (e.g. just the
//             board, leaving out the number pad)
//   maxHeight cap the captured height in CSS px (keeps very tall boards readable)
//   before    runs before the page loads (e.g. to stub a network call)
const click = (selector, index = 0) => (page) =>
  page.evaluate(([s, i]) => document.querySelectorAll(s)[i]?.click(), [selector, index]);

const SETUP = {
  sudoku: { target: "#board" },
  "killer-sudoku": { target: "#board" },
  futoshiki: { target: "#board" },
  kakuro: { target: "#grid" },
  queens: { target: "#board" },
  sokoban: { target: "#room" },
  "rush-hour": { target: "#lot" },
  cryptogram: { target: "#board", maxHeight: 300 },
  "quick-sum": { target: ".game__stage" },
  "reverse-digits": { target: ".game__stage" },
  minesweeper: { target: "#board", after: click("#board button", 31) },
  concentration: {
    after: async (page) => {
      await click("#grid button", 0)(page);
      await sleep(250);
      await click("#grid button", 5)(page);
    },
    afterDelay: 200,
  },
  // Wait for the pad to turn "go" so the thumbnail isn't a grey "Wait".
  "reaction-tap": {
    delay: 200,
    after: async (page) => {
      await page.waitForSelector(".is-go", { timeout: 9000 }).catch(() => {});
    },
  },
  // Connect the first few circles so the trail is visible.
  "trail-making": {
    after: async (page) => {
      for (let i = 0; i < 6; i++) await click(`.target[data-index="${i}"]`)(page);
    },
    afterDelay: 200,
  },
  // Make a few moves so the board has merged tiles.
  2048: {
    after: async (page) => {
      const keys = ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowDown", "ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"];
      for (let i = 0; i < 24; i++) await page.keyboard.press(keys[i % keys.length]);
    },
    afterDelay: 200,
  },
  calcudoku: { target: "#board", delay: 600 },
  // Opens the first stage so the board is on screen rather than the stage menu.
  "ricochet-robots": { target: "#board", delay: 1000, after: click(".stage-map__item", 0) },
  "pipe-flow": { target: "#board", delay: 1000, after: click(".stage-map__item", 0) },
  "conveyor-logic": { target: "#board", delay: 1000, after: click(".stage-map__item", 0) },
  "rule-shift": { target: "#play", delay: 800, after: click(".stage-map__item", 0) },
  tsumego: { target: "#board", delay: 1000, after: click(".stage-map__item", 0) },
  // Draw two paths with the hint so the wires show.
  numberlink: {
    target: "#board",
    delay: 600,
    after: async (page) => {
      await click("#hint-btn")(page);
      await click("#hint-btn")(page);
      await click("#hint-btn")(page);
    },
    afterDelay: 200,
  },
  // Show the clues' grid with a few marks in it.
  "logic-grid": {
    target: "#grid-wrap",
    delay: 600,
    after: async (page) => {
      for (const [r, c] of [[0, 1], [0, 1], [1, 0], [2, 2], [3, 3], [4, 5], [5, 6], [5, 6]]) {
        await click(`.mark[data-r="${r}"][data-c="${c}"]`)(page);
      }
    },
    afterDelay: 200,
  },
  // Play a few moves so stones are on the board.
  go: {
    target: "#board",
    delay: 400,
    after: async (page) => {
      const spots = [[4, 4], [2, 6], [6, 2], [2, 2]];
      for (const [c, r] of spots) {
        const box = await page.$eval("#board", (el) => {
          const b = el.getBoundingClientRect();
          return { x: b.x, y: b.y, w: b.width };
        });
        const n = 9;
        await page.mouse.click(box.x + ((c + 1) / (n + 1)) * box.w, box.y + ((r + 1) / (n + 1)) * box.w);
        await page
          .waitForFunction(() => /Your move/.test(document.getElementById("status").textContent), { timeout: 10000 })
          .catch(() => {});
      }
    },
    afterDelay: 300,
  },
  // The word list comes from a web API; serve a fixed list so the shot is stable offline.
  "find-the-word": {
    before: async (page) => {
      await page.setRequestInterception(true);
      page.on("request", (req) => {
        if (!req.url().includes("randomapi.dev")) return req.continue();
        const words = ["cat", "moon", "tree", "bird", "rain", "lamp", "fish", "star"];
        req.respond({
          status: 200,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({ data: words.map((word) => ({ word })) }),
        });
      });
    },
  },
};

async function waitForBuild(page) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const building = await page.evaluate(() => {
      const status = document.getElementById("status");
      return !!status && /building|loading|generating|writing/i.test(status.textContent);
    });
    if (!building) return;
    await sleep(150);
  }
}

// Union of every visible piece of the stage except the status line, the action
// buttons and the hint text.
function playAreaClip(page, target, maxHeight) {
  return page.evaluate((target, maxHeight) => {
    if (target) {
      const el = document.querySelector(target);
      const r = el && el.getBoundingClientRect();
      if (!r || r.width < 4) return null;
      const pad = 6;
      return {
        x: Math.max(0, r.left + window.scrollX - pad),
        y: Math.max(0, r.top + window.scrollY - pad),
        width: r.width + pad * 2,
        height: Math.min(r.height, maxHeight || Infinity) + pad * 2,
      };
    }
    const stage = document.querySelector(".game__stage");
    const skip = (el) =>
      el.matches(".status, .game__actions, .hint, .summary, details, script") || el.hidden;
    const boxes = [...stage.children]
      .filter((el) => !skip(el))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 4 && r.height > 4);
    if (!boxes.length) return null;
    const left = Math.min(...boxes.map((r) => r.left));
    const top = Math.min(...boxes.map((r) => r.top));
    const right = Math.max(...boxes.map((r) => r.right));
    const bottom = Math.max(...boxes.map((r) => r.bottom));
    const pad = 6;
    return {
      x: Math.max(0, left + window.scrollX - pad),
      y: Math.max(0, top + window.scrollY - pad),
      width: right - left + pad * 2,
      height: bottom - top + pad * 2,
    };
  }, target, maxHeight);
}

async function frame(browser, png) {
  const page = await browser.newPage();
  await page.setViewport({ ...FRAME, deviceScaleFactor: 2 });
  const src = `data:image/png;base64,${png.toString("base64")}`;
  await page.setContent(
    `<style>html,body{margin:0;height:100%;background:${BG};display:grid;place-items:center;overflow:hidden}
     img{max-width:${FRAME.width - 32}px;max-height:${FRAME.height - 24}px;display:block;border-radius:10px}</style>
     <img src="${src}">`
  );
  await page.evaluate(() => new Promise((r) => (document.images[0].complete ? r() : (document.images[0].onload = r))));
  const out = await page.screenshot({ type: "webp", quality: 82 });
  await page.close();
  return out;
}

async function capture(browser, game) {
  const page = await browser.newPage();
  await page.setViewport({ width: 420, height: 1400, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const setup = SETUP[game.id] || {};
  if (setup.before) await setup.before(page);
  await page.goto(BASE_URL + game.path, { waitUntil: "load" });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.reload({ waitUntil: "load" });
  await sleep(500);

  const started = await page.evaluate(() => {
    const btn = document.getElementById("start-btn");
    if (btn && !btn.hidden && !btn.disabled) {
      btn.click();
      return true;
    }
    return false;
  });
  if (started) await sleep(300);
  await waitForBuild(page);
  await sleep(setup.delay ?? 900);
  if (setup.after) {
    await setup.after(page);
    await sleep(setup.afterDelay ?? 300);
  }

  const clip = await playAreaClip(page, setup.target, setup.maxHeight);
  if (!clip) throw new Error("no play area found");
  const shot = await page.screenshot({ clip, type: "png" });
  const framed = await frame(browser, shot);
  fs.writeFileSync(path.join(OUT_DIR, `${game.id}.webp`), framed);
  await page.close();
  return { bytes: framed.length, errors };
}

async function main() {
  const only = process.argv.slice(2);
  const games = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "games.json"), "utf8")).games.filter(
    (g) => !only.length || only.includes(g.id)
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: "new" });
  let failed = 0;
  for (const game of games) {
    try {
      const { bytes, errors } = await capture(browser, game);
      console.log(`${game.id.padEnd(18)} ${(bytes / 1024).toFixed(1).padStart(6)} KB${errors.length ? "  JS ERRORS: " + errors.join("; ") : ""}`);
    } catch (err) {
      failed++;
      console.log(`${game.id.padEnd(18)} FAILED: ${err.message}`);
    }
  }
  await browser.close();
  if (failed) process.exit(1);
}

module.exports = { SETUP };
if (require.main === module) main();
