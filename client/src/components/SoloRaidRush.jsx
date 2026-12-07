import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ArrowLeft, Clock, Flame, HelpCircle, Play, Shield, Trophy, Zap } from 'lucide-react';
import bossRaidsData from '../data/boss_raids.json';
import bossHealEvents from '../data/boss_heal_events.json';
import { getBossArtwork, getGameArtwork } from '../utils/gameArtwork';
import { getFilteredQuestions } from '../utils/questionBanks';
import { soundManager } from '../utils/sound';
import { fireConfetti } from '../utils/confetti';
import { recordAchievement, recordQuestionAttempt } from '../utils/learnerProfile';
import HowToPlayModal from './HowToPlayModal';
import MmoBossStage from './MmoBossStage';

const RAID_CLASSES = [
  { id: 'BREAKER', name: 'Shield Breaker', icon: '🛡️', badge: '2× Shield DMG', accent: 'var(--arcade-cyan, #38bdf8)', onAccent: 'var(--on-arcade-cyan, #090d16)' },
  { id: 'MEDIC', name: 'A11y Medic', icon: '💚', badge: '+25 Squad HP', accent: 'var(--arcade-green, #10b981)', onAccent: 'var(--on-arcade-green, #090d16)' },
  { id: 'STRIKER', name: 'Combo Striker', icon: '⚡', badge: '2× Overdrive', accent: 'var(--arcade-yellow, #facc15)', onAccent: 'var(--on-arcade-yellow, #090d16)' }
];

const AI_SQUAD_TEMPLATE = [
  { id: 'ai-ada', nickname: 'Ada Lovelace', avatar: '🤖', raidClass: 'BREAKER', accuracy: 0.82 },
  { id: 'ai-sal', nickname: 'Safe Sal', avatar: '🛡️', raidClass: 'MEDIC', accuracy: 0.78 },
  { id: 'ai-tina', nickname: 'Turbo Tina', avatar: '🏎️', raidClass: 'STRIKER', accuracy: 0.74 }
];

function buildInitialShields(boss) {
  const src = boss?.shields || {
    dom1: { name: 'Foundation Shield', maxHp: 180 },
    dom2: { name: 'WCAG Technical Shield', maxHp: 180 },
    dom3: { name: 'Governance Shield', maxHp: 180 }
  };
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    const hp = Math.max(120, Math.round((v.maxHp || 180) * 1.1));
    out[k] = { name: v.name || k, maxHp: hp, hp };
  }
  return out;
}

function createInitialCombat(boss) {
  return {
    phase: 'SETUP',
    bossHp: 1100,
    maxBossHp: 1100,
    teamHp: 250,
    shields: buildInitialShields(boss),
    overdrive: 0,
    overdriveLeft: 0,
    timeLeft: 180,
    streak: 0,
    playerStats: { damage: 0, healing: 0, correct: 0, total: 0 },
    aiSquad: AI_SQUAD_TEMPLATE.map((b) => ({ ...b, damage: 0, healing: 0 })),
    feed: [],
    activeChaosEvent: null
  };
}

function pickChaosEvent(cert, usedIds) {
  const targetCert = String(cert || 'CPACC').toUpperCase();
  const eligible = bossHealEvents.filter((ev) => ev.cert === 'ALL' || ev.cert === targetCert);
  const pool = eligible.length > 0 ? eligible : bossHealEvents;
  let fresh = pool.filter((ev) => !usedIds.has(ev.id));
  if (fresh.length === 0) {
    usedIds.clear();
    fresh = pool;
  }
  const chosen = fresh[Math.floor(Math.random() * fresh.length)];
  usedIds.add(chosen.id);
  return chosen;
}

