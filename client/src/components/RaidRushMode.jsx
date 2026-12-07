import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Shield, Heart, Zap, Flame, Trophy, Clock, ArrowLeft, HelpCircle } from 'lucide-react';
import { soundManager } from '../utils/sound';
import { fireConfetti } from '../utils/confetti';
import { recordAchievement } from '../utils/learnerProfile';
import { getBossArtwork, getGameArtwork } from '../utils/gameArtwork';
import HowToPlayModal from './HowToPlayModal';
import MmoBossStage from './MmoBossStage';

const RAID_CLASS_LIST = [
  { id: 'BREAKER', name: 'Shield Breaker', icon: '🛡️', badge: '2× Shield DMG', accent: 'var(--arcade-cyan, #38bdf8)', onAccent: 'var(--on-arcade-cyan, #090d16)' },
  { id: 'MEDIC', name: 'A11y Medic', icon: '💚', badge: '+25 Squad HP', accent: 'var(--arcade-green, #10b981)', onAccent: 'var(--on-arcade-green, #090d16)' },
  { id: 'STRIKER', name: 'Combo Striker', icon: '⚡', badge: '2× Overdrive', accent: 'var(--arcade-yellow, #facc15)', onAccent: 'var(--on-arcade-yellow, #090d16)' }
];

const CHOICE_KEYS = ['A', 'B', 'C', 'D'];

