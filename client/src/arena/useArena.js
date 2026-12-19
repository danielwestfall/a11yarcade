// useArena: one call gives a game its arena audio, announcer, live regions and player settings.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createArenaAudio } from './audio';
import { createAnnouncer } from './announcer';

const SETTINGS_KEY = 'a11yarcade_arena';
const DEFAULTS = { srMode: false, layout: 'standard', voice: false, sonar: true, answerMode: 'buttons' };

function readReducedMotion() {
  try {
    const prefs = JSON.parse(localStorage.getItem('a11yarcade_preferences') || '{}');
    if (typeof prefs.reducedMotion === 'boolean') return prefs.reducedMotion;
  } catch { /* ignore */ }
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function readSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}

export function useArena() {
  const politeRef = useRef(null);
  const assertiveRef = useRef(null);
  const [settings, setSettingsState] = useState(readSettings);
  const [reducedMotion] = useState(readReducedMotion);

  const audio = useMemo(() => createArenaAudio(), []);
  const [announcer] = useState(() => createAnnouncer());
  useEffect(() => { announcer.attach(politeRef.current, assertiveRef.current); }, [announcer]);

  // Screen reader users hear everything through their screen reader, so the game voice stays off for them
  useEffect(() => { announcer.setVoice(settings.voice && !settings.srMode); }, [announcer, settings.voice, settings.srMode]);

  useEffect(() => () => audio.close(), [audio]);

  const setSettings = (patch) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      // Screen reader mode: no game voice on top of the screen reader
      if (patch.srMode === true) next.voice = false;
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  return { audio, announcer, settings, setSettings, reducedMotion, politeRef, assertiveRef };
}
