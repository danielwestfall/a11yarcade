// Role selection: cabinet picker, host setup and cadet join entry
import { getGroupedDomainOptions } from '../../utils/questionBanks';
import { getGameArtwork } from '../../utils/gameArtwork';
import { soundManager } from '../../utils/sound';
import ThemeMascotBanner from '../ThemeMascotBanner';
import { ARCADE_CABINETS, AVATARS } from './liveConstants';
import { HelpCircle, Lock, Play, Users } from 'lucide-react';

const CERT_OPTIONS = ['CPACC', 'WAS', 'ADS'];

export default function LiveSetupView({ allAvailableSections, allAvailableSubjects, availableQuestions, errorMessage, handleClearSections, handleClearSubjects, handleHostCreateRoom, handlePlayerJoin, handleSelectAllSections, handleSelectAllSubjects, handleSelectGameMode, handleToggleSection, handleToggleSubject, hostSettings, onOpenGuide, playerAvatar, playerHeldCerts = [], playerNickname, playerPinInput, setHostSettings, setPlayerAvatar, setPlayerNickname, setPlayerPinInput, setUserPasscode, togglePlayerHeldCert, userPasscode }) {
  const activeCabinet = ARCADE_CABINETS.find(c => c.id === hostSettings.gameMode) || ARCADE_CABINETS[0];

  return (
    <div style={{ maxWidth: '1380px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Marquee Hero Header */}
      <section aria-labelledby="lobby-marquee-title" className="marquee-hero-card">
        <div aria-hidden="true" style={{ position: 'absolute', top: '-3rem', right: '-3rem', width: '12rem', height: '12rem', background: 'rgba(56, 189, 248, 0.1)', borderRadius: '9999px', filter: 'blur(40px)', pointerEvents: 'none' }} />
        <div aria-hidden="true" style={{ position: 'absolute', bottom: '-3rem', left: '-3rem', width: '12rem', height: '12rem', background: 'rgba(16, 185, 129, 0.1)', borderRadius: '9999px', filter: 'blur(40px)', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #c084fc', color: '#e9d5ff', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: 'rgba(192, 132, 252, 0.1)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span>✓</span>
              <span>[DOM-1, 2, 3 HYBRID]</span>
            </span>
            <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #334155', color: '#94a3b8', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: '#0b1326' }}>
              MATCH ID: #IAAP-LOBBY
            </span>
            <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #10b981', color: '#6ee7b7', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span>🛡️</span>
              <span>WCAG 2.2 AAA VERIFIED</span>
            </span>
          </div>

          <h1 id="lobby-marquee-title" style={{ fontSize: '2.4rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '-0.02em', color: '#ffffff', margin: 0, fontFamily: "'Space Grotesk', sans-serif" }}>
            MULTIPLAYER PARTY DRILL LOBBY
          </h1>
          <p style={{ marginTop: '0.6rem', fontSize: '1.05rem', color: '#94a3b8', maxWidth: '800px', lineHeight: 1.5 }}>
            Choose your combat station! Screen readers welcome, rogue bots will be alt-tagged. Compete live with your accessibility team to conquer Digital Accessibility IAAP certification questions (CPACC, WAS, and upcoming ADS) in rapid-fire arcade rounds.
          </p>
          <div style={{ marginTop: '1.25rem' }}>
            <ThemeMascotBanner
              pose="hero"
              contextBadge="[LIVE PARTY LOBBY]"
              customMessage="Welcome to the Multiplayer Party Drill Lobby! Join with a 4-digit Room PIN or launch a Host Arcade Room below!"
              isLcp={true}
            />
          </div>
        </div>
      </section>

      {errorMessage && (
        <div style={{ background: 'rgba(239, 68, 68, 0.2)', border: '2px solid #ef4444', color: '#fca5a5', padding: '0.85rem 1.25rem', borderRadius: 'var(--radius-sm)', fontWeight: 700 }}>
          {errorMessage}
        </div>
      )}

      {/* 2-Station Bento Grid: Player Join vs Host Launch */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.75rem' }}>
        {/* Station 1: Join as Player */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', border: '2px solid var(--border-bright)', background: 'var(--bg-surface)' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.8rem' }}>📱</span>
                <div>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>Join as Player</h2>
                  <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: '#38bdf8' }}>[CADET TERMINAL]</span>
                </div>
              </div>
              <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', background: 'rgba(56, 189, 248, 0.15)', border: '1px solid #38bdf8', color: '#38bdf8', borderRadius: '4px', fontWeight: 700 }}>
                LIVE SYNC
              </span>
            </div>

            <form onSubmit={handlePlayerJoin} id="player-join-form">
              <div style={{ marginBottom: '1rem' }}>
                <label htmlFor="role-pin-input" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.4rem', fontFamily: "'Space Mono', monospace" }}>
                  ROOM CODE (4 CHARACTERS):
                </label>
                <input
                  id="role-pin-input"
                  name="role-pin-input"
                  type="text"
                  autoComplete="off"
                  maxLength={4}
                  className="input-field"
                  style={{ textAlign: 'center', fontSize: '1.8rem', letterSpacing: '0.3em', textTransform: 'uppercase', fontWeight: 900, fontFamily: "'Space Mono', monospace", color: '#38bdf8', background: '#090d16', border: '2px solid #38bdf8' }}
                  placeholder="A11Y"
                  value={playerPinInput}
                  onChange={(e) => setPlayerPinInput(e.target.value.toUpperCase())}
                  required
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label htmlFor="role-nick-input" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.4rem' }}>
                  Cadet Nickname:
                </label>
                <input
                  id="role-nick-input"
                  name="role-nick-input"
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

              {/* Option B: Secret Passcode */}
              <div style={{ marginBottom: '1.25rem' }}>
                <label htmlFor="role-passcode-input" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.4rem' }}>
                  <Lock size={15} color="#38bdf8" />
                  <span>4-Digit Passcode (Optional for Guests):</span>
                </label>
                <input
                  id="role-passcode-input"
                  name="role-passcode-input"
                  type="password"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  className="input-field"
                  style={{ textAlign: 'center', fontSize: '1.3rem', letterSpacing: '0.3em', fontWeight: 800 }}
                  placeholder="Optional (e.g. 1234)"
                  value={userPasscode}
                  onChange={(e) => setUserPasscode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                />
                <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.35rem' }}>
                  Protects your weekly score & study history! Creates your passcode if new, or unlocks stats if returning.
                </p>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.4rem' }}>
                  Avatar Selection:
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                  {AVATARS.map((av) => (
                    <button
                      key={av}
                      type="button"
                      onClick={() => {
                        setPlayerAvatar(av);
                        soundManager.playClick();
                      }}
                      style={{
                        fontSize: '1.4rem',
                        padding: '0.35rem 0.55rem',
                        background: playerAvatar === av ? 'rgba(56, 189, 248, 0.25)' : 'var(--bg-surface-elevated)',
                        border: `2px solid ${playerAvatar === av ? '#38bdf8' : 'var(--border-color)'}`,
                        borderRadius: 'var(--radius-sm)',
                        cursor: 'pointer',
                        transform: playerAvatar === av ? 'scale(1.15)' : 'none',
                        transition: 'transform 0.1s ease'
                      }}
                      aria-label={`Select avatar ${av}`}
                    >
                      {av}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: '1.15rem' }}>
                <div style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.4rem' }}>
                  🎯 Already Certified? (Optional — Enables Giant-Slayer Bounty):
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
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
                          padding: '0.35rem 0.7rem',
                          borderRadius: '8px',
                          background: checked ? 'rgba(250, 204, 21, 0.18)' : 'var(--bg-surface-elevated)',
                          border: `1.5px solid ${checked ? '#facc15' : 'var(--border-color)'}`,
                          color: '#ffffff',
                          fontSize: '0.82rem',
                          fontWeight: 800,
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

              <button
                type="submit"
                className="btn-primary arcade-btn-primary"
                style={{ width: '100%', fontSize: '1.05rem', padding: '0.85rem' }}
              >
                <Users size={18} />
                <span>JOIN WITH TOKEN</span>
              </button>
            </form>
          </div>
        </div>

        {/* Station 2: Host an Arcade Game */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', border: '2px solid var(--border-bright)', background: 'var(--bg-surface)' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.8rem' }}>🖥️</span>
                <div>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>Host Arcade Room</h2>
                  <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: '#10b981' }}>[HOST COMMAND CENTER]</span>
                </div>
              </div>
              <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10b981', color: '#10b981', borderRadius: '4px', fontWeight: 700 }}>
                SCREEN SHARE
              </span>
            </div>

            {/* Active Cartridge Pill */}
            <div style={{ background: '#0b1326', border: `2px solid ${activeCabinet.color}`, borderRadius: 'var(--radius-md)', padding: '0.85rem 1rem', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                <span style={{ fontSize: '0.72rem', color: activeCabinet.color, fontFamily: "'Space Mono', monospace", fontWeight: 800 }}>
                  {activeCabinet.tag} // CABINET {activeCabinet.num}
                </span>
                <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontFamily: "'Space Mono', monospace" }}>
                  {activeCabinet.domain}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <img
                  src={getGameArtwork(activeCabinet.id).src}
                  alt={getGameArtwork(activeCabinet.id).alt}
                  loading="lazy"
                  style={{ width: '96px', height: '54px', borderRadius: '6px', objectFit: 'cover', border: `2px solid ${activeCabinet.color}`, flexShrink: 0 }}
                />
                <div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#ffffff', fontFamily: "'Space Grotesk', sans-serif" }}>
                    {activeCabinet.icon} {activeCabinet.title}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                    {activeCabinet.subtitle}
                  </div>
                </div>
              </div>
            </div>

            {/* Host Settings */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.25rem' }}>
              <div>
                <label htmlFor="host-track-select" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.35rem' }}>
                  Certification Exam Track:
                </label>
                <select
                  id="host-track-select"
                  className="input-field"
                  value={hostSettings.certTrack || 'all'}
                  onChange={(e) => setHostSettings({ ...hostSettings, certTrack: e.target.value, domain: 'all', selectedSections: [], selectedSubjects: [] })}
                >
                  <option value="all">🌟 Digital Accessibility IAAP Suite (CPACC · WAS · ADS)</option>
                  <option value="cpacc">📘 CPACC (Core Competencies & Universal Design)</option>
                  <option value="was">💻 WAS (Web Accessibility Specialist - Technical AA/AAA)</option>
                  <option value="ads">📄 ADS (Accessible Document Specialist - Remediation & PDF/UA)</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label htmlFor="host-timer-select" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.35rem' }}>
                    Round Timer Limit:
                  </label>
                  <select
                    id="host-timer-select"
                    className="input-field"
                    value={hostSettings.timeLimit}
                    onChange={(e) => setHostSettings({ ...hostSettings, timeLimit: parseInt(e.target.value, 10) })}
                  >
                    <option value="15">15 Seconds (Rapid)</option>
                    <option value="20">20 Seconds (Standard)</option>
                    <option value="30">30 Seconds (Thoughtful)</option>
                    <option value="0">Untimed / Manual</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="host-count-select" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.35rem' }}>
                    Questions Per Match:
                  </label>
                  <select
                    id="host-count-select"
                    className="input-field"
                    value={hostSettings.questionCount}
                    onChange={(e) => setHostSettings({ ...hostSettings, questionCount: parseInt(e.target.value, 10) })}
                  >
                    <option value="5">5 Questions (Blitz)</option>
                    <option value="10">10 Questions (Standard)</option>
                    <option value="15">15 Questions (Extended)</option>
                    <option value="20">20 Questions (Marathon)</option>
                  </select>
                </div>
              </div>

              {hostSettings.gameMode === 'RAID_RUSH' && (
                <button
                  type="button"
                  aria-pressed={Boolean(hostSettings.bossHealEvents)}
                  onClick={() => {
                    setHostSettings((prev) => ({ ...prev, bossHealEvents: !prev.bossHealEvents }));
                    try { soundManager.playClick(); } catch {}
                  }}
                  style={{
                    width: '100%',
                    minHeight: '48px',
                    padding: '0.75rem 0.9rem',
                    borderRadius: 'var(--radius-sm)',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    background: hostSettings.bossHealEvents ? 'rgba(250, 204, 21, 0.14)' : '#0b1326',
                    border: `2px solid ${hostSettings.bossHealEvents ? '#facc15' : 'var(--border-color)'}`,
                    color: '#ffffff',
                    cursor: 'pointer'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>🏢 Corporate Chaos (Boss Self-Heal Events)</div>
                    <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: '0.15rem', lineHeight: 1.35 }}>
                      Random mid-fight organizational setbacks (e.g. a swapped-out CTO who doesn't know WCAG) restore Boss HP!
                    </div>
                  </div>
                  <span style={{ padding: '0.2rem 0.55rem', borderRadius: '999px', background: hostSettings.bossHealEvents ? '#facc15' : 'var(--bg-surface-elevated)', color: hostSettings.bossHealEvents ? '#090d16' : '#cbd5e1', fontFamily: "'Space Mono', monospace", fontSize: '0.72rem', fontWeight: 900, whiteSpace: 'nowrap' }}>
                    {hostSettings.bossHealEvents ? '✓ ON' : 'OFF'}
                  </span>
                </button>
              )}

              {/* Question Selection Mode Switcher */}
              <div>
                <span style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.45rem' }}>
                  Question Pool Focus:
                </span>
                <div
                  role="tablist"
                  aria-label="Question selection method"
                  style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.4rem', background: '#0b1326', padding: '0.35rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={hostSettings.filterType === 'domain'}
                    onClick={() => {
                      soundManager.playClick();
                      setHostSettings(prev => ({ ...prev, filterType: 'domain' }));
                    }}
                    style={{
                      padding: '0.5rem 0.25rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      border: 'none',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      background: hostSettings.filterType === 'domain' ? 'var(--arcade-cyan, #38bdf8)' : 'transparent',
                      color: hostSettings.filterType === 'domain' ? 'var(--on-arcade-cyan, #090d16)' : 'var(--text-secondary, #cbd5e1)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    🌐 By Domain
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={hostSettings.filterType === 'sections'}
                    onClick={() => {
                      soundManager.playClick();
                      setHostSettings(prev => ({ ...prev, filterType: 'sections' }));
                    }}
                    style={{
                      padding: '0.5rem 0.25rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      border: 'none',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      background: hostSettings.filterType === 'sections' ? 'var(--arcade-green, #10b981)' : 'transparent',
                      color: hostSettings.filterType === 'sections' ? 'var(--on-arcade-green, #090d16)' : 'var(--text-secondary, #cbd5e1)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    📑 By Sections ({hostSettings.selectedSections?.length || 0})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={hostSettings.filterType === 'subjects'}
                    onClick={() => {
                      soundManager.playClick();
                      setHostSettings(prev => ({ ...prev, filterType: 'subjects' }));
                    }}
                    style={{
                      padding: '0.5rem 0.25rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      border: 'none',
                      borderRadius: '4px',
                      cursor: 'pointer',
                      background: hostSettings.filterType === 'subjects' ? 'var(--arcade-yellow, #f59e0b)' : 'transparent',
                      color: hostSettings.filterType === 'subjects' ? 'var(--on-arcade-yellow, #090d16)' : 'var(--text-secondary, #cbd5e1)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    🏷️ By Subject ({hostSettings.selectedSubjects?.length || 0})
                  </button>
                </div>
              </div>

              {/* Sub-Panel A: By Domain Focus */}
              {hostSettings.filterType === 'domain' && (
                <div>
                  <label htmlFor="host-domain-select" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.35rem' }}>
                    Curriculum Domain Focus:
                  </label>
                  <select
                    id="host-domain-select"
                    className="input-field"
                    value={hostSettings.domain}
                    onChange={(e) => setHostSettings({ ...hostSettings, domain: e.target.value })}
                  >
                    {(() => {
                      const { ungrouped, groups } = getGroupedDomainOptions(hostSettings.certTrack || 'all');
                      return (
                        <>
                          {ungrouped.map(d => (
                            <option key={d.id} value={d.id}>{d.label}</option>
                          ))}
                          {groups.map(g => (
                            <optgroup key={g.label} label={g.label}>
                              {g.items.map(d => (
                                <option key={d.id} value={d.id}>{d.label}</option>
                              ))}
                            </optgroup>
                          ))}
                        </>
                      );
                    })()}
                  </select>
                </div>
              )}

              {/* Sub-Panel B: By Sections Multi-Select */}
              {hostSettings.filterType === 'sections' && (
                <div style={{ background: '#0b1326', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#10b981' }}>
                      Curriculum Sections ({hostSettings.selectedSections.length} selected):
                    </span>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        onClick={handleSelectAllSections}
                        style={{ minHeight: '44px', minWidth: '44px', fontSize: '0.75rem', padding: '0.35rem 0.65rem', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid #10b981', borderRadius: '4px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={handleClearSections}
                        style={{ minHeight: '44px', minWidth: '44px', fontSize: '0.75rem', padding: '0.35rem 0.65rem', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: '1px solid #ef4444', borderRadius: '4px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div style={{ maxHeight: '240px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.65rem', paddingRight: '0.35rem' }}>
                    {allAvailableSections.map(cert => (
                      <div key={cert.id} style={{ marginBottom: '0.35rem' }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#38bdf8', marginBottom: '0.35rem', letterSpacing: '0.05em' }}>
                          {cert.title}
                        </div>
                        {(cert.domains || []).map(dom => (
                          <div key={dom.id} style={{ marginBottom: '0.5rem', paddingLeft: '0.35rem', borderLeft: '2px solid rgba(56, 189, 248, 0.3)' }}>
                            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '0.25rem' }}>
                              {dom.title}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                              {(dom.sections || []).map(sec => {
                                const isChecked = hostSettings.selectedSections.includes(sec.id);
                                const isCritical = sec.count < 5;
                                const isLow = sec.count >= 5 && sec.count < 10;
                                return (
                                  <label
                                    key={sec.id}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: '0.5rem',
                                      padding: '0.45rem 0.65rem',
                                      minHeight: '44px',
                                      borderRadius: '4px',
                                      background: isChecked ? 'rgba(16, 185, 129, 0.12)' : 'rgba(15, 23, 42, 0.5)',
                                      border: `1px solid ${isChecked ? '#10b981' : 'rgba(51, 65, 85, 0.5)'}`,
                                      cursor: 'pointer',
                                      fontSize: '0.8rem'
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1 }}>
                                      <input
                                        id={`setup-sec-${sec.id}`}
                                        name={`setup-sec-${sec.id}`}
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleToggleSection(sec.id)}
                                        style={{ width: '24px', height: '24px', minWidth: '24px', minHeight: '24px', cursor: 'pointer' }}
                                      />
                                      <span style={{ fontFamily: "'Space Mono', monospace", fontWeight: 700, color: '#cbd5e1' }}>
                                        [{sec.id}]
                                      </span>
                                      <span style={{ color: '#ffffff', fontSize: '0.78rem' }}>
                                        {sec.title}
                                      </span>
                                    </div>
                                    <span
                                      style={{
                                        fontSize: '0.7rem',
                                        fontWeight: 800,
                                        padding: '0.15rem 0.4rem',
                                        borderRadius: '4px',
                                        whiteSpace: 'nowrap',
                                        background: isCritical ? 'rgba(239, 68, 68, 0.2)' : isLow ? 'rgba(245, 158, 11, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                                        border: `1px solid ${isCritical ? '#ef4444' : isLow ? '#f59e0b' : '#10b981'}`,
                                        color: isCritical ? '#fca5a5' : isLow ? '#fde68a' : '#86efac'
                                      }}
                                      title={isCritical ? 'Fewer than 5 questions available for this section' : isLow ? 'Fewer than 10 questions available' : 'Healthy inventory'}
                                    >
                                      {isCritical ? `🔴 ${sec.count} Qs` : isLow ? `⚠️ ${sec.count} Qs` : `🟢 ${sec.count} Qs`}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sub-Panel C: By Subject / Topic Multi-Select */}
              {hostSettings.filterType === 'subjects' && (
                <div style={{ background: '#0b1326', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#f59e0b' }}>
                      Curriculum Subjects ({hostSettings.selectedSubjects.length} selected):
                    </span>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        onClick={handleSelectAllSubjects}
                        style={{ minHeight: '44px', minWidth: '44px', fontSize: '0.75rem', padding: '0.35rem 0.65rem', background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', border: '1px solid #f59e0b', borderRadius: '4px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={handleClearSubjects}
                        style={{ minHeight: '44px', minWidth: '44px', fontSize: '0.75rem', padding: '0.35rem 0.65rem', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: '1px solid #ef4444', borderRadius: '4px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: '0.4rem', paddingRight: '0.35rem' }}>
                    {allAvailableSubjects.map(sub => {
                      const isChecked = hostSettings.selectedSubjects.includes(sub.key);
                      return (
                        <button
                          key={sub.key}
                          type="button"
                          onClick={() => handleToggleSubject(sub.key)}
                          aria-pressed={isChecked}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.4rem 0.65rem',
                            minHeight: '44px',
                            borderRadius: '20px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: `1px solid ${isChecked ? '#f59e0b' : 'rgba(51, 65, 85, 0.6)'}`,
                            background: isChecked ? 'rgba(245, 158, 11, 0.2)' : 'rgba(15, 23, 42, 0.6)',
                            color: isChecked ? '#fbbf24' : '#cbd5e1'
                          }}
                        >
                          <span>{sub.icon}</span>
                          <span>{sub.label}</span>
                          <span style={{ fontSize: '0.7rem', opacity: 0.8, fontFamily: "'Space Mono', monospace" }}>
                            ({sub.count})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Real-Time Question Pool Diagnostic Bar */}
              <div style={{
                background: availableQuestions.length === 0 ? 'rgba(239, 68, 68, 0.15)' : availableQuestions.length < hostSettings.questionCount ? 'rgba(245, 158, 11, 0.15)' : 'rgba(16, 185, 129, 0.12)',
                border: `1px solid ${availableQuestions.length === 0 ? '#ef4444' : availableQuestions.length < hostSettings.questionCount ? '#f59e0b' : '#10b981'}`,
                borderRadius: 'var(--radius-sm)',
                padding: '0.65rem 0.85rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                  <span style={{
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    fontFamily: "'Space Mono', monospace",
                    color: availableQuestions.length === 0 ? '#fca5a5' : availableQuestions.length < hostSettings.questionCount ? '#fde68a' : '#86efac'
                  }}>
                    📦 MATCH POOL: {availableQuestions.length} Questions Available
                  </span>
                  <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontFamily: "'Space Mono', monospace" }}>
                    TARGET: {hostSettings.questionCount} Qs
                  </span>
                </div>

                {availableQuestions.length === 0 ? (
                  <div style={{ fontSize: '0.75rem', color: '#fca5a5', marginTop: '0.2rem' }}>
                    ⚠️ Zero questions found matching this filter. Please choose at least one section or subject.
                  </div>
                ) : availableQuestions.length < hostSettings.questionCount ? (
                  <div style={{ fontSize: '0.75rem', color: '#fde68a', marginTop: '0.2rem' }}>
                    ⚠️ Pool has fewer items ({availableQuestions.length}) than your round target ({hostSettings.questionCount}). The match will run with all {availableQuestions.length} questions.
                  </div>
                ) : (
                  <div style={{ fontSize: '0.75rem', color: '#86efac', marginTop: '0.2rem' }}>
                    ✓ Healthy question inventory for full {hostSettings.questionCount}-question matches.
                  </div>
                )}
              </div>

              {/* Host Play Along Option */}
              <div style={{ background: '#0b1326', padding: '0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem', color: '#ffffff' }}>
                  <input
                    id="host-participates-checkbox"
                    name="host-participates-checkbox"
                    type="checkbox"
                    checked={hostSettings.hostParticipates || false}
                    onChange={(e) => setHostSettings({ ...hostSettings, hostParticipates: e.target.checked })}
                    style={{ width: '24px', height: '24px', minWidth: '44px', minHeight: '44px', cursor: 'pointer' }}
                  />
                  <span>🎮 Play along as Host on this screen</span>
                </label>
                {hostSettings.hostParticipates && (
                  <div style={{ marginTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    <label htmlFor="host-nickname-input" className="visually-hidden">
                      Host Nickname
                    </label>
                    <input
                      id="host-nickname-input"
                      name="host-nickname-input"
                      type="text"
                      aria-label="Host Nickname"
                      className="input-field"
                      placeholder="Your Nickname (e.g. Captain Host)"
                      value={hostSettings.hostNickname || ''}
                      onChange={(e) => setHostSettings({ ...hostSettings, hostNickname: e.target.value })}
                      style={{ padding: '0.4rem 0.6rem', fontSize: '0.85rem' }}
                    />
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minHeight: '44px', fontSize: '0.82rem', color: 'var(--text-secondary, #cbd5e1)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={hostSettings.autoAdvance !== false}
                        onChange={(e) => setHostSettings({ ...hostSettings, autoAdvance: e.target.checked })}
                        style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                      />
                      <span>⏱️ Hands-Free Auto-Pilot (auto-advances reveals &amp; leaderboards)</span>
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.78rem', color: 'var(--text-secondary, #cbd5e1)' }}>
                      <span>🎯 Host Certs:</span>
                      {CERT_OPTIONS.map((cert) => {
                        const list = hostSettings.hostHeldCerts || [];
                        const active = list.includes(cert);
                        return (
                          <label key={cert} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', minHeight: '44px', padding: '0.35rem 0.7rem', borderRadius: '6px', background: active ? 'rgba(250, 204, 21, 0.2)' : 'var(--bg-surface-elevated)', border: `1.5px solid ${active ? 'var(--arcade-yellow)' : 'var(--border-color)'}`, color: 'var(--text-primary)', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={() => {
                                const next = active ? list.filter((c) => c !== cert) : [...list, cert];
                                setHostSettings({ ...hostSettings, hostHeldCerts: next });
                              }}
                            />
                            <span>{cert}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={availableQuestions.length === 0}
            aria-disabled={availableQuestions.length === 0}
            className="btn-primary arcade-btn-secondary"
            style={{
              width: '100%',
              fontSize: '1.05rem',
              padding: '0.85rem',
              minHeight: '44px',
              background: availableQuestions.length === 0 ? '#334155' : '#10b981',
              borderColor: availableQuestions.length === 0 ? '#475569' : '#10b981',
              color: availableQuestions.length === 0 ? '#94a3b8' : '#090d16',
              cursor: availableQuestions.length === 0 ? 'not-allowed' : 'pointer',
              opacity: availableQuestions.length === 0 ? 0.6 : 1
            }}
            onClick={handleHostCreateRoom}
          >
            <Play size={18} />
            <span>CREATE ARCADE ROOM</span>
          </button>
        </div>
      </div>

      {/* Digital Accessibility IAAP Certification Arcade Cabinets Preview / Selector Grid */}
      <section aria-labelledby="arcade-cabinets-title">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '1.25rem', borderBottom: '2px solid var(--border-color)', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: '#38bdf8', fontWeight: 800 }}>
              [SELECTION STAGE]
            </span>
          </div>
          <h2 id="arcade-cabinets-title" style={{ fontSize: '1.6rem', fontWeight: 900, textTransform: 'uppercase', margin: 0, fontFamily: "'Space Grotesk', sans-serif" }}>
            DIGITAL ACCESSIBILITY IAAP CERTIFICATION CABINETS (CPACC · WAS · ADS)
          </h2>
          <p style={{ fontSize: '0.9rem', color: '#94a3b8', margin: 0 }}>
            Select a drill cartridge to load into the host lobby queue (1 active drill per round):
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Digital Accessibility IAAP Certification Cabinets (CPACC · WAS · ADS)"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '1.25rem'
          }}
        >
          {ARCADE_CABINETS.map((cab) => {
            const isSelected = hostSettings.gameMode === cab.id;
            const art = getGameArtwork(cab.id);
            return (
              <article
                key={cab.id}
                role="radio"
                aria-checked={isSelected}
                tabIndex={0}
                onClick={() => handleSelectGameMode(cab.id)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    handleSelectGameMode(cab.id);
                  }
                }}
                className={`arcade-cabinet-card ${isSelected ? 'cabinet-selected' : ''}`}
                style={{
                  borderColor: isSelected ? cab.color : undefined,
                  overflow: 'hidden'
                }}
              >
                <div>
                  <div style={{ position: 'relative', margin: '-0.25rem -0.25rem 0.75rem -0.25rem', borderRadius: '8px', overflow: 'hidden', border: `2px solid ${isSelected ? cab.color : 'var(--border-color)'}`, background: '#090d16', aspectRatio: '16 / 9' }}>
                    <img
                      src={art.src}
                      alt={art.alt}
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'linear-gradient(180deg, rgba(9,13,22,0.08) 0%, rgba(9,13,22,0.74) 100%)',
                        pointerEvents: 'none'
                      }}
                    />
                    <div style={{ position: 'absolute', bottom: '0.45rem', left: '0.5rem', right: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.7rem', fontFamily: "'Space Mono', monospace", fontWeight: 900, color: '#ffffff', background: 'rgba(9, 13, 22, 0.86)', border: `1px solid ${cab.color}`, borderRadius: '4px', padding: '0.15rem 0.45rem' }}>
                        CABINET {cab.num}
                      </span>
                      <span style={{ fontSize: '0.66rem', fontFamily: "'Space Mono', monospace", fontWeight: 800, color: isSelected ? '#10b981' : '#cbd5e1', background: 'rgba(9, 13, 22, 0.86)', border: `1px solid ${isSelected ? '#10b981' : 'rgba(148, 163, 184, 0.4)'}`, borderRadius: '4px', padding: '0.15rem 0.45rem' }}>
                        {isSelected ? '✓ ACTIVE LOADOUT' : cab.tag}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                    <div style={{ width: '44px', height: '44px', background: `${cab.color}18`, border: `2px solid ${cab.color}`, borderRadius: 'var(--radius-sm)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem', flexShrink: 0 }}>
                      {cab.icon}
                    </div>
                    <div>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0, color: '#ffffff', fontFamily: "'Space Grotesk', sans-serif" }}>
                        {cab.title}
                      </h3>
                      <span style={{ fontSize: '0.7rem', fontFamily: "'Space Mono', monospace", color: cab.color, display: 'block', marginTop: '0.15rem' }}>
                        {cab.subtitle}
                      </span>
                    </div>
                  </div>

                  <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: '0.75rem 0 1rem 0', lineHeight: 1.45 }}>
                    {cab.desc}
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)' }}>
                  <span style={{ fontSize: '0.72rem', fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>
                    Domain: {cab.domain}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    {onOpenGuide && (
                      <button
                        type="button"
                        aria-label={`How to Play ${cab.title}`}
                        title={`How to Play ${cab.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          soundManager.playClick();
                          onOpenGuide(cab.id);
                        }}
                        className="btn-secondary"
                        style={{
                          minHeight: '44px',
                          minWidth: '44px',
                          padding: '0.3rem 0.55rem',
                          fontSize: '0.74rem',
                          fontFamily: "'Space Mono', monospace",
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem'
                        }}
                      >
                        <HelpCircle size={14} aria-hidden="true" />
                        <span>Guide</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectGameMode(cab.id);
                      }}
                      className={isSelected ? "btn-primary live-cab-select-btn" : "btn-secondary"}
                      style={{
                        minHeight: '44px',
                        padding: '0.3rem 0.75rem',
                        fontSize: '0.75rem',
                        fontFamily: "'Space Mono', monospace",
                        fontWeight: 800,
                        background: isSelected ? cab.color : undefined,
                        borderColor: isSelected ? cab.color : undefined,
                        color: isSelected ? '#090d16' : '#ffffff'
                      }}
                    >
                      {isSelected ? '✓ SELECTED' : 'INSERT TOKEN'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
