// Arming guard for answer choices, from A11y-blaster: choices unlock a moment after they appear,
// and a click or key only counts if it *started* after the unlock, so a stray blast or a held
// key can't pick an answer. (Games keep their own cooldowns; this guards against accidents only.)
export function createArmingGuard(delayMs = 900, now = () => Date.now()) {
  let readyAt = Infinity;
  let armedSince = null;
  return {
    open() { readyAt = now() + delayMs; armedSince = null; },
    close() { readyAt = Infinity; armedSince = null; },
    isReady() { return now() >= readyAt; },
    // Call on pointerdown / keydown (non-repeat)
    press() { if (now() >= readyAt) armedSince = now(); },
    // Call on click / key activation; true only for a press that began after the unlock
    accept() { return armedSince !== null && armedSince >= readyAt; }
  };
}
