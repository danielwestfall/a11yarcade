// Classic: cadet waiting in lobby
export default function PlayerLobbyScreen({ playerAvatar, playerNickname, playerPinInput, roomSettings }) {
  return (
    <div className="card" style={{ maxWidth: '480px', margin: '0 auto', width: '100%', textAlign: 'center', padding: '3rem 1.5rem' }}>
      <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>{playerAvatar}</div>
      <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '0.5rem' }}>
        You're in, {playerNickname}!
      </h2>
      <p style={{ color: 'var(--text-secondary)', fontSize: '1.1rem', marginBottom: '2rem' }}>
        Look at the meeting host screen. The game will start shortly!
      </p>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: '#334155', padding: '0.5rem 1rem', borderRadius: '9999px', fontSize: '0.9rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: '#22c55e' }} />
        <span>Connected to PIN: {playerPinInput}</span>
        {roomSettings?.certTrack && (
          <span style={{
            padding: '0.15rem 0.5rem',
            borderRadius: '4px',
            background: roomSettings.certTrack === 'was' ? '#10b981' : roomSettings.certTrack === 'cpacc' ? '#38bdf8' : roomSettings.certTrack === 'ads' ? '#f59e0b' : '#c084fc',
            color: '#090d16',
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
