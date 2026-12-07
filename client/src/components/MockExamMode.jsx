import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Clock,
  Flag,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Award,
  AlertTriangle,
  RotateCcw,
  Target,
  ShieldCheck,
  GraduationCap
} from 'lucide-react';
import { soundManager } from '../utils/sound';
import { fireConfetti } from '../utils/confetti';
import { useFocusTrap } from '../utils/useFocusTrap';
import {
  CERTIFICATION_DOMAINS,
  getQuestionsByTrack,
  selectDiverseRoundQuestions
} from '../utils/questionBanks';
import {
  getLearnerProfile,
  recordQuestionAttempt,
  recordMockExamResult
} from '../utils/learnerProfile';

const EXAM_BLUEPRINTS = {
  cpacc: {
    id: 'cpacc',
    label: 'CPACC',
    fullName: 'Certified Professional in Accessibility Core Competencies',
    weights: { 1: 0.375, 2: 0.375, 3: 0.25 },
    baseMinutesPer100: 120
  },
  was: {
    id: 'was',
    label: 'WAS',
    fullName: 'Web Accessibility Specialist',
    weights: { 1: 0.40, 2: 0.40, 3: 0.20 },
    baseMinutesPer100: 120
  },
  ads: {
    id: 'ads',
    label: 'ADS',
    fullName: 'Accessible Document Specialist',
    weights: { 1: 0.25, 2: 0.25, 3: 0.25, 4: 0.15, 5: 0.10 },
    baseMinutesPer100: 120
  }
};

const LENGTH_OPTIONS = [
  { count: 25, label: '25 Questions', desc: 'Quick Diagnostic (30m base)' },
  { count: 50, label: '50 Questions', desc: 'Half-Length Sprint (60m base)' },
  { count: 100, label: '100 Questions', desc: 'Full IAAP Simulation (120m base)' }
];

const ACCOMMODATION_OPTIONS = [
  { id: '1x', label: 'Standard (1×)', multiplier: 1 },
  { id: '1.5x', label: '1.5× Extended Time', multiplier: 1.5 },
  { id: '2x', label: '2× Extended Time', multiplier: 2 },
  { id: 'untimed', label: 'Untimed Practice', multiplier: 0 }
];