export default function RaidRushMode({ socket, role, roomPin, onLeave }) {
  const [raidState, setRaidState] = useState(null);
  const [question, setQuestion] = useState(null);
  const [selectedClass, setSelectedClass] = useState('STRIKER');
  const [lastFeedback, setLastFeedback] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [finishedData, setFinishedData] = useState(null);
  const [showGuide, setShowGuide] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const lastChaosIdRef = useRef(null);

  useEffect(() => {
    const ev = raidState?.activeChaosEvent;
    if (ev && ev.triggeredAt && ev.triggeredAt !== lastChaosIdRef.current) {
      lastChaosIdRef.current = ev.triggeredAt;
      try { soundManager.playEmergencyAlarm(); } catch {}
      setLiveStatus(`Corporate Chaos! ${ev.title} ${ev.text} Boss restored ${ev.healAmt} HP!`);
    }
  }, [raidState?.activeChaosEvent]);

  useEffect(() => {
    if (!socket) return;

    const onStarted = ({ state }) => {
      setRaidState(state);
      setFinishedData(null);
      setLastFeedback(null);
      soundManager.playFanfare();
      setLiveStatus(`MMO Raid Rush started! Defeat ${state?.boss?.name || 'the Boss'} together!`);
    };

    const onUpdate = ({ state }) => {
      setRaidState(state);
    };

    const onQuestion = ({ question: nextQ }) => {
      setQuestion(nextQ);
      setSubmitting(false);
    };

    const onFinished = (payload) => {
      setFinishedData(payload);
      setRaidState(payload.state || null);
      if (payload.won) {
        soundManager.playFanfare();
        fireConfetti({ particleCount: 140, spread: 90, origin: { y: 0.6 } });
        recordAchievement('RAID_RUSH_HERO');
        setLiveStatus('Victory! The squad defeated the Accessibility Boss!');
      } else {
        soundManager.playIncorrect();
        setLiveStatus('Raid ended — Boss survived this run. Regroup and strike again!');
      }
    };

    socket.on('rr-game-started', onStarted);
    socket.on('rr-state-update', onUpdate);
    socket.on('rr-question', onQuestion);
    socket.on('rr-game-finished', onFinished);

    socket.emit('rr-request-state');

    return () => {
      socket.off('rr-game-started', onStarted);
      socket.off('rr-state-update', onUpdate);
      socket.off('rr-question', onQuestion);
      socket.off('rr-game-finished', onFinished);
    };
  }, [socket]);

  const handleSelectClass = useCallback((classId) => {
    if (!socket) return;
    soundManager.playClick();
    setSelectedClass(classId);
    socket.emit('rr-select-class', { raidClass: classId }, (res) => {
      if (res?.success) {
        setLiveStatus(`Switched Raid Class to ${classId}.`);
      }
    });
  }, [socket]);

  const handleSubmitChoice = useCallback((choiceId) => {
    if (!socket || submitting || !question || finishedData) return;
    setSubmitting(true);
    soundManager.playClick();
    socket.emit('rr-submit-answer', { choiceId, questionId: question.id }, (res) => {
      setSubmitting(false);
      if (!res?.success) return;
      setLastFeedback(res);
      if (res.isCorrect) {
        soundManager.playCorrect();
        setLiveStatus(
          res.healed > 0
            ? `Hit! Dealt ${res.damageDealt} damage and healed squad for +${res.healed} HP.`
            : `Hit! Dealt ${res.damageDealt} damage to the Boss!`
        );
      } else {
        soundManager.playIncorrect();
        setLiveStatus('Boss countered! -15 Squad HP. Next question ready.');
      }
    });
  }, [socket, submitting, question, finishedData]);

  // Keyboard shortcuts 1-4 / A-D for fast MMO combat (with input/modifier/modal guards)
  useEffect(() => {
    if (!question || finishedData || raidState?.stage !== 'ACTIVE') return;
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const k = e.key.toUpperCase();
      let cid = null;
      if (k === '1' || k === 'A') cid = 'A';
      else if (k === '2' || k === 'B') cid = 'B';
      else if (k === '3' || k === 'C') cid = 'C';
      else if (k === '4' || k === 'D') cid = 'D';
      if (cid && question.choices?.some((c) => c.id === cid)) {
        e.preventDefault();
        handleSubmitChoice(cid);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [question, finishedData, raidState?.stage, handleSubmitChoice]);

  const myPlayer = raidState?.squad?.find((p) => p.id === socket?.id) || null;
  const isActiveRaider = Boolean(myPlayer || role === 'PLAYER');

  // Waiting in Lobby before raid launches
  if (!raidState || raidState.stage === 'LOBBY') {
    return (
      <div className="card" style={{ maxWidth: '640px', margin: '0 auto', textAlign: 'center', padding: '2.25rem 1.5rem' }}>
        <div style={{ fontSize: '3.25rem', marginBottom: '0.6rem' }} aria-hidden="true">⚔️</div>
        <h2 style={{ margin: '0 0 0.5rem 0', fontSize: '1.65rem', fontWeight: 900 }}>
          MMO Raid Rush — Staging Area
        </h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.25rem', lineHeight: 1.5 }}>
          Room <strong>{roomPin}</strong> • Pure Co-Op Boss Fight! Pick your starting Raid Class while the squad gathers:
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', marginBottom: '1.5rem' }}>
          {RAID_CLASS_LIST.map((cls) => {
            const active = selectedClass === cls.id;
            return (
              <button
                key={cls.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectClass(cls.id)}
                style={{
                  minHeight: '44px',
                  padding: '0.85rem 0.75rem',
                  borderRadius: '10px',
                  background: active
                    ? `color-mix(in srgb, ${cls.accent} 18%, var(--bg-surface-elevated))`
                    : 'var(--bg-surface)',
                  border: `${active ? '3px' : '2px'} solid ${active ? cls.accent : 'var(--border-color)'}`,
                  boxShadow: active ? `0 0 0 2px ${cls.accent}, 0 6px 16px rgba(0, 0, 0, 0.2)` : 'none',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  textAlign: 'center'
                }}
              >
                <div style={{ fontSize: '1.5rem', marginBottom: '0.2rem' }} aria-hidden="true">{cls.icon}</div>
                <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>{cls.name}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{cls.badge}</div>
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

        <button
          type="button"
          className="btn-secondary"
          onClick={() => setShowGuide(true)}
          style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
        >
          <HelpCircle size={18} aria-hidden="true" />
          <span>How to Play MMO Raid Rush</span>
        </button>

        <HowToPlayModal modeKey={showGuide ? 'RAID_RUSH' : null} onClose={() => setShowGuide(false)} />
      </div>
    );
  }

  const bossHpPct = raidState.maxBossHp > 0 ? Math.max(0, Math.round((raidState.bossHp / raidState.maxBossHp) * 100)) : 0;
  const teamHpPct = raidState.maxTeamHp > 0 ? Math.max(0, Math.round((raidState.teamHp / raidState.maxTeamHp) * 100)) : 0;
  const shields = Object.entries(raidState.shields || {});

  // Victory / Defeat Squad Report
  if (finishedData) {
    const { won, squadReport = [] } = finishedData;
    return (
      <div className="card" style={{ maxWidth: '880px', margin: '0 auto', padding: '2rem 1.5rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div style={{ fontSize: '3.5rem', marginBottom: '0.4rem' }} aria-hidden="true">
            {won ? '🏆' : '💥'}
          </div>
          <h2 style={{ margin: '0 0 0.4rem 0', fontSize: '2rem', fontWeight: 900 }}>
            {won ? 'RAID VICTORY — BOSS DISMANTLED!' : 'BOSS ENRAGED — REGROUP SQUAD!'}
          </h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            {won
              ? `Your squad shattered ${raidState.boss?.name} together! Unlocked: ⚔️ Raid Vanguard.`
              : `${raidState.boss?.name} survived with ${raidState.bossHp} HP left. Coordinate Medics & Breakers for the rematch!`}
          </p>
        </div>

        <h3 style={{ fontSize: '1.05rem', fontWeight: 800, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Trophy size={18} aria-hidden="true" /> Co-Op Contribution Report
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginBottom: '1.5rem' }}>
          {squadReport.map((member) => (
            <div
              key={member.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.6rem',
                padding: '0.75rem 1rem',
                borderRadius: '10px',
                background: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-color)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span style={{ fontSize: '1.4rem' }} aria-hidden="true">{member.avatar || '🤖'}</span>
                <div>
                  <div style={{ fontWeight: 800 }}>
                    {member.nickname} {member.isBot ? '(AI)' : ''}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontFamily: "'Space Mono', monospace" }}>
                    Class: {member.raidClass}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.9rem', fontFamily: "'Space Mono', monospace", fontSize: '0.85rem', fontWeight: 800 }}>
                <span style={{ color: 'var(--arcade-cyan)' }}>⚔️ {member.damageDealt} DMG</span>
                <span style={{ color: 'var(--arcade-green)' }}>💚 {member.healingDone} HEAL</span>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button type="button" className="btn-primary" onClick={onLeave} style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <ArrowLeft size={18} aria-hidden="true" />
            <span>{role === 'HOST' ? 'Return Squad to Lobby' : 'Leave Match'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      <div className="sr-only" role="status" aria-live="polite">{liveStatus}</div>

      <MmoBossStage
        boss={raidState.boss}
        bossHp={raidState.bossHp}
        maxBossHp={raidState.maxBossHp}
        teamHp={raidState.teamHp}
        maxTeamHp={raidState.maxTeamHp}
        overdriveActive={raidState.overdriveActive}
        allShieldsBroken={raidState.allShieldsBroken}
        feed={raidState.combatFeed}
        activeChaosEvent={raidState.activeChaosEvent}
        backdropMode="RAID_RUSH"
      />

      {/* Shared MMO Boss Arena HUD */}
      <section className="card" aria-label="Shared MMO Boss Status" style={{ padding: '1.25rem 1.4rem', border: raidState.overdriveActive ? '3px solid var(--arcade-yellow)' : '2px solid var(--arcade-cyan)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <img
              src={getBossArtwork(raidState.boss?.id).src}
              alt={getBossArtwork(raidState.boss?.id).alt}
              style={{
                width: '68px',
                height: '68px',
                borderRadius: '12px',
                objectFit: 'cover',
                border: `2.5px solid ${bossHpPct <= 30 ? '#ef4444' : 'var(--arcade-cyan)'}`,
                boxShadow: bossHpPct <= 30 ? '0 0 16px rgba(239, 68, 68, 0.55)' : '0 4px 12px rgba(0,0,0,0.35)',
                flexShrink: 0
              }}
            />
            <div>
              <div style={{ fontSize: '0.74rem', fontFamily: "'Space Mono', monospace", fontWeight: 800, color: 'var(--arcade-cyan)' }}>
                CO-OP MMO BOSS • {raidState.boss?.certification || 'IAAP'}
              </div>
              <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900 }}>
                {raidState.boss?.name}
              </h2>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {raidState.overdriveActive && (
              <span style={{ padding: '0.3rem 0.7rem', borderRadius: '999px', background: 'var(--arcade-yellow)', color: 'var(--on-arcade-yellow, #090d16)', fontWeight: 900, fontSize: '0.8rem', fontFamily: "'Space Mono', monospace", display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <Flame size={15} aria-hidden="true" /> 2× OVERDRIVE ({raidState.overdriveSecondsLeft}s)
              </span>
            )}
            <span style={{ padding: '0.3rem 0.7rem', borderRadius: '8px', background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-color)', fontFamily: "'Space Mono', monospace", fontWeight: 800, fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Clock size={15} aria-hidden="true" /> Enrage: {raidState.enrageTimeLeft}s
            </span>
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              aria-label="How to Play MMO Raid Rush"
              className="btn-secondary"
              style={{ minHeight: '44px', minWidth: '44px', padding: '0.35rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem' }}
            >
              <HelpCircle size={16} aria-hidden="true" /> Guide
            </button>
          </div>
        </div>

        {/* Boss HP + Squad HP + Overdrive Bars */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem', marginBottom: '0.9rem' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 800, marginBottom: '0.3rem' }}>
              <span>👾 Boss HP {raidState.allShieldsBroken ? '(EXPOSED 1.5×!)' : ''}</span>
              <span style={{ fontFamily: "'Space Mono', monospace" }}>{raidState.bossHp} / {raidState.maxBossHp}</span>
            </div>
            <div role="progressbar" aria-label="Boss Health" aria-valuenow={raidState.bossHp} aria-valuemin={0} aria-valuemax={raidState.maxBossHp} style={{ height: '14px', borderRadius: '999px', background: 'var(--bg-surface-elevated)', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
              <div style={{ width: `${bossHpPct}%`, height: '100%', background: '#ef4444', transition: 'width 0.25s ease' }} />
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 800, marginBottom: '0.3rem' }}>
              <span>💚 Squad Integrity HP</span>
              <span style={{ fontFamily: "'Space Mono', monospace" }}>{raidState.teamHp} / {raidState.maxTeamHp}</span>
            </div>
            <div role="progressbar" aria-label="Squad Integrity Health" aria-valuenow={raidState.teamHp} aria-valuemin={0} aria-valuemax={raidState.maxTeamHp} style={{ height: '14px', borderRadius: '999px', background: 'var(--bg-surface-elevated)', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
              <div style={{ width: `${teamHpPct}%`, height: '100%', background: '#10b981', transition: 'width 0.25s ease' }} />
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 800, marginBottom: '0.3rem' }}>
              <span>⚡ Squad Overdrive</span>
              <span style={{ fontFamily: "'Space Mono', monospace" }}>{raidState.overdriveActive ? 'ACTIVE 2×!' : `${raidState.overdrive}%`}</span>
            </div>
            <div role="progressbar" aria-label="Squad Overdrive Gauge" aria-valuenow={raidState.overdriveActive ? 100 : raidState.overdrive} aria-valuemin={0} aria-valuemax={100} style={{ height: '14px', borderRadius: '999px', background: 'var(--bg-surface-elevated)', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
              <div style={{ width: `${raidState.overdriveActive ? 100 : raidState.overdrive}%`, height: '100%', background: '#facc15', transition: 'width 0.25s ease' }} />
            </div>
          </div>
        </div>

        {/* 3 Elemental Shields */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem' }}>
          {shields.map(([key, sh]) => {
            const pct = sh.maxHp > 0 ? Math.round((sh.hp / sh.maxHp) * 100) : 0;
            const broken = sh.hp <= 0;
            return (
              <div key={key} style={{ padding: '0.5rem 0.7rem', borderRadius: '8px', background: 'var(--bg-surface-elevated)', border: `1px solid ${broken ? 'var(--arcade-green)' : 'var(--border-color)'}`, opacity: broken ? 0.7 : 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 800, marginBottom: '0.25rem' }}>
                  <span>{broken ? '💥' : '🛡️'} {sh.name}</span>
                  <span style={{ fontFamily: "'Space Mono', monospace" }}>{broken ? 'BROKEN' : `${sh.hp} HP`}</span>
                </div>
                <div style={{ height: '7px', borderRadius: '999px', background: 'rgba(15,23,42,0.7)', overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: broken ? '#10b981' : '#38bdf8' }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Breaking Corporate Chaos Alert Banner */}
      {raidState.activeChaosEvent && (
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
            <span style={{ fontSize: '1.85rem', lineHeight: 1 }} aria-hidden="true">{raidState.activeChaosEvent.icon}</span>
            <div>
              <div style={{ fontSize: '0.74rem', fontFamily: "'Space Mono', monospace", fontWeight: 900, color: 'var(--arcade-yellow, #facc15)', letterSpacing: '0.04em' }}>
                ⚠️ BREAKING CORPORATE CHAOS • {raidState.activeChaosEvent.title.toUpperCase()}
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.15rem', lineHeight: 1.4 }}>
                {raidState.activeChaosEvent.text}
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
            +{raidState.activeChaosEvent.healAmt} BOSS HP
          </span>
        </div>
      )}

      {/* Main Split: Combat Question Deck (for participating Host/Players) + Live Combat Feed & Squad */}
      <div className={isActiveRaider ? 'raid-rush-split' : undefined} style={!isActiveRaider ? { display: 'grid', gridTemplateColumns: '1fr', gap: '1.25rem', alignItems: 'start' } : undefined}>
        {isActiveRaider && (
          <section className="card" aria-label="Your MMO Raid Combat Deck" style={{ padding: '1.25rem 1.4rem' }}>
            {/* Raid Class Switcher */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem', alignItems: 'center' }}>
              <span style={{ fontSize: '0.78rem', fontFamily: "'Space Mono', monospace", fontWeight: 800, color: 'var(--text-secondary)' }}>
                RAID CLASS:
              </span>
              {RAID_CLASS_LIST.map((cls) => {
                const active = (myPlayer?.raidClass || selectedClass) === cls.id;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectClass(cls.id)}
                    style={{
                      minHeight: '44px',
                      padding: '0.35rem 0.75rem',
                      borderRadius: '8px',
                      background: active ? cls.accent : 'var(--bg-surface-elevated)',
                      color: active ? cls.onAccent : 'var(--text-primary)',
                      border: `1.5px solid ${cls.accent}`,
                      fontWeight: 800,
                      fontSize: '0.8rem',
                      cursor: 'pointer'
                    }}
                  >
                    {cls.icon} {cls.name} ({cls.badge})
                  </button>
                );
              })}
            </div>

            {/* Instant Strike Feedback Banner */}
            {lastFeedback && (
              <div
                role="status"
                style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  marginBottom: '0.9rem',
                  background: 'var(--bg-surface-elevated)',
                  borderLeft: `4px solid ${lastFeedback.isCorrect ? '#10b981' : '#ef4444'}`,
                  fontSize: '0.86rem',
                  lineHeight: 1.45
                }}
              >
                <div style={{ fontWeight: 800, marginBottom: '0.2rem' }}>
                  {lastFeedback.isCorrect
                    ? `✅ Strike Landed! -${lastFeedback.damageDealt} Boss/Shield DMG${lastFeedback.healed ? ` • +${lastFeedback.healed} Squad HP` : ''}`
                    : `❌ Boss Countered! (-15 Squad HP) • Correct: ${lastFeedback.correctChoiceId}`}
                </div>
                {lastFeedback.explanation && (
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{lastFeedback.explanation}</div>
                )}
              </div>
            )}

            {/* Continuous Individualized Question */}
            {question ? (
              <div>
                <div style={{ fontSize: '0.78rem', fontFamily: "'Space Mono', monospace", color: 'var(--arcade-cyan)', fontWeight: 800, marginBottom: '0.35rem' }}>
                  {question.domainName} {question.topic ? `• ${question.topic}` : ''}
                </div>
                <h3 className="question-stem" style={{ margin: '0 0 1rem 0', fontSize: '1.22rem', fontWeight: 700, lineHeight: 1.5 }}>
                  {question.question}
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.65rem' }}>
                  {question.choices?.map((c, idx) => (
                    <button
                      key={c.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSubmitChoice(c.id)}
                      className="btn-secondary"
                      style={{
                        minHeight: '48px',
                        textAlign: 'left',
                        padding: '0.75rem 1rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        justifyContent: 'flex-start',
                        fontWeight: 700,
                        fontSize: '0.95rem',
                        cursor: submitting ? 'wait' : 'pointer'
                      }}
                    >
                      <span style={{ padding: '0.2rem 0.5rem', borderRadius: '6px', background: 'var(--arcade-cyan)', color: 'var(--on-arcade-cyan, #090d16)', fontFamily: "'Space Mono', monospace", fontWeight: 900, fontSize: '0.8rem' }}>
                        {CHOICE_KEYS[idx] || c.id}
                      </span>
                      <span style={{ flex: 1 }}>{c.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                Loading next raid strike...
              </div>
            )}
          </section>
        )}

        {/* Right Sidebar: Live Squad & Combat Feed */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="card" style={{ padding: '1rem 1.1rem' }}>
            <h3 style={{ margin: '0 0 0.65rem 0', fontSize: '0.95rem', fontWeight: 900, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Shield size={16} aria-hidden="true" /> Active Raid Squad ({raidState.squad?.length || 0})
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {(raidState.squad || []).map((p) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.45rem 0.6rem', borderRadius: '8px', background: 'var(--bg-surface-elevated)', fontSize: '0.82rem' }}>
                  <span style={{ fontWeight: 700 }}>
                    {p.avatar} {p.nickname} {p.raidClass === 'BREAKER' ? '🛡️' : p.raidClass === 'MEDIC' ? '💚' : '⚡'}
                  </span>
                  <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {p.damageDealt} DMG{p.healingDone > 0 ? ` / ${p.healingDone} H` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{ padding: '1rem 1.1rem' }}>
            <h3 style={{ margin: '0 0 0.65rem 0', fontSize: '0.95rem', fontWeight: 900, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Zap size={16} aria-hidden="true" /> Live Combat Feed
            </h3>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '260px', overflowY: 'auto' }}>
              {(raidState.combatFeed || []).map((entry) => (
                <li
                  key={entry.id}
                  style={{
                    fontSize: '0.8rem',
                    lineHeight: 1.4,
                    padding: '0.4rem 0.55rem',
                    borderRadius: '6px',
                    background: 'var(--bg-surface-elevated)',
                    borderLeft: `3px solid ${entry.type === 'overdrive' ? '#facc15' : entry.type === 'heal' ? '#10b981' : entry.type === 'boss' ? '#ef4444' : '#38bdf8'}`
                  }}
                >
                  {entry.text}
                </li>
              ))}
            </ul>
          </div>

          {!isActiveRaider && (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
              <Heart size={14} aria-hidden="true" style={{ verticalAlign: 'middle' }} /> Screen-share view — squad members fight simultaneously on their devices!
            </div>
          )}
        </aside>
      </div>

      <HowToPlayModal modeKey={showGuide ? 'RAID_RUSH' : null} onClose={() => setShowGuide(false)} />
    </div>
  );
}
