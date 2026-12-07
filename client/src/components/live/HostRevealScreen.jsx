// Classic: host answer reveal + coach feedback
import { soundManager } from '../../utils/sound';
import CoachFeedbackCard from '../CoachFeedbackCard';
import QuestionMascotCompanion from '../QuestionMascotCompanion';
import HostInGameHeader from './HostInGameHeader';
import { SHAPE_ICONS } from './liveConstants';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';

export default function HostRevealScreen({ autoAdvanceSeconds, discussionSpotlight, gameMode, handleHostNextStage, handleReturnToLobby, hostGameState, players, role, roomPin, roundResults, setDiscussionSpotlight, setShowSettingsModal, setShowStopHostingConfirm }) {
  const q = roundResults.question;
  const totalAnswers = Object.values(roundResults.distribution || {}).reduce((a, b) => a + b, 0);
  const correctVotes = roundResults.correctChoiceId ? (roundResults.distribution?.[roundResults.correctChoiceId] || 0) : 0;
  const percentCorrect = totalAnswers > 0 ? (correctVotes / totalAnswers) * 100 : 0;

  return (
    <div style={{ maxWidth: discussionSpotlight ? '1220px' : '1000px', margin: '0 auto', width: '100%' }}>
      {<HostInGameHeader gameMode={gameMode} handleReturnToLobby={handleReturnToLobby} hostGameState={hostGameState} players={players} role={role} roomPin={roomPin} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} />}
      <div
        className="card"
        style={discussionSpotlight ? {
          border: '3px solid var(--arcade-cyan)',
          padding: '2.25rem 2.5rem',
          boxShadow: '0 0 40px rgba(56, 189, 248, 0.22)'
        } : undefined}
      >
        {/* Host Discussion Spotlight Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
          <span style={{
            fontFamily: "'Space Mono', monospace",
            fontSize: '0.78rem',
            fontWeight: 900,
            padding: '0.25rem 0.75rem',
            borderRadius: '9999px',
            background: 'var(--bg-surface-elevated)',
            border: `1px solid ${discussionSpotlight ? 'var(--arcade-cyan)' : 'var(--border-color)'}`,
            color: discussionSpotlight ? 'var(--arcade-cyan)' : 'var(--text-secondary)'
          }}>
            {discussionSpotlight ? '🔦 DISCUSSION SPOTLIGHT — PROJECTOR VIEW' : 'ROUND DEBRIEF'}
          </span>
          <button
            type="button"
            className={discussionSpotlight ? 'btn-primary' : 'btn-secondary'}
            aria-pressed={discussionSpotlight}
            onClick={() => {
              soundManager.playClick();
              setDiscussionSpotlight(prev => !prev);
            }}
            style={{ minHeight: '44px', padding: '0.35rem 0.9rem', fontSize: '0.84rem', fontWeight: 800 }}
          >
            {discussionSpotlight ? 'Exit Spotlight View' : '🔦 Discussion Spotlight'}
          </button>
        </div>

        {!discussionSpotlight && <QuestionMascotCompanion question={q} isAnswered={true} isCorrect={true} compact={true} />}
        <h2 className="question-stem" style={{ fontSize: discussionSpotlight ? '1.85rem' : '1.4rem', fontWeight: 700, lineHeight: 1.45, marginBottom: '1.5rem' }}>
          {q.question}
        </h2>

        {/* Answer Grid with Correct Highlight & Votes Distribution */}
        <div className="answers-grid">
          {q.choices.map((c) => {
            const isCorrect = c.isCorrect;
            const votes = roundResults.distribution[c.id] || 0;
            const votePercent = totalAnswers > 0 ? Math.round((votes / totalAnswers) * 100) : 0;

            return (
              <div
                key={c.id}
                className={`answer-btn ${c.shape} ${isCorrect ? 'is-correct-highlight' : 'is-dimmed'}`}
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.5rem' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <span className="shape-badge">{SHAPE_ICONS[c.shape]}</span>
                  <span style={{ flex: 1 }}>{c.text}</span>
                  {isCorrect && <CheckCircle2 size={24} color="#ffffff" />}
                </div>

                {/* Answer distribution bar */}
                <div style={{ background: 'rgba(0,0,0,0.3)', borderRadius: '4px', height: '16px', overflow: 'hidden', position: 'relative' }}>
                  <div style={{ background: '#ffffff', height: '100%', width: `${votePercent}%`, opacity: 0.8 }} />
                  <span style={{ position: 'absolute', right: '6px', top: '0', fontSize: '0.7rem', color: '#ffffff', fontWeight: 700 }}>
                    {votes} votes ({votePercent}%)
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Explanation Box */}
        <div className="explanation-box" tabIndex={0} role="region" aria-label="IAAP Certification Explanation and Reference" style={{ marginTop: '1.5rem' }}>
          <strong>Body of Knowledge Explanation:</strong> {q.explanation}
          <div style={{ marginTop: '0.4rem', fontSize: '0.85rem', color: '#94a3b8' }}>
            Ref: {q.cpaccRef || q.wasRef || q.section_id || 'IAAP BoK'}
          </div>
        </div>

        {q.funNote && (
          <div className="fun-note">
            <Sparkles size={18} />
            <span>{q.funNote}</span>
          </div>
        )}

        {/* Bit-Bot SFW A11y Meme Reaction on Host Display */}
        <CoachFeedbackCard isCorrect={percentCorrect >= 50} />

        <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          {autoAdvanceSeconds > 0 ? (
            <span style={{ fontSize: '0.85rem', fontFamily: "'Space Mono', monospace", fontWeight: 800, color: 'var(--arcade-cyan)' }}>
              ⏱️ Auto-Pilot advancing in {autoAdvanceSeconds}s...
            </span>
          ) : <span />}
          <button type="button" className="btn-primary" onClick={handleHostNextStage}>
            <span>Show Leaderboard</span>
            <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
