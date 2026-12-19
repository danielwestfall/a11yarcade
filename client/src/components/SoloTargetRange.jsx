// Solo Target Range: Classic Kahoot Clash in the arena. Each question's answers stand around you
// as targets. Blast the right one fast for a speed bonus. Number keys still answer directly.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ArenaLiveRegions, ArenaSettings, TargetRangeBoard, useArena } from '../arena';
import { CERTIFICATION_TRACKS, getQuestionsByTrack, selectDiverseRoundQuestions } from '../utils/questionBanks';
import { recordQuestionAttempt } from '../utils/learnerProfile';
import { createArmingGuard } from '../arena/arming';

const ROUND_SIZE = 8;
const TIME_LIMIT = 30; // seconds per question
const BASE_POINTS = 500;
const SPEED_POINTS = 500;

export default function SoloTargetRange({ onBack }) {
  const arena = useArena();
  const { announcer, audio, settings, setSettings } = arena;
  const [track, setTrack] = useState('all');
  const [questions, setQuestions] = useState(() => selectDiverseRoundQuestions(getQuestionsByTrack('all'), ROUND_SIZE));
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState('ready'); // ready | question | reveal | done
  const [result, setResult] = useState(null);
  const [score, setScore] = useState(0);
  const [right, setRight] = useState(0);
  const [streak, setStreak] = useState(0);
  const [timeLeft, setTimeLeft] = useState(TIME_LIMIT);
  const startRef = useRef(0);
  const nextBtnRef = useRef(null);
  const startBtnRef = useRef(null);
  const nextGuard = useRef(createArmingGuard(500));

  const q = questions[index];

  const start = (t = track) => {
    const qs = selectDiverseRoundQuestions(getQuestionsByTrack(t), ROUND_SIZE);
    setQuestions(qs);
    setIndex(0);
    setScore(0);
    setRight(0);
    setStreak(0);
    setResult(null);
    setPhase('question');
    startRef.current = performance.now();
    setTimeLeft(TIME_LIMIT);
  };

  // Question timer
  useEffect(() => {
    if (phase !== 'question') return undefined;
    const id = setInterval(() => {
      const left = Math.max(0, TIME_LIMIT - Math.floor((performance.now() - startRef.current) / 1000));
      setTimeLeft(left);
      if (left === 10) announcer.say('10 seconds left.');
    }, 250);
    return () => clearInterval(id);
  }, [phase, index, announcer]);

  const reveal = useCallback((choiceId) => {
    if (phase !== 'question' || !q) return;
    const correctId = q.correctAnswer || q.choices.find((c) => c.isCorrect)?.id;
    const chosen = q.choices.find((c) => c.id === choiceId);
    const correct = choiceId === correctId;
    const secs = (performance.now() - startRef.current) / 1000;
    const pts = correct ? Math.round(BASE_POINTS + SPEED_POINTS * Math.max(0, 1 - secs / TIME_LIMIT)) : 0;
    const rightChoice = q.choices.find((c) => c.id === correctId);
    const rightText = String(rightChoice?.text || '').replace(/[.\s]+$/, '');
    setScore((s) => s + pts);
    if (correct) { setRight((r) => r + 1); setStreak((s) => s + 1); audio.fix(); } else { setStreak(0); audio.hurt(); }
    try { recordQuestionAttempt({ question: q, isCorrect: correct, chosenId: choiceId, chosenText: chosen?.text, sourceMode: 'TARGET_RANGE' }); } catch { /* ignore */ }
    const msg = choiceId === null
      ? `Time's up. The answer was ${rightText}.`
      : correct ? `Correct! Plus ${pts} points.` : `Not quite. The answer was ${rightText}.`;
    setResult({ correct, pts, msg, explanation: q.explanation, ref: q.cpaccRef || q.citation || '' });
    setPhase('reveal');
    nextGuard.current.open();
    announcer.say(`${msg} ${q.explanation || ''}`, { urgent: true });
  }, [announcer, audio, phase, q]);

  useEffect(() => { if (phase === 'question' && timeLeft === 0) reveal(null); }, [phase, timeLeft, reveal]);
  useEffect(() => { if (phase === 'reveal') nextBtnRef.current?.focus(); }, [phase]);

  const next = () => {
    if (!nextGuard.current.accept()) return;
    if (index + 1 >= questions.length) {
      setPhase('done');
      announcer.say(`Round over. ${right} of ${questions.length} right, ${score} points.`, { urgent: true });
      setTimeout(() => startBtnRef.current?.focus(), 0);
      return;
    }
    setIndex((i) => i + 1);
    setResult(null);
    setPhase('question');
    startRef.current = performance.now();
    setTimeLeft(TIME_LIMIT);
  };

  return (
    <div className="card" style={{ maxWidth: '1100px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <ArenaLiveRegions politeRef={arena.politeRef} assertiveRef={arena.assertiveRef} />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <button type="button" className="arena__btn" onClick={onBack}><ArrowLeft size={18} aria-hidden="true" /> Back to the solo arcade</button>
        <p style={{ margin: 0, fontWeight: 700 }}>
          Score: {score} · Right: {right} · Streak: {streak}
          {phase === 'question' && <> · Question {index + 1} of {questions.length} · {timeLeft}s</>}
        </p>
      </div>
      <div>
        <h2 style={{ margin: '0 0 0.25rem' }}>Target Range</h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          Classic Kahoot Clash, blaster style. The answers stand around you as targets. Aim, follow the sonar and blast the right one.
          The faster you hit it, the more points you get. Number keys 1 to 4 still answer straight away.
        </p>
      </div>

      {(phase === 'ready' || phase === 'done') && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
          {phase === 'done' && (
            <p role="status" style={{ width: '100%', margin: 0, fontWeight: 800, fontSize: '1.15rem' }}>
              Round over: {right} of {questions.length} right, {score} points.
            </p>
          )}
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontWeight: 700 }}>
            Exam track
            <select value={track} onChange={(e) => setTrack(e.target.value)} style={{ font: 'inherit', minHeight: '44px' }}>
              {CERTIFICATION_TRACKS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <button ref={startBtnRef} type="button" className="arena__btn arena__btn--fire" onClick={() => start(track)}>
            {phase === 'done' ? 'Play another round' : 'Start the range'}
          </button>
        </div>
      )}

      {phase === 'question' && q && (
        <>
          <p style={{ fontWeight: 800, fontSize: '1.15rem', margin: 0 }}>{q.question}</p>
          <TargetRangeBoard
            questionId={q.id}
            questionText={q.question}
            choices={q.choices.map((c) => ({ id: c.id, text: c.text, shape: c.shape }))}
            onAnswer={reveal}
            arena={arena}
          />
        </>
      )}

      {phase === 'reveal' && result && (
        <section aria-labelledby="tr-result" style={{ border: `3px solid ${result.correct ? '#10b981' : '#f87171'}`, borderRadius: 'var(--radius-md)', padding: '1rem' }}>
          <h3 id="tr-result" style={{ margin: '0 0 0.4rem' }}>{result.correct ? '✔ ' : '✖ '}{result.msg}</h3>
          {result.explanation && <p style={{ margin: '0 0 0.4rem' }}>{result.explanation}</p>}
          {result.ref && <p style={{ margin: '0 0 0.75rem', color: 'var(--text-secondary)' }}><em>{result.ref}</em></p>}
          <button
            ref={nextBtnRef}
            type="button"
            className="arena__btn arena__btn--fire"
            onPointerDown={() => nextGuard.current.press()}
            onKeyDown={(e) => { if (!e.repeat) nextGuard.current.press(); }}
            onClick={next}
          >
            {index + 1 >= questions.length ? 'See your score' : 'Next question'}
          </button>
        </section>
      )}

      <ArenaSettings settings={settings} setSettings={setSettings} idPrefix="tr" />
    </div>
  );
}
