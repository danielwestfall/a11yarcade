import React, { useState, useEffect, useRef } from 'react';
import { Eye, EyeOff, Sparkles, Volume2 } from 'lucide-react';
import { getBossArtwork, getGameArtwork } from '../utils/gameArtwork';
import { soundManager } from '../utils/sound';

const PREF_MOTION_KEY = 'a11yarcade_mmo_stage_motion';
const PREF_SHOW_ART_KEY = 'a11yarcade_mmo_stage_art';

function readBoolPref(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    if (v === null) return fallback;
    return v === 'true';
  } catch {
    return fallback;
  }
}

function getSystemReducedMotion() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    document.body?.classList?.contains('reduced-motion') ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  );
}

export default function MmoBossStage({
  boss,
  bossHp,
  maxBossHp,
  teamHp,
  maxTeamHp = 250,
  overdriveActive = false,
  allShieldsBroken = false,
  feed = [],
  activeChaosEvent = null,
  backdropMode = 'RAID_RUSH'
}) {
  const [animationsOn, setAnimationsOn] = useState(() => !getSystemReducedMotion() && readBoolPref(PREF_MOTION_KEY, true));
  const [showArtwork, setShowArtwork] = useState(() => readBoolPref(PREF_SHOW_ART_KEY, true));
  const [bossAnimState, setBossAnimState] = useState('idle'); // 'idle' | 'hit' | 'heal'
  const [floatingNumbers, setFloatingNumbers] = useState([]);

  const prevBossHpRef = useRef(bossHp);
  const prevTeamHpRef = useRef(teamHp);
  const animTimeoutRef = useRef(null);

  const spawnFloat = (label, color, bg, xOffset = 0) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const leftPct = Math.max(18, Math.min(82, 50 + xOffset + (Math.random() * 26 - 13)));
    const topPct = Math.max(20, Math.min(58, 38 + (Math.random() * 16 - 8)));
    setFloatingNumbers((prev) => [...prev.slice(-7), { id, label, color, bg, leftPct, topPct }]);
    setTimeout(() => {
      setFloatingNumbers((prev) => prev.filter((item) => item.id !== id));
    }, 1400);
  };

  // React to Boss HP changes (damage vs self-heal)
  useEffect(() => {
    const prev = prevBossHpRef.current;
    prevBossHpRef.current = bossHp;
    if (prev === undefined || prev === null || bossHp === prev) return;

    const delta = bossHp - prev;
    if (delta < 0) {
      const dmg = Math.abs(delta);
      const isBig = dmg >= 75 || overdriveActive;
      spawnFloat(
        isBig ? `⚡ CRIT -${dmg}!` : `-${dmg} DMG`,
        isBig ? '#fef08a' : '#7dd3fc',
        'rgba(9, 13, 22, 0.92)',
        0
      );
      if (animationsOn) {
        setBossAnimState('hit');
        clearTimeout(animTimeoutRef.current);
        animTimeoutRef.current = setTimeout(() => setBossAnimState('idle'), 450);
      }
      try {
        if (isBig) soundManager.playDirectHit();
        else soundManager.playBossDamage();
      } catch {}
    } else if (delta > 0 && prev < maxBossHp) {
      spawnFloat(`🏢 +${delta} BOSS HP!`, '#ffffff', '#dc2626', 6);
      if (animationsOn) {
        setBossAnimState('heal');
        clearTimeout(animTimeoutRef.current);
        animTimeoutRef.current = setTimeout(() => setBossAnimState('idle'), 800);
      }
    }
  }, [bossHp, maxBossHp, overdriveActive, animationsOn]);

  // React to Squad HP changes (Medic heal vs Boss AoE hit)
  useEffect(() => {
    const prev = prevTeamHpRef.current;
    prevTeamHpRef.current = teamHp;
    if (prev === undefined || prev === null || teamHp === prev) return;

    const delta = teamHp - prev;
    if (delta > 0) {
      spawnFloat(`💚 +${delta} SQUAD HP`, '#6ee7b7', 'rgba(6, 78, 59, 0.92)', -24);
      try { soundManager.playPatchApplied(); } catch {}
    } else if (delta < 0) {
      spawnFloat(`💥 ${delta} SQUAD HP`, '#fecaca', 'rgba(127, 29, 29, 0.92)', 24);
    }
  }, [teamHp]);

  useEffect(() => () => clearTimeout(animTimeoutRef.current), []);

  const toggleAnimations = () => {
    setAnimationsOn((v) => {
      const next = !v;
      try { localStorage.setItem(PREF_MOTION_KEY, String(next)); } catch {}
      try { soundManager.playClick(); } catch {}
      return next;
    });
  };

  const toggleArtwork = () => {
    setShowArtwork((v) => {
      const next = !v;
      try { localStorage.setItem(PREF_SHOW_ART_KEY, String(next)); } catch {}
      try { soundManager.playClick(); } catch {}
      return next;
    });
  };

  const bossPct = maxBossHp > 0 ? Math.max(0, Math.round((bossHp / maxBossHp) * 100)) : 0;
  const isLowHp = bossPct <= 30 && bossHp > 0;
  const bossArt = getBossArtwork(boss?.id);
  const arenaArt = getGameArtwork(backdropMode);
  const recentFeed = (feed || []).slice(0, 3);

  const effectiveMotion = animationsOn && !getSystemReducedMotion();
  const bossClass = !effectiveMotion
    ? ''
    : bossAnimState === 'hit'
      ? 'mmo-boss-hit'
      : bossAnimState === 'heal'
        ? 'mmo-boss-heal'
        : 'mmo-boss-float';

  return (
    <section
      aria-label="MMO Boss Battle Arena"
      style={{
        position: 'relative',
        borderRadius: '14px',
        overflow: 'hidden',
        border: overdriveActive
          ? '3px solid var(--arcade-yellow, #facc15)'
          : isLowHp
            ? '3px solid #ef4444'
            : '2px solid var(--arcade-cyan, #38bdf8)',
        background: '#090d16',
        boxShadow: overdriveActive
          ? '0 0 28px rgba(250, 204, 21, 0.35)'
          : isLowHp
            ? '0 0 24px rgba(239, 68, 68, 0.35)'
            : '0 10px 28px rgba(0, 0, 0, 0.45)'
      }}
    >
      {/* Accessibility Controls Bar (Always Visible, High Contrast) */}
      <div
        style={{
          position: 'relative',
          zIndex: 15,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
          padding: '0.5rem 0.85rem',
          background: 'rgba(9, 13, 22, 0.92)',
          borderBottom: '1px solid rgba(148, 163, 184, 0.28)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.74rem', fontFamily: "'Space Mono', monospace", fontWeight: 900, color: '#38bdf8', letterSpacing: '0.04em' }}>
            ⚔️ LIVE BOSS ARENA
          </span>
          {allShieldsBroken && (
            <span style={{ fontSize: '0.68rem', fontFamily: "'Space Mono', monospace", fontWeight: 900, padding: '0.14rem 0.45rem', borderRadius: '999px', background: '#ef4444', color: '#ffffff' }}>
              💥 EXPOSED 1.5× DMG
            </span>
          )}
          {overdriveActive && (
            <span style={{ fontSize: '0.68rem', fontFamily: "'Space Mono', monospace", fontWeight: 900, padding: '0.14rem 0.45rem', borderRadius: '999px', background: '#facc15', color: '#090d16' }}>
              🔥 2× OVERDRIVE
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            aria-pressed={animationsOn}
            onClick={toggleAnimations}
            style={{
              minHeight: '34px',
              padding: '0.25rem 0.6rem',
              borderRadius: '6px',
              background: animationsOn ? 'rgba(56, 189, 248, 0.2)' : 'rgba(30, 41, 59, 0.9)',
              border: `1px solid ${animationsOn ? '#38bdf8' : '#64748b'}`,
              color: '#f8fafc',
              fontSize: '0.74rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem'
            }}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>Animations: {animationsOn ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            aria-pressed={!showArtwork}
            onClick={toggleArtwork}
            style={{
              minHeight: '34px',
              padding: '0.25rem 0.6rem',
              borderRadius: '6px',
              background: !showArtwork ? 'rgba(250, 204, 21, 0.2)' : 'rgba(30, 41, 59, 0.9)',
              border: `1px solid ${!showArtwork ? '#facc15' : '#64748b'}`,
              color: '#f8fafc',
              fontSize: '0.74rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem'
            }}
          >
            {showArtwork ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
            <span>{showArtwork ? 'Hide Boss Art' : 'Show Boss Art'}</span>
          </button>
        </div>
      </div>

      {/* Visual Boss Arena Stage (Hidden cleanly when user toggles Text-Only Mode) */}
      {showArtwork ? (
        <div
          style={{
            position: 'relative',
            minHeight: '250px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem 1rem 4.75rem 1rem',
            overflow: 'hidden'
          }}
        >
          {/* Arena Backdrop */}
          <img
            src={arenaArt.src}
            alt=""
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: 0.28,
              filter: isLowHp ? 'hue-rotate(-25deg) saturate(1.3)' : 'none',
              pointerEvents: 'none'
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background: 'radial-gradient(circle at 50% 42%, rgba(56, 189, 248, 0.14) 0%, rgba(9, 13, 22, 0.88) 78%)',
              pointerEvents: 'none'
            }}
          />

          {/* Large Centered Animated Boss Portrait */}
          <div style={{ position: 'relative', zIndex: 4, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.55rem' }}>
            <div
              className={bossClass}
              style={{
                width: '164px',
                height: '164px',
                borderRadius: '18px',
                overflow: 'hidden',
                border: `3.5px solid ${
                  bossAnimState === 'heal'
                    ? '#facc15'
                    : isLowHp
                      ? '#ef4444'
                      : overdriveActive
                        ? '#facc15'
                        : '#38bdf8'
                }`,
                boxShadow: bossAnimState === 'heal'
                  ? '0 0 32px rgba(250, 204, 21, 0.75)'
                  : isLowHp
                    ? '0 0 30px rgba(239, 68, 68, 0.65)'
                    : '0 14px 34px rgba(0, 0, 0, 0.65)',
                background: '#0b1326'
              }}
            >
              <img
                src={bossArt.src}
                alt={bossArt.alt}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>

            <div
              style={{
                padding: '0.25rem 0.8rem',
                borderRadius: '999px',
                background: 'rgba(9, 13, 22, 0.9)',
                border: '1px solid rgba(148, 163, 184, 0.45)',
                color: '#ffffff',
                fontWeight: 900,
                fontSize: '0.88rem',
                textAlign: 'center'
              }}
            >
              {boss?.name || 'Accessibility Boss'} • {bossHp} / {maxBossHp} HP ({bossPct}%)
            </div>
          </div>

          {/* Floating MMO Damage & Healing Numbers Overlay */}
          {effectiveMotion && floatingNumbers.length > 0 && (
            <div aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 10, pointerEvents: 'none', overflow: 'hidden' }}>
              {floatingNumbers.map((item) => (
                <span
                  key={item.id}
                  className="mmo-float-number"
                  style={{
                    position: 'absolute',
                    left: `${item.leftPct}%`,
                    top: `${item.topPct}%`,
                    padding: '0.25rem 0.65rem',
                    borderRadius: '999px',
                    background: item.bg,
                    color: item.color,
                    border: `2px solid ${item.color}`,
                    fontFamily: "'Space Mono', monospace",
                    fontWeight: 900,
                    fontSize: '1.05rem',
                    whiteSpace: 'nowrap',
                    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.65)'
                  }}
                >
                  {item.label}
                </span>
              ))}
            </div>
          )}

          {/* Overlaid Live Combat Ticker Strip */}
          <div
            role="log"
            aria-live="polite"
            aria-label="Live Boss Combat Events"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 8,
              padding: '0.55rem 0.9rem',
              background: 'linear-gradient(180deg, rgba(9, 13, 22, 0.72) 0%, rgba(9, 13, 22, 0.96) 100%)',
              borderTop: '1px solid rgba(148, 163, 184, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.25rem'
            }}
          >
            {recentFeed.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: '#cbd5e1', fontFamily: "'Space Mono', monospace" }}>
                ⚔️ Answer questions below to strike shields and deal damage to {boss?.name || 'the Boss'}!
              </div>
            ) : (
              recentFeed.map((entry, idx) => (
                <div
                  key={entry.id || idx}
                  style={{
                    fontSize: idx === 0 ? '0.84rem' : '0.75rem',
                    fontWeight: idx === 0 ? 800 : 600,
                    color: entry.type === 'chaos'
                      ? '#fde047'
                      : entry.type === 'heal'
                        ? '#6ee7b7'
                        : entry.type === 'boss'
                          ? '#fca5a5'
                          : idx === 0
                            ? '#ffffff'
                            : '#cbd5e1',
                    opacity: idx === 0 ? 1 : idx === 1 ? 0.85 : 0.68,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {entry.text}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        /* Accessible Text-Only Combat Ticker Mode */
        <div
          role="log"
          aria-live="polite"
          aria-label="Text-Only Boss Combat Feed"
          style={{
            padding: '0.85rem 1rem',
            background: 'var(--bg-surface-elevated)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem'
          }}
        >
          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            {boss?.name} — {bossHp} / {maxBossHp} HP ({bossPct}%) • Squad: {teamHp} / {maxTeamHp} HP
          </div>
          {recentFeed.map((entry, idx) => (
            <div key={entry.id || idx} style={{ fontSize: '0.8rem', color: idx === 0 ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: idx === 0 ? 700 : 500 }}>
              {entry.text}
            </div>
          ))}
        </div>
      )}

      {/* Active Corporate Chaos Overlay Strip (if triggered) */}
      {activeChaosEvent && (
        <div
          role="alert"
          style={{
            padding: '0.65rem 1rem',
            background: 'rgba(153, 27, 27, 0.96)',
            borderTop: '2px solid #facc15',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem'
          }}
        >
          <span style={{ fontSize: '0.84rem', fontWeight: 800 }}>
            {activeChaosEvent.icon} <strong>{activeChaosEvent.title}:</strong> {activeChaosEvent.text}
          </span>
          <span style={{ padding: '0.2rem 0.55rem', borderRadius: '999px', background: '#facc15', color: '#090d16', fontFamily: "'Space Mono', monospace", fontWeight: 900, fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
            +{activeChaosEvent.healAmt} BOSS HP
          </span>
        </div>
      )}
    </section>
  );
}
