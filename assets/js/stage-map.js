/* Stage progress and the stage-select grid for games with numbered stages. */
(() => {
  "use strict";

  function storageKey(id) {
    return `mental-game.${id}.stages`;
  }

  // Stars per stage, index 0 = stage 1. 0 means not finished yet.
  function load(id, count) {
    let saved = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey(id)) || "null");
      if (Array.isArray(parsed)) saved = parsed;
    } catch {
      saved = [];
    }
    return Array.from({ length: count }, (_, i) => {
      const stars = Number(saved[i]);
      return Number.isInteger(stars) && stars >= 1 && stars <= 3 ? stars : 0;
    });
  }

  // Keeps the best result for a stage.
  function record(id, count, index, stars) {
    const progress = load(id, count);
    if (stars <= progress[index]) return progress;
    progress[index] = stars;
    try {
      localStorage.setItem(storageKey(id), JSON.stringify(progress));
    } catch {
      /* storage blocked: progress lasts for this visit only */
    }
    return progress;
  }

  // Stage 1 is always open. Other stages open once the one before is finished.
  function isOpen(progress, index) {
    return index === 0 || progress[index - 1] > 0;
  }

  function starText(stars) {
    return "★".repeat(stars) + "☆".repeat(3 - stars);
  }

  // Fills `container` with one button per stage. `onPick(index)` runs for open stages.
  function mountMap(container, { count, progress, current = -1, onPick, label = "Stage" }) {
    container.classList.add("stage-map");
    container.replaceChildren(
      ...Array.from({ length: count }, (_, i) => {
        const open = isOpen(progress, i);
        const done = progress[i] > 0;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "stage-map__item";
        if (done) button.classList.add("is-done");
        if (!open) button.classList.add("is-locked");
        if (i === current) button.classList.add("is-current");
        button.disabled = !open;
        button.dataset.stage = String(i);
        button.setAttribute(
          "aria-label",
          `${label} ${i + 1}${open ? "" : ", locked"}${done ? `, ${progress[i]} of 3 stars` : ""}`
        );
        const num = document.createElement("span");
        num.className = "stage-map__num";
        num.textContent = String(i + 1);
        const stars = document.createElement("span");
        stars.className = "stage-map__stars";
        stars.textContent = open ? starText(progress[i]) : "locked";
        stars.setAttribute("aria-hidden", "true");
        button.append(num, stars);
        button.addEventListener("click", () => onPick(i));
        return button;
      })
    );
  }

  window.Stages = { load, record, isOpen, starText, mountMap };
})();
