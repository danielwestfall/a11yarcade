// Stop Hosting confirmation alertdialog
export default function StopHostingConfirmModal({ handleStopHosting, roomPin, setShowStopHostingConfirm, showStopHostingConfirm, stopModalRef }) {
  if (!showStopHostingConfirm) return null;

  return (
    <div
      ref={stopModalRef}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="stop-hosting-dialog-title"
      aria-describedby="stop-hosting-dialog-desc"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(3, 7, 18, 0.85)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10000,
        padding: '1rem'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) setShowStopHostingConfirm(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setShowStopHostingConfirm(false);
      }}
    >
      <div
        style={{
          background: '#0b1326',
          border: '2px solid #ef4444',
          borderRadius: 'var(--radius-lg)',
          maxWidth: '520px',
          width: '100%',
          padding: '1.75rem',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.8)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ fontSize: '2rem' }}>🛑</span>
          <div>
            <h2
              id="stop-hosting-dialog-title"
              style={{ fontSize: '1.4rem', fontWeight: 900, color: '#ef4444', margin: 0, fontFamily: "'Space Grotesk', sans-serif" }}
            >
              STOP HOSTING ARCADE ROOM?
            </h2>
            <span style={{ fontSize: '0.8rem', fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>
              ROOM PASSCODE: {roomPin}
            </span>
          </div>
        </div>

        <p id="stop-hosting-dialog-desc" style={{ fontSize: '0.95rem', color: '#cbd5e1', lineHeight: 1.5, margin: 0 }}>
          Stopping the hosted game will immediately terminate Room <strong>{roomPin}</strong> and disconnect all connected cadets. You will be returned to the main cartridge setup screen.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ minHeight: '44px', padding: '0.6rem 1.25rem' }}
            onClick={() => setShowStopHostingConfirm(false)}
          >
            ↩️ Keep Hosting
          </button>
          <button
            type="button"
            className="btn-primary"
            style={{ minHeight: '44px', padding: '0.6rem 1.25rem', background: '#ef4444', borderColor: '#ef4444', color: '#ffffff', fontWeight: 800 }}
            onClick={handleStopHosting}
          >
            🛑 Yes, Stop Hosting
          </button>
        </div>
      </div>
    </div>
  );
}
