// Arena announcer: screen reader live regions plus an optional spoken voice, the A11y-blaster way.
// Screen reader users get every line through the live region; the game voice is for everyone else,
// so turn it off when a screen reader is in use to avoid two voices talking at once.
// politeEl / assertiveEl may be elements, React refs, or functions that return an element.
export function createAnnouncer({ politeEl, assertiveEl, voice = false, rate = 1 } = {}) {
  const el = (x) => (typeof x === 'function' ? x() : x && typeof x === 'object' && 'current' in x ? x.current : x);
  let last = '';
  let lastAt = 0;
  let flip = false;
  const state = { voice, rate };

  function write(el, text) {
    if (!el) return;
    // Alternate a trailing zero-width space so repeating the same text is still announced
    flip = !flip;
    el.textContent = text + (flip ? '\u200b' : '');
  }

  function speak(text) {
    if (!state.voice || typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = state.rate;
      window.speechSynthesis.speak(u);
    } catch { /* ignore */ }
  }

  return {
    // say(text) for running commentary; say(text, { urgent: true }) for hits, damage and results
    say(text, { urgent = false, dedupeMs = 1200 } = {}) {
      if (!text) return;
      const now = Date.now();
      if (text === last && now - lastAt < dedupeMs) return;
      last = text;
      lastAt = now;
      write(el(urgent ? assertiveEl : politeEl), text);
      speak(text);
    },
    repeat() {
      if (!last) return;
      write(el(politeEl), last);
      speak(last);
    },
    get last() { return last; },
    setVoice(on) { state.voice = !!on; if (!on) try { window.speechSynthesis?.cancel(); } catch { /* ignore */ } },
    setRate(r) { state.rate = r; },
    // Point the announcer at its live regions once they are mounted
    attach(polite, assertive) { politeEl = polite; assertiveEl = assertive; }
  };
}
