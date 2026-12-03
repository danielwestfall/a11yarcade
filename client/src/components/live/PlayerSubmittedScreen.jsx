// Classic: cadet answer locked
export default function PlayerSubmittedScreen({  }) {
  return (
    <div className="card" style={{ maxWidth: '480px', margin: '0 auto', width: '100%', textAlign: 'center', padding: '3rem 1.5rem' }}>
      <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>🔒</div>
      <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '0.5rem' }}>
        Answer Locked In!
      </h2>
      <p style={{ color: 'var(--text-secondary)', fontSize: '1.1rem' }}>
        Waiting for other players to finish or time to expire...
      </p>
    </div>
  );
}
