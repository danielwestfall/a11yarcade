import React, { useRef } from 'react';
import { X, Vote, Clock, HelpCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { getGameGuide } from '../../data/gameGuides';
import { useFocusTrap } from '../../utils/useFocusTrap';

export default function LobbyVoteModal({
  isOpen,
  voteState,
  voteWinner,
  myVote,
  role,
  onCastVote,
  onCloseEarly,
  onPreviewGuide,
  onDismiss
}) {
  const modalRef = useRef(null);
  useFocusTrap(isOpen, modalRef, onDismiss);

  if (!isOpen) return null;

  const candidates = voteState?.candidates || [];
  const previousTally = voteState?.previousTally || null;

  return (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && voteWinner) onDismiss?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1150,
        background: 'rgba(2, 6, 23, 0.82)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem'
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lobby-vote-title"
        style={{
          width: '100%',
          maxWidth: '720px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--bg-surface-elevated, #0f172a)',
          color: 'var(--text-primary, #f8fafc)',
          border: '2px solid var(--arcade-cyan, #38bdf8)',
          borderRadius: '14px',
          padding: '1.35rem 1.5rem',
          boxShadow: '0 22px 50px rgba(0, 0, 0, 0.55)'
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.75rem',
            paddingBottom: '0.85rem',
            marginBottom: '1rem',
            borderBottom: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.25))'
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
              <span
                style={{
                  padding: '0.2rem 0.6rem',
                  borderRadius: '999px',
                  background: 'var(--arcade-cyan, #38bdf8)',
                  color: 'var(--on-arcade-cyan, #090d16)',
                  fontFamily: "'Space Mono', monospace",
                  fontSize: '0.74rem',
                  fontWeight: 900
                }}
              >
                {voteWinner ? 'BALLOT DECIDED' : `ANONYMOUS VOTE • ROUND ${voteState?.round || 1}`}
              </span>
              {!voteWinner && voteState && (
                <span style={{ fontSize: '0.8rem', fontFamily: "'Space Mono', monospace", color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Clock size={14} aria-hidden="true" /> {voteState.timeLeft}s left • {voteState.totalVoted}/{voteState.totalEligible} voted
                </span>
              )}
            </div>
            <h2 id="lobby-vote-title" style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Vote size={22} aria-hidden="true" />
              {voteWinner ? 'Winning Game Selected!' : 'Vote Anonymously for the Next Game'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close anonymous group vote modal"
            style={{
              minWidth: '44px',
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--bg-surface)',
              border: '1.5px solid var(--border-subtle, rgba(148, 163, 184, 0.4))',
              borderRadius: '8px',
              color: 'var(--text-primary)',
              cursor: 'pointer'
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Winner Result Screen */}
        {voteWinner ? (
          <div style={{ textAlign: 'center', padding: '1rem 0.5rem' }}>
            {(() => {
              const g = getGameGuide(voteWinner.winner);
              return (
                <>
                  <div style={{ fontSize: '3.2rem', marginBottom: '0.4rem' }} aria-hidden="true">{g.icon}</div>
                  <h3 style={{ margin: '0 0 0.35rem 0', fontSize: '1.55rem', fontWeight: 900 }}>
                    {g.title}
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                    {voteWinner.tiebreaker
                      ? 'Runoff tie broken randomly among the top tied finalists!'
                      : `Won with clear group support in Round ${voteWinner.round}!`}
                  </p>
                  {Array.isArray(voteWinner.tally) && voteWinner.tally.length > 0 && (
                    <div style={{ textAlign: 'left', maxWidth: '440px', margin: '0 auto 1.25rem auto', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      {voteWinner.tally.map((row) => {
                        const modeKey = row.mode || row.gameMode;
                        const rowGuide = getGameGuide(modeKey);
                        const pct = row.pct !== undefined ? `${row.pct}%` : '';
                        return (
                          <div key={modeKey} style={{ padding: '0.5rem 0.75rem', borderRadius: '8px', background: 'var(--bg-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.86rem', border: modeKey === voteWinner.winner ? '2px solid var(--arcade-green)' : '1px solid var(--border-color)' }}>
                            <span style={{ fontWeight: 800 }}>{rowGuide.icon} {rowGuide.title}</span>
                            <span style={{ fontFamily: "'Space Mono', monospace", fontWeight: 800 }}>
                              {row.votes} vote{row.votes === 1 ? '' : 's'}{pct ? ` (${pct})` : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <button type="button" className="btn-primary" onClick={onDismiss} style={{ minHeight: '44px', padding: '0.55rem 1.5rem', fontWeight: 800 }}>
                    <Sparkles size={16} aria-hidden="true" /> Ready in Lobby!
                  </button>
                </>
              );
            })()}
          </div>
        ) : (
          <>
            <p style={{ margin: '0 0 0.9rem 0', fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              🔒 <strong>100% Anonymous Ballot</strong> — nobody sees who voted for what. If no single game reaches &gt;50% majority, the top finalists advance to an instant runoff round!
            </p>

            {/* Previous Round Narrowing Notice */}
            {previousTally && (
              <div style={{ padding: '0.65rem 0.85rem', borderRadius: '8px', background: 'var(--bg-surface)', borderLeft: '4px solid var(--arcade-yellow)', marginBottom: '0.95rem', fontSize: '0.84rem' }}>
                <strong>Runoff Narrowing!</strong> No game reached a majority in the previous round — pick your favorite among the top {candidates.length} finalists below.
              </div>
            )}

            {/* Ballot Candidate Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
              {candidates.map((modeKey) => {
                const guide = getGameGuide(modeKey);
                const selected = myVote === modeKey;
                return (
                  <div
                    key={modeKey}
                    style={{
                      padding: '0.8rem',
                      borderRadius: '10px',
                      background: 'var(--bg-surface)',
                      border: `2px solid ${selected ? 'var(--arcade-green, #10b981)' : 'var(--border-color)'}`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '0.55rem'
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', marginBottom: '0.25rem' }}>
                        <span style={{ fontSize: '1.4rem' }} aria-hidden="true">{guide.icon}</span>
                        <span style={{ fontSize: '0.7rem', fontFamily: "'Space Mono', monospace", fontWeight: 800, color: 'var(--arcade-cyan)' }}>
                          {guide.category}
                        </span>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: '0.95rem', marginBottom: '0.2rem' }}>{guide.title}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>{guide.summary}</div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => onCastVote?.(modeKey)}
                        aria-pressed={selected}
                        className={selected ? 'btn-primary' : 'btn-secondary'}
                        style={{ flex: 1, minHeight: '44px', fontSize: '0.82rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}
                      >
                        {selected && <CheckCircle2 size={15} aria-hidden="true" />}
                        <span>{selected ? 'Voted' : 'Vote'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPreviewGuide?.(modeKey)}
                        aria-label={`How to Play ${guide.title}`}
                        title={`How to Play ${guide.title}`}
                        className="btn-secondary"
                        style={{ minWidth: '44px', minHeight: '44px', padding: '0.35rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <HelpCircle size={17} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {role === 'HOST' && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.25))' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onCloseEarly}
                  style={{ minHeight: '44px', fontSize: '0.84rem', fontWeight: 700 }}
                >
                  Tally Round Early
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