function buildWeightedExamQuestions(certId, targetCount) {
  const blueprint = EXAM_BLUEPRINTS[certId] || EXAM_BLUEPRINTS.cpacc;
  const trackPool = getQuestionsByTrack(certId);
  if (!trackPool || trackPool.length === 0) return [];

  const chosen = [];
  const usedIds = new Set();
  const usedGroups = new Set();

  const domainEntries = Object.entries(blueprint.weights);
  let allocated = 0;

  domainEntries.forEach(([domStr, weight], idx) => {
    const domNum = Number(domStr);
    const isLast = idx === domainEntries.length - 1;
    const quota = isLast
      ? Math.max(1, targetCount - allocated)
      : Math.max(1, Math.round(targetCount * weight));
    allocated += quota;

    const domPool = trackPool.filter(q => Number(q.domain) === domNum);
    const picked = selectDiverseRoundQuestions(domPool, quota);
    for (const q of picked) {
      const grp = q.variant_group_id || q.concept_id || q.id;
      if (!usedIds.has(q.id) && !usedGroups.has(grp)) {
        usedIds.add(q.id);
        usedGroups.add(grp);
        chosen.push(q);
      }
    }
  });

  // Backfill if any domain had fewer unique items than quota
  if (chosen.length < Math.min(targetCount, trackPool.length)) {
    const remaining = trackPool.filter(q => !usedIds.has(q.id));
    const extra = selectDiverseRoundQuestions(remaining, targetCount - chosen.length);
    for (const q of extra) {
      if (chosen.length >= targetCount) break;
      chosen.push(q);
    }
  }

  // Shuffle final exam order like a real proctored exam
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
  }

  return chosen.slice(0, targetCount);
}

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function MockExamMode({ onBack, onPracticeWeakest }) {
  const [certId, setCertId] = useState('cpacc');
  const [examLength, setExamLength] = useState(25);
  const [accommodationId, setAccommodationId] = useState('1x');
  const [stage, setStage] = useState('SETUP'); // 'SETUP' | 'ACTIVE' | 'RESULTS'

  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({}); // { [questionId]: choiceId }
  const [flaggedIds, setFlaggedIds] = useState(() => new Set());
  const [timeLeftSec, setTimeLeftSec] = useState(0);
  const [totalDurationSec, setTotalDurationSec] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [results, setResults] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [pastHistory, setPastHistory] = useState(() => getLearnerProfile().mockExamHistory || []);

  const submitDialogRef = useRef(null);
  const hasGradedRef = useRef(false);
  useFocusTrap(showSubmitModal, submitDialogRef, () => setShowSubmitModal(false));

  const blueprint = EXAM_BLUEPRINTS[certId] || EXAM_BLUEPRINTS.cpacc;
  const accommodation = ACCOMMODATION_OPTIONS.find(a => a.id === accommodationId) || ACCOMMODATION_OPTIONS[0];
  const currentQ = questions[currentIndex] || null;

  const gradeExam = useCallback(() => {
    setShowSubmitModal(false);
    if (hasGradedRef.current || questions.length === 0) return;
    hasGradedRef.current = true;

    let correctCount = 0;
    const domainMap = {};
    const missedItems = [];
    const domMetaList = CERTIFICATION_DOMAINS[certId] || [];

    questions.forEach((q) => {
      const chosenId = answers[q.id] || null;
      const correctChoice = (q.choices || []).find(c => c.isCorrect);
      const isCorrect = Boolean(chosenId && correctChoice && chosenId === correctChoice.id);
      if (isCorrect) correctCount += 1;

      const dKey = Number(q.domain) || 1;
      if (!domainMap[dKey]) {
        const meta = domMetaList.find(d => Number(d.id) === dKey);
        domainMap[dKey] = {
          domain: dKey,
          name: meta ? meta.label : (q.domainName || `Domain ${dKey}`),
          correct: 0,
          total: 0
        };
      }
      domainMap[dKey].total += 1;
      if (isCorrect) domainMap[dKey].correct += 1;

      // Record every answered/unanswered question to the unified learner profile
      recordQuestionAttempt({
        question: q,
        isCorrect,
        chosenId,
        sourceMode: 'MOCK_EXAM',
        xpBonus: 0
      });

      if (!isCorrect) {
        const chosenChoice = (q.choices || []).find(c => c.id === chosenId);
        missedItems.push({
          question: q,
          chosenId,
          chosenText: chosenChoice ? chosenChoice.text : 'Unanswered',
          correctText: correctChoice ? correctChoice.text : '',
          correctId: correctChoice?.id || ''
        });
      }
    });

    const accuracyRatio = questions.length > 0 ? correctCount / questions.length : 0;
    const scaledScore = Math.round(200 + accuracyRatio * 600);
    const passed = scaledScore >= 600;
    const domainBreakdown = Object.values(domainMap)
      .sort((a, b) => a.domain - b.domain)
      .map(d => ({
        ...d,
        accuracyPct: d.total > 0 ? Math.round((d.correct / d.total) * 100) : 0
      }));
    const weakestDomain = [...domainBreakdown].sort((a, b) => a.accuracyPct - b.accuracyPct)[0] || null;

    const updatedProfile = recordMockExamResult({
      cert: certId.toUpperCase(),
      total: questions.length,
      correct: correctCount,
      scaledScore,
      passed,
      durationSec: elapsedSec
    });
    setPastHistory(updatedProfile.mockExamHistory || []);

    setResults({
      certId,
      certLabel: blueprint.label,
      total: questions.length,
      correctCount,
      accuracyPct: Math.round(accuracyRatio * 100),
      scaledScore,
      passed,
      durationSec: elapsedSec,
      domainBreakdown,
      weakestDomain,
      missedItems
    });
    setStage('RESULTS');
    setLiveAnnouncement(`Mock exam graded. Scaled score ${scaledScore} out of 800. ${passed ? 'Passing score achieved!' : 'Below 600 pass threshold.'}`);

    if (passed) {
      soundManager.playVictoryFanfare();
      fireConfetti({ particleCount: 140, spread: 85, origin: { y: 0.6 } });
    } else {
      soundManager.playClick();
    }
  }, [questions, answers, certId, blueprint.label, elapsedSec]);

  // Countdown & elapsed clock during ACTIVE exam
  useEffect(() => {
    if (stage !== 'ACTIVE') return undefined;
    const timer = setInterval(() => {
      setElapsedSec(prev => prev + 1);
      if (accommodation.multiplier > 0) {
        setTimeLeftSec(prev => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [stage, accommodation.multiplier]);

  // Auto-submit when countdown hits 0 in timed mode
  useEffect(() => {
    if (stage === 'ACTIVE' && accommodation.multiplier > 0 && totalDurationSec > 0 && timeLeftSec === 0) {
      gradeExam();
    }
  }, [stage, accommodation.multiplier, totalDurationSec, timeLeftSec, gradeExam]);

  const handleSelectChoice = useCallback((choiceId) => {
    if (!currentQ) return;
    soundManager.playClick();
    setAnswers(prev => ({ ...prev, [currentQ.id]: choiceId }));
  }, [currentQ]);

  const handleToggleFlag = useCallback(() => {
    if (!currentQ) return;
    soundManager.playClick();
    setFlaggedIds(prev => {
      const next = new Set(prev);
      if (next.has(currentQ.id)) {
        next.delete(currentQ.id);
        setLiveAnnouncement(`Unflagged question ${currentIndex + 1}.`);
      } else {
        next.add(currentQ.id);
        setLiveAnnouncement(`Flagged question ${currentIndex + 1} for review.`);
      }
      return next;
    });
  }, [currentQ, currentIndex]);

  // Keyboard shortcuts during active exam (guarded against inputs, modifiers & modals)
  useEffect(() => {
    if (stage !== 'ACTIVE' || showSubmitModal || !currentQ) return undefined;
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable) return;
      if (document.querySelector('[aria-modal="true"]')) return;

      const key = e.key.toUpperCase();
      const choices = currentQ.choices || [];
      let idx = -1;
      if (key === '1' || key === 'A') idx = 0;
      if (key === '2' || key === 'B') idx = 1;
      if (key === '3' || key === 'C') idx = 2;
      if (key === '4' || key === 'D') idx = 3;

      if (idx >= 0 && idx < choices.length) {
        e.preventDefault();
        handleSelectChoice(choices[idx].id);
      } else if (e.key === 'ArrowRight' && currentIndex < questions.length - 1) {
        e.preventDefault();
        setCurrentIndex(i => Math.min(questions.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        e.preventDefault();
        setCurrentIndex(i => Math.max(0, i - 1));
      } else if (key === 'F') {
        e.preventDefault();
        handleToggleFlag();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage, showSubmitModal, currentQ, currentIndex, questions.length, handleSelectChoice, handleToggleFlag]);

  const handleStartExam = () => {
    soundManager.playClick();
    const assembled = buildWeightedExamQuestions(certId, examLength);
    if (assembled.length === 0) return;
    const baseSec = Math.round((blueprint.baseMinutesPer100 * 60) * (assembled.length / 100));
    const allottedSec = accommodation.multiplier > 0 ? Math.round(baseSec * accommodation.multiplier) : 0;

    hasGradedRef.current = false;
    setQuestions(assembled);
    setCurrentIndex(0);
    setAnswers({});
    setFlaggedIds(new Set());
    setTotalDurationSec(allottedSec);
    setTimeLeftSec(allottedSec);
    setElapsedSec(0);
    setResults(null);
    setStage('ACTIVE');
    setLiveAnnouncement(`Started ${blueprint.label} Mock Exam with ${assembled.length} weighted questions.`);
  };

  const answeredCount = Object.keys(answers).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);

  const liveDomainProgress = useMemo(() => {
    const map = {};
    const domMetaList = CERTIFICATION_DOMAINS[certId] || [];
    questions.forEach((q) => {
      const d = Number(q.domain) || 1;
      if (!map[d]) {
        const meta = domMetaList.find(m => Number(m.id) === d);
        map[d] = { domain: d, label: meta ? meta.label : `Domain ${d}`, total: 0, answered: 0 };
      }
      map[d].total += 1;
      if (answers[q.id]) map[d].answered += 1;
    });
    return Object.values(map).sort((a, b) => a.domain - b.domain);
  }, [questions, answers, certId]);

  // ============================================================
  // VIEW 1: EXAM CONFIGURATION SETUP
  // ============================================================
  if (stage === 'SETUP') {
    const baseMins = Math.round((blueprint.baseMinutesPer100 * examLength) / 100);
    const displayTime = accommodation.multiplier === 0
      ? 'Untimed'
      : `${Math.round(baseMins * accommodation.multiplier)} minutes`;

    return (
      <div style={{ maxWidth: '1040px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBottom: '4rem' }}>
        <div className="sr-only" role="status" aria-live="polite">{liveAnnouncement}</div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <button type="button" className="btn-secondary" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to Solo Arcade</span>
          </button>
          <span style={{
            fontFamily: "'Space Mono', monospace",
            fontSize: '0.8rem',
            fontWeight: 800,
            padding: '0.3rem 0.8rem',
            borderRadius: '9999px',
            background: 'var(--bg-surface-elevated)',
            border: '2px solid var(--arcade-cyan)',
            color: 'var(--arcade-cyan)'
          }}>
            OFFICIAL IAAP DOMAIN-WEIGHTED SIMULATOR
          </span>
        </div>

        <section className="card" style={{ padding: '2rem', border: '2px solid var(--border-bright)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '0.75rem' }}>
            <GraduationCap size={34} color="var(--arcade-cyan)" aria-hidden="true" />
            <div>
              <h1 style={{ margin: 0, fontSize: '1.85rem', fontWeight: 900, fontFamily: "'Space Grotesk', sans-serif", color: 'var(--text-primary)' }}>
                Timed IAAP Mock Exam Simulator
              </h1>
              <p style={{ margin: '0.25rem 0 0 0', color: 'var(--text-secondary)', fontSize: '0.98rem' }}>
                Simulate real proctored exam pacing with official domain weights, Flag-for-Review, extended-time accommodations, and a 200–800 scaled score report.
              </p>
            </div>
          </div>

          {/* 1. Certification Blueprint */}
          <fieldset style={{ border: 'none', padding: 0, margin: '1.5rem 0' }}>
            <legend style={{ fontWeight: 800, fontSize: '0.9rem', fontFamily: "'Space Mono', monospace", color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
              1. SELECT IAAP CERTIFICATION EXAM
            </legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.85rem' }}>
              {Object.values(EXAM_BLUEPRINTS).map((bp) => {
                const active = certId === bp.id;
                const weightSummary = Object.entries(bp.weights)
                  .map(([d, w]) => `D${d}: ${Math.round(w * 100)}%`)
                  .join(' • ');
                return (
                  <button
                    key={bp.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { soundManager.playClick(); setCertId(bp.id); }}
                    style={{
                      textAlign: 'left',
                      padding: '1.15rem',
                      borderRadius: 'var(--radius-md)',
                      background: active ? 'var(--bg-surface-elevated)' : 'var(--bg-surface)',
                      border: `2px solid ${active ? 'var(--arcade-cyan)' : 'var(--border-color)'}`,
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      boxShadow: active ? '0 0 0 2px rgba(56, 189, 248, 0.25)' : 'none'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <span style={{ fontWeight: 900, fontSize: '1.15rem', color: active ? 'var(--arcade-cyan)' : 'var(--text-primary)' }}>
                        {bp.label}
                      </span>
                      {active && <CheckCircle2 size={18} color="var(--arcade-cyan)" aria-hidden="true" />}
                    </div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.45rem' }}>{bp.fullName}</div>
                    <div style={{ fontSize: '0.76rem', fontFamily: "'Space Mono', monospace", color: 'var(--arcade-green)', fontWeight: 700 }}>
                      {weightSummary}
                    </div>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* 2. Exam Length */}
          <fieldset style={{ border: 'none', padding: 0, margin: '1.5rem 0' }}>
            <legend style={{ fontWeight: 800, fontSize: '0.9rem', fontFamily: "'Space Mono', monospace", color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
              2. EXAM LENGTH
            </legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
              {LENGTH_OPTIONS.map((opt) => {
                const active = examLength === opt.count;
                return (
                  <button
                    key={opt.count}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { soundManager.playClick(); setExamLength(opt.count); }}
                    style={{
                      textAlign: 'left',
                      padding: '1rem',
                      borderRadius: 'var(--radius-md)',
                      background: active ? 'var(--bg-surface-elevated)' : 'var(--bg-surface)',
                      border: `2px solid ${active ? 'var(--arcade-green)' : 'var(--border-color)'}`,
                      color: 'var(--text-primary)',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ fontWeight: 900, fontSize: '1.05rem', color: active ? 'var(--arcade-green)' : 'var(--text-primary)' }}>
                      {opt.label}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* 3. Extended Time Accommodation */}
          <fieldset style={{ border: 'none', padding: 0, margin: '1.5rem 0' }}>
            <legend style={{ fontWeight: 800, fontSize: '0.9rem', fontFamily: "'Space Mono', monospace", color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
              3. TIMING ACCOMMODATION (WCAG 2.2.1 TIMING ADJUSTABLE)
            </legend>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
              {ACCOMMODATION_OPTIONS.map((acc) => {
                const active = accommodationId === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { soundManager.playClick(); setAccommodationId(acc.id); }}
                    className={active ? 'btn-primary' : 'btn-secondary'}
                    style={{ padding: '0.6rem 1.1rem', fontSize: '0.9rem', fontWeight: 800, minHeight: '44px' }}
                  >
                    {acc.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Summary & Launch */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
            marginTop: '1.75rem',
            paddingTop: '1.25rem',
            borderTop: '2px solid var(--border-color)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
              <Clock size={18} color="var(--arcade-yellow)" aria-hidden="true" />
              <span>
                Allotted Time: <strong style={{ color: 'var(--text-primary)' }}>{displayTime}</strong> • Pass Threshold: <strong style={{ color: 'var(--arcade-green)' }}>600 / 800</strong>
              </span>
            </div>
            <button
              type="button"
              className="btn-primary"
              onClick={handleStartExam}
              style={{ padding: '0.9rem 2rem', fontSize: '1.05rem', fontWeight: 900 }}
            >
              <span>Begin {blueprint.label} Mock Exam</span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Recent Exam History */}
        {pastHistory.length > 0 && (
          <section className="card" style={{ padding: '1.25rem 1.5rem' }} aria-label="Recent Mock Exam Attempts">
            <h2 style={{ margin: '0 0 0.75rem 0', fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Recent Mock Exam Scores
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
              {pastHistory.slice(0, 4).map((h, i) => (
                <div key={i} style={{
                  padding: '0.75rem 1rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-elevated)',
                  border: `2px solid ${h.passed ? 'var(--arcade-green)' : 'var(--border-color)'}`
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.85rem' }}>
                    <span>{h.cert} ({h.total}Q)</span>
                    <span style={{ color: h.passed ? 'var(--arcade-green)' : 'var(--arcade-yellow)' }}>
                      {h.scaledScore} / 800 {h.passed ? '✓ PASS' : ''}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                    {h.correct}/{h.total} correct • {formatClock(h.durationSec || 0)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ============================================================
  // VIEW 3: OFFICIAL SCALED SCORE REPORT (200–800)
  // ============================================================
  if (stage === 'RESULTS' && results) {
    return (
      <div style={{ maxWidth: '1040px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBottom: '4rem' }}>
        <div className="sr-only" role="status" aria-live="polite">{liveAnnouncement}</div>

        <section className="card" style={{
          padding: '2.25rem 2rem',
          border: `3px solid ${results.passed ? 'var(--arcade-green)' : 'var(--arcade-yellow)'}`,
          textAlign: 'center'
        }}>
          <div style={{ fontSize: '3.2rem', marginBottom: '0.35rem' }} aria-hidden="true">
            {results.passed ? '🎓🏆' : '📋🎯'}
          </div>
          <div style={{
            display: 'inline-block',
            padding: '0.25rem 0.9rem',
            borderRadius: '9999px',
            fontFamily: "'Space Mono', monospace",
            fontWeight: 900,
            fontSize: '0.82rem',
            background: 'var(--bg-surface-elevated)',
            border: `2px solid ${results.passed ? 'var(--arcade-green)' : 'var(--arcade-yellow)'}`,
            color: results.passed ? 'var(--arcade-green)' : 'var(--arcade-yellow)',
            marginBottom: '0.75rem'
          }}>
            {results.certLabel} MOCK EXAM • {results.passed ? 'PASSING SCORE ACHIEVED (600+)' : 'ADDITIONAL STUDY RECOMMENDED'}
          </div>

          <h1 style={{ margin: '0 0 0.5rem 0', fontSize: '2.6rem', fontWeight: 900, fontFamily: "'Space Mono', monospace", color: 'var(--text-primary)' }}>
            {results.scaledScore} <span style={{ fontSize: '1.25rem', color: 'var(--text-secondary)' }}>/ 800</span>
          </h1>
          <p style={{ margin: '0 auto 1.5rem auto', maxWidth: '640px', color: 'var(--text-secondary)', fontSize: '1rem' }}>
            You answered <strong>{results.correctCount} of {results.total}</strong> questions accurately (<strong>{results.accuracyPct}%</strong>) in <strong>{formatClock(results.durationSec)}</strong>.
            {results.passed ? ' Unlock awarded: "IAAP Exam Ready" title & 🎓 avatar!' : ' Missed items have been saved to your Missed Questions deck for instant retake.'}
          </p>

          {/* Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0.85rem' }}>
            {results.weakestDomain && typeof onPracticeWeakest === 'function' && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  soundManager.playClick();
                  onPracticeWeakest({ certTrack: results.certId, domain: results.weakestDomain.domain });
                }}
              >
                <Target size={18} aria-hidden="true" />
                <span>Practice Weakest Domain ({results.weakestDomain.name})</span>
              </button>
            )}
            <button type="button" className="btn-secondary" onClick={() => setStage('SETUP')}>
              <RotateCcw size={16} aria-hidden="true" />
              <span>Configure New Mock Exam</span>
            </button>
            <button type="button" className="btn-secondary" onClick={onBack}>
              <span>Back to Solo Hub</span>
            </button>
          </div>
        </section>

        {/* Per-Domain Readiness Bars */}
        <section className="card" style={{ padding: '1.5rem 1.75rem' }} aria-labelledby="domain-readiness-heading">
          <h2 id="domain-readiness-heading" style={{ margin: '0 0 1rem 0', fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            Domain Readiness Breakdown
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {results.domainBreakdown.map((d) => {
              const strong = d.accuracyPct >= 75;
              const mid = d.accuracyPct >= 60 && d.accuracyPct < 75;
              const barColor = strong ? 'var(--arcade-green)' : mid ? 'var(--arcade-yellow)' : 'var(--arcade-crimson)';
              return (
                <div key={d.domain} style={{
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-color)'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.45rem', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.95rem' }}>{d.name}</span>
                    <span style={{ fontFamily: "'Space Mono', monospace", fontWeight: 800, fontSize: '0.88rem', color: barColor }}>
                      {d.correct}/{d.total} ({d.accuracyPct}%)
                    </span>
                  </div>
                  <div style={{ height: '12px', borderRadius: '9999px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${d.accuracyPct}%`, background: barColor, transition: 'width 0.3s ease' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Missed Questions Review */}
        {results.missedItems.length > 0 && (
          <section className="card" style={{ padding: '1.5rem 1.75rem' }} aria-labelledby="mock-missed-heading">
            <h2 id="mock-missed-heading" style={{ margin: '0 0 1rem 0', fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Missed &amp; Unanswered Review ({results.missedItems.length})
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {results.missedItems.map((item, idx) => (
                <article key={item.question.id || idx} style={{
                  padding: '1rem 1.25rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-color)',
                  borderLeft: '4px solid var(--arcade-crimson)'
                }}>
                  <div style={{ fontSize: '0.78rem', fontFamily: "'Space Mono', monospace", color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    {item.question.domainName || `Domain ${item.question.domain}`} • {item.question.cpaccRef || results.certLabel}
                  </div>
                  <p style={{ margin: '0 0 0.65rem 0', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.98rem' }}>
                    {item.question.question}
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.5rem', marginBottom: '0.65rem', fontSize: '0.88rem' }}>
                    <div style={{ padding: '0.5rem 0.75rem', borderRadius: '6px', background: 'var(--bg-surface)', border: '1px solid var(--arcade-crimson)' }}>
                      <strong style={{ color: 'var(--arcade-crimson)' }}>Your Answer:</strong> {item.chosenText}
                    </div>
                    <div style={{ padding: '0.5rem 0.75rem', borderRadius: '6px', background: 'var(--bg-surface)', border: '1px solid var(--arcade-green)' }}>
                      <strong style={{ color: 'var(--arcade-green)' }}>Correct Answer:</strong> {item.correctText}
                    </div>
                  </div>
                  {item.question.explanation && (
                    <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                      <strong style={{ color: 'var(--arcade-cyan)' }}>BoK Rationale:</strong> {item.question.explanation}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ============================================================
  // VIEW 2: ACTIVE EXAM WORKSPACE (STITCH 2-COLUMN LAYOUT)
  // ============================================================
  const isCurrentFlagged = currentQ ? flaggedIds.has(currentQ.id) : false;
  const selectedChoiceId = currentQ ? answers[currentQ.id] : null;
  const lowTimeWarning = accommodation.multiplier > 0 && timeLeftSec > 0 && timeLeftSec <= 180;

  return (
    <div style={{ maxWidth: '1320px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '1.25rem', paddingBottom: '4rem' }}>
      <div className="sr-only" role="status" aria-live="polite">{liveAnnouncement}</div>

      {/* Top Exam HUD Bar */}
      <header
        aria-label="Mock Exam Status Bar"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          padding: '0.9rem 1.25rem',
          borderRadius: 'var(--radius-md)',
          background: 'var(--bg-surface)',
          border: '2px solid var(--border-bright)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span style={{
            padding: '0.25rem 0.75rem',
            borderRadius: '6px',
            background: 'var(--bg-surface-elevated)',
            border: '2px solid var(--arcade-cyan)',
            color: 'var(--arcade-cyan)',
            fontFamily: "'Space Mono', monospace",
            fontWeight: 900,
            fontSize: '0.82rem'
          }}>
            {blueprint.label} MOCK EXAM
          </span>
          <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
            Question {currentIndex + 1} of {questions.length}
          </span>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            ({answeredCount} answered • {flaggedIds.size} flagged)
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div
            aria-label={accommodation.multiplier > 0 ? `Time remaining ${formatClock(timeLeftSec)}` : 'Untimed mode'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.35rem 0.85rem',
              borderRadius: '8px',
              background: 'var(--bg-surface-elevated)',
              border: `2px solid ${lowTimeWarning ? 'var(--arcade-crimson)' : 'var(--border-color)'}`,
              fontFamily: "'Space Mono', monospace",
              fontWeight: 900,
              fontSize: '0.98rem',
              color: lowTimeWarning ? 'var(--arcade-crimson)' : 'var(--text-primary)'
            }}
          >
            <Clock size={16} aria-hidden="true" />
            <span>{accommodation.multiplier > 0 ? formatClock(timeLeftSec) : 'UNTIMED'}</span>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>({accommodation.id})</span>
          </div>

          <button
            type="button"
            className="btn-secondary"
            aria-pressed={isCurrentFlagged}
            onClick={handleToggleFlag}
            style={{
              minHeight: '44px',
              borderColor: isCurrentFlagged ? 'var(--arcade-yellow)' : undefined,
              color: isCurrentFlagged ? 'var(--arcade-yellow)' : undefined
            }}
          >
            <Flag size={16} aria-hidden="true" />
            <span>{isCurrentFlagged ? 'Flagged ⚑' : 'Flag (F)'}</span>
          </button>

          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowSubmitModal(true)}
            style={{ minHeight: '44px', fontWeight: 900 }}
          >
            <ShieldCheck size={16} aria-hidden="true" />
            <span>Submit Exam</span>
          </button>
        </div>
      </header>

      {/* Two-Column Stitch Workspace (responsive collapse < 900px for WCAG 1.4.10 Reflow) */}
      <div className="mock-exam-workspace">
        {/* Left: Question Card */}
        {currentQ && (
          <section className="card" style={{ padding: '1.75rem 2rem', border: '2px solid var(--border-color)' }} aria-label="Active Exam Question">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
              <span style={{
                padding: '0.2rem 0.7rem',
                borderRadius: '9999px',
                background: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-bright)',
                color: 'var(--arcade-cyan)',
                fontSize: '0.8rem',
                fontWeight: 800
              }}>
                {currentQ.domainName || `Domain ${currentQ.domain}`}
              </span>
              {isCurrentFlagged && (
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--arcade-yellow)', fontFamily: "'Space Mono', monospace" }}>
                  ⚑ FLAGGED FOR REVIEW
                </span>
              )}
            </div>

            <h2 className="question-stem" style={{ fontSize: '1.35rem', fontWeight: 700, lineHeight: 1.5, color: 'var(--text-primary)', margin: '0 0 1.5rem 0' }}>
              {currentQ.question}
            </h2>

            {/* Choices */}
            <div role="radiogroup" aria-label="Answer choices" style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', marginBottom: '1.75rem' }}>
              {(currentQ.choices || []).map((choice, idx) => {
                const isSelected = selectedChoiceId === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectChoice(choice.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem',
                      width: '100%',
                      textAlign: 'left',
                      padding: '1rem 1.2rem',
                      minHeight: '56px',
                      borderRadius: 'var(--radius-md)',
                      background: isSelected ? 'var(--bg-surface-elevated)' : 'var(--bg-surface)',
                      border: `2px solid ${isSelected ? 'var(--arcade-cyan)' : 'var(--border-color)'}`,
                      boxShadow: isSelected ? '0 0 0 2px rgba(56, 189, 248, 0.25)' : 'none',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      fontSize: '1rem',
                      fontWeight: isSelected ? 700 : 500,
                      lineHeight: 1.45
                    }}
                  >
                    <span style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '8px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      fontFamily: "'Space Mono', monospace",
                      fontWeight: 900,
                      background: isSelected ? 'var(--arcade-cyan)' : 'var(--bg-surface-elevated)',
                      color: isSelected ? 'var(--on-arcade-cyan, #090d16)' : 'var(--text-primary)',
                      border: '1px solid var(--border-color)'
                    }}>
                      {choice.id || String.fromCharCode(65 + idx)}
                    </span>
                    <span style={{ flex: 1 }}>{choice.text}</span>
                    {isSelected && <CheckCircle2 size={20} color="var(--arcade-cyan)" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            {/* Footer Prev/Next */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={currentIndex === 0}
                onClick={() => { soundManager.playClick(); setCurrentIndex(i => Math.max(0, i - 1)); }}
                style={{ minHeight: '44px' }}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Previous</span>
              </button>

              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontFamily: "'Space Mono', monospace" }}>
                Keys: 1–4 select • ←/→ move • F flag
              </span>

              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => { soundManager.playClick(); setCurrentIndex(i => Math.min(questions.length - 1, i + 1)); }}
                  style={{ minHeight: '44px' }}
                >
                  <span>Next Question</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setShowSubmitModal(true)}
                  style={{ minHeight: '44px' }}
                >
                  <span>Finish &amp; Grade Exam</span>
                  <Award size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </section>
        )}

        {/* Right: Navigator Grid & Domain Progress */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }} aria-label="Question Navigator">
          <div className="card" style={{ padding: '1.15rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 900, fontFamily: "'Space Mono', monospace", color: 'var(--text-primary)' }}>
                QUESTION NAVIGATOR
              </h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {answeredCount}/{questions.length}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0.4rem', marginBottom: '0.85rem' }}>
              {questions.map((q, idx) => {
                const isCurr = idx === currentIndex;
                const isAns = Boolean(answers[q.id]);
                const isFlag = flaggedIds.has(q.id);
                const statusText = isFlag ? 'flagged' : isAns ? 'answered' : 'unanswered';
                const symbol = isFlag ? '⚑' : isAns ? '✓' : isCurr ? '●' : '○';
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => { soundManager.playClick(); setCurrentIndex(idx); }}
                    aria-label={`Question ${idx + 1}, ${statusText}${isCurr ? ', current' : ''}`}
                    aria-current={isCurr ? 'step' : undefined}
                    style={{
                      minHeight: '44px',
                      borderRadius: '6px',
                      border: `2px solid ${isCurr ? 'var(--arcade-cyan)' : isFlag ? 'var(--arcade-yellow)' : isAns ? 'var(--arcade-green)' : 'var(--border-color)'}`,
                      background: isCurr ? 'var(--arcade-cyan)' : 'var(--bg-surface-elevated)',
                      color: isCurr ? 'var(--on-arcade-cyan, #090d16)' : 'var(--text-primary)',
                      fontFamily: "'Space Mono', monospace",
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      lineHeight: 1.1
                    }}
                  >
                    <span>{idx + 1}</span>
                    <span aria-hidden="true" style={{ fontSize: '0.68rem' }}>{symbol}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              <span>● Current</span>
              <span>✓ Answered</span>
              <span>⚑ Flagged</span>
              <span>○ Open</span>
            </div>
          </div>

          <div className="card" style={{ padding: '1.15rem' }}>
            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '0.9rem', fontWeight: 900, fontFamily: "'Space Mono', monospace", color: 'var(--text-primary)' }}>
              DOMAIN COVERAGE
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {liveDomainProgress.map((dp) => (
                <div key={dp.domain}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '0.2rem' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Domain {dp.domain}</span>
                    <span style={{ fontFamily: "'Space Mono', monospace", fontWeight: 800, color: 'var(--text-primary)' }}>
                      {dp.answered}/{dp.total}
                    </span>
                  </div>
                  <div style={{ height: '7px', borderRadius: '9999px', background: 'var(--bg-surface-elevated)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${dp.total > 0 ? Math.round((dp.answered / dp.total) * 100) : 0}%`, background: 'var(--arcade-cyan)' }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Focus-Trapped Submit Exam Confirmation Alertdialog */}
      {showSubmitModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(2, 6, 23, 0.78)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div
            ref={submitDialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="submit-exam-title"
            aria-describedby="submit-exam-desc"
            className="card"
            style={{ maxWidth: '480px', width: '100%', padding: '1.75rem', border: '2px solid var(--arcade-cyan)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem' }}>
              <AlertTriangle size={24} color="var(--arcade-yellow)" aria-hidden="true" />
              <h2 id="submit-exam-title" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                Submit {blueprint.label} Mock Exam?
              </h2>
            </div>
            <p id="submit-exam-desc" style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: 1.55, marginBottom: '1.25rem' }}>
              You have answered <strong>{answeredCount}</strong> of <strong>{questions.length}</strong> questions
              {unansweredCount > 0 ? ` (${unansweredCount} unanswered)` : ''}
              {flaggedIds.size > 0 ? ` and ${flaggedIds.size} flagged for review` : ''}.
              Unanswered questions are scored as incorrect.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" onClick={() => setShowSubmitModal(false)}>
                Keep Reviewing
              </button>
              <button type="button" className="btn-primary" onClick={gradeExam}>
                Grade My Exam Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
