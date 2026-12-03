// Shared Boss Raid status widgets used by both the live (BossRaidMode) and solo (SoloBossRaid) cabinets.
const pct = (hp, max) => `${Math.max(0, (hp / max) * 100)}%`;

export function BossHpMeter({ hp, maxHp }) {
  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', fontSize: '0.82rem', fontFamily: "'Space Mono', monospace" }}>
        <span style={{ color: '#ec4899', fontWeight: 800 }}>MONOLITH VULNERABILITY METER</span>
        <span style={{ color: '#ffffff', fontWeight: 900 }}>{hp} / {maxHp} HP</span>
      </div>
      <div style={{ background: '#060e20', border: '1px solid var(--border-color)', height: '22px', borderRadius: '4px', overflow: 'hidden', position: 'relative' }}>
        <div style={{ background: 'linear-gradient(90deg, #ec4899 0%, #ef4444 100%)', height: '100%', width: pct(hp, maxHp), transition: 'width 0.3s ease' }} />
      </div>
    </div>
  );
}

export function ShieldStatusGrid({ shields }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.85rem' }}>
      {shields && Object.entries(shields).map(([key, s]) => {
        const isBroken = s.hp <= 0;
        const accent = isBroken ? '#10b981' : s.color;
        return (
          <div key={key} style={{ background: isBroken ? 'rgba(16, 185, 129, 0.08)' : 'var(--bg-surface-elevated)', border: `2px solid ${accent}`, padding: '0.75rem 1rem', borderRadius: 'var(--radius-sm)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontSize: '1.6rem' }}>{s.icon}</span>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: accent, fontFamily: "'Space Grotesk', sans-serif" }}>{s.name}</span>
                <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", fontWeight: 900, color: isBroken ? '#10b981' : '#ffffff' }}>
                  {isBroken ? '[SHATTERED]' : `${s.hp}/${s.maxHp} HP`}
                </span>
              </div>
              <div style={{ background: '#060e20', height: '8px', borderRadius: '2px', overflow: 'hidden', marginTop: '0.35rem' }}>
                <div style={{ background: accent, height: '100%', width: pct(s.hp, s.maxHp) }} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
