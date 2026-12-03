// Classic: host leaderboard between rounds
import HostInGameHeader from './HostInGameHeader';
import { ArrowRight, Award, Flame } from 'lucide-react';

export default function HostLeaderboardScreen({ gameMode, handleHostNextStage, handleReturnToLobby, hostGameState, leaderboard, players, role, roomPin, setShowSettingsModal, setShowStopHostingConfirm }) {
  return (
    <div style={{ maxWidth: '750px', margin: '0 auto', width: '100%' }}>
      {<HostInGameHeader gameMode={gameMode} handleReturnToLobby={handleReturnToLobby} hostGameState={hostGameState} players={players} role={role} roomPin={roomPin} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} />}
      <div className="card">
        <h2 style={{ fontSize: '1.8rem', fontWeight: 800, textAlign: 'center', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
          <Award size={28} color="#eab308" />
          <span>Leaderboard Standings</span>
        </h2>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '2rem' }}>
          {leaderboard.slice(0, 5).map((player, idx) => (
            <div
              key={player.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'var(--bg-surface-elevated)',
                border: idx === 0 ? '2px solid #eab308' : '1px solid var(--border-color)',
                padding: '1rem 1.25rem',
                borderRadius: 'var(--radius-md)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <span style={{ fontSize: '1.4rem', fontWeight: 800, width: '28px' }}>
                  #{player.rank}
                </span>
                <span style={{ fontSize: '1.6rem' }}>{player.avatar}</span>
                <div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>{player.nickname}</div>
                  {player.streak >= 2 && (
                    <div style={{ fontSize: '0.8rem', color: '#f59e0b', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <Flame size={14} />
                      <span>{player.streak} streak!</span>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#38bdf8' }}>
                {player.score.toLocaleString()} pts
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button type="button" className="btn-primary" style={{ padding: '0.9rem 2.5rem' }} onClick={handleHostNextStage}>
            <span>Next Question</span>
            <ArrowRight size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}
