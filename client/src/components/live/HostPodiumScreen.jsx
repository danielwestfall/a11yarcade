// Classic: final podium, match insights export
import { exportMatchInsightsCsv, exportMatchInsightsMarkdown } from '../../utils/matchExport';
import { soundManager } from '../../utils/sound';
import ThemeMascotBanner from '../ThemeMascotBanner';
import HostInGameHeader from './HostInGameHeader';
import { RotateCcw, XCircle } from 'lucide-react';

export default function HostPodiumScreen({ gameMode, handleReturnToLobby, hostGameState, leaderboard, matchInsights, players, podiumData, role, roomPin, setShowSettingsModal, setShowStopHostingConfirm }) {
  const gold = podiumData[0];
  const silver = podiumData[1];
  const bronze = podiumData[2];

  return (
    <div style={{ maxWidth: '850px', margin: '0 auto', width: '100%' }}>
      {<HostInGameHeader gameMode={gameMode} handleReturnToLobby={handleReturnToLobby} hostGameState={hostGameState} players={players} role={role} roomPin={roomPin} setShowSettingsModal={setShowSettingsModal} setShowStopHostingConfirm={setShowStopHostingConfirm} />}
      <div className="card" style={{ textAlign: 'center' }}>
        <div style={{ maxWidth: '580px', margin: '0 auto 1.25rem auto' }}>
          <ThemeMascotBanner pose="victory" compact={true} contextBadge="[CHAMPIONS PODIUM]" />
        </div>
        <h2 style={{ fontSize: '2.2rem', fontWeight: 900, marginBottom: '0.5rem', background: 'linear-gradient(135deg, #eab308 0%, #f59e0b 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          🎉 The Digital Accessibility Champions Podium! 🎉
        </h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
          Congratulations to our accessibility champions!
        </p>

        {/* Podium Graphic */}
        <div className="podium-stage">
          {/* 2nd place (Silver) */}
          <div className="podium-column">
            {silver && (
              <>
                <div style={{ fontSize: '2.5rem' }}>{silver.avatar}</div>
                <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{silver.nickname}</div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                  {silver.score} pts
                </div>
                <div className="podium-box silver">2nd</div>
              </>
            )}
          </div>

          {/* 1st place (Gold) */}
          <div className="podium-column">
            {gold && (
              <>
                <div style={{ fontSize: '3rem' }}>👑 {gold.avatar}</div>
                <div style={{ fontWeight: 800, fontSize: '1.2rem', marginBottom: '0.5rem' }}>{gold.nickname}</div>
                <div style={{ fontSize: '0.9rem', color: '#fef08a', marginBottom: '0.5rem' }}>
                  {gold.score} pts
                </div>
                <div className="podium-box gold">1st</div>
              </>
            )}
          </div>

          {/* 3rd place (Bronze) */}
          <div className="podium-column">
            {bronze && (
              <>
                <div style={{ fontSize: '2.5rem' }}>{bronze.avatar}</div>
                <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>{bronze.nickname}</div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                  {bronze.score} pts
                </div>
                <div className="podium-box bronze">3rd</div>
              </>
            )}
          </div>
        </div>

        {/* Post-Match Workshop Team Insights Panel */}
        {matchInsights && matchInsights.totalRounds > 0 && (
          <section
            aria-label="Post-Match Workshop Team Insights"
            style={{
              marginTop: '1.75rem',
              textAlign: 'left',
              padding: '1.25rem 1.5rem',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-elevated)',
              border: '2px solid var(--arcade-cyan)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.85rem' }}>
              <div>
                <div style={{ fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', fontWeight: 900, color: 'var(--arcade-cyan)' }}>
                  📊 WORKSHOP TEAM INSIGHTS BRIEF
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Squad Accuracy: {matchInsights.overallAccuracyPct}% across {matchInsights.totalRounds} round(s)
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ minHeight: '44px', padding: '0.4rem 0.9rem', fontSize: '0.82rem' }}
                  onClick={() => {
                    soundManager.playClick();
                    exportMatchInsightsMarkdown({ matchInsights, podium: podiumData, allPlayers: leaderboard, roomPin });
                  }}
                >
                  📥 Export Insights (.MD)
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: '44px', padding: '0.4rem 0.9rem', fontSize: '0.82rem' }}
                  onClick={() => {
                    soundManager.playClick();
                    exportMatchInsightsCsv({ matchInsights, podium: podiumData, allPlayers: leaderboard, roomPin });
                  }}
                >
                  📊 Export CSV
                </button>
              </div>
            </div>
            {matchInsights.domainBreakdown?.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {matchInsights.domainBreakdown.map((d) => (
                  <span
                    key={d.domainName}
                    style={{
                      fontSize: '0.78rem',
                      fontFamily: "'Space Mono', monospace",
                      fontWeight: 800,
                      padding: '0.25rem 0.65rem',
                      borderRadius: '6px',
                      background: 'var(--bg-surface)',
                      border: `1px solid ${d.accuracyPct >= 75 ? 'var(--arcade-green)' : d.accuracyPct >= 50 ? 'var(--arcade-yellow)' : 'var(--arcade-crimson)'}`,
                      color: 'var(--text-primary)'
                    }}
                  >
                    {d.domainName}: {d.accuracyPct}% ({d.correct}/{d.total})
                  </span>
                ))}
              </div>
            )}
          </section>
        )}

        <div style={{ marginTop: '2rem', display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" style={{ minHeight: '44px' }} onClick={handleReturnToLobby}>
            <RotateCcw size={18} />
            <span>Return to Lobby (Keep Squad)</span>
          </button>
          <button type="button" className="btn-secondary" style={{ minHeight: '44px', borderColor: '#ef4444', color: '#fca5a5' }} onClick={() => setShowStopHostingConfirm(true)}>
            <XCircle size={18} />
            <span>Stop Hosting</span>
          </button>
        </div>
      </div>
    </div>
  );
}
