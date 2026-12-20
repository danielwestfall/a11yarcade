// Host lobby: QR/PIN share, roster, cabinet switcher and start
import bossRaidsData from '../../data/boss_raids.json';
import { CADET_SPECIALTIES } from '../../utils/constants';
import { soundManager } from '../../utils/sound';
import { ARCADE_CABINETS } from './liveConstants';
import { Check, Clock, Copy, HelpCircle, Play, QrCode, Settings, Vote, XCircle } from 'lucide-react';

export default function HostLobbyView({ availableQuestions, copiedLink, gameMode, handleCopyInviteLink, handleHostStartGame, handleSelectGameMode, handleStartGameVote, handleUpdateSettings, hostSettings, onOpenGuide, players, qrDataUrl, roomPin, roomSettings, setHostSettings, setLiveAnnouncement, setPlayers, setShowQrModal, setShowSettingsModal, setShowStopHostingConfirm, showQrModal, socket }) {
  const activeCabinet = ARCADE_CABINETS.find(c => c.id === gameMode) || ARCADE_CABINETS[0];
  const pinLetters = roomPin ? roomPin.split('') : ['_', '_', '_', '_'];

  return (
    <div style={{ maxWidth: '1380px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '2rem', paddingBottom: '7rem' }}>
      {/* Top Marquee Bento Card */}
      <section aria-labelledby="host-lobby-title" className="marquee-hero-card">
        <div aria-hidden="true" style={{ position: 'absolute', top: '-3rem', right: '-3rem', width: '12rem', height: '12rem', background: 'rgba(56, 189, 248, 0.12)', borderRadius: '9999px', filter: 'blur(40px)', pointerEvents: 'none' }} />
        <div aria-hidden="true" style={{ position: 'absolute', bottom: '-3rem', left: '-3rem', width: '12rem', height: '12rem', background: 'rgba(16, 185, 129, 0.12)', borderRadius: '9999px', filter: 'blur(40px)', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 10, display: 'flex', flexDirection: 'column', lgDirection: 'row', gap: '2rem', justifyContent: 'space-between', alignItems: 'stretch' }}>
          {/* Left Column: Match Details and HUD */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span style={{
                    padding: '0.2rem 0.6rem',
                    border: `1px solid ${hostSettings.certTrack === 'was' ? '#10b981' : hostSettings.certTrack === 'cpacc' ? '#38bdf8' : hostSettings.certTrack === 'ads' ? '#f59e0b' : '#c084fc'}`,
                    color: hostSettings.certTrack === 'was' ? '#6ee7b7' : hostSettings.certTrack === 'cpacc' ? '#7dd3fc' : hostSettings.certTrack === 'ads' ? '#fde68a' : '#e9d5ff',
                    fontFamily: "'Space Mono', monospace",
                    fontSize: '0.75rem',
                    borderRadius: '4px',
                    background: hostSettings.certTrack === 'was' ? 'rgba(16, 185, 129, 0.15)' : hostSettings.certTrack === 'cpacc' ? 'rgba(56, 189, 248, 0.15)' : hostSettings.certTrack === 'ads' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(192, 132, 252, 0.15)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}>
                    <span>{hostSettings.certTrack === 'was' ? '💻' : hostSettings.certTrack === 'cpacc' ? '📘' : hostSettings.certTrack === 'ads' ? '📄' : '🌟'}</span>
                    <span>[EXAM: {hostSettings.certTrack === 'was' ? 'IAAP WAS TECHNICAL' : hostSettings.certTrack === 'cpacc' ? 'IAAP CPACC CORE' : hostSettings.certTrack === 'ads' ? 'IAAP ADS DOCUMENT SPECIALIST' : 'DIGITAL ACCESSIBILITY IAAP (CPACC · WAS · ADS)'}]</span>
                  </span>
                  <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #334155', color: '#94a3b8', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: '#0b1326' }}>
                    MATCH ID: #{roomPin || 'ARCADE'}
                  </span>
                  <span style={{ padding: '0.2rem 0.6rem', border: '1px solid #10b981', color: '#6ee7b7', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span>🛡️</span>
                    <span>WCAG 2.2 AAA VERIFIED</span>
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary arcade-btn-deck"
                    style={{ minHeight: '44px', padding: '0.4rem 0.85rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderColor: '#38bdf8', color: '#7dd3fc' }}
                    onClick={() => setShowSettingsModal(true)}
                  >
                    <Settings size={15} />
                    <span>⚙️ Edit Match Settings</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary arcade-btn-deck"
                    style={{ minHeight: '44px', padding: '0.4rem 0.85rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderColor: '#ef4444', color: '#fca5a5' }}
                    onClick={() => setShowStopHostingConfirm(true)}
                  >
                    <XCircle size={15} />
                    <span>🛑 Stop Hosting</span>
                  </button>
                </div>
              </div>

              <h1 id="host-lobby-title" style={{ fontSize: '2.2rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '-0.02em', color: '#ffffff', margin: 0, fontFamily: "'Space Grotesk', sans-serif" }}>
                MULTIPLAYER PARTY DRILL LOBBY
              </h1>
              <p style={{ marginTop: '0.6rem', fontSize: '1rem', color: '#94a3b8', maxWidth: '750px', lineHeight: 1.5 }}>
                Punch in your 4-digit token (<span style={{ color: '#10b981', fontWeight: 800 }}>screen readers welcome</span>, rogue bots will be alt-tagged!). Compete live with your accessibility team to conquer {hostSettings.certTrack === 'was' ? 'IAAP WAS technical remediation' : hostSettings.certTrack === 'cpacc' ? 'IAAP CPACC certification' : hostSettings.certTrack === 'ads' ? 'IAAP ADS document accessibility' : 'Digital Accessibility IAAP certification (CPACC · WAS · ADS)'} questions in rapid-fire arcade rounds.
              </p>

              {/* Room Inventory Warning if Pool is small */}
              {roomSettings?.poolWarning && (
                <div style={{
                  marginTop: '0.75rem',
                  background: 'rgba(245, 158, 11, 0.15)',
                  border: '1px solid #f59e0b',
                  color: '#fde68a',
                  padding: '0.5rem 0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  <span style={{ fontSize: '1.1rem' }}>⚠️</span>
                  <span><strong>Pool Inventory Notice:</strong> {roomSettings.poolWarning}</span>
                </div>
              )}
            </div>

            {/* Match Configuration HUD Strip */}
            <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '2px solid rgba(51, 65, 85, 0.6)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontFamily: "'Space Mono', monospace", color: '#cbd5e1' }}>
                <Clock size={16} color="#38bdf8" />
                <span>Timer:</span>
                <select
                  id="lobby-timer-select"
                  name="lobby-timer-select"
                  aria-label="Question timer duration"
                  className="input-field"
                  style={{ padding: '0.25rem 0.5rem', fontSize: '0.85rem', width: 'auto', minHeight: '44px' }}
                  value={hostSettings.timeLimit}
                  onChange={(e) => handleUpdateSettings({ timeLimit: parseInt(e.target.value, 10) })}
                >
                  <option value="15">15s Rapid</option>
                  <option value="20">20s Standard</option>
                  <option value="30">30s Thoughtful</option>
                  <option value="0">Untimed / Manual</option>
                </select>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontFamily: "'Space Mono', monospace", color: '#cbd5e1' }}>
                <span>Track:</span>
                <select
                  id="lobby-track-select"
                  name="lobby-track-select"
                  aria-label="Certification track"
                  className="input-field"
                  style={{ padding: '0.25rem 0.5rem', fontSize: '0.85rem', width: 'auto', minHeight: '44px' }}
                  value={hostSettings.certTrack || 'all'}
                  onChange={(e) => handleUpdateSettings({ certTrack: e.target.value, domain: 'all' })}
                >
                  <option value="all">🌟 Digital Accessibility IAAP Suite (CPACC · WAS · ADS)</option>
                  <option value="cpacc">📘 CPACC (Core Competencies & Universal Design)</option>
                  <option value="was">💻 WAS (Web Accessibility Specialist)</option>
                  <option value="ads">📄 ADS (Accessible Document Specialist - Remediation & PDF/UA)</option>
                </select>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontFamily: "'Space Mono', monospace", color: '#cbd5e1' }}>
                <span>Questions:</span>
                <select
                  id="lobby-count-select"
                  name="lobby-count-select"
                  aria-label="Questions per match"
                  className="input-field"
                  style={{ padding: '0.25rem 0.5rem', fontSize: '0.85rem', width: 'auto', minHeight: '44px' }}
                  value={hostSettings.questionCount}
                  onChange={(e) => handleUpdateSettings({ questionCount: parseInt(e.target.value, 10) })}
                >
                  <option value="5">5 Qs</option>
                  <option value="10">10 Qs</option>
                  <option value="15">15 Qs</option>
                  <option value="20">20 Qs</option>
                </select>
              </label>

              <button
                type="button"
                className="btn-secondary arcade-btn-deck"
                style={{ minHeight: '44px', padding: '0.35rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderColor: '#10b981', color: '#6ee7b7' }}
                onClick={() => setShowSettingsModal(true)}
              >
                <span>📑 Curriculum:</span>
                <span style={{ fontWeight: 800 }}>
                  {hostSettings.filterType === 'sections'
                    ? `${hostSettings.selectedSections?.length || 0} Sec`
                    : hostSettings.filterType === 'subjects'
                    ? `${hostSettings.selectedSubjects?.length || 0} Sub`
                    : 'By Domain'}
                </span>
                <span style={{ fontSize: '0.72rem', opacity: 0.8 }}>(Customize)</span>
              </button>

              {/* Live Lobby AI Cadets Backfill Toggle */}
              <button
                type="button"
                aria-pressed={Boolean(hostSettings.addAiBots)}
                className={hostSettings.addAiBots ? 'btn-primary' : 'btn-secondary'}
                style={{ minHeight: '44px', padding: '0.35rem 0.8rem', fontSize: '0.8rem', fontWeight: 800 }}
                onClick={() => {
                  if (!socket) return;
                  soundManager.playClick();
                  const nextEnabled = !hostSettings.addAiBots;
                  socket.emit('toggle-ai-bots', { enabled: nextEnabled }, (res) => {
                    if (res && res.success) {
                      setHostSettings(prev => ({ ...prev, addAiBots: res.addAiBots }));
                      if (res.players) setPlayers(res.players);
                      setLiveAnnouncement(res.addAiBots ? 'Added 2 AI Cadets to the lobby.' : 'Removed AI Cadets from the lobby.');
                    }
                  });
                }}
              >
                🤖 {hostSettings.addAiBots ? 'AI Cadets: ON (+2)' : '+2 AI Cadets'}
              </button>

              {/* Live Lobby Anonymous Group Vote Button */}
              {handleStartGameVote && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: '44px', padding: '0.35rem 0.85rem', fontSize: '0.8rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.35rem', borderColor: '#facc15', color: '#fde68a' }}
                  onClick={handleStartGameVote}
                >
                  <Vote size={15} aria-hidden="true" />
                  <span>🗳️ Anonymous Group Vote</span>
                </button>
              )}

              {/* Active Game Quick Guide */}
              {onOpenGuide && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: '44px', padding: '0.35rem 0.75rem', fontSize: '0.8rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                  onClick={() => onOpenGuide(gameMode)}
                >
                  <HelpCircle size={15} aria-hidden="true" />
                  <span>How to Play</span>
                </button>
              )}

              {/* Boss Target Selector when Boss Raid or MMO Raid Rush is active */}
              {(gameMode === 'BOSS_RAID' || gameMode === 'RAID_RUSH' || gameMode === 'BOSS_ARENA') && Array.isArray(bossRaidsData) && bossRaidsData.length > 0 && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', fontFamily: "'Space Mono', monospace", color: '#cbd5e1' }}>
                  <span>Boss:</span>
                  <select
                    id="lobby-boss-select"
                    name="lobby-boss-select"
                    aria-label="Select Enterprise Raid Boss"
                    className="input-field"
                    style={{ padding: '0.25rem 0.5rem', fontSize: '0.82rem', width: 'auto', minHeight: '44px' }}
                    value={hostSettings.bossId || bossRaidsData[0].id}
                    onChange={(e) => handleUpdateSettings({ bossId: e.target.value })}
                  >
                    {bossRaidsData.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.avatar} [{b.certification || 'CPACC'}] {b.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {gameMode === 'TANGLE_TOWN' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', fontFamily: "'Space Mono', monospace", color: '#cbd5e1' }}>
                  <span>Question source:</span>
                  <select
                    id="lobby-tt-world"
                    className="input-field"
                    style={{ padding: '0.25rem 0.5rem', fontSize: '0.82rem', width: 'auto', minHeight: '44px' }}
                    value={hostSettings.ttWorld || 'both'}
                    onChange={(e) => handleUpdateSettings({ ttWorld: e.target.value })}
                  >
                    <option value="both">Digital and built environment</option>
                    <option value="digital">Digital accessibility only</option>
                    <option value="built">Built environment only (CPACC)</option>
                  </select>
                </label>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', fontFamily: "'Space Mono', monospace", color: availableQuestions.length === 0 ? '#ef4444' : availableQuestions.length < hostSettings.questionCount ? '#f59e0b' : '#10b981' }}>
                <span>{availableQuestions.length === 0 ? '🔴' : availableQuestions.length < hostSettings.questionCount ? '⚠️' : '🟢'}</span>
                <span>{availableQuestions.length} Qs Pool</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', fontFamily: "'Space Mono', monospace", color: activeCabinet.color, marginLeft: 'auto' }}>
                <span style={{ fontSize: '1.1rem' }}>{activeCabinet.icon}</span>
                <span style={{ fontWeight: 800 }}>CARTRIDGE: {activeCabinet.title}</span>
              </div>
            </div>
          </div>

          {/* Right Column: 4-Digit Room Code Terminal Box */}
          <div style={{ minWidth: '340px', maxWidth: '420px', background: '#060e20', border: '2px solid rgba(56, 189, 248, 0.5)', padding: '1.25rem', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', boxShadow: '4px 4px 0px 0px #060e20' }}>
            <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '0.5rem', marginBottom: '0.65rem', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '0.72rem', color: '#10b981', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                CABINET DISPATCH TOKEN
              </span>
              <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '0.7rem', color: 'var(--text-muted, #b8c4ce)' }}>
                PORT: 8080-A11Y
              </span>
            </div>

            <p style={{ fontSize: '0.78rem', fontFamily: "'Space Mono', monospace", color: '#94a3b8', margin: '0 0 0.5rem 0' }}>
              ROOM PASSCODE FOR CADETS
            </p>

            {/* 4-Digit Massive Retro Tiles */}
            <div
              aria-label={`4 digit room code: ${pinLetters.join(' ')}`}
              role="group"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', margin: '0.5rem 0' }}
            >
              {pinLetters.map((char, idx) => (
                <div key={idx} className="pin-tile">
                  {char}
                </div>
              ))}
            </div>

            {/* Action Buttons: Copy Invite Link & Smartphone QR */}
            <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginTop: '0.75rem' }}>
              <button
                type="button"
                className="btn-secondary arcade-btn-deck"
                onClick={handleCopyInviteLink}
                style={{
                  padding: '0.5rem',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.35rem',
                  background: copiedLink ? '#10b981' : undefined,
                  borderColor: copiedLink ? '#10b981' : undefined,
                  color: '#ffffff'
                }}
              >
                {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
              </button>

              <button
                type="button"
                className="btn-secondary arcade-btn-deck"
                onClick={() => setShowQrModal(!showQrModal)}
                style={{
                  padding: '0.5rem',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.35rem'
                }}
              >
                <QrCode size={14} color="#38bdf8" />
                <span>{showQrModal ? 'Hide QR' : 'Phone QR'}</span>
              </button>
            </div>

            {/* QR Code view toggle */}
            {showQrModal && qrDataUrl && (
              <div style={{ marginTop: '0.85rem', padding: '0.5rem', background: '#ffffff', borderRadius: 'var(--radius-sm)', boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}>
                <img
                  src={qrDataUrl}
                  alt={`Scan QR code to join room ${roomPin}`}
                  style={{ width: '140px', height: '140px', display: 'block', margin: '0 auto' }}
                />
                <div style={{ fontSize: '0.7rem', color: '#090d16', marginTop: '0.25rem', fontWeight: 800 }}>
                  Scan to Join directly!
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Connected Squad Cadets */}
      <section aria-labelledby="connected-squad-title" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', borderBottom: '2px solid var(--border-color)', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <span aria-hidden="true" style={{ width: '10px', height: '10px', background: '#10b981', borderRadius: '9999px', display: 'inline-block', boxShadow: '0 0 8px #10b981' }} />
            <h2 id="connected-squad-title" style={{ fontSize: '1.4rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.02em', margin: 0, fontFamily: "'Space Grotesk', sans-serif" }}>
              CONNECTED SQUAD ({players.length} CADETS)
            </h2>
          </div>
          <div style={{ fontSize: '0.8rem', fontFamily: "'Space Mono', monospace", color: '#10b981', background: '#0b1326', padding: '0.3rem 0.75rem', borderRadius: '4px', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span>⌨️</span>
            <span>{players.length} keyboard warriors in the room... ready to drop the quarter!</span>
          </div>
        </div>

        {/* Cadets Bento Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1rem' }}>
          {players.map((p, idx) => {
            const isHostPlayer = Boolean(p.isHost || (socket?.id && p.id === socket.id && hostSettings.hostParticipates));
            return (
            <article key={p.id || idx} className="cadet-card">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div
                    aria-hidden="true"
                    style={{
                      width: '46px',
                      height: '46px',
                      background: '#060e20',
                      border: `2px solid ${isHostPlayer ? '#10b981' : '#38bdf8'}`,
                      borderRadius: 'var(--radius-sm)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.6rem'
                    }}
                  >
                    {p.avatar || '🐱'}
                  </div>
                  <div>
                    <h3 style={{ fontSize: '0.95rem', fontWeight: 800, margin: 0, color: '#ffffff', fontFamily: "'Space Grotesk', sans-serif" }}>
                      {p.nickname}
                    </h3>
                    <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>
                      {p.score || 0} XP
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.25rem' }}>
                  <span style={{ padding: '0.15rem 0.5rem', background: isHostPlayer ? '#10b981' : '#1e293b', color: isHostPlayer ? '#090d16' : '#cbd5e1', fontFamily: "'Space Mono', monospace", fontSize: '0.68rem', fontWeight: 800, borderRadius: '4px' }}>
                    {isHostPlayer ? 'HOST' : p.isBot ? 'AI BOT' : 'CADET'}
                  </span>
                  {p.hasBounty && (
                    <span
                      title={`Active Certification Bounty (${(p.heldCerts || []).join(', ')}) — Outscore them for Giant-Slayer bonus!`}
                      style={{ padding: '0.15rem 0.45rem', background: '#facc15', color: '#000000', fontFamily: "'Space Mono', monospace", fontSize: '0.65rem', fontWeight: 900, borderRadius: '4px' }}
                    >
                      🎯 BOUNTY ({(p.heldCerts || []).join('/')})
                    </span>
                  )}
                </div>
              </div>

              <div style={{ marginTop: '0.85rem', paddingTop: '0.65rem', borderTop: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '0.7rem', color: '#c084fc', border: '1px solid rgba(192, 132, 252, 0.4)', background: '#060e20', padding: '0.15rem 0.45rem', borderRadius: '4px' }}>
                  {CADET_SPECIALTIES[idx % CADET_SPECIALTIES.length]}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: '#10b981', fontFamily: "'Space Mono', monospace", fontSize: '0.75rem', fontWeight: 800 }}>
                  <span>✓</span>
                  <span>READY</span>
                </div>
              </div>
            </article>
            );
          })}

          {/* Slot Open Card */}
          <div style={{ background: 'rgba(15, 23, 42, 0.4)', border: '2px dashed var(--border-color)', borderRadius: 'var(--radius-md)', padding: '1.25rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: '115px' }}>
            <span style={{ fontSize: '1.4rem', color: 'var(--text-muted, #b8c4ce)', marginBottom: '0.25rem' }}>➕</span>
            <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-secondary, #cbd5e1)', fontFamily: "'Space Grotesk', sans-serif" }}>Slot Open</span>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted, #b8c4ce)', fontFamily: "'Space Mono', monospace", marginTop: '0.2rem' }}>Waiting for challenger...</span>
          </div>
        </div>
      </section>

      {/* Section 3: CPACC Certification Arcade Cabinets Grid (Selectable) */}
      <section aria-labelledby="host-cabinets-title" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', borderBottom: '2px solid var(--border-color)', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: '#38bdf8', fontWeight: 800 }}>
              [SELECTION STAGE]
            </span>
          </div>
          <h2 id="host-cabinets-title" style={{ fontSize: '1.5rem', fontWeight: 900, textTransform: 'uppercase', margin: 0, fontFamily: "'Space Grotesk', sans-serif" }}>
            DIGITAL ACCESSIBILITY IAAP CERTIFICATION CABINETS (CPACC · WAS · ADS)
          </h2>
          <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: 0 }}>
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
            const isSelected = gameMode === cab.id;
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
                  borderColor: isSelected ? cab.color : undefined
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#0b1326', border: '1px solid var(--border-color)', borderRadius: '4px', padding: '0.25rem 0.65rem', marginBottom: '0.75rem' }}>
                    <span style={{ fontSize: '0.72rem', fontFamily: "'Space Mono', monospace", fontWeight: 800, color: cab.color, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <span>CABINET {cab.num}</span>
                    </span>
                    <span style={{ fontSize: '0.68rem', fontFamily: "'Space Mono', monospace", fontWeight: 800, color: isSelected ? '#10b981' : '#94a3b8' }}>
                      {isSelected ? '[ACTIVE LOADOUT]' : cab.tag}
                    </span>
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

      {/* Sticky Bottom Primary Arcade Deck Action */}
      <aside aria-label="Game launch terminal deck" className="arcade-dock">
        <div style={{ maxWidth: '1380px', margin: '0 auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
          {/* Compliance Pills */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.85rem', fontSize: '0.8rem', fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#10b981' }}>
              <span>🛡️</span>
              <span>Screen Reader Optimised</span>
            </span>
            <span>•</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#38bdf8' }}>
              <span>✓</span>
              <span>WCAG 2.2 AAA Validated</span>
            </span>
            <span className="hidden sm:inline">•</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#facc15' }}>
              <span>⌨️</span>
              <span>Press [SPACEBAR] to Launch</span>
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary arcade-btn-deck"
              style={{ minHeight: '44px', padding: '0.6rem 1.25rem', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderColor: '#38bdf8', color: '#7dd3fc' }}
              onClick={() => setShowSettingsModal(true)}
            >
              <Settings size={18} />
              <span>⚙️ Settings</span>
            </button>
            <button
              type="button"
              className="btn-secondary arcade-btn-deck"
              style={{ minHeight: '44px', padding: '0.6rem 1.25rem', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderColor: '#ef4444', color: '#fca5a5' }}
              onClick={() => setShowStopHostingConfirm(true)}
            >
              <XCircle size={18} />
              <span>🛑 Stop Hosting</span>
            </button>

            {/* Big Arcade Start Push Button */}
            <button
              type="button"
              className="btn-primary arcade-btn-secondary"
              style={{
                fontSize: '1.15rem',
                padding: '0.85rem 2.5rem',
                background: '#10b981',
                borderColor: '#10b981',
                boxShadow: '0 5px 0 0 #059669',
                color: '#090d16',
                fontWeight: 900,
                letterSpacing: '0.05em',
                fontFamily: "'Space Grotesk', sans-serif",
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                minHeight: '44px'
              }}
              onClick={handleHostStartGame}
              disabled={players.length === 0}
            >
              <Play size={20} />
              <span>INSERT COIN / START GAME</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
