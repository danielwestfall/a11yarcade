// Classic: cadet round result + taunt
import CoachFeedbackCard from '../CoachFeedbackCard';
import TauntTriggerButton from '../TauntTriggerButton';
import { Flame } from 'lucide-react';

export default function PlayerRoundResult({ playerRoundFeedback, socket }) {
  const isCorrect = playerRoundFeedback.roundCorrect;

  return (
    <div className="card" style={{ maxWidth: '480px', margin: '0 auto', width: '100%', textAlign: 'center', padding: '2.5rem 1.5rem' }}>
      <div style={{ fontSize: '4rem', marginBottom: '0.5rem' }}>
        {isCorrect ? '🎉' : '🙃'}
      </div>

      <h2 style={{ fontSize: '2rem', fontWeight: 800, color: isCorrect ? '#22c55e' : '#f87171', marginBottom: '0.5rem' }}>
        {isCorrect ? 'Correct!' : 'Not Quite!'}
      </h2>

      <div style={{ background: 'var(--bg-surface-elevated)', padding: '1rem', borderRadius: 'var(--radius-md)', margin: '1.5rem 0' }}>
        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#38bdf8' }}>
          +{playerRoundFeedback.roundPoints} Points
        </div>
        <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
          Total Score: {playerRoundFeedback.score}
        </div>
        <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: '0.5rem' }}>
          Rank #{playerRoundFeedback.rank}
        </div>
      </div>

      {playerRoundFeedback.streak >= 2 && (
        <div className="fun-note" style={{ justifyContent: 'center' }}>
          <Flame size={18} />
          <span>{playerRoundFeedback.streak} Streak! You're on fire!</span>
        </div>
      )}

      {/* Coach McGuirk's Sideline Pep Talk for the Player */}
      <CoachFeedbackCard isCorrect={playerRoundFeedback.roundCorrect} />

      {/* Round winner / correct answer privilege: Drop a humorous taunt! */}
      {playerRoundFeedback.roundCorrect && (
        <TauntTriggerButton socket={socket} />
      )}

      <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '1.5rem' }}>
        Watch the host screen for explanations and the next question!
      </p>
    </div>
  );
}
