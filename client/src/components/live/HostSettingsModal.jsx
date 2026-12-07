// Host match-settings dialog (track, filters, timing, AI cadets)
import { getGroupedDomainOptions } from '../../utils/questionBanks';
import { soundManager } from '../../utils/sound';
import { ARCADE_CABINETS } from './liveConstants';
import { RotateCcw, XCircle } from 'lucide-react';

export default function HostSettingsModal({ allAvailableSections, allAvailableSubjects, availableQuestions, handleClearSections, handleClearSubjects, handleReturnToLobby, handleSelectAllSections, handleSelectGameMode, handleToggleSection, handleToggleSubject, handleUpdateSettings, hostGameState, hostSettings, roomPin, setShowSettingsModal, setShowStopHostingConfirm, settingsModalRef, showSettingsModal }) {
  if (!showSettingsModal) return null;

  return (
    <div
      ref={settingsModalRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="host-settings-modal-title"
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
        zIndex: 9999,
        padding: '1rem'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) setShowSettingsModal(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setShowSettingsModal(false);
      }}
    >
      <div
        style={{
          background: '#0b1326',
          border: '2px solid #38bdf8',
          borderRadius: 'var(--radius-lg)',
          maxWidth: '800px',
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.8)',
          overflow: 'hidden'
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#060e20'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <span style={{ fontSize: '1.5rem' }}>⚙️</span>
            <div>
              <h2
                id="host-settings-modal-title"
                style={{ fontSize: '1.25rem', fontWeight: 900, color: '#ffffff', margin: 0, fontFamily: "'Space Grotesk', sans-serif" }}
              >
                HOST MATCH & CURRICULUM SETTINGS
              </h2>
              <span style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: '#38bdf8' }}>
                ACTIVE ROOM PIN: {roomPin} {hostGameState !== 'LOBBY' ? '• [MATCH IN PROGRESS]' : '• [IN LOBBY]'}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn-secondary"
            style={{ minWidth: '44px', minHeight: '44px', padding: '0.4rem 0.75rem', fontSize: '1rem', color: '#94a3b8' }}
            onClick={() => setShowSettingsModal(false)}
            aria-label="Close Settings Dialog"
          >
            ✕
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Row 1: Cartridge / Game Mode & Exam Track */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
            <div>
              <label htmlFor="modal-game-mode" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.4rem' }}>
                🕹️ Active Arcade Cartridge:
              </label>
              <select
                id="modal-game-mode"
                className="input-field"
                value={hostSettings.gameMode}
                onChange={(e) => {
                  handleSelectGameMode(e.target.value);
                }}
                style={{ minHeight: '44px' }}
              >
                {ARCADE_CABINETS.map((cab) => (
                  <option key={cab.id} value={cab.id}>
                    Cabinet {cab.num}: {cab.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="modal-track-select" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.4rem' }}>
                🎓 Certification Exam Track:
              </label>
              <select
                id="modal-track-select"
                className="input-field"
                value={hostSettings.certTrack || 'all'}
                onChange={(e) => {
                  handleUpdateSettings({ certTrack: e.target.value, domain: 'all', selectedSections: [], selectedSubjects: [] });
                }}
                style={{ minHeight: '44px' }}
              >
                <option value="all">🌟 Digital Accessibility IAAP Suite (CPACC · WAS · ADS)</option>
                <option value="cpacc">📘 CPACC (Core Competencies & Universal Design)</option>
                <option value="was">💻 WAS (Web Accessibility Specialist - Technical AA/AAA)</option>
                <option value="ads">📄 ADS (Accessible Document Specialist - Remediation & PDF/UA)</option>
              </select>
            </div>
          </div>

          {/* Row 2: Timer & Question Count */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label htmlFor="modal-timer-select" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.4rem' }}>
                ⏱️ Round Timer Limit:
              </label>
              <select
                id="modal-timer-select"
                className="input-field"
                value={hostSettings.timeLimit}
                onChange={(e) => {
                  handleUpdateSettings({ timeLimit: parseInt(e.target.value, 10) });
                }}
                style={{ minHeight: '44px' }}
              >
                <option value="15">15 Seconds (Rapid)</option>
                <option value="20">20 Seconds (Standard)</option>
                <option value="30">30 Seconds (Thoughtful)</option>
                <option value="0">Untimed / Manual Advance</option>
              </select>
            </div>

            <div>
              <label htmlFor="modal-count-select" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.4rem' }}>
                🎯 Questions Per Match:
              </label>
              <select
                id="modal-count-select"
                className="input-field"
                value={hostSettings.questionCount}
                onChange={(e) => {
                  handleUpdateSettings({ questionCount: parseInt(e.target.value, 10) });
                }}
                style={{ minHeight: '44px' }}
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
                handleUpdateSettings({ bossHealEvents: !hostSettings.bossHealEvents });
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
                background: hostSettings.bossHealEvents ? 'rgba(250, 204, 21, 0.14)' : '#060e20',
                border: `2px solid ${hostSettings.bossHealEvents ? '#facc15' : 'var(--border-color)'}`,
                color: '#ffffff',
                cursor: 'pointer'
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>🏢 Corporate Chaos (Boss Self-Heal Events)</div>
                <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: '0.15rem', lineHeight: 1.35 }}>
                  Random mid-fight organizational setbacks (swapped-out CTO, rogue CSS hotfix, untagged PDF dump) restore Boss HP!
                </div>
              </div>
              <span style={{ padding: '0.2rem 0.55rem', borderRadius: '999px', background: hostSettings.bossHealEvents ? '#facc15' : 'var(--bg-surface-elevated)', color: hostSettings.bossHealEvents ? '#090d16' : '#cbd5e1', fontFamily: "'Space Mono', monospace", fontSize: '0.72rem', fontWeight: 900, whiteSpace: 'nowrap' }}>
                {hostSettings.bossHealEvents ? '✓ ON' : 'OFF'}
              </span>
            </button>
          )}

          {/* Row 3: Curriculum Filter Mode Switcher */}
          <div>
            <span style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.45rem' }}>
              📚 Curriculum Selection Focus:
            </span>
            <div
              role="tablist"
              aria-label="Modal question selection method"
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.4rem', background: '#060e20', padding: '0.35rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={hostSettings.filterType === 'domain'}
                onClick={() => {
                  soundManager.playClick();
                  handleUpdateSettings({ filterType: 'domain' });
                }}
                style={{
                  minHeight: '44px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  background: hostSettings.filterType === 'domain' ? '#38bdf8' : 'transparent',
                  color: hostSettings.filterType === 'domain' ? '#090d16' : '#94a3b8'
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
                  handleUpdateSettings({ filterType: 'sections' });
                }}
                style={{
                  minHeight: '44px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  background: hostSettings.filterType === 'sections' ? '#10b981' : 'transparent',
                  color: hostSettings.filterType === 'sections' ? '#090d16' : '#94a3b8'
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
                  handleUpdateSettings({ filterType: 'subjects' });
                }}
                style={{
                  minHeight: '44px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  background: hostSettings.filterType === 'subjects' ? '#f59e0b' : 'transparent',
                  color: hostSettings.filterType === 'subjects' ? '#090d16' : '#94a3b8'
                }}
              >
                🏷️ By Subject ({hostSettings.selectedSubjects?.length || 0})
              </button>
            </div>
          </div>

          {/* Filter Content */}
          {hostSettings.filterType === 'domain' && (
            <div>
              <label htmlFor="modal-domain-select" style={{ display: 'block', fontWeight: 800, fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '0.35rem' }}>
                Curriculum Domain Focus:
              </label>
              <select
                id="modal-domain-select"
                className="input-field"
                value={hostSettings.domain}
                onChange={(e) => {
                  handleUpdateSettings({ domain: e.target.value });
                }}
                style={{ minHeight: '44px' }}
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

          {hostSettings.filterType === 'sections' && (
            <div style={{ background: '#060e20', padding: '1rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#10b981' }}>
                  Curriculum Sections ({hostSettings.selectedSections?.length || 0} selected):
                </span>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', minHeight: '44px' }}
                    onClick={handleSelectAllSections}
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', minHeight: '44px' }}
                    onClick={handleClearSections}
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div style={{ maxHeight: '240px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingRight: '0.5rem' }}>
                {allAvailableSections.map((cert) => (
                  <div key={cert.id} style={{ marginBottom: '0.5rem' }}>
                    <div style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", fontWeight: 800, color: '#38bdf8', marginBottom: '0.35rem', borderBottom: '1px solid #1e293b', paddingBottom: '0.2rem' }}>
                      {cert.title}
                    </div>
                    {(cert.domains || []).map((dom) => (
                      <div key={dom.id} style={{ marginBottom: '0.5rem', paddingLeft: '0.35rem' }}>
                        <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginBottom: '0.25rem' }}>
                          {dom.title}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.35rem' }}>
                          {(dom.sections || []).map((sec) => {
                            const isChecked = (hostSettings.selectedSections || []).includes(sec.id);
                            return (
                              <label
                                key={sec.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.5rem',
                                  padding: '0.35rem 0.5rem',
                                  borderRadius: '4px',
                                  background: isChecked ? 'rgba(16, 185, 129, 0.15)' : 'rgba(15, 23, 42, 0.4)',
                                  border: `1px solid ${isChecked ? '#10b981' : 'transparent'}`,
                                  cursor: 'pointer',
                                  minHeight: '44px'
                                }}
                              >
                                <input
                                  id={`settings-sec-${sec.id}`}
                                  name={`settings-sec-${sec.id}`}
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleSection(sec.id)}
                                  style={{ width: '24px', height: '24px', cursor: 'pointer', accentColor: '#10b981' }}
                                />
                                <span style={{ fontSize: '0.75rem', color: isChecked ? '#ffffff' : '#cbd5e1', flex: 1 }}>
                                  <strong>{sec.id}</strong>: {sec.title || sec.label}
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

          {hostSettings.filterType === 'subjects' && (
            <div style={{ background: '#060e20', padding: '1rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#f59e0b' }}>
                  Curriculum Subjects ({hostSettings.selectedSubjects?.length || 0} selected):
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', minHeight: '44px' }}
                  onClick={handleClearSubjects}
                >
                  Clear All
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', maxHeight: '200px', overflowY: 'auto' }}>
                {allAvailableSubjects.map((sub) => {
                  const isChecked = (hostSettings.selectedSubjects || []).includes(sub.key);
                  return (
                    <button
                      key={sub.key}
                      type="button"
                      onClick={() => handleToggleSubject(sub.key)}
                      style={{
                        padding: '0.35rem 0.65rem',
                        borderRadius: '9999px',
                        fontSize: '0.75rem',
                        fontFamily: "'Space Mono', monospace",
                        fontWeight: 700,
                        cursor: 'pointer',
                        minHeight: '44px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: isChecked ? '#f59e0b' : 'rgba(30, 41, 59, 0.7)',
                        color: isChecked ? '#090d16' : '#cbd5e1',
                        border: `1px solid ${isChecked ? '#f59e0b' : 'rgba(100, 116, 139, 0.4)'}`
                      }}
                    >
                      <span>{isChecked ? '✓' : '+'}</span>
                      <span>{sub.label}</span>
                      <span style={{ opacity: 0.75, fontSize: '0.7rem' }}>({sub.count})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pool Diagnostics */}
          <div
            style={{
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-sm)',
              background: availableQuestions.length === 0 ? 'rgba(239, 68, 68, 0.15)' : availableQuestions.length < hostSettings.questionCount ? 'rgba(245, 158, 11, 0.15)' : 'rgba(16, 185, 129, 0.15)',
              border: `1px solid ${availableQuestions.length === 0 ? '#ef4444' : availableQuestions.length < hostSettings.questionCount ? '#f59e0b' : '#10b981'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.85rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: availableQuestions.length === 0 ? '#fca5a5' : availableQuestions.length < hostSettings.questionCount ? '#fde68a' : '#6ee7b7' }}>
              <span>{availableQuestions.length === 0 ? '🔴' : availableQuestions.length < hostSettings.questionCount ? '⚠️' : '🟢'}</span>
              <span>
                {availableQuestions.length === 0
                  ? 'Zero questions found matching this filter.'
                  : availableQuestions.length < hostSettings.questionCount
                  ? `Pool only has ${availableQuestions.length} questions (below round target of ${hostSettings.questionCount}).`
                  : `Healthy inventory: ${availableQuestions.length} questions available.`}
              </span>
            </div>
            <span style={{ fontFamily: "'Space Mono', monospace", fontWeight: 800, color: '#ffffff' }}>
              POOL: {availableQuestions.length} Qs
            </span>
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderTop: '1px solid var(--border-color)',
            background: '#060e20',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {hostGameState !== 'LOBBY' && (
              <button
                type="button"
                className="btn-secondary"
                style={{ minHeight: '44px', borderColor: '#f59e0b', color: '#fde68a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                onClick={handleReturnToLobby}
              >
                <RotateCcw size={16} />
                <span>Restart / Return to Lobby</span>
              </button>
            )}
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: '44px', borderColor: '#ef4444', color: '#fca5a5', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              onClick={() => {
                setShowSettingsModal(false);
                setShowStopHostingConfirm(true);
              }}
            >
              <XCircle size={16} />
              <span>Stop Hosting</span>
            </button>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: '44px' }}
              onClick={() => setShowSettingsModal(false)}
            >
              Close
            </button>
            <button
              type="button"
              className="btn-primary"
              style={{ minHeight: '44px', background: '#10b981', borderColor: '#10b981', color: '#090d16', fontWeight: 800 }}
              onClick={() => {
                handleUpdateSettings(hostSettings);
                setShowSettingsModal(false);
              }}
            >
              ✓ Apply & Broadcast
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
