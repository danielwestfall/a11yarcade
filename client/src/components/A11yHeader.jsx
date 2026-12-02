import React, { useState, useEffect } from 'react';
import { Volume2, VolumeX, Eye, Zap, Sliders, Sun, Moon, Sparkles } from 'lucide-react';
import { soundManager } from '../utils/sound';
import A11yFeaturesModal from './A11yFeaturesModal';
import { THEME_ICONS, THEME_MASCOTS } from '../utils/useSkin';

const DEFAULT_PREFS = {
  theme: 'dark', // 'dark' | 'light' | 'high-contrast'
  skin: 'arcade', // 'arcade' | 'kawaii' | 'anime'
  fontScale: 100, // 100 | 115 | 130 | 150
  fontFamily: 'atkinson', // 'atkinson' | 'opendyslexic' | 'mono' | 'system'
  textSpacing: false,
  reducedMotion: false,
  soundMuted: false,
  soundVolume: 0.5,
  readingRuler: false,
  focusRingEnhanced: false
};

export default function A11yHeader({ activeMode, setActiveMode }) {
  const [preferences, setPreferences] = useState(() => {
    try {
      const saved = localStorage.getItem('a11yarcade_preferences');
      if (saved) return { ...DEFAULT_PREFS, ...JSON.parse(saved) };
    } catch (e) {
      console.warn('Failed reading preferences', e);
    }
    // Check OS preferences
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return {
      ...DEFAULT_PREFS,
      reducedMotion: prefersReducedMotion
    };
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [rulerTop, setRulerTop] = useState(150);

  // Sync DOM classes whenever preferences change
  useEffect(() => {
    const body = document.body;

    // 0. Art Skin Style
    body.classList.remove('skin-arcade', 'skin-kawaii', 'skin-anime');
    body.classList.add(`skin-${preferences.skin || 'arcade'}`);

    // 1. Theme
    body.classList.remove('light-mode', 'high-contrast');
    if (preferences.theme === 'light') {
      body.classList.add('light-mode');
    } else if (preferences.theme === 'high-contrast') {
      body.classList.add('high-contrast');
    }

    // 2. Font Scale (applied on <html> so rem-based typography scales uniformly)
    const rootEl = document.documentElement;
    rootEl.classList.remove('font-scale-115', 'font-scale-130', 'font-scale-150');
    body.classList.remove('font-scale-115', 'font-scale-130', 'font-scale-150');
    if (preferences.fontScale > 100) {
      rootEl.classList.add(`font-scale-${preferences.fontScale}`);
    }

    // 3. Font Family
    body.classList.remove('font-atkinson', 'font-opendyslexic', 'font-mono', 'font-system');
    body.classList.add(`font-${preferences.fontFamily}`);

    // 4. Text Spacing
    if (preferences.textSpacing) {
      body.classList.add('text-spacing-enhanced');
    } else {
      body.classList.remove('text-spacing-enhanced');
    }

    // 5. Reduced Motion
    if (preferences.reducedMotion) {
      body.classList.add('reduced-motion');
    } else {
      body.classList.remove('reduced-motion');
    }

    // 6. Focus Ring
    if (preferences.focusRingEnhanced) {
      body.classList.add('focus-ring-enhanced');
    } else {
      body.classList.remove('focus-ring-enhanced');
    }

    // 7. Sound Manager
    soundManager.setMuted(preferences.soundMuted);
    soundManager.setVolume(preferences.soundVolume);
  }, [preferences]);

  // Pointer and keyboard focus tracking for reading ruler
  useEffect(() => {
    if (!preferences.readingRuler) return;

    const handlePointerMove = (e) => {
      setRulerTop(e.clientY - 22);
    };

    const handleFocusIn = (e) => {
      if (e.target && typeof e.target.getBoundingClientRect === 'function') {
        const rect = e.target.getBoundingClientRect();
        setRulerTop(rect.top + rect.height / 2 - 22);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('focusin', handleFocusIn);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('focusin', handleFocusIn);
    };
  }, [preferences.readingRuler]);

  // Global hotkeys (Alt+A for menu, M for sound, H for theme, R for motion)
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Don't trigger if user is typing in an input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

      // Alt+A: Open Accessibility Menu
      if (e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        soundManager.playClick();
        setIsModalOpen(prev => !prev);
        return;
      }

      // WCAG 2.1.4 Character Key Shortcuts:
      // Single-character shortcuts (M, H, S, R) require either Alt+<Key> globally
      // OR keyboard focus inside the header quick-settings toolbar (.controls-group),
      // and never fire when Ctrl/Meta modifiers are held (preserving Ctrl+R, Ctrl+S, etc.).
      if (!isModalOpen && !e.ctrlKey && !e.metaKey) {
        const isToolbarFocused = Boolean(e.target?.closest?.('.controls-group'));
        if (e.altKey || isToolbarFocused) {
          const persistPrefs = (updated, dispatchSkin = false) => {
            setPreferences(updated);
            try {
              localStorage.setItem('a11yarcade_preferences', JSON.stringify(updated));
              if (dispatchSkin) {
                window.dispatchEvent(new CustomEvent('a11y-skin-changed', { detail: { skin: updated.skin } }));
              }
            } catch (err) {
              console.warn('Could not save preferences', err);
            }
          };

          if (e.key === 'm' || e.key === 'M') {
            e.preventDefault();
            const next = !preferences.soundMuted;
            soundManager.setMuted(next);
            persistPrefs({ ...preferences, soundMuted: next });
            if (!next) soundManager.playClick();
          } else if (e.key === 'h' || e.key === 'H') {
            e.preventDefault();
            soundManager.playClick();
            const themes = ['dark', 'light', 'high-contrast'];
            const nextIdx = (themes.indexOf(preferences.theme) + 1) % themes.length;
            persistPrefs({ ...preferences, theme: themes[nextIdx] });
          } else if (e.key === 's' || e.key === 'S') {
            e.preventDefault();
            soundManager.playClick();
            const skins = ['arcade', 'kawaii', 'anime'];
            const nextIdx = (skins.indexOf(preferences.skin || 'arcade') + 1) % skins.length;
            persistPrefs({ ...preferences, skin: skins[nextIdx] }, true);
          } else if (e.key === 'r' || e.key === 'R') {
            e.preventDefault();
            soundManager.playClick();
            const next = !preferences.reducedMotion;
            persistPrefs({ ...preferences, reducedMotion: next });
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [preferences, isModalOpen]);

  const cycleTheme = () => {
    soundManager.playClick();
    const themes = ['dark', 'light', 'high-contrast'];
    const nextIdx = (themes.indexOf(preferences.theme) + 1) % themes.length;
    const updated = { ...preferences, theme: themes[nextIdx] };
    setPreferences(updated);
    try {
      localStorage.setItem('a11yarcade_preferences', JSON.stringify(updated));
    } catch (e) {
      console.warn('Could not save theme', e);
    }
  };

  const cycleSkin = () => {
    soundManager.playClick();
    const skins = ['arcade', 'kawaii', 'anime'];
    const nextIdx = (skins.indexOf(preferences.skin || 'arcade') + 1) % skins.length;
    const updated = { ...preferences, skin: skins[nextIdx] };
    setPreferences(updated);
    try {
      localStorage.setItem('a11yarcade_preferences', JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('a11y-skin-changed', { detail: { skin: updated.skin } }));
    } catch (e) {
      console.warn('Could not save skin', e);
    }
  };

  const toggleSound = () => {
    const next = !preferences.soundMuted;
    soundManager.setMuted(next);
    const updated = { ...preferences, soundMuted: next };
    setPreferences(updated);
    try {
      localStorage.setItem('a11yarcade_preferences', JSON.stringify(updated));
    } catch (e) {
      console.warn('Could not save sound pref', e);
    }
    if (!next) soundManager.playClick();
  };

  const toggleMotion = () => {
    soundManager.playClick();
    const next = !preferences.reducedMotion;
    const updated = { ...preferences, reducedMotion: next };
    setPreferences(updated);
    try {
      localStorage.setItem('a11yarcade_preferences', JSON.stringify(updated));
    } catch (e) {
      console.warn('Could not save motion pref', e);
    }
  };

  return (
    <>
      {/* Optional Visual Reading Focus Ruler */}
      {preferences.readingRuler && (
        <div
          className="reading-ruler-guide"
          style={{ top: `${rulerTop}px` }}
          aria-hidden="true"
        />
      )}

      <header className="header-nav" role="banner">
        <div className="brand-group">
          {(() => {
            const activeMascot = THEME_MASCOTS[preferences.skin] || THEME_MASCOTS.arcade;
            return (
              <div
                style={{
                  width: '80px',
                  height: '80px',
                  borderRadius: preferences.skin === 'kawaii' ? '20px' : preferences.skin === 'anime' ? '6px' : '12px',
                  border: `3px solid ${activeMascot.accent}`,
                  background: '#ffffff',
                  overflow: 'hidden',
                  flexShrink: 0,
                  boxShadow: `0 4px 14px ${activeMascot.accent}55`
                }}
              >
                <img
                  src={activeMascot.images.hero}
                  alt=""
                  aria-hidden="true"
                  width={80}
                  height={80}
                  fetchPriority="high"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
            );
          })()}
          <span
            style={{ fontSize: '1.75rem' }}
            aria-hidden="true"
          >
            {(THEME_ICONS[preferences.skin] || THEME_ICONS.arcade).hero}
          </span>
          <div>
            <div className="brand-title">A11y Arcade</div>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontFamily: "'Space Mono', monospace" }}>
              Digital Accessibility IAAP Certification Battle Engine (CPACC · WAS · ADS)
            </p>
          </div>
          <span className="brand-badge">WCAG 2.2 AA & 3.0 READY</span>
        </div>

        <div className="controls-group" role="region" aria-label="Accessibility quick settings">
          {/* Main A11y Controls Menu Trigger */}
          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              setIsModalOpen(true);
            }}
            className="a11y-pill-btn active a11y-menu-trigger-btn"
            aria-haspopup="dialog"
            aria-expanded={isModalOpen}
            aria-label="A11y Menu (Alt+A) - Open comprehensive accessibility & display controls"
            title="Open Accessibility Controls (Alt + A)"
            style={{
              background: '#facc15',
              borderColor: '#facc15',
              color: '#090d16',
              fontWeight: 900
            }}
          >
            <Sliders size={16} aria-hidden="true" />
            <span>♿ A11y Menu (Alt+A)</span>
          </button>

          {/* Theme Quick Switcher Pill */}
          {(() => {
            const themeLabel = preferences.theme === 'light' ? 'Light Mode' : preferences.theme === 'high-contrast' ? 'High Contrast' : 'Dark Mode';
            return (
              <button
                type="button"
                onClick={cycleTheme}
                className="a11y-pill-btn"
                aria-label={`${themeLabel} - Cycle color theme (Hotkey H)`}
                title="Cycle Theme (H)"
              >
                {preferences.theme === 'light' ? (
                  <Sun size={16} color="#0284c7" />
                ) : preferences.theme === 'high-contrast' ? (
                  <span style={{ fontSize: '1rem', color: '#facc15' }}>⚡</span>
                ) : (
                  <Moon size={16} color="#38bdf8" />
                )}
                <span>{themeLabel}</span>
              </button>
            );
          })()}

          {/* Skin Quick Switcher Pill */}
          {(() => {
            const skinLabel = preferences.skin === 'kawaii' ? 'Kawaii Pop' : preferences.skin === 'anime' ? 'Manga Action' : 'Neo-Arcade';
            return (
              <button
                type="button"
                onClick={cycleSkin}
                className="a11y-pill-btn"
                aria-label={`${skinLabel} - Cycle art style skin (Hotkey S)`}
                title="Cycle Visual Skin (S)"
              >
                <span style={{ fontSize: '1rem' }}>
                  {preferences.skin === 'kawaii' ? '🎀' : preferences.skin === 'anime' ? '💥' : '🕹️'}
                </span>
                <span>{skinLabel}</span>
              </button>
            );
          })()}

          {/* Sound Mute Quick Pill */}
          {(() => {
            const soundLabel = preferences.soundMuted ? 'Muted' : 'Sound On';
            return (
              <button
                type="button"
                onClick={toggleSound}
                className={`a11y-pill-btn ${preferences.soundMuted ? '' : 'active'}`}
                aria-pressed={!preferences.soundMuted}
                aria-label={`${soundLabel} - Toggle audio sound effects (Hotkey Alt+M)`}
                title="Toggle Sound Effects (Alt+M)"
              >
                {preferences.soundMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                <span>{soundLabel}</span>
              </button>
            );
          })()}

          {/* Motion Quick Pill */}
          {(() => {
            const motionLabel = preferences.reducedMotion ? 'Motion: Reduced' : 'Motion: Standard';
            return (
              <button
                type="button"
                onClick={toggleMotion}
                className={`a11y-pill-btn ${preferences.reducedMotion ? 'active' : ''}`}
                aria-pressed={preferences.reducedMotion}
                aria-label={`${motionLabel} - Toggle reduced motion animations (Hotkey R)`}
                title="Toggle Reduced Motion (R)"
              >
                <Zap size={16} />
                <span>{motionLabel}</span>
              </button>
            );
          })()}
        </div>

        {/* The Comprehensive A11y Features Modal */}
        <A11yFeaturesModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          preferences={preferences}
          setPreferences={setPreferences}
        />
      </header>
    </>
  );
}
