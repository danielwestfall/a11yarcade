// Host command deck shown above every in-game screen (room, cabinet, settings, restart, stop)
import { ARCADE_CABINETS } from './liveConstants';
import { RotateCcw, Settings, XCircle } from 'lucide-react';

export default function HostInGameHeader({ gameMode, handleReturnToLobby, hostGameState, players, role, roomPin, setShowSettingsModal, setShowStopHostingConfirm }) {
  if (role !== 'HOST' || hostGameState === 'LOBBY') return null;

  const activeCabinet = ARCADE_CABINETS.find(c => c.id === gameMode) || ARCADE_CABINETS[0];

  return (
    <header
      aria-label="Host Match Control Deck"
      style={{
        background: '#060e20',
        border: '2px solid rgba(56, 189, 248, 0.4)',
        borderRadius: 'var(--radius-md)',
        padding: '0.65rem 1rem',
        marginBottom: '1.25rem',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.4)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '0.72rem', background: '#1e293b', color: '#38bdf8', padding: '0.2rem 0.5rem', borderRadius: '4px', fontWeight: 800 }}>
          🎮 HOST COMMAND DECK
        </span>
        <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '0.8rem', color: '#10b981', fontWeight: 800 }}>
          ROOM: {roomPin}
        </span>
        <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '0.78rem', color: activeCabinet.color, fontWeight: 700 }}>
          {activeCabinet.icon} {activeCabinet.title}
        </span>
        <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', color: '#facc15' }}>
          👥 {players.length} Cadets
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn-secondary arcade-btn-deck"
          style={{ minHeight: '44px', padding: '0.35rem 0.75rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
          onClick={() => setShowSettingsModal(true)}
        >
          <Settings size={15} />
          <span>Settings</span>
        </button>
        <button
          type="button"
          className="btn-secondary arcade-btn-deck"
          style={{ minHeight: '44px', padding: '0.35rem 0.75rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem', borderColor: '#f59e0b', color: '#fde68a' }}
          onClick={handleReturnToLobby}
        >
          <RotateCcw size={15} />
          <span>Restart to Lobby</span>
        </button>
        <button
          type="button"
          className="btn-secondary arcade-btn-deck"
          style={{ minHeight: '44px', padding: '0.35rem 0.75rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem', borderColor: '#ef4444', color: '#fca5a5' }}
          onClick={() => setShowStopHostingConfirm(true)}
        >
          <XCircle size={15} />
          <span>Stop Hosting</span>
        </button>
      </div>
    </header>
  );
}
