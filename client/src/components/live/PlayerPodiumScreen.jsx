// Classic: cadet final standing
import WinnerCelebrationSoundboard from '../WinnerCelebrationSoundboard';

export default function PlayerPodiumScreen({ leaderboard, resetToModeSelection, socket }) {
  const myStanding = leaderboard.find(p => p.id === socket?.id);

  return (
    <div className="card" style={{ maxWidth: '520px', margin: '0 auto', width: '100%', textAlign: 'center', padding: '2.5rem 1.5rem' }}>
      <div style={{ fontSize: '4rem', marginBottom: '0.5rem' }}>🏆</div>
      <h2 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.5rem' }}>
        Game Over!
      </h2>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
        You finished in:
      </p>
      <div style={{ fontSize: '3rem', fontWeight: 900, color: '#eab308', marginBottom: '0.5rem' }}>
        #{myStanding?.rank || '-'} Place
      </div>
      <div style={{ fontSize: '1.2rem', color: 'var(--text-primary)', marginBottom: '1.5rem' }}>
        Final Score: {myStanding?.score || 0} pts
      </div>

      {/* Winner's Celebration Soundboard for 1st Place Champion */}
      {myStanding?.rank === 1 && (
        <WinnerCelebrationSoundboard socket={socket} />
      )}

      <button type="button" className="btn-secondary" style={{ width: '100%' }} onClick={resetToModeSelection}>
        Exit to Menu
      </button>
    </div>
  );
}
