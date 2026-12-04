// Cadet waiting in lobby (with active mode info, How to Play preview & Anonymous Group Vote trigger)
import { HelpCircle, Vote } from 'lucide-react';
import { getGameGuide } from '../../data/gameGuides';

export default function PlayerLobbyScreen({ gameMode, onOpenGuide, onStartGameVote, playerAvatar, playerHeldCerts = [], playerNickname, playerPinInput, roomSettings }) {
  const guide = getGameGuide(gameMode || roomSettings?.gameMode || 'CLASSIC');
  const activeTrack = String(roomSettings?.certTrack || 'all').toUpperCase();
  const isBountyActiveForTrack = playerHeldCerts.length > 0 && (activeTrack === 'ALL' || playerHeldCerts.includes(activeTrack));
  const canPlayerStartVote = Boolean(onStartGameVote && roomSettings?.hostParticipates);

  return (
    <div className="card" style={{ maxWidth: '520px', margin: '0 auto', width: '100%', textAlign: 'center', padding: '2.5rem 1.5rem' }}>
      <div style={{ fontSize: '4rem', marginBottom: '0.75rem' }} aria-hidden="true">{playerAvatar}</div>
      <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '0.4rem' }}>
        You're in, {playerNickname}!
      </h2>
      {isBountyActiveForTrack && (
        <div style={{ marginBottom: '0.85rem' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.25rem 0.65rem', borderRadius: '999px', background: 'var(--arcade-yellow, #facc15)', color: 'var(--on-arcade-yellow, #090d16)', fontWeight: 900, fontSize: '0.78rem', fontFamily: "'Space Mono', monospace" }}>
            🎯 CERTIFIED BOUNTY ACTIVE ({playerHeldCerts.join(' · ')})
          </span>
        </div>
      )}
      <p style={{ color: 'var(--text-secondary)', fontSize: '1.05rem', marginBottom: '1.35rem' }}>
        Current Game: <strong>{guide.icon} {guide.title}</strong>. The match will begin shortly!
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.65rem', marginBottom: '1.5rem' }}>
        {onOpenGuide && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onOpenGuide(guide.key)}
            style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}
          >
            <HelpCircle size={17} aria-hidden="true" />
            <span>How to Play</span>
          </button>
        )}
        {canPlayerStartVote && (
          <button
            type="button"
            className="btn-secondary"
            onClick={onStartGameVote}
            style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, borderColor: 'var(--arcade-cyan)' }}
          >
            <Vote size={17} aria-hidden="true" />
            <span>Anonymous Group Vote</span>
          </button>
        )}
      </div>

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: 'var(--bg-surface-elevated, #334155)', color: 'var(--text-primary, #f8fafc)', border: '1px solid var(--border-color)', padding: '0.5rem 1rem', borderRadius: '9999px', fontSize: '0.9rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: '#22c55e' }} />
        <span>Connected to PIN: {playerPinInput}</span>
        {roomSettings?.certTrack && (
          <span style={{
            padding: '0.15rem 0.5rem',
            borderRadius: '4px',
            background: roomSettings.certTrack === 'was' ? 'var(--arcade-green)' : roomSettings.certTrack === 'cpacc' ? 'var(--arcade-cyan)' : roomSettings.certTrack === 'ads' ? 'var(--arcade-yellow)' : '#c084fc',
            color: roomSettings.certTrack === 'was' ? 'var(--on-arcade-green, #090d16)' : roomSettings.certTrack === 'cpacc' ? 'var(--on-arcade-cyan, #090d16)' : roomSettings.certTrack === 'ads' ? 'var(--on-arcade-yellow, #090d16)' : '#090d16',
            fontWeight: 800,
            fontSize: '0.75rem',
            fontFamily: "'Space Mono', monospace"
          }}>
            {roomSettings.certTrack === 'was' ? 'WAS TRACK' : roomSettings.certTrack === 'cpacc' ? 'CPACC TRACK' : roomSettings.certTrack === 'ads' ? 'ADS TRACK' : 'IAAP SUITE (CPACC · WAS · ADS)'}
          </span>
        )}
      </div>
    </div>
  );
}
