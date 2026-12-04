// Cadet join form (PIN, nickname, optional passcode)
import { getUnlockedRewards } from '../../utils/learnerProfile';
import { soundManager } from '../../utils/sound';
import { AVATARS } from './liveConstants';
import { ArrowRight, Lock, Sparkles } from 'lucide-react';

const CERT_OPTIONS = ['CPACC', 'WAS', 'ADS'];

export default function PlayerJoinForm({ errorMessage, handlePlayerJoin, isAutoFilledPin, playerAvatar, playerHeldCerts = [], playerNickname, playerPinInput, setPlayerAvatar, setPlayerNickname, setPlayerPinInput, setUserPasscode, togglePlayerHeldCert, userPasscode }) {
  return (
    <div className="card" style={{ maxWidth: '480px', margin: '0 auto', width: '100%' }}>
      <h2 style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: '0.5rem', textAlign: 'center' }}>
        📱 Join Live Game
      </h2>
      {isAutoFilledPin && (
        <div style={{
          background: 'rgba(56, 189, 248, 0.15)',
          border: '1px solid #38bdf8',
          color: '#bae6fd',
          padding: '0.75rem 1rem',
          borderRadius: 'var(--radius-sm)',
          marginBottom: '1.25rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem',
          fontSize: '0.9rem',
          textAlign: 'left'
        }}>
          <Sparkles size={22} color="#38bdf8" style={{ flexShrink: 0 }} />
          <div>
            <strong>Joined via Invite Link!</strong> PIN <strong style={{ color: '#ffffff' }}>{playerPinInput}</strong> has been filled automatically. Choose your nickname & avatar to jump in.
          </div>
        </div>
      )}

      {errorMessage && (
        <div style={{ background: 'rgba(239, 68, 68, 0.2)', border: '1px solid #ef4444', color: '#fca5a5', padding: '0.75rem', borderRadius: 'var(--radius-sm)', marginBottom: '1rem' }}>
          {errorMessage}
        </div>
      )}

      <form onSubmit={handlePlayerJoin}>
        <div style={{ marginBottom: '1rem' }}>
          <label htmlFor="pin-input" style={{ display: 'block', fontWeight: 700, marginBottom: '0.4rem' }}>
            Game PIN:
          </label>
          <input
            id="pin-input"
            type="text"
            maxLength={4}
            className="input-field"
            style={{ textAlign: 'center', fontSize: '1.8rem', letterSpacing: '0.2em', textTransform: 'uppercase', fontWeight: 800 }}
            placeholder="A11Y"
            value={playerPinInput}
            onChange={(e) => setPlayerPinInput(e.target.value.toUpperCase())}
            required
          />
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <label htmlFor="nick-input" style={{ display: 'block', fontWeight: 700, marginBottom: '0.4rem' }}>
            Your Nickname:
          </label>
          <input
            id="nick-input"
            name="nick-input"
            type="text"
            autoComplete="username"
            maxLength={18}
            className="input-field"
            placeholder="e.g. Captain Contrast"
            value={playerNickname}
            onChange={(e) => setPlayerNickname(e.target.value)}
            required
          />
        </div>

        {/* Option B: 4-Digit Passcode */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label htmlFor="passcode-input" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, marginBottom: '0.4rem' }}>
            <Lock size={15} color="#38bdf8" />
            <span>4-Digit Passcode (Optional for Guests):</span>
          </label>
          <input
            id="passcode-input"
            name="passcode-input"
            type="password"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            className="input-field"
            style={{ textAlign: 'center', fontSize: '1.4rem', letterSpacing: '0.3em', fontWeight: 800 }}
            placeholder="Optional (e.g. 1234)"
            value={userPasscode}
            onChange={(e) => setUserPasscode(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
            Protects your weekly score & study history! Creates your PIN if new, or unlocks your rank if returning.
          </p>
        </div>

        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'block', fontWeight: 700, marginBottom: '0.4rem' }}>
            Pick an Avatar:
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            {[
              ...AVATARS.map(av => ({ av, label: `Select avatar ${av}`, unlockedTitle: null })),
              ...getUnlockedRewards()
                .filter(r => r.unlocked && !AVATARS.includes(r.avatar))
                .map(r => ({ av: r.avatar, label: `Select rare unlocked avatar ${r.avatar} (${r.title})`, unlockedTitle: r.title }))
            ].map(({ av, label, unlockedTitle }) => (
              <button
                key={av}
                type="button"
                aria-label={label}
                title={unlockedTitle ? `Unlocked Reward: ${unlockedTitle}` : undefined}
                onClick={() => {
                  soundManager.playClick();
                  setPlayerAvatar(av);
                }}
                style={{
                  fontSize: '1.5rem',
                  padding: '0.4rem',
                  borderRadius: '8px',
                  border: playerAvatar === av ? '2px solid #38bdf8' : unlockedTitle ? '2px solid #10b981' : '1px solid transparent',
                  background: playerAvatar === av ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
                  cursor: 'pointer'
                }}
              >
                {av}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'block', fontWeight: 700, marginBottom: '0.4rem', fontSize: '0.9rem' }}>
            🎯 Already IAAP Certified? (Optional Giant-Slayer Bounty):
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            {CERT_OPTIONS.map((cert) => {
              const checked = playerHeldCerts.includes(cert);
              return (
                <label
                  key={cert}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    minHeight: '44px',
                    padding: '0.35rem 0.75rem',
                    borderRadius: '8px',
                    background: checked ? 'rgba(250, 204, 21, 0.2)' : 'var(--bg-surface-elevated)',
                    border: `1.5px solid ${checked ? '#facc15' : 'var(--border-color)'}`,
                    fontWeight: 800,
                    fontSize: '0.84rem',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => togglePlayerHeldCert?.(cert)}
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                  <span>{cert}</span>
                </label>
              );
            })}
          </div>
        </div>

        <button type="submit" className="btn-primary" style={{ width: '100%', padding: '0.9rem' }}>
          <span>Enter Lobby</span>
          <ArrowRight size={18} />
        </button>
      </form>
    </div>
  );
}