export default function SoloRaidRush({ onBack }) {
  const [selectedBossId, setSelectedBossId] = useState(bossRaidsData[0]?.id || 'boss-monolith-01');
  const [raidClass, setRaidClass] = useState('STRIKER');
  const [allowBossHeal, setAllowBossHeal] = useState(false);
  const [questionPool, setQuestionPool] = useState([]);
  const [currentQ, setCurrentQ] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [showGuide, setShowGuide] = useState(false);

  const activeBoss = bossRaidsData.find((b) => b.id === selectedBossId) || bossRaidsData[0];
  const [combat, setCombat] = useState(() => createInitialCombat(activeBoss));
  const combatRef = useRef(combat);
  const pulseRef = useRef(0);
  const nextChaosPulseRef = useRef(24);
  const usedChaosIdsRef = useRef(new Set());
  const allowBossHealRef = useRef(allowBossHeal);
  const activeBossRef = useRef(activeBoss);
  useEffect(() => {
    activeBossRef.current = activeBoss;
  }, [activeBoss]);
  useEffect(() => {
    allowBossHealRef.current = allowBossHeal;
  }, [allowBossHeal]);

  const commitCombat = useCallback((next) => {
    combatRef.current = next;
    setCombat(next);
  }, []);

  const pickNextQuestion = useCallback((pool, excludeId = null) => {
    if (!pool || pool.length === 0) return null;
    const candidates = pool.length > 1 ? pool.filter((q) => q.id !== excludeId) : pool;
    return candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
  }, []);

  // Pure helper: applies strike to shields & boss HP once (zero side effects, no overflow double-counting)
  const applyStrikePure = (state, baseShieldDmg, baseBossDmg, isOverdrive) => {
    const mult = isOverdrive ? 2 : 1;
    const nextShields = {};
    for (const [k, v] of Object.entries(state.shields)) nextShields[k] = { ...v };
    const activeKeys = Object.keys(nextShields).filter((k) => nextShields[k].hp > 0);

    let bossHit = 0;
    let actualShieldHit = 0;
    let shatteredName = null;

    if (activeKeys.length > 0) {
      const targetKey = activeKeys.sort((a, b) => nextShields[a].hp - nextShields[b].hp)[0];
      const shield = nextShields[targetKey];
      const hitShield = Math.round(baseShieldDmg * mult);
      actualShieldHit = Math.min(shield.hp, hitShield);
      const overflow = Math.max(0, hitShield - shield.hp);
      shield.hp = Math.max(0, shield.hp - actualShieldHit);
      if (shield.hp === 0) shatteredName = shield.name;
      bossHit = Math.round(baseBossDmg * mult) + overflow;
    } else {
      bossHit = Math.round((baseShieldDmg + baseBossDmg) * 1.5 * mult);
    }

    const nextBossHp = Math.max(0, state.bossHp - bossHit);
    return {
      shields: nextShields,
      bossHp: nextBossHp,
      dealtTotal: actualShieldHit + bossHit,
      shatteredName
    };
  };

  const triggerEndState = useCallback((nextState) => {
    if (nextState.phase !== 'ACTIVE') return nextState;
    if (nextState.bossHp <= 0) {
      soundManager.playFanfare();
      fireConfetti({ particleCount: 140, spread: 90, origin: { y: 0.6 } });
      recordAchievement('RAID_RUSH_HERO');
      const cert = String(activeBossRef.current?.certification || 'CPACC').toUpperCase();
      if (cert === 'CPACC') recordAchievement('BOSS_SLAYER_CPACC');
      else if (cert === 'WAS') recordAchievement('BOSS_SLAYER_WAS');
      else if (cert === 'ADS') recordAchievement('BOSS_SLAYER_ADS');
      return { ...nextState, phase: 'VICTORY' };
    }
    if (nextState.teamHp <= 0 || nextState.timeLeft <= 0) {
      soundManager.playIncorrect();
      return { ...nextState, phase: 'DEFEAT' };
    }
    return nextState;
  }, []);

  const startRaid = () => {
    soundManager.playFanfare();
    const cert = String(activeBoss?.certification || 'all').toLowerCase();
    let pool = getFilteredQuestions({ certTrack: cert });
    if (pool.length < 10) pool = getFilteredQuestions({ certTrack: 'all' });
    setQuestionPool(pool);
    setCurrentQ(pickNextQuestion(pool));
    setFeedback(null);
    pulseRef.current = 0;
    usedChaosIdsRef.current = new Set();
    nextChaosPulseRef.current = 20 + Math.floor(Math.random() * 10);

    const fresh = {
      ...createInitialCombat(activeBoss),
      phase: 'ACTIVE',
      feed: [{
        id: `start-${Date.now()}`,
        type: 'system',
        text: `⚔️ Solo MMO Raid Rush started against ${activeBoss?.name}!${allowBossHeal ? ' (🏢 Corporate Chaos ON — Boss can self-heal!)' : ''}`
      }]
    };
    commitCombat(fresh);
  };

  // 1-second MMO Heartbeat (pure transition via combatRef — StrictMode-safe, zero duplicate logs/damage!)
  useEffect(() => {
    if (combat.phase !== 'ACTIVE') return undefined;
    const interval = setInterval(() => {
      const prev = combatRef.current;
      if (prev.phase !== 'ACTIVE') return;

      pulseRef.current += 1;
      let next = {
        ...prev,
        timeLeft: Math.max(0, prev.timeLeft - 1),
        overdriveLeft: Math.max(0, prev.overdriveLeft - 1),
        feed: [...prev.feed],
        activeChaosEvent: prev.activeChaosEvent && prev.activeChaosEvent.expiresAt > Date.now()
          ? prev.activeChaosEvent
          : null
      };

      const addLog = (type, text) => {
        next.feed.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type, text });
        if (next.feed.length > 14) next.feed.length = 14;
      };

      if (
        allowBossHealRef.current &&
        next.bossHp > 0 &&
        next.bossHp < next.maxBossHp &&
        pulseRef.current >= nextChaosPulseRef.current
      ) {
        const ev = pickChaosEvent(activeBossRef.current?.certification, usedChaosIdsRef.current);
        const healAmt = Math.min(next.maxBossHp - next.bossHp, Math.max(45, Math.round(next.maxBossHp * (ev.healPct || 0.09))));
        if (healAmt > 0) {
          next.bossHp = Math.min(next.maxBossHp, next.bossHp + healAmt);
          next.activeChaosEvent = { ...ev, healAmt, expiresAt: Date.now() + 8000 };
          addLog('chaos', `${ev.icon} CORPORATE CHAOS: ${ev.title} ${ev.text} (+${healAmt} Boss HP!)`);
          try { soundManager.playEmergencyAlarm(); } catch {}
        }
        nextChaosPulseRef.current = pulseRef.current + 24 + Math.floor(Math.random() * 11);
      }

      if (pulseRef.current % 20 === 0 && next.timeLeft > 0) {
        next.teamHp = Math.max(0, next.teamHp - 10);
        addLog('boss', `💥 ${activeBossRef.current?.name || 'Boss'} fired a Compliance AoE Pulse (-10 Squad HP)`);
      }

      if (pulseRef.current % 5 === 0 && next.bossHp > 0) {
        const updatedBots = [];
        for (const bot of next.aiSquad) {
          if (next.bossHp <= 0 || Math.random() > bot.accuracy) {
            updatedBots.push(bot);
            continue;
          }
          if (bot.raidClass === 'MEDIC') {
            const actualHeal = Math.min(15, 250 - next.teamHp);
            next.teamHp = Math.min(250, next.teamHp + actualHeal);
            const hit = applyStrikePure(next, 15, 10, false);
            next.shields = hit.shields;
            next.bossHp = hit.bossHp;
            addLog('heal', `💚 ${bot.nickname} (AI Medic) patched Squad +${actualHeal} HP & dealt ${hit.dealtTotal} DMG!`);
            updatedBots.push({ ...bot, healing: bot.healing + actualHeal, damage: bot.damage + hit.dealtTotal });
          } else {
            const hit = applyStrikePure(next, bot.raidClass === 'BREAKER' ? 35 : 20, 15, false);
            next.shields = hit.shields;
            next.bossHp = hit.bossHp;
            addLog('strike', `🤖 ${bot.nickname} (${bot.raidClass}) hit for ${hit.dealtTotal} DMG!`);
            updatedBots.push({ ...bot, damage: bot.damage + hit.dealtTotal });
          }
        }
        next.aiSquad = updatedBots;
      }

      next = triggerEndState(next);
      commitCombat(next);
    }, 1000);
    return () => clearInterval(interval);
  }, [combat.phase, commitCombat, triggerEndState]);

  const handleAnswer = useCallback((choice) => {
    const prev = combatRef.current;
    if (prev.phase !== 'ACTIVE' || !currentQ) return;
    const isCorrect = Boolean(choice.isCorrect);
    const correctChoice = currentQ.choices.find((c) => c.isCorrect);

    recordQuestionAttempt({
      sourceMode: 'SOLO_RAID_RUSH',
      question: currentQ,
      chosenId: choice.id,
      isCorrect
    });

    let next = {
      ...prev,
      playerStats: { ...prev.playerStats },
      feed: [...prev.feed]
    };

    const addLog = (type, text) => {
      next.feed.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type, text });
      if (next.feed.length > 14) next.feed.length = 14;
    };

    if (isCorrect) {
      soundManager.playCorrect();
      next.streak = prev.streak + 1;
      const streakBonus = Math.min(next.streak * 5, 25);
      const isOd = prev.overdriveLeft > 0;

      let shieldDmg = 35;
      let bossDmg = 35 + streakBonus;
      let healAmt = 0;
      let odGain = 25;

      if (raidClass === 'BREAKER') {
        shieldDmg = 60 + streakBonus;
        bossDmg = 25;
        odGain = 12;
      } else if (raidClass === 'MEDIC') {
        shieldDmg = 25;
        bossDmg = 15;
        healAmt = Math.min(25, 250 - next.teamHp);
        odGain = 14;
        next.teamHp = Math.min(250, next.teamHp + healAmt);
      }

      const hit = applyStrikePure(next, shieldDmg, bossDmg, isOd);
      next.shields = hit.shields;
      next.bossHp = hit.bossHp;
      next.playerStats.damage += hit.dealtTotal;
      next.playerStats.healing += healAmt;
      next.playerStats.correct += 1;
      next.playerStats.total += 1;

      if (!isOd) {
        const nextOd = prev.overdrive + odGain;
        if (nextOd >= 100) {
          next.overdrive = 0;
          next.overdriveLeft = 15;
          addLog('overdrive', '🔥 SQUAD OVERDRIVE! 2× DAMAGE FOR 15 SECONDS!');
        } else {
          next.overdrive = nextOd;
        }
      }

      addLog(
        healAmt > 0 ? 'heal' : 'strike',
        healAmt > 0
          ? `💚 You (Medic) healed +${healAmt} HP & dealt ${hit.dealtTotal} DMG!`
          : `⚔️ You (${raidClass}) struck for ${hit.dealtTotal} DMG! (Streak ×${next.streak})${hit.shatteredName ? ` 💥 ${hit.shatteredName} SHATTERED!` : ''}`
      );
      setFeedback({
        isCorrect: true,
        text: `Hit! ${hit.dealtTotal} DMG${healAmt ? ` & +${healAmt} Squad HP` : ''}`,
        explanation: currentQ.explanation
      });
    } else {
      soundManager.playIncorrect();
      next.streak = 0;
      next.teamHp = Math.max(0, next.teamHp - 15);
      next.playerStats.total += 1;
      addLog('boss', '⚠️ Boss countered your missed strike (-15 Squad HP)');
      setFeedback({
        isCorrect: false,
        text: `Missed! Correct: ${correctChoice?.id}`,
        explanation: currentQ.explanation
      });
    }

    next = triggerEndState(next);
    commitCombat(next);
    setCurrentQ(pickNextQuestion(questionPool, currentQ.id));
  }, [currentQ, raidClass, commitCombat, triggerEndState, pickNextQuestion, questionPool]);

  // Keyboard shortcuts 1-4 / A-D
  useEffect(() => {
    if (combat.phase !== 'ACTIVE' || !currentQ) return undefined;
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const k = e.key.toUpperCase();
      const map = { '1': 'A', A: 'A', '2': 'B', B: 'B', '3': 'C', C: 'C', '4': 'D', D: 'D' };
      const cid = map[k];
      if (!cid) return;
      const found = currentQ.choices?.find((c) => c.id === cid);
      if (found) {
        e.preventDefault();
        handleAnswer(found);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [combat.phase, currentQ, handleAnswer]);

  if (combat.phase === 'SETUP') {
    return (
      <div className="card" style={{ maxWidth: '820px', margin: '0 auto', padding: '2rem 1.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button type="button" className="btn-secondary" onClick={onBack} style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <ArrowLeft size={17} aria-hidden="true" /> Back to Solo Hub
          </button>
          <button type="button" className="btn-secondary" onClick={() => setShowGuide(true)} style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <HelpCircle size={17} aria-hidden="true" /> How to Play
          </button>
        </div>

        <div style={{ position: 'relative', borderRadius: '12px', overflow: 'hidden', marginBottom: '1.25rem', border: '2px solid var(--arcade-cyan)', aspectRatio: '21 / 9', maxHeight: '220px', width: '100%' }}>
          <img
            src={getGameArtwork('RAID_RUSH').src}
            alt={getGameArtwork('RAID_RUSH').alt}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(9,13,22,0.12) 0%, rgba(9,13,22,0.82) 100%)' }} />
          <div className="art-banner-overlay-text" style={{ position: 'absolute', bottom: '0.85rem', left: '1rem', right: '1rem' }}>
            <h1 className="art-banner-overlay-title" style={{ margin: 0, fontSize: '1.75rem', fontWeight: 900, textShadow: '0 2px 10px rgba(0,0,0,0.75)' }}>
              ⚔️ Solo MMO Raid Rush
            </h1>
          </div>
        </div>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', lineHeight: 1.55 }}>
          Team up with 3 AI Raid Class squadmates (Breaker Ada, Medic Sal, Striker Tina) in a fast-paced 3-minute real-time co-op boss battle! Switch classes anytime to break shields, heal the squad, and unleash 2× Overdrive Bursts.
        </p>

        <h2 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: '0.6rem' }}>1. Choose Your Accessibility Boss</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem', marginBottom: '1.35rem' }}>
          {bossRaidsData.map((b) => {
            const active = b.id === selectedBossId;
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelectedBossId(b.id);
                  try { soundManager.playClick(); } catch {}
                }}
                style={{
                  position: 'relative',
                  minHeight: '44px',
                  textAlign: 'left',
                  padding: '0.9rem',
                  borderRadius: '10px',
                  background: active
                    ? 'color-mix(in srgb, var(--arcade-cyan) 16%, var(--bg-surface-elevated))'
                    : 'var(--bg-surface-elevated)',
                  border: `${active ? '3px' : '2px'} solid ${active ? 'var(--arcade-cyan)' : 'var(--border-color)'}`,
                  boxShadow: active ? '0 0 0 2px var(--arcade-cyan), 0 8px 20px rgba(0, 0, 0, 0.22)' : 'none',
                  transform: active ? 'translateY(-2px)' : 'none',
                  transition: 'transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease',
                  color: 'var(--text-primary)',
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <img
                    src={getBossArtwork(b.id).src}
                    alt={getBossArtwork(b.id).alt}
                    loading="lazy"
                    style={{ width: '64px', height: '64px', borderRadius: '10px', objectFit: 'cover', border: `2px solid ${active ? 'var(--arcade-cyan)' : 'var(--border-color)'}`, flexShrink: 0 }}
                  />
                  {active && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        padding: '0.16rem 0.5rem',
                        borderRadius: '999px',
                        background: 'var(--arcade-cyan)',
                        color: 'var(--on-arcade-cyan, #090d16)',
                        fontFamily: "'Space Mono', monospace",
                        fontSize: '0.68rem',
                        fontWeight: 900,
                        letterSpacing: '0.03em'
                      }}
                    >
                      ✓ SELECTED
                    </span>
                  )}
                </div>
                <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>{b.name}</div>
                <div style={{ fontSize: '0.74rem', fontFamily: "'Space Mono', monospace", color: 'var(--arcade-cyan)', marginTop: '0.15rem' }}>
                  [{b.certification || 'CPACC'}]
                </div>
              </button>
            );
          })}
        </div>

        <h2 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: '0.6rem' }}>2. Pick Starting Raid Class (Switchable Mid-Fight)</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.75rem', marginBottom: '1.35rem' }}>
          {RAID_CLASSES.map((cls) => {
            const active = raidClass === cls.id;
            return (
              <button
                key={cls.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setRaidClass(cls.id);
                  try { soundManager.playClick(); } catch {}
                }}
                style={{
                  position: 'relative',
                  minHeight: '44px',
                  padding: '0.85rem',
                  borderRadius: '10px',
                  background: active
                    ? `color-mix(in srgb, ${cls.accent} 18%, var(--bg-surface-elevated))`
                    : 'var(--bg-surface-elevated)',
                  border: `${active ? '3px' : '2px'} solid ${active ? cls.accent : 'var(--border-color)'}`,
                  boxShadow: active ? `0 0 0 2px ${cls.accent}, 0 8px 20px rgba(0, 0, 0, 0.22)` : 'none',
                  transform: active ? 'translateY(-2px)' : 'none',
                  transition: 'transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  textAlign: 'center'
                }}
              >
                <div style={{ fontSize: '1.45rem' }} aria-hidden="true">{cls.icon}</div>
                <div style={{ fontWeight: 800 }}>{cls.name}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{cls.badge}</div>
                {active && (
                  <div
                    style={{
                      display: 'inline-block',
                      marginTop: '0.45rem',
                      padding: '0.16rem 0.55rem',
                      borderRadius: '999px',
                      background: cls.accent,
                      color: cls.onAccent,
                      fontFamily: "'Space Mono', monospace",
                      fontSize: '0.68rem',
                      fontWeight: 900,
                      letterSpacing: '0.03em'
                    }}
                  >
                    ✓ SELECTED
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <h2 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: '0.6rem' }}>3. Optional Modifier: Corporate Chaos (Boss Healing Events)</h2>
        <button
          type="button"
          aria-pressed={allowBossHeal}
          onClick={() => {
            setAllowBossHeal((v) => !v);
            try { soundManager.playClick(); } catch {}
          }}
          style={{
            width: '100%',
            minHeight: '52px',
            marginBottom: '1.25rem',
            padding: '0.85rem 1rem',
            borderRadius: '10px',
            textAlign: 'left',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            background: allowBossHeal
              ? 'color-mix(in srgb, var(--arcade-yellow, #facc15) 16%, var(--bg-surface-elevated))'
              : 'var(--bg-surface-elevated)',
            border: `${allowBossHeal ? '3px' : '2px'} solid ${allowBossHeal ? 'var(--arcade-yellow, #facc15)' : 'var(--border-color)'}`,
            boxShadow: allowBossHeal ? '0 0 0 2px var(--arcade-yellow, #facc15)' : 'none',
            color: 'var(--text-primary)',
            cursor: 'pointer'
          }}
        >
          <div style={{ flex: '1 1 260px' }}>
            <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>
              🏢 Enable Random Boss Self-Heal Events
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.4 }}>
              Mid-fight organizational setbacks (e.g., a new CTO who doesn't know WCAG, a rogue <code>outline: none</code> hotfix, or an untagged PDF dump) randomly restore Boss HP!
            </div>
          </div>
          <span
            style={{
              padding: '0.25rem 0.65rem',
              borderRadius: '999px',
              background: allowBossHeal ? 'var(--arcade-yellow, #facc15)' : 'var(--bg-surface)',
              color: allowBossHeal ? 'var(--on-arcade-yellow, #090d16)' : 'var(--text-secondary)',
              border: allowBossHeal ? 'none' : '1px solid var(--border-color)',
              fontFamily: "'Space Mono', monospace",
              fontSize: '0.74rem',
              fontWeight: 900,
              whiteSpace: 'nowrap'
            }}
          >
            {allowBossHeal ? '✓ ENABLED' : 'OFF'}
          </span>
        </button>

        <div
          role="status"
          aria-live="polite"
          style={{
            marginBottom: '0.85rem',
            padding: '0.55rem 0.85rem',
            borderRadius: '8px',
            background: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-color)',
            fontSize: '0.82rem',
            color: 'var(--text-secondary)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '0.5rem'
          }}
        >
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>Target Boss:</strong> {activeBoss?.avatar} {activeBoss?.name} [{activeBoss?.certification || 'CPACC'}]
          </span>
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>Class:</strong>{' '}
            {RAID_CLASSES.find((c) => c.id === raidClass)?.icon} {RAID_CLASSES.find((c) => c.id === raidClass)?.name}
            {allowBossHeal ? ' • 🏢 Chaos ON' : ''}
          </span>
        </div>

        <button type="button" className="btn-primary" onClick={startRaid} style={{ width: '100%', minHeight: '50px', fontSize: '1.05rem', fontWeight: 900, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
          <Play size={20} aria-hidden="true" /> Launch MMO Raid Rush
        </button>

        <HowToPlayModal modeKey={showGuide ? 'RAID_RUSH' : null} onClose={() => setShowGuide(false)} />
      </div>
    );
  }

  if (combat.phase === 'VICTORY' || combat.phase === 'DEFEAT') {
    const won = combat.phase === 'VICTORY';
    const accuracy = combat.playerStats.total > 0 ? Math.round((combat.playerStats.correct / combat.playerStats.total) * 100) : 0;
    return (
      <div className="card" style={{ maxWidth: '720px', margin: '0 auto', padding: '2rem 1.5rem', textAlign: 'center' }}>
        <div style={{ fontSize: '3.5rem', marginBottom: '0.4rem' }} aria-hidden="true">{won ? '🏆' : '💥'}</div>
        <h2 style={{ margin: '0 0 0.45rem 0', fontSize: '1.9rem', fontWeight: 900 }}>
          {won ? 'MMO RAID VICTORY!' : 'BOSS SURVIVED!'}
        </h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
          {won
            ? `You and your AI Raid Squad defeated ${activeBoss?.name} with ${combat.timeLeft}s to spare! Unlocked: ⚔️ Raid Vanguard.`
            : `${activeBoss?.name} had ${combat.bossHp} HP left. Try switching to Breaker early and Medic during AoE pulses!`}
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem', marginBottom: '1.5rem' }}>
          <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'var(--bg-surface-elevated)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>YOUR DAMAGE</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--arcade-cyan)' }}>{combat.playerStats.damage}</div>
          </div>
          <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'var(--bg-surface-elevated)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>YOUR HEALING</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--arcade-green)' }}>{combat.playerStats.healing}</div>
          </div>
          <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'var(--bg-surface-elevated)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>ACCURACY</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--arcade-yellow)' }}>{accuracy}%</div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn-primary" onClick={startRaid} style={{ minHeight: '44px' }}>
            <Trophy size={17} aria-hidden="true" /> Raid Again
          </button>
          <button type="button" className="btn-secondary" onClick={onBack} style={{ minHeight: '44px' }}>
            <ArrowLeft size={17} aria-hidden="true" /> Back to Solo Hub
          </button>
        </div>
      </div>
    );
  }

  const bossPct = Math.max(0, Math.round((combat.bossHp / combat.maxBossHp) * 100));
  const teamPct = Math.max(0, Math.round((combat.teamHp / 250) * 100));
  const shieldEntries = Object.entries(combat.shields);
  const allBroken = shieldEntries.every(([, s]) => s.hp <= 0);

  return (
    <div style={{ maxWidth: '1160px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      <MmoBossStage
        boss={activeBoss}
        bossHp={combat.bossHp}
        maxBossHp={combat.maxBossHp}
        teamHp={combat.teamHp}
        maxTeamHp={250}
        overdriveActive={combat.overdriveLeft > 0}
        allShieldsBroken={allBroken}
        feed={combat.feed}
        activeChaosEvent={combat.activeChaosEvent}
        backdropMode="RAID_RUSH"
      />

      <section className="card" style={{ padding: '1.2rem 1.35rem', border: combat.overdriveLeft > 0 ? '3px solid var(--arcade-yellow)' : '2px solid var(--arcade-cyan)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <img
              src={getBossArtwork(activeBoss?.id).src}
              alt={getBossArtwork(activeBoss?.id).alt}
              style={{
                width: '68px',
                height: '68px',
                borderRadius: '12px',
                objectFit: 'cover',
                border: `2.5px solid ${bossPct <= 30 ? '#ef4444' : 'var(--arcade-cyan)'}`,
                boxShadow: bossPct <= 30 ? '0 0 16px rgba(239, 68, 68, 0.55)' : '0 4px 12px rgba(0,0,0,0.35)',
                flexShrink: 0
              }}
            />
            <div>
              <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 900 }}>{activeBoss?.name}</h1>
              <span style={{ fontSize: '0.76rem', fontFamily: "'Space Mono', monospace", color: 'var(--arcade-cyan)' }}>
                SOLO MMO RAID RUSH • {allBroken ? 'BOSS EXPOSED (1.5× DMG!)' : 'SHATTER SHIELDS FIRST'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            {combat.overdriveLeft > 0 && (
              <span style={{ padding: '0.3rem 0.65rem', borderRadius: '999px', background: 'var(--arcade-yellow)', color: 'var(--on-arcade-yellow, #090d16)', fontWeight: 900, fontSize: '0.8rem' }}>
                <Flame size={14} aria-hidden="true" /> 2× OVERDRIVE ({combat.overdriveLeft}s)
              </span>
            )}
            <span style={{ padding: '0.3rem 0.65rem', borderRadius: '8px', background: 'var(--bg-surface-elevated)', fontFamily: "'Space Mono', monospace", fontWeight: 800 }}>
              <Clock size={14} aria-hidden="true" /> {combat.timeLeft}s
            </span>
            <button type="button" className="btn-secondary" onClick={onBack} style={{ minHeight: '44px' }}>Exit</button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.8rem', marginBottom: '0.8rem' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 800, marginBottom: '0.25rem' }}>
              <span>👾 Boss HP</span><span>{combat.bossHp} / {combat.maxBossHp}</span>
            </div>
            <div style={{ height: '13px', borderRadius: '999px', background: 'var(--bg-surface-elevated)', overflow: 'hidden' }}>
              <div style={{ width: `${bossPct}%`, height: '100%', background: '#ef4444', transition: 'width 0.25s' }} />
            </div>
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 800, marginBottom: '0.25rem' }}>
              <span>💚 Squad Integrity</span><span>{combat.teamHp} / 250</span>
            </div>
            <div style={{ height: '13px', borderRadius: '999px', background: 'var(--bg-surface-elevated)', overflow: 'hidden' }}>
              <div style={{ width: `${teamPct}%`, height: '100%', background: '#10b981', transition: 'width 0.25s' }} />
            </div>
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 800, marginBottom: '0.25rem' }}>
              <span>⚡ Overdrive</span><span>{combat.overdriveLeft > 0 ? 'ACTIVE 2×!' : `${combat.overdrive}%`}</span>
            </div>
            <div style={{ height: '13px', borderRadius: '999px', background: 'var(--bg-surface-elevated)', overflow: 'hidden' }}>
              <div style={{ width: `${combat.overdriveLeft > 0 ? 100 : combat.overdrive}%`, height: '100%', background: '#facc15', transition: 'width 0.25s' }} />
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.55rem' }}>
          {shieldEntries.map(([k, sh]) => (
            <div key={k} style={{ padding: '0.45rem 0.65rem', borderRadius: '8px', background: 'var(--bg-surface-elevated)', border: `1px solid ${sh.hp <= 0 ? 'var(--arcade-green)' : 'var(--border-color)'}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 800 }}>
                <span>{sh.hp <= 0 ? '💥' : '🛡️'} {sh.name}</span>
                <span>{sh.hp <= 0 ? 'BROKEN' : `${sh.hp}`}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {combat.activeChaosEvent && (
        <div
          role="alert"
          style={{
            padding: '0.9rem 1.15rem',
            borderRadius: '10px',
            background: 'color-mix(in srgb, var(--arcade-crimson, #ef4444) 16%, var(--bg-surface-elevated))',
            border: '2px solid var(--arcade-crimson, #ef4444)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '1 1 260px' }}>
            <span style={{ fontSize: '1.85rem', lineHeight: 1 }} aria-hidden="true">{combat.activeChaosEvent.icon}</span>
            <div>
              <div style={{ fontSize: '0.74rem', fontFamily: "'Space Mono', monospace", fontWeight: 900, color: 'var(--arcade-yellow, #facc15)', letterSpacing: '0.04em' }}>
                ⚠️ BREAKING CORPORATE CHAOS • {combat.activeChaosEvent.title.toUpperCase()}
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.15rem', lineHeight: 1.4 }}>
                {combat.activeChaosEvent.text}
              </div>
            </div>
          </div>
          <span
            style={{
              padding: '0.3rem 0.7rem',
              borderRadius: '999px',
              background: '#ef4444',
              color: '#ffffff',
              fontFamily: "'Space Mono', monospace",
              fontWeight: 900,
              fontSize: '0.8rem',
              whiteSpace: 'nowrap'
            }}
          >
            +{combat.activeChaosEvent.healAmt} BOSS HP
          </span>
        </div>
      )}

      <div className="raid-rush-split">
        <section className="card" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.9rem' }}>
            {RAID_CLASSES.map((cls) => (
              <button
                key={cls.id}
                type="button"
                aria-pressed={raidClass === cls.id}
                onClick={() => { soundManager.playClick(); setRaidClass(cls.id); }}
                style={{
                  minHeight: '44px',
                  padding: '0.35rem 0.7rem',
                  borderRadius: '8px',
                  background: raidClass === cls.id ? cls.accent : 'var(--bg-surface-elevated)',
                  color: raidClass === cls.id ? cls.onAccent : 'var(--text-primary)',
                  border: `1.5px solid ${cls.accent}`,
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: 'pointer'
                }}
              >
                {cls.icon} {cls.name}
              </button>
            ))}
          </div>

          {feedback && (
            <div role="status" style={{ padding: '0.6rem 0.85rem', borderRadius: '8px', marginBottom: '0.85rem', background: 'var(--bg-surface-elevated)', borderLeft: `4px solid ${feedback.isCorrect ? 'var(--arcade-green)' : 'var(--arcade-crimson)'}`, fontSize: '0.84rem' }}>
              <div style={{ fontWeight: 800 }}>{feedback.text}</div>
              {feedback.explanation && <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '0.15rem' }}>{feedback.explanation}</div>}
            </div>
          )}

          {currentQ && (
            <div>
              <div style={{ fontSize: '0.76rem', fontFamily: "'Space Mono', monospace", color: 'var(--arcade-cyan)', fontWeight: 800, marginBottom: '0.3rem' }}>
                {currentQ.domainName} {currentQ.topic ? `• ${currentQ.topic}` : ''}
              </div>
              <h2 className="question-stem" style={{ margin: '0 0 1rem 0', fontSize: '1.22rem', fontWeight: 700, lineHeight: 1.5 }}>
                {currentQ.question}
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {currentQ.choices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="btn-secondary"
                    onClick={() => handleAnswer(c)}
                    style={{ minHeight: '48px', textAlign: 'left', padding: '0.7rem 0.95rem', display: 'flex', alignItems: 'center', gap: '0.7rem', justifyContent: 'flex-start', fontWeight: 700 }}
                  >
                    <span style={{ padding: '0.18rem 0.5rem', borderRadius: '6px', background: 'var(--arcade-cyan)', color: 'var(--on-arcade-cyan, #090d16)', fontFamily: "'Space Mono', monospace", fontWeight: 900, fontSize: '0.78rem' }}>
                      {c.id}
                    </span>
                    <span>{c.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <aside style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div className="card" style={{ padding: '1rem' }}>
            <h3 style={{ margin: '0 0 0.6rem 0', fontSize: '0.92rem', fontWeight: 900, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Shield size={15} aria-hidden="true" /> Your AI Raid Squad
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.8rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0.55rem', borderRadius: '6px', background: 'var(--bg-surface-elevated)', fontWeight: 800 }}>
                <span>⭐ You ({raidClass})</span>
                <span>{combat.playerStats.damage} DMG</span>
              </div>
              {combat.aiSquad.map((b) => (
                <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0.55rem', borderRadius: '6px', background: 'var(--bg-surface-elevated)' }}>
                  <span>{b.avatar} {b.nickname}</span>
                  <span>{b.damage} DMG{b.healing > 0 ? ` / ${b.healing} H` : ''}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{ padding: '1rem' }}>
            <h3 style={{ margin: '0 0 0.55rem 0', fontSize: '0.92rem', fontWeight: 900, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Zap size={15} aria-hidden="true" /> Live Combat Feed
            </h3>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '240px', overflowY: 'auto' }}>
              {combat.feed.map((f) => (
                <li key={f.id} style={{ fontSize: '0.78rem', padding: '0.35rem 0.5rem', borderRadius: '6px', background: 'var(--bg-surface-elevated)' }}>
                  {f.text}
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
