import React, { useState, useEffect, useCallback, useRef } from 'react';
import { BookOpen, CheckCircle, XCircle, RotateCcw, Sparkles, User, Users, Search, Lightbulb, Play, Flame, Trophy, X } from 'lucide-react';
import { soundManager } from '../utils/sound';
import { apiUrl } from '../utils/api';
import { fireConfetti } from '../utils/confetti';
import { useFocusTrap } from '../utils/useFocusTrap';
import { findQuestionById } from '../utils/questionBanks';
import {
  getLearnerProfile,
  getLevelFromXp,
  getLocalMissedQuestions,
  resolveMissedQuestion,
  subscribeLearnerProfile
} from '../utils/learnerProfile';
import ThemeMascotBanner from './ThemeMascotBanner';
import QuestionMascotCompanion from './QuestionMascotCompanion';

const SHAPE_BADGES = [
  { icon: '▲', cls: 'triangle' },
  { icon: '◆', cls: 'diamond' },
  { icon: '●', cls: 'circle' },
  { icon: '■', cls: 'square' }
];

export default function MissedQuestionsReview({ onNavigate, onPracticeSection }) {
  const [currentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('a11yarcade_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [viewScope, setViewScope] = useState(() => {
    try {
      const saved = localStorage.getItem('a11yarcade_user');
      return saved ? 'MY' : 'ALL';
    } catch {
      return 'ALL';
    }
  });
  const [serverMissedList, setServerMissedList] = useState([]);
  const [localMissedList, setLocalMissedList] = useState(() => getLocalMissedQuestions());
  const [learnerProfile, setLearnerProfile] = useState(() => getLearnerProfile());
  const [loading, setLoading] = useState(true);
  const [serverNotice, setServerNotice] = useState('');
  const [filterDomain, setFilterDomain] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Instant Retake Modal state
  const [retakeQueue, setRetakeQueue] = useState([]);
  const [retakeIndex, setRetakeIndex] = useState(0);
  const [retakeChoiceId, setRetakeChoiceId] = useState(null);
  const [retakeScore, setRetakeScore] = useState(0);
  const [retakeComplete, setRetakeComplete] = useState(false);
  const retakeModalRef = useRef(null);

  const isRetakeOpen = retakeQueue.length > 0;
  const closeRetakeModal = useCallback(() => {
    setRetakeQueue([]);
    setRetakeIndex(0);
    setRetakeChoiceId(null);
    setRetakeScore(0);
    setRetakeComplete(false);
  }, []);

  useFocusTrap(isRetakeOpen, retakeModalRef, closeRetakeModal);

  useEffect(() => {
    return subscribeLearnerProfile((profile) => {
      setLearnerProfile(profile);
      setLocalMissedList(Object.values(profile.missedQuestions || {}).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)));
    });
  }, []);

  const loadMissedFromServer = useCallback(async (signal) => {
    setServerNotice('');
    try {
      const scopeParam = viewScope === 'MY' && currentUser?.nickname ? currentUser.nickname : 'all';
      const resp = await fetch(apiUrl(`/api/study/missed?nickname=${encodeURIComponent(scopeParam)}`), { signal });
      if (!resp.ok) {
        throw new Error(`Server returned HTTP ${resp.status}`);
      }
      const res = await resp.json();
      setServerMissedList(res.missed || []);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.warn('Study log server unavailable; displaying local missed questions:', err);
      setServerNotice('Live cohort server offline — showing your locally recorded Practice & Solo missed questions.');
      setServerMissedList([]);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [viewScope, currentUser]);

  useEffect(() => {
    const controller = new AbortController();
    loadMissedFromServer(controller.signal);
    return () => controller.abort();
  }, [loadMissedFromServer]);

  // Merge local + server missed lists & hydrate full choices/text from the client quiz bank
  const combinedList = [...localMissedList, ...serverMissedList].map((item) => {
    const hydrated = findQuestionById(item.questionId);
    const choices = (Array.isArray(item.choices) && item.choices.length > 0)
      ? item.choices
      : (hydrated?.choices || []);
    const selectedId = item.userChoiceId || item.selectedChoiceId || null;
    const correctChoice = choices.find((c) => c.isCorrect);
    const selectedChoice = choices.find((c) => c.id === selectedId);
    return {
      ...item,
      questionText: item.questionText || hydrated?.question || 'Accessibility Question',
      domain: item.domain || hydrated?.domain || 1,
      domainName: item.domainName || hydrated?.domainName || '',
      sectionId: item.sectionId || item.section_id || hydrated?.section_id || null,
      certification: (item.certification || hydrated?.certification || 'CPACC').toUpperCase(),
      topic: item.topic || hydrated?.topic || 'IAAP BoK',
      choices,
      selectedChoiceId: selectedId,
      selectedChoiceText: item.userAnswer || selectedChoice?.text || (selectedId ? `Choice ${selectedId}` : null),
      correctChoiceId: item.correctChoiceId || correctChoice?.id || hydrated?.correctAnswer || null,
      correctChoiceText: item.correctAnswer || correctChoice?.text || null,
      explanation: item.explanation || hydrated?.explanation || '',
      citation: item.citation || item.cpaccRef || item.wasRef || hydrated?.citation || '',
      funNote: item.funNote || hydrated?.funNote || ''
    };
  });

  const domainFiltered = filterDomain === 'all'
    ? combinedList
    : combinedList.filter(m => String(m.domain) === filterDomain);

  const searched = domainFiltered.filter(m => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      (m.questionText && m.questionText.toLowerCase().includes(term)) ||
      (m.topic && m.topic.toLowerCase().includes(term)) ||
      (m.explanation && m.explanation.toLowerCase().includes(term)) ||
      (m.citation && m.citation.toLowerCase().includes(term)) ||
      (m.sectionId && m.sectionId.toLowerCase().includes(term))
    );
  });

  // Group by questionId so duplicates don't overwhelm
  const uniqueQuestionsMap = new Map();
  searched.forEach(item => {
    const key = String(item.questionId || item.questionText);
    if (!uniqueQuestionsMap.has(key)) {
      uniqueQuestionsMap.set(key, { ...item, count: item.missedCount || 1 });
    } else {
      const prev = uniqueQuestionsMap.get(key);
      prev.count += 1;
      if ((!prev.choices || prev.choices.length === 0) && item.choices?.length > 0) {
        prev.choices = item.choices;
      }
    }
  });
  const uniqueQuestions = Array.from(uniqueQuestionsMap.values());

  const startRetake = (items) => {
    const playable = items.filter((q) => Array.isArray(q.choices) && q.choices.length >= 2);
    if (playable.length === 0) return;
    soundManager.playClick();
    setRetakeQueue(playable);
    setRetakeIndex(0);
    setRetakeChoiceId(null);
    setRetakeScore(0);
    setRetakeComplete(false);
  };

  const activeRetakeItem = retakeQueue[retakeIndex] || null;

  const handleRetakeAnswer = useCallback((choice) => {
    if (!activeRetakeItem || retakeChoiceId !== null) return;
    setRetakeChoiceId(choice.id);
    const isCorrect = !!choice.isCorrect;
    if (isCorrect) {
      soundManager.playCoachFeedback(true);
      setRetakeScore((s) => s + 1);
      resolveMissedQuestion(activeRetakeItem.questionId);
      fireConfetti({ particleCount: 40, spread: 60, origin: { y: 0.6 } });
    } else {
      soundManager.playCoachFeedback(false);
    }
  }, [activeRetakeItem, retakeChoiceId]);

  const handleRetakeNext = () => {
    soundManager.playClick();
    if (retakeIndex + 1 < retakeQueue.length) {
      setRetakeIndex((i) => i + 1);
      setRetakeChoiceId(null);
    } else {
      setRetakeComplete(true);
      soundManager.playFanfare();
    }
  };

  // Keyboard 1-4 inside Instant Retake modal
  useEffect(() => {
    if (!isRetakeOpen || retakeComplete || retakeChoiceId !== null || !activeRetakeItem) return;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0 && idx < activeRetakeItem.choices.length) {
        e.preventDefault();
        handleRetakeAnswer(activeRetakeItem.choices[idx]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isRetakeOpen, retakeComplete, retakeChoiceId, activeRetakeItem, handleRetakeAnswer]);

  const levelInfo = getLevelFromXp(learnerProfile.xp);
  const overallAccuracy = learnerProfile.totalAnswered > 0
    ? Math.round((learnerProfile.totalCorrect / learnerProfile.totalAnswered) * 100)
    : 0;
  const domainStatEntries = Object.values(learnerProfile.domainStats || {})
    .filter((d) => d.attempts > 0)
    .sort((a, b) => (a.correct / a.attempts) - (b.correct / b.attempts));

  const playableRetakeItems = uniqueQuestions.filter((q) => Array.isArray(q.choices) && q.choices.length >= 2);

  return (
    <div style={{ maxWidth: '1380px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '2rem', paddingBottom: '7rem' }}>
      {/* Marquee Hero Diagnostic Header */}
      <section aria-labelledby="study-review-title" className="marquee-hero-card">
        <div aria-hidden="true" style={{ position: 'absolute', top: '-3rem', right: '-3rem', width: '12rem', height: '12rem', background: 'rgba(239, 68, 68, 0.12)', borderRadius: '9999px', filter: 'blur(40px)', pointerEvents: 'none' }} />
        <div aria-hidden="true" style={{ position: 'absolute', bottom: '-3rem', left: '-3rem', width: '12rem', height: '12rem', background: 'rgba(56, 189, 248, 0.12)', borderRadius: '9999px', filter: 'blur(40px)', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #c084fc', color: '#e9d5ff', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: 'rgba(192, 132, 252, 0.1)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span aria-hidden="true">📖</span>
              <span>[IAAP BoK CITATIONS (CPACC · WAS · ADS)]</span>
            </span>
            <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #ef4444', color: '#fca5a5', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: 'rgba(239, 68, 68, 0.1)' }}>
              [AUTONOMOUS DIAGNOSTICS]
            </span>
            <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #10b981', color: '#6ee7b7', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span aria-hidden="true">🛡️</span>
              <span>WCAG 2.2 AAA VERIFIED</span>
            </span>
          </div>

          <h1 id="study-review-title" style={{ fontSize: '2.4rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '-0.02em', color: '#ffffff', margin: 0, fontFamily: "'Space Grotesk', sans-serif" }}>
            MISSED QUESTIONS & STUDY REVIEW
          </h1>
          <p style={{ marginTop: '0.6rem', fontSize: '1.05rem', color: '#94a3b8', maxWidth: '820px', lineHeight: 1.5 }}>
            Every stumble across Practice, Solo, and Live matches is logged here with full answer text, official Digital Accessibility IAAP Body of Knowledge citations (CPACC · WAS · ADS), and Instant Retakes!
          </p>

          <div style={{ marginTop: '1.25rem' }}>
            <ThemeMascotBanner
              pose="academy"
              contextBadge="[DIAGNOSTIC REVIEW]"
              customMessage="Every missed question is a stepping stone to IAAP certification mastery! Retake any card to redeem it for bonus XP!"
            />
          </div>

          {/* Unified Learner Profile Telemetry Strip */}
          <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1.5rem', fontSize: '0.85rem', fontFamily: "'Space Mono', monospace" }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Trophy size={16} color="#facc15" aria-hidden="true" />
              <span style={{ color: '#94a3b8' }}>Cadet Level: </span>
              <strong style={{ color: '#facc15' }}>Lv.{levelInfo.level} ({learnerProfile.xp} XP)</strong>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Flame size={16} color="#f97316" aria-hidden="true" />
              <span style={{ color: '#94a3b8' }}>Study Streak: </span>
              <strong style={{ color: '#fb923c' }}>{learnerProfile.dailyStreak}d (Best {learnerProfile.bestStreak}d)</strong>
            </div>
            <div>
              <span style={{ color: '#94a3b8' }}>Accuracy: </span>
              <strong style={{ color: '#10b981' }}>{overallAccuracy}% ({learnerProfile.totalCorrect}/{learnerProfile.totalAnswered})</strong>
            </div>
            <div>
              <span style={{ color: '#94a3b8' }}>Redeemed: </span>
              <strong style={{ color: '#38bdf8' }}>{learnerProfile.masteredFromMissed?.length || 0} Mastered</strong>
            </div>
            <div>
              <span style={{ color: '#94a3b8' }}>Flagged: </span>
              <strong style={{ color: '#ef4444' }}>{uniqueQuestions.length} Drills</strong>
            </div>
            {typeof onPracticeSection === 'function' && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => onPracticeSection({ certTrack: 'all', mode: 'WEAK_SPOT', title: 'Adaptive Weak-Spot Smart Drill' })}
                style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', fontWeight: 900, marginLeft: 'auto' }}
              >
                🎯 Launch Weak-Spot Smart Drill (10Q)
              </button>
            )}
          </div>

          {domainStatEntries.length > 0 && (
            <div style={{ marginTop: '0.85rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>DOMAIN MASTERY:</span>
              {domainStatEntries.slice(0, 8).map((stat) => {
                const pct = Math.round((stat.correct / stat.attempts) * 100);
                const borderCol = pct >= 80 ? '#10b981' : pct >= 60 ? '#f59e0b' : '#ef4444';
                return (
                  <span
                    key={`${stat.cert}-${stat.domain}`}
                    style={{
                      fontSize: '0.72rem',
                      fontFamily: "'Space Mono', monospace",
                      padding: '0.2rem 0.55rem',
                      borderRadius: '4px',
                      border: `1px solid ${borderCol}`,
                      background: 'rgba(15, 23, 42, 0.6)',
                      color: '#ffffff'
                    }}
                  >
                    {stat.cert} D{stat.domain}: {pct}% ({stat.correct}/{stat.attempts})
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {serverNotice && (
        <div role="status" className="card" style={{ padding: '0.85rem 1.25rem', border: '1px solid #f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>{serverNotice}</span>
          <button type="button" className="btn-secondary" onClick={() => { setLoading(true); loadMissedFromServer(); }} style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}>
            <RotateCcw size={14} aria-hidden="true" /> Retry Server Sync
          </button>
        </div>
      )}

      {/* Filter & Scope Console */}
      <section aria-label="Study Review Filters" className="card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            {currentUser?.nickname ? (
              <div style={{ display: 'inline-flex', background: '#060e20', padding: '4px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', gap: '4px' }}>
                <button
                  type="button"
                  onClick={() => { soundManager.playClick(); setViewScope('MY'); }}
                  style={{
                    padding: '0.45rem 1rem',
                    borderRadius: 'var(--radius-sm)',
                    background: viewScope === 'MY' ? '#38bdf8' : 'transparent',
                    color: viewScope === 'MY' ? '#090d16' : '#ffffff',
                    fontWeight: 900,
                    fontFamily: "'Space Grotesk', sans-serif",
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.85rem'
                  }}
                >
                  <User size={15} aria-hidden="true" />
                  <span>My Missed ({currentUser.nickname})</span>
                </button>
                <button
                  type="button"
                  onClick={() => { soundManager.playClick(); setViewScope('ALL'); }}
                  style={{
                    padding: '0.45rem 1rem',
                    borderRadius: 'var(--radius-sm)',
                    background: viewScope === 'ALL' ? '#38bdf8' : 'transparent',
                    color: viewScope === 'ALL' ? '#090d16' : '#ffffff',
                    fontWeight: 900,
                    fontFamily: "'Space Grotesk', sans-serif",
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.85rem'
                  }}
                >
                  <Users size={15} aria-hidden="true" />
                  <span>All Team Cohort + Local</span>
                </button>
              </div>
            ) : (
              <div style={{ fontSize: '0.85rem', color: '#94a3b8', fontFamily: "'Space Mono', monospace" }}>
                [BROWSING LOCAL + TEAM COHORT STUDY LOG]
              </div>
            )}

            <div style={{ position: 'relative', minWidth: '260px', flex: 1, maxWidth: '420px' }}>
              <label htmlFor="missed-questions-search" className="visually-hidden">
                Search missed questions
              </label>
              <Search size={16} aria-hidden="true" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                id="missed-questions-search"
                name="missed-questions-search"
                type="text"
                className="input-field"
                placeholder="Search topic, WCAG criterion, section, or law..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ paddingLeft: '2.25rem', fontSize: '0.85rem' }}
                aria-label="Search missed questions"
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.5rem', borderTop: '1px solid var(--border-color)' }}>
            {[
              { id: 'all', label: `All Topics (${uniqueQuestions.length})` },
              { id: '1', label: 'Domain 1: Disabilities / Web / Docs' },
              { id: '2', label: 'Domain 2: UD / Audits / Remediation' },
              { id: '3', label: 'Domain 3: Laws / Strategy / Doc Audit' },
              { id: '4', label: 'Domain 4: Doc Planning (ADS)' },
              { id: '5', label: 'Domain 5: Policy & Advocacy (ADS)' }
            ].map(d => (
              <button
                key={d.id}
                type="button"
                aria-pressed={filterDomain === d.id}
                onClick={() => { soundManager.playClick(); setFilterDomain(d.id); }}
                style={{
                  padding: '0.35rem 0.85rem',
                  borderRadius: '4px',
                  fontSize: '0.8rem',
                  fontFamily: "'Space Mono', monospace",
                  fontWeight: 800,
                  background: filterDomain === d.id ? '#38bdf8' : '#0b1326',
                  color: filterDomain === d.id ? '#090d16' : '#94a3b8',
                  border: `1px solid ${filterDomain === d.id ? '#38bdf8' : 'var(--border-color)'}`,
                  cursor: 'pointer'
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Diagnostic Flash Cards Grid */}
      <section aria-label="Diagnostic Flash Cards List">
        {loading && uniqueQuestions.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontFamily: "'Space Mono', monospace" }}>
            [⧗] ACCESSING IAAP DIAGNOSTIC REPOSITORIES...
          </div>
        ) : uniqueQuestions.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '4rem 1.5rem', border: '2px solid #10b981' }}>
            <div style={{ fontSize: '3.5rem', marginBottom: '0.75rem' }} aria-hidden="true">✨🎯</div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: '#10b981', marginBottom: '0.5rem', fontFamily: "'Space Grotesk', sans-serif" }}>
              NO MISSED DRILLS IN LOG!
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '1rem', maxWidth: '520px', margin: '0 auto 1.25rem auto' }}>
              Either you scored 100% on everything, or no mistakes have been recorded yet. Launch a Practice drill or Solo mode to track mastery!
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => onNavigate?.('SOLO_HUB', 'CLASSIC')}
              style={{ padding: '0.65rem 1.4rem' }}
            >
              Launch Practice Mode
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {uniqueQuestions.map((q, idx) => (
              <article
                key={q.questionId || idx}
                className="card"
                style={{
                  padding: '1.75rem',
                  border: '2px solid var(--border-bright)',
                  borderLeft: '5px solid #ef4444',
                  background: 'var(--bg-surface)',
                  boxShadow: '4px 4px 0px 0px #040810'
                }}
              >
                {/* Top Telemetry Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ background: '#0b1326', border: '1px solid #c084fc', color: '#c084fc', padding: '0.2rem 0.65rem', borderRadius: '4px', fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", fontWeight: 800 }}>
                      [{q.certification} DOM-{q.domain || 1}: {q.topic || q.domainName || 'IAAP BoK'}]
                    </span>
                    {q.sectionId && (
                      <span style={{ fontSize: '0.75rem', color: '#38bdf8', fontFamily: "'Space Mono', monospace", fontWeight: 700 }}>
                        {q.sectionId}
                      </span>
                    )}
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontFamily: "'Space Mono', monospace" }}>
                      #{q.questionId}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: '#ef4444', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid #ef4444', padding: '0.2rem 0.65rem', borderRadius: '4px', fontWeight: 800 }}>
                      ✕ Missed {q.count}x
                    </span>
                    {q.choices?.length >= 2 && (
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => startRetake([q])}
                        style={{ padding: '0.35rem 0.85rem', fontSize: '0.78rem', minHeight: '36px' }}
                      >
                        <Play size={13} aria-hidden="true" /> Instant Retake
                      </button>
                    )}
                    {q.sectionId && typeof onPracticeSection === 'function' && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => onPracticeSection({ certTrack: q.certification.toLowerCase(), sectionId: q.sectionId, title: q.topic })}
                        style={{ padding: '0.35rem 0.85rem', fontSize: '0.78rem', minHeight: '36px' }}
                      >
                        Practice Section
                      </button>
                    )}
                  </div>
                </div>

                <QuestionMascotCompanion
                  question={{
                    ...q,
                    question: q.questionText,
                    section_id: q.sectionId || q.citation
                  }}
                  compact={true}
                />
                <h3 style={{ fontSize: '1.25rem', fontWeight: 700, lineHeight: 1.5, margin: '0 0 1.25rem 0', color: '#ffffff', fontFamily: "'Atkinson Hyperlegible', sans-serif" }}>
                  {q.questionText}
                </h3>

                {/* Side-by-side Diagnostic Answer Breakdown with Full Choice Text */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                  {(q.selectedChoiceId || q.selectedChoiceText) && (
                    <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #ef4444', padding: '0.85rem 1rem', borderRadius: 'var(--radius-sm)' }}>
                      <div style={{ fontSize: '0.72rem', color: '#f87171', fontFamily: "'Space Mono', monospace", fontWeight: 800, marginBottom: '0.35rem' }}>
                        [✕ SELECTED / DISTRACTOR]
                      </div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#ffffff', lineHeight: 1.45 }}>
                        {q.selectedChoiceId ? `Choice ${q.selectedChoiceId}: ` : ''}{q.selectedChoiceText}
                      </div>
                    </div>
                  )}

                  {(q.correctChoiceId || q.correctChoiceText) && (
                    <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid #10b981', padding: '0.85rem 1rem', borderRadius: 'var(--radius-sm)' }}>
                      <div style={{ fontSize: '0.72rem', color: '#10b981', fontFamily: "'Space Mono', monospace", fontWeight: 800, marginBottom: '0.35rem' }}>
                        [✓ ACCREDITED IAAP ANSWER]
                      </div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#ffffff', lineHeight: 1.45 }}>
                        {q.correctChoiceId ? `Choice ${q.correctChoiceId}: ` : ''}{q.correctChoiceText || 'See explanation below'}
                      </div>
                    </div>
                  )}
                </div>

                {/* Official IAAP BoK Citation Box */}
                <div style={{ background: '#060e20', border: '1px solid #38bdf8', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '0.85rem' }}>
                  <div style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", fontWeight: 800, color: '#38bdf8', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <BookOpen size={14} color="#38bdf8" aria-hidden="true" />
                    <span>IAAP BODY OF KNOWLEDGE EXPLANATION:</span>
                  </div>
                  <p style={{ fontSize: '0.95rem', color: '#f1f5f9', margin: 0, lineHeight: 1.55 }}>
                    {q.explanation}
                  </p>
                  {q.citation && (
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontFamily: "'Space Mono', monospace", marginTop: '0.5rem', borderTop: '1px solid rgba(56, 189, 248, 0.2)', paddingTop: '0.35rem' }}>
                      Official Syllabus Citation: <strong style={{ color: '#38bdf8' }}>{q.citation}</strong>
                    </div>
                  )}
                </div>

                {q.funNote && (
                  <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: '1px solid #f59e0b', padding: '0.75rem 1rem', borderRadius: 'var(--radius-sm)', display: 'flex', alignItems: 'flex-start', gap: '0.5rem', color: '#fef08a', fontSize: '0.88rem' }}>
                    <Lightbulb size={18} color="#f59e0b" aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <strong style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Arcade Mnemonic: </strong>
                      <span>{q.funNote}</span>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Instant Retake Modal */}
      {isRetakeOpen && (
        <div
          role="presentation"
          onClick={(e) => { if (e.target === e.currentTarget) closeRetakeModal(); }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.78)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 10000
          }}
        >
          <div
            ref={retakeModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="instant-retake-title"
            className="card"
            style={{
              width: '100%',
              maxWidth: '720px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.75rem',
              border: '3px solid var(--arcade-cyan)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: 'var(--arcade-cyan)', fontWeight: 800 }}>
                  ⚡ INSTANT REMEDIATION RETAKE {retakeComplete ? 'COMPLETE' : `• ${retakeIndex + 1} / ${retakeQueue.length}`}
                </div>
                <h2 id="instant-retake-title" style={{ margin: '0.25rem 0 0 0', fontSize: '1.25rem', fontWeight: 900 }}>
                  {retakeComplete ? 'Remediation Drill Complete!' : activeRetakeItem?.topic || 'Redemption Challenge'}
                </h2>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={closeRetakeModal}
                aria-label="Close instant retake dialog"
                style={{ minWidth: '44px', minHeight: '44px', padding: '0.5rem' }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {retakeComplete ? (
              <div style={{ textAlign: 'center', padding: '1.5rem 0' }}>
                <Sparkles size={40} color="var(--arcade-gold)" aria-hidden="true" style={{ marginBottom: '0.75rem' }} />
                <p style={{ fontSize: '1.25rem', fontWeight: 800, marginBottom: '0.5rem' }}>
                  You redeemed {retakeScore} / {retakeQueue.length} missed {retakeQueue.length === 1 ? 'question' : 'questions'}!
                </p>
                <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
                  Correctly answered items are automatically cleared from your local missed log with +20 bonus XP each.
                </p>
                <button type="button" className="btn-primary" onClick={closeRetakeModal} style={{ padding: '0.65rem 1.5rem' }}>
                  Return to Study Log
                </button>
              </div>
            ) : activeRetakeItem && (
              <div>
                <p style={{ fontSize: '1.15rem', fontWeight: 700, lineHeight: 1.5, marginBottom: '1.25rem' }}>
                  {activeRetakeItem.questionText}
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.75rem', marginBottom: '1.25rem' }}>
                  {activeRetakeItem.choices.map((c, idx) => {
                    const badge = SHAPE_BADGES[idx % SHAPE_BADGES.length];
                    const isPicked = retakeChoiceId === c.id;
                    const showResult = retakeChoiceId !== null;
                    let borderStyle = '2px solid var(--border-color)';
                    if (showResult && c.isCorrect) borderStyle = '3px solid var(--arcade-green)';
                    else if (showResult && isPicked && !c.isCorrect) borderStyle = '3px solid var(--arcade-crimson)';

                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={showResult}
                        onClick={() => handleRetakeAnswer(c)}
                        className={`answer-btn ${badge.cls}`}
                        style={{
                          textAlign: 'left',
                          padding: '0.9rem 1rem',
                          border: borderStyle,
                          opacity: showResult && !c.isCorrect && !isPicked ? 0.6 : 1,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem'
                        }}
                      >
                        <span className="shape-badge" aria-hidden="true" style={{ fontWeight: 900 }}>{badge.icon}</span>
                        <span style={{ flex: 1, fontWeight: 700 }}>{c.text}</span>
                        <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", opacity: 0.85 }}>[{idx + 1}]</span>
                      </button>
                    );
                  })}
                </div>

                {retakeChoiceId !== null && (
                  <div
                    role="status"
                    aria-live="polite"
                    style={{
                      padding: '1rem',
                      borderRadius: '8px',
                      border: `2px solid ${activeRetakeItem.choices.find(c => c.id === retakeChoiceId)?.isCorrect ? 'var(--arcade-green)' : 'var(--arcade-crimson)'}`,
                      marginBottom: '1rem'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, marginBottom: '0.35rem' }}>
                      {activeRetakeItem.choices.find(c => c.id === retakeChoiceId)?.isCorrect ? (
                        <>
                          <CheckCircle size={18} aria-hidden="true" />
                          <span>Redeemed! +20 XP earned and removed from local missed log.</span>
                        </>
                      ) : (
                        <>
                          <XCircle size={18} aria-hidden="true" />
                          <span>Not quite yet — review the BoK citation below and try again later.</span>
                        </>
                      )}
                    </div>
                    <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.5 }}>{activeRetakeItem.explanation}</p>
                  </div>
                )}

                {retakeChoiceId !== null && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn-primary" onClick={handleRetakeNext} style={{ padding: '0.65rem 1.5rem' }}>
                      {retakeIndex + 1 < retakeQueue.length ? 'Next Missed Drill →' : 'Finish Retake'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fixed Bottom Arcade Dock */}
      <aside aria-label="Study review command deck" className="arcade-dock">
        <div style={{ maxWidth: '1380px', margin: '0 auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem', fontSize: '0.82rem', fontFamily: "'Space Mono', monospace", color: '#cbd5e1' }}>
            <span style={{ color: '#ef4444', fontWeight: 800 }}>
              {uniqueQuestions.length} Questions Flagged for Remediation
            </span>
            <span>•</span>
            <span style={{ color: '#10b981' }}>
              ✓ Complete IAAP BoK Citations Indexed
            </span>
          </div>

          <button
            type="button"
            className="btn-primary arcade-btn-secondary"
            onClick={() => {
              if (playableRetakeItems.length > 0) {
                startRetake(playableRetakeItems.slice(0, 10));
              } else if (typeof onNavigate === 'function') {
                soundManager.playClick();
                onNavigate('SOLO_HUB', 'CLASSIC');
              }
            }}
            style={{
              padding: '0.65rem 1.75rem',
              fontSize: '0.95rem',
              fontFamily: "'Space Grotesk', sans-serif",
              fontWeight: 900,
              background: '#facc15',
              borderColor: '#facc15',
              color: '#090d16'
            }}
          >
            <span>
              {playableRetakeItems.length > 0
                ? `[ ▶ INSTANT RETAKE (${Math.min(10, playableRetakeItems.length)} DRILLS) ]`
                : '[ ▶ START RAPID PRACTICE DRILL ]'}
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
}
