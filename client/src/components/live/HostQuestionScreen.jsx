// Classic: host question projection
import QuestionMascotCompanion from '../QuestionMascotCompanion';
import HostInGameHeader from './HostInGameHeader';
import { SHAPE_ICONS } from './liveConstants';
import { ArrowRight } from 'lucide-react';

export default function HostQuestionScreen({ answeredCount, currentQuestionData, gameMode, handleHostNextStage, handleReturnToLobby, hostGameState, hostSettings, players, role, roomPin, setShowSettingsModal, setShowStopHostingConfirm, timerLeft }) {
  const q = currentQuestionData.question;
  const progressPercent = hostSettings.timeLimit > 0
    ? Math.max(0, (timerLeft / hostSettings.timeLimit) * 100)
    : 100;

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', width: '100%' }}>
      {<HostInGameHeader gameMode={gameMode} handleReturnToLobby={handleReturnToLobby} hostGameState={hostGameState} players={players} role={role} roomPin={roomPin} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} />}
      <div className="card">
        {/* Top Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span style={{ background: '#334155', color: '#38bdf8', padding: '0.35rem 0.85rem', borderRadius: '9999px', fontWeight: 700, fontSize: '0.9rem' }}>
            Question {currentQuestionData.questionIndex + 1} of {currentQuestionData.totalQuestions}
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <span style={{ fontSize: '1rem', fontWeight: 700, color: '#f8fafc' }}>
              {answeredCount} / {currentQuestionData.totalPlayers} Answered
            </span>

            {hostSettings.timeLimit > 0 ? (
              <span style={{
                fontSize: '1.4rem',
                fontWeight: 900,
                color: timerLeft <= 5 ? '#ef4444' : '#38bdf8',
                minWidth: '40px',
                textAlign: 'right'
              }}>
                {timerLeft}s
              </span>
            ) : (
              <span style={{ fontSize: '0.85rem', background: '#334155', padding: '0.2rem 0.6rem', borderRadius: '4px' }}>
                Untimed
              </span>
            )}
          </div>
        </div>

        {/* Timer visual bar */}
        {hostSettings.timeLimit > 0 && (
          <div className="timer-container" aria-hidden="true">
            <div className="timer-fill" style={{ width: `${progressPercent}%` }} />
          </div>
        )}

        <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
          {q.domainName}
        </div>

        <QuestionMascotCompanion question={q} compact={true} />

        <h2 style={{ fontSize: '1.6rem', fontWeight: 800, lineHeight: 1.4, margin: '1rem 0 1.5rem 0', color: '#ffffff' }}>
          {q.question}
        </h2>

        {/* 4 Answers Grid */}
        <div className="answers-grid">
          {q.choices.map((c, idx) => (
            <div key={c.id} className={`answer-btn ${c.shape}`} style={{ cursor: 'default' }}>
              <span className="shape-badge">{SHAPE_ICONS[c.shape]}</span>
              <span style={{ flex: 1 }}>{c.text}</span>
              <span className="shape-badge-key">Key: {idx + 1}</span>
            </div>
          ))}
        </div>

        {hostSettings.timeLimit === 0 && (
          <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn-primary" onClick={handleHostNextStage}>
              <span>Reveal Answers</span>
              <ArrowRight size={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
