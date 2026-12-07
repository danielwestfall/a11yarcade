import React, { useState, useEffect, useRef, useCallback } from 'react';
import { fireConfetti } from '../utils/confetti';
import { RotateCcw, ArrowRight } from 'lucide-react';
import { soundManager } from '../utils/sound';
import GameArtBanner from './GameArtBanner';
import { getQuestionsByTrack, selectDiverseRoundQuestions } from '../utils/questionBanks';
import { recordQuestionAttempt } from '../utils/learnerProfile';
import CoachFeedbackCard from './CoachFeedbackCard';
import QuestionMascotCompanion from './QuestionMascotCompanion';
import ThemeMascotBanner from './ThemeMascotBanner';

function shufflePool(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const BOTS = [
  { id: 'bot-1', nickname: 'Ada Alt-Text', avatar: '🤖', specialtyDomain: 2 },
  { id: 'bot-2', nickname: 'Devin Div', avatar: '👾', specialtyDomain: 1 },
  { id: 'bot-3', nickname: 'Jordan Juris', avatar: '⚖️', specialtyDomain: 3 }
];

const SHAPE_ICONS = {
  triangle: '▲',
  diamond: '◆',
  circle: '●',
  square: '■'
};

export default function SoloHotPotato({ onBack }) {
  const [certTrack, setCertTrack] = useState('all');
  const [roundIndex, setRoundIndex] = useState(0);
  const [questions, setQuestions] = useState(() => selectDiverseRoundQuestions(getQuestionsByTrack('all'), 5));
  const [gameState, setGameState] = useState('TEASER'); // TEASER, QUESTION, SETTLEMENT, PODIUM
  const [timerLeft, setTimerLeft] = useState(20);
  const [scores, setScores] = useState({ player: 0, 'bot-1': 0, 'bot-2': 0, 'bot-3': 0 });
  const [hotSeatStreak, setHotSeatStreak] = useState(0);
  const [hotSeatPlayer, setHotSeatPlayer] = useState('player'); // 'player', 'bot-1', 'bot-2', 'bot-3'
  const [delegates, setDelegates] = useState([]); // [{ id, nickname, avatar }]
 // 'TAKE' | 'PASS'
  const [selectedChoice, setSelectedChoice] = useState(null);
  const [settlementInfo, setSettlementInfo] = useState(null);
  const delegateTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (delegateTimerRef.current) clearTimeout(delegateTimerRef.current);
    };
  }, []);

  const handleTrackChange = (trackId) => {
    if (delegateTimerRef.current) clearTimeout(delegateTimerRef.current);
    soundManager.playClick();
    setCertTrack(trackId);
    setQuestions(selectDiverseRoundQuestions(getQuestionsByTrack(trackId), 5));
    setRoundIndex(0);
    setScores({ player: 0, 'bot-1': 0, 'bot-2': 0, 'bot-3': 0 });
    setHotSeatStreak(0);
    setHotSeatPlayer('player');
    setDelegates([]);
    setSelectedChoice(null);
    setSettlementInfo(null);
    setTimerLeft(20);
    setGameState('TEASER');
  };

  const currentQ = questions[roundIndex];

  const settleBotDelegates = useCallback((draftedBots, actorId = 'player') => {
    if (!currentQ || draftedBots.length < 2) return;
    const correctA = Math.random() < (draftedBots[0].specialtyDomain === currentQ.domain ? 0.75 : 0.45);
    const correctB = Math.random() < (draftedBots[1].specialtyDomain === currentQ.domain ? 0.75 : 0.45);

    let outcomeType = '';
    let dividend = 0;
    const correctCount = (correctA ? 1 : 0) + (correctB ? 1 : 0);

    if (correctCount === 2) {
      outcomeType = 'BOTH_CORRECT';
      setScores(prev => ({
        ...prev,
        [actorId]: (prev[actorId] || 0) + 100,
        [draftedBots[0].id]: (prev[draftedBots[0].id] || 0) + 50,
        [draftedBots[1].id]: (prev[draftedBots[1].id] || 0) + 50
      }));
      soundManager.playCorrect();
    } else if (correctCount === 1) {
      outcomeType = 'ONE_CORRECT';
      const winner = correctA ? draftedBots[0].id : draftedBots[1].id;
      setScores(prev => ({
        ...prev,
        [actorId]: (prev[actorId] || 0) + 50,
        [winner]: (prev[winner] || 0) + 50
      }));
      soundManager.playTick(1);
    } else {
      outcomeType = 'NEITHER_CORRECT';
      dividend = 100;
      const allIds = ['player', ...BOTS.map(b => b.id)];
      const spectatorId = allIds.find(id => id !== actorId && !draftedBots.some(d => d.id === id)) || 'player';
      setScores(prev => ({
        ...prev,
        [actorId]: Math.max(0, (prev[actorId] || 0) - 20),
        [spectatorId]: (prev[spectatorId] || 0) + 100
      }));
      soundManager.playCoinShower();
    }

    const actorLabel = actorId === 'player' ? 'You' : (BOTS.find(b => b.id === actorId)?.nickname || 'Hot Seat Bot');
    setSettlementInfo({
      outcomeType,
      actor: actorLabel,
      delA: { name: draftedBots[0].nickname, correct: correctA },
      delB: { name: draftedBots[1].nickname, correct: correctB },
      dividend,
      explanation: currentQ.explanation
    });
    setGameState('SETTLEMENT');
  }, [currentQ]);

  const settleDelegatesOutcome = useCallback((playerCorrect, otherCorrect, otherDel) => {
    if (!currentQ) return;
    const correctCount = (playerCorrect ? 1 : 0) + (otherCorrect ? 1 : 0);
    const hotSeatBot = hotSeatPlayer;
    let dividend = 0;

    if (correctCount === 2) {
      setScores(prev => ({
        ...prev,
        [hotSeatBot]: (prev[hotSeatBot] || 0) + 100,
        player: prev.player + 50,
        ...(otherDel ? { [otherDel.id]: (prev[otherDel.id] || 0) + 50 } : {})
      }));
      soundManager.playCorrect();
    } else if (correctCount === 1) {
      setScores(prev => ({
        ...prev,
        [hotSeatBot]: (prev[hotSeatBot] || 0) + 50,
        player: playerCorrect ? prev.player + 50 : prev.player,
        ...(otherDel ? { [otherDel.id]: otherCorrect ? (prev[otherDel.id] || 0) + 50 : (prev[otherDel.id] || 0) } : {})
      }));
      soundManager.playTick(1);
    } else {
      dividend = 100;
      const spectatorBot = BOTS.find(b => b.id !== hotSeatBot && b.id !== otherDel?.id);
      setScores(prev => ({
        ...prev,
        [hotSeatBot]: Math.max(0, (prev[hotSeatBot] || 0) - 20),
        ...(spectatorBot ? { [spectatorBot.id]: (prev[spectatorBot.id] || 0) + 100 } : {})
      }));
      soundManager.playCoinShower();
    }

    setSettlementInfo({
      outcomeType: correctCount === 2 ? 'BOTH_CORRECT' : correctCount === 1 ? 'ONE_CORRECT' : 'NEITHER_CORRECT',
      actor: BOTS.find(b => b.id === hotSeatBot)?.nickname || 'Hot Seat Bot',
      delA: { name: 'You', correct: playerCorrect },
      delB: { name: otherDel?.nickname || 'Bot Delegate', correct: otherCorrect },
      dividend,
      explanation: currentQ.explanation
    });
    setGameState('SETTLEMENT');
  }, [currentQ, hotSeatPlayer]);

  const handleBotDecision = useCallback(() => {
    if (!currentQ) return;
    const bot = BOTS.find(b => b.id === hotSeatPlayer);
    if (!bot) return;
    const isSpecialty = bot.specialtyDomain === currentQ.domain;
    const takes = isSpecialty ? Math.random() < 0.65 : Math.random() < 0.35;

    if (takes) {
      soundManager.playClick();
      const isCorrect = Math.random() < (isSpecialty ? 0.8 : 0.45);
      const delta = isCorrect ? 100 : -50;
      setScores(prev => ({ ...prev, [bot.id]: Math.max(0, prev[bot.id] + delta) }));
      setSettlementInfo({
        outcomeType: isCorrect ? 'SOLO_CORRECT' : 'SOLO_WRONG',
        actor: bot.nickname,
        delta,
        explanation: currentQ.explanation
      });
      setGameState('SETTLEMENT');
    } else {
      soundManager.playSlotSpin();
      const otherRoster = [
        { id: 'player', nickname: 'You (Player)', avatar: '👤' },
        ...BOTS.filter(b => b.id !== hotSeatPlayer)
      ];
      const drafted = shufflePool(otherRoster).slice(0, 2);
      setDelegates(drafted);
      soundManager.playDraftAlert();

      const playerDrafted = drafted.some(d => d.id === 'player');
      if (playerDrafted) {
        setGameState('QUESTION');
        setTimerLeft(45);
      } else {
        // Player is a spectator this round — simulate bot delegates directly
        if (delegateTimerRef.current) clearTimeout(delegateTimerRef.current);
        delegateTimerRef.current = setTimeout(() => {
          settleBotDelegates(drafted, bot.id);
        }, 1600);
      }
    }
  }, [currentQ, hotSeatPlayer, settleBotDelegates]);

  const handlePlayerAction = useCallback((action) => {
    soundManager.playClick();

    if (action === 'TAKE') {
      setGameState('QUESTION');
      setTimerLeft(30);
    } else {
      setHotSeatStreak(0);
      soundManager.playSlotSpin();
      const draftedBots = shufflePool(BOTS).slice(0, 2);
      setDelegates(draftedBots);

      if (delegateTimerRef.current) clearTimeout(delegateTimerRef.current);
      delegateTimerRef.current = setTimeout(() => {
        settleBotDelegates(draftedBots, 'player');
      }, 2000);
    }
  }, [settleBotDelegates]);

  const handlePlayerAnswer = useCallback((choiceId) => {
    if (!currentQ) return;
    setSelectedChoice(choiceId);
    soundManager.playClick();

    const correct = currentQ.choices.find(c => c.isCorrect);
    const isCorrect = Boolean(correct && correct.id === choiceId);
    recordQuestionAttempt({ question: currentQ, isCorrect, chosenId: choiceId, sourceMode: 'SOLO_HOT_POTATO' });

    if (hotSeatPlayer === 'player') {
      const nextStreak = isCorrect ? hotSeatStreak + 1 : 0;
      const heroBonus = isCorrect && nextStreak >= 2 ? 50 : 0;
      const delta = isCorrect ? 100 + heroBonus : -50;
      setHotSeatStreak(nextStreak);
      setScores(prev => ({ ...prev, player: Math.max(0, prev.player + delta) }));
      setSettlementInfo({
        outcomeType: isCorrect ? 'SOLO_CORRECT' : 'SOLO_WRONG',
        actor: 'You',
        delta,
        heroBonus,
        hotSeatStreak: nextStreak,
        explanation: currentQ.explanation
      });
      setGameState('SETTLEMENT');
      soundManager.playCoachFeedback(isCorrect);
    } else {
      const otherDel = delegates.find(d => d.id !== 'player');
      const otherBotSpecialty = otherDel ? BOTS.find(b => b.id === otherDel.id)?.specialtyDomain === currentQ.domain : false;
      const otherBotCorrect = Math.random() < (otherBotSpecialty ? 0.75 : 0.45);
      settleDelegatesOutcome(isCorrect, otherBotCorrect, otherDel);
    }
  }, [currentQ, hotSeatPlayer, delegates, settleDelegatesOutcome, hotSeatStreak]);

  // Countdown timer for both TEASER and QUESTION phases (no side effects inside state updaters)
  useEffect(() => {
    if (gameState !== 'TEASER' && gameState !== 'QUESTION') return undefined;
    if (timerLeft <= 0) {
      if (gameState === 'TEASER') {
        if (hotSeatPlayer === 'player') {
          handlePlayerAction('PASS');
        } else {
          handleBotDecision();
        }
      } else if (gameState === 'QUESTION') {
        handlePlayerAnswer(null);
      }
      return undefined;
    }

    const timeout = setTimeout(() => {
      setTimerLeft(t => Math.max(0, t - 1));
    }, 1000);
    return () => clearTimeout(timeout);
  }, [gameState, timerLeft, hotSeatPlayer, handlePlayerAction, handleBotDecision, handlePlayerAnswer]);

  // If a Bot is in Hot Seat, let bot decide after 2.5 seconds
  useEffect(() => {
    if (gameState === 'TEASER' && hotSeatPlayer !== 'player') {
      const timer = setTimeout(() => {
        handleBotDecision();
      }, 2500);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [gameState, hotSeatPlayer, handleBotDecision]);

  // Keyboard shortcuts: T/P during player Hot Seat teaser; 1-4 or A-D during Question (modifier & modal guarded)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) || e.target?.isContentEditable) return;
      if (document.querySelector('[aria-modal="true"]')) return;

      const key = e.key.toUpperCase();
      if (gameState === 'TEASER' && hotSeatPlayer === 'player') {
        if (key === 'T') {
          e.preventDefault();
          handlePlayerAction('TAKE');
        } else if (key === 'P') {
          e.preventDefault();
          handlePlayerAction('PASS');
        }
      } else if (gameState === 'QUESTION' && currentQ && !selectedChoice) {
        const idx = ['1', '2', '3', '4'].indexOf(key) !== -1
          ? ['1', '2', '3', '4'].indexOf(key)
          : ['A', 'B', 'C', 'D'].indexOf(key);
        const choice = idx >= 0 ? currentQ.choices?.[idx] : null;
        if (choice) {
          e.preventDefault();
          handlePlayerAnswer(choice.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, hotSeatPlayer, currentQ, selectedChoice, handlePlayerAction, handlePlayerAnswer]);

  const handleNextRound = () => {
    soundManager.playClick();
    if (roundIndex >= questions.length - 1) {
      setGameState('PODIUM');
      soundManager.playFanfare();
      fireConfetti({ particleCount: 120 });
    } else {
      setRoundIndex(r => r + 1);
      const roster = ['player', 'bot-1', 'bot-2', 'bot-3'];
      setHotSeatPlayer(roster[(roundIndex + 1) % roster.length]);
      setGameState('TEASER');
      setTimerLeft(20);
      setSelectedChoice(null);
      setSettlementInfo(null);
    }
  };

  if (!currentQ) return <div className="card">Loading simulated session...</div>;

  const currentHotSeatObj = hotSeatPlayer === 'player'
    ? { nickname: 'You (Player)', avatar: '👤' }
    : BOTS.find(b => b.id === hotSeatPlayer);

  return (
    <div style={{ maxWidth: '850px', margin: '0 auto', width: '100%' }}>
      <GameArtBanner mode="HOT_POTATO" title="🥔 Solo Hot Potato Syndicate" subtitle="DELEGATE ROULETTE • PASS THE TICKET OR BANK THE DIVIDEND" accent="#f59e0b" compact={true} />
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem', background: 'var(--bg-surface)', padding: '0.75rem 1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <span style={{ fontSize: '1.5rem' }} aria-hidden="true">🥔🤖</span>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0 }}>Solo Hot Potato (AI Study Peers)</h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Round {roundIndex + 1} of {questions.length} • Track: {certTrack.toUpperCase()}</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <select
            id="solo-hp-track-select"
            name="solo-hp-track-select"
            aria-label="Filter certification exam track"
            className="input-field"
            value={certTrack}
            onChange={(e) => handleTrackChange(e.target.value)}
            style={{ width: 'auto', minHeight: '44px', padding: '0.35rem 0.7rem', fontSize: '0.82rem' }}
          >
            <option value="all">🌟 All IAAP Tracks</option>
            <option value="cpacc">📘 CPACC</option>
            <option value="was">💻 WAS</option>
            <option value="ads">📄 ADS</option>
          </select>

          <button
            type="button"
            onClick={onBack}
            style={{ background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', padding: '0.35rem 0.8rem', borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: '0.85rem' }}
          >
            Exit Practice
          </button>
        </div>
      </div>

      {/* Roster & Scores Bar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', marginBottom: '1.5rem' }}>
        {[
          { id: 'player', nickname: 'You', avatar: '👤', score: scores.player },
          { id: 'bot-1', nickname: 'Ada Alt-Text', avatar: '🤖', score: scores['bot-1'] },
          { id: 'bot-2', nickname: 'Devin Div', avatar: '👾', score: scores['bot-2'] },
          { id: 'bot-3', nickname: 'Jordan Juris', avatar: '⚖️', score: scores['bot-3'] }
        ].map(p => (
          <div
            key={p.id}
            style={{
              background: hotSeatPlayer === p.id ? 'rgba(245, 158, 11, 0.2)' : 'var(--bg-surface-elevated)',
              border: `2px solid ${hotSeatPlayer === p.id ? '#f59e0b' : 'var(--border-color)'}`,
              padding: '0.6rem 0.75rem',
              borderRadius: 'var(--radius-sm)',
              textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '1.4rem' }}>{p.avatar}</div>
            <div style={{ fontSize: '0.85rem', fontWeight: 800, color: hotSeatPlayer === p.id ? '#fbbf24' : '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {p.nickname}
            </div>
            <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#38bdf8' }}>
              {p.score} pts
            </div>
          </div>
        ))}
      </div>

      {/* ==================================================== */}
      {/* 1. TEASER VIEW */}
      {/* ==================================================== */}
      {gameState === 'TEASER' && (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <div style={{ display: 'inline-block', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid #f59e0b', color: '#f59e0b', padding: '0.4rem 1.2rem', borderRadius: '9999px', fontWeight: 800, fontSize: '0.85rem', marginBottom: '1rem' }}>
            HOT SEAT: {currentHotSeatObj?.nickname} • 100 Points Base
          </div>

          <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>{currentHotSeatObj?.avatar}</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 900, marginBottom: '1.5rem' }}>
            {currentHotSeatObj?.nickname} is in the Hot Seat!
          </div>

          <div style={{ background: 'var(--bg-surface-elevated)', border: '2px solid #38bdf8', padding: '1.75rem', borderRadius: 'var(--radius-lg)', marginBottom: '1.5rem' }}>
            <div style={{ fontSize: '0.85rem', color: '#38bdf8', fontWeight: 800, textTransform: 'uppercase', marginBottom: '0.5rem' }}>
              Concept Topic Cue:
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#ffffff' }}>
              {currentQ.topic || currentQ.domainName}
            </div>
          </div>

          <QuestionMascotCompanion question={currentQ} compact={true} />

          {hotSeatPlayer === 'player' ? (
            <div>
              <p style={{ color: '#94a3b8', marginBottom: '1.25rem', fontSize: '0.95rem' }}>
                You have {timerLeft}s to make your call:
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', maxWidth: '500px', margin: '0 auto' }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ background: '#059669', borderColor: '#10b981', padding: '1rem' }}
                  onClick={() => handlePlayerAction('TAKE')}
                >
                  TAKE ALONE (+100 / -50)
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ background: '#d97706', borderColor: '#f59e0b', padding: '1rem' }}
                  onClick={() => handlePlayerAction('PASS')}
                >
                  PASS TO BOTS
                </button>
              </div>
            </div>
          ) : (
            <div style={{ background: 'rgba(56, 189, 248, 0.1)', border: '1px solid #38bdf8', padding: '1rem', borderRadius: 'var(--radius-md)', maxWidth: '500px', margin: '0 auto' }}>
              <p style={{ margin: 0, color: '#f8fafc' }}>
                🤖 {currentHotSeatObj?.nickname} is analyzing the concept...
              </p>
            </div>
          )}
        </div>
      )}

      {/* ==================================================== */}
      {/* 2. QUESTION VIEW */}
      {/* ==================================================== */}
      {gameState === 'QUESTION' && (
        <div>
          <QuestionMascotCompanion question={currentQ} compact={true} />
          <div className="card" style={{ marginBottom: '1.25rem', textAlign: 'center' }}>
            <h3 className="question-stem" style={{ fontSize: '1.35rem', fontWeight: 700, lineHeight: 1.45 }}>
              {currentQ.question}
            </h3>
          </div>

          {/* Choices */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
            {currentQ.choices.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => handlePlayerAnswer(c.id)}
                style={{
                  padding: '1.25rem',
                  borderRadius: 'var(--radius-md)',
                  background: selectedChoice === c.id ? '#38bdf8' : 'var(--bg-surface-elevated)',
                  color: selectedChoice === c.id ? '#000000' : '#ffffff',
                  border: '2px solid var(--border-color)',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  cursor: 'pointer',
                  fontSize: '1rem',
                  fontWeight: 600
                }}
              >
                <span style={{ background: 'rgba(0,0,0,0.3)', width: '34px', height: '34px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '6px', fontSize: '1.1rem', fontWeight: 900 }}>
                  {SHAPE_ICONS[c.shape] || c.id}
                </span>
                <span>{c.text}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* 3. SETTLEMENT VIEW */}
      {/* ==================================================== */}
      {gameState === 'SETTLEMENT' && settlementInfo && (
        <div className="card" style={{ padding: '2rem' }}>
          <div style={{
            textAlign: 'center',
            padding: '1.5rem',
            borderRadius: 'var(--radius-lg)',
            marginBottom: '1.5rem',
            background: settlementInfo.outcomeType === 'NEITHER_CORRECT' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(5, 150, 105, 0.2)',
            border: `2px solid ${settlementInfo.outcomeType === 'NEITHER_CORRECT' ? '#f59e0b' : '#10b981'}`
          }}>
            <h3 style={{ fontSize: '1.6rem', fontWeight: 900, color: settlementInfo.outcomeType === 'NEITHER_CORRECT' ? '#f59e0b' : '#34d399' }}>
              {settlementInfo.outcomeType === 'NEITHER_CORRECT' ? '💥 TOTAL BACKFIRE!' : '✓ ROUND SETTLED!'}
            </h3>
            {settlementInfo.heroBonus > 0 && (
              <div style={{ display: 'inline-block', marginTop: '0.45rem', background: 'var(--bg-surface-elevated)', border: '2px solid var(--arcade-yellow)', color: 'var(--arcade-yellow)', padding: '0.2rem 0.75rem', borderRadius: '9999px', fontWeight: 900, fontSize: '0.85rem' }}>
                🔥 HOT SEAT HERO STREAK ×{settlementInfo.hotSeatStreak}! (+{settlementInfo.heroBonus} BONUS!)
              </div>
            )}
            <p style={{ color: '#e2e8f0', marginTop: '0.5rem', fontSize: '1rem' }}>
              {settlementInfo.outcomeType === 'NEITHER_CORRECT'
                ? 'Both delegates missed! Points were awarded as dividends.'
                : `${settlementInfo.actor} successfully secured points this round!`}
            </p>
          </div>

          <div style={{ background: 'var(--bg-surface-elevated)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.5rem' }}>
            <div style={{ fontWeight: 800, color: '#38bdf8', marginBottom: '0.25rem', fontSize: '0.85rem' }}>
              Official Explanation:
            </div>
            <p style={{ fontSize: '0.95rem', color: '#f8fafc', margin: 0 }}>
              {settlementInfo.explanation}
            </p>
          </div>

          {/* Bit-Bot A11y Meme Reaction */}
          <CoachFeedbackCard isCorrect={settlementInfo.outcomeType !== 'SOLO_WRONG' && settlementInfo.outcomeType !== 'NEITHER_CORRECT'} />

          <div style={{ textAlign: 'center' }}>
            <button
              type="button"
              className="btn-primary"
              onClick={handleNextRound}
              style={{ padding: '0.75rem 2rem' }}
            >
              <span>{roundIndex >= questions.length - 1 ? 'See Final Podium' : 'Next Round'}</span>
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* 4. PODIUM VIEW */}
      {/* ==================================================== */}
      {gameState === 'PODIUM' && (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <div style={{ maxWidth: '580px', margin: '0 auto 1.25rem auto' }}>
            <ThemeMascotBanner pose="victory" compact={true} contextBadge="[HOT POTATO CHAMPION]" />
          </div>
          <div style={{ fontSize: '3.5rem', marginBottom: '0.5rem' }}>🏆🥔</div>
          <h2 style={{ fontSize: '2rem', fontWeight: 900, marginBottom: '0.5rem' }}>
            Practice Session Completed!
          </h2>
          <p style={{ color: '#94a3b8', marginBottom: '2rem' }}>
            Final scores against your AI study syndicate:
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '1rem', maxWidth: '600px', margin: '0 auto 2rem auto' }}>
            {[
              { id: 'player', nickname: 'You', avatar: '👤', score: scores.player },
              { id: 'bot-1', nickname: 'Ada Alt-Text', avatar: '🤖', score: scores['bot-1'] },
              { id: 'bot-2', nickname: 'Devin Div', avatar: '👾', score: scores['bot-2'] },
              { id: 'bot-3', nickname: 'Jordan Juris', avatar: '⚖️', score: scores['bot-3'] }
            ].sort((a, b) => b.score - a.score).map((p, idx) => (
              <div key={p.id} style={{ background: 'var(--bg-surface-elevated)', border: `2px solid ${idx === 0 ? '#fbbf24' : 'var(--border-color)'}`, borderRadius: 'var(--radius-md)', padding: '1rem' }}>
                <div style={{ fontSize: '2rem' }}>{p.avatar}</div>
                <div style={{ fontWeight: 800, marginTop: '0.25rem' }}>{p.nickname}</div>
                <div style={{ fontSize: '1.25rem', fontWeight: 900, color: idx === 0 ? '#fbbf24' : '#38bdf8' }}>{p.score} pts</div>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.25rem' }}>{idx === 0 ? '🥇 Winner' : `#${idx + 1}`}</div>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="btn-secondary"
            onClick={onBack}
            style={{ padding: '0.75rem 2rem' }}
          >
            <RotateCcw size={18} />
            <span>Return to Menu</span>
          </button>
        </div>
      )}
    </div>
  );
}
