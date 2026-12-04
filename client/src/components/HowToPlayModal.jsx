import React, { useRef } from 'react';
import { X, HelpCircle, Users, Clock, Sparkles, Keyboard } from 'lucide-react';
import { getGameGuide } from '../data/gameGuides';
import { useFocusTrap } from '../utils/useFocusTrap';

export default function HowToPlayModal({ modeKey, onClose }) {
  const modalRef = useRef(null);
  const isOpen = Boolean(modeKey);
  useFocusTrap(isOpen, modalRef, onClose);

  if (!isOpen) return null;
  const guide = getGameGuide(modeKey);

  const isCoop = guide.category.includes('Co-Op');
  const categoryBg = isCoop ? 'var(--arcade-green, #10b981)' : 'var(--arcade-cyan, #38bdf8)';
  const categoryFg = isCoop ? 'var(--on-arcade-green, #090d16)' : 'var(--on-arcade-cyan, #090d16)';

  return (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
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
        aria-labelledby="how-to-play-title"
        style={{
          width: '100%',
          maxWidth: '580px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--bg-surface-elevated, #0f172a)',
          color: 'var(--text-primary, #f8fafc)',
          border: '2px solid var(--arcade-cyan, #38bdf8)',
          borderRadius: 'var(--radius-md, 14px)',
          padding: '1.35rem 1.5rem',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.55)'
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.75rem',
            borderBottom: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.28))',
            paddingBottom: '0.9rem',
            marginBottom: '1rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontSize: '2rem', lineHeight: 1 }} aria-hidden="true">
              {guide.icon}
            </span>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.2rem' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    padding: '0.18rem 0.55rem',
                    borderRadius: '999px',
                    background: categoryBg,
                    color: categoryFg,
                    fontFamily: "'Space Mono', monospace",
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    textTransform: 'uppercase'
                  }}
                >
                  {guide.category}
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary, #cbd5e1)',
                    fontFamily: "'Space Mono', monospace"
                  }}
                >
                  <HelpCircle size={14} aria-hidden="true" /> Quick Guide
                </span>
              </div>
              <h2
                id="how-to-play-title"
                style={{
                  margin: 0,
                  fontSize: '1.35rem',
                  fontFamily: "'Space Grotesk', sans-serif",
                  fontWeight: 800,
                  color: 'var(--text-primary, #f8fafc)'
                }}
              >
                How to Play: {guide.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close How to Play guide"
            style={{
              minWidth: '44px',
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--bg-surface, #1e293b)',
              border: '1.5px solid var(--border-subtle, rgba(148, 163, 184, 0.45))',
              borderRadius: '8px',
              color: 'var(--text-primary, #f8fafc)',
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Summary & Meta Badges */}
        <p
          style={{
            margin: '0 0 0.85rem 0',
            fontSize: '0.98rem',
            lineHeight: 1.55,
            color: 'var(--text-primary, #f8fafc)',
            fontWeight: 500
          }}
        >
          {guide.summary}
        </p>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.6rem',
            marginBottom: '1rem'
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.3rem 0.65rem',
              borderRadius: '8px',
              background: 'var(--bg-surface, #1e293b)',
              border: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.3))',
              fontSize: '0.8rem',
              fontFamily: "'Space Mono', monospace",
              color: 'var(--text-primary, #f8fafc)'
            }}
          >
            <Users size={14} aria-hidden="true" /> {guide.players}
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.3rem 0.65rem',
              borderRadius: '8px',
              background: 'var(--bg-surface, #1e293b)',
              border: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.3))',
              fontSize: '0.8rem',
              fontFamily: "'Space Mono', monospace",
              color: 'var(--text-primary, #f8fafc)'
            }}
          >
            <Clock size={14} aria-hidden="true" /> {guide.duration}
          </span>
        </div>

        {/* 3-Step Visual Walkthrough */}
        <ol
          style={{
            listStyle: 'none',
            padding: 0,
            margin: '0 0 1rem 0',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem'
          }}
        >
          {guide.steps.map((step, idx) => (
            <li
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.75rem',
                padding: '0.75rem 0.85rem',
                borderRadius: '10px',
                background: 'var(--bg-surface, #1e293b)',
                border: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.25))'
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  background: 'var(--arcade-yellow, #facc15)',
                  color: 'var(--on-arcade-yellow, #090d16)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: "'Space Mono', monospace",
                  fontWeight: 900,
                  fontSize: '0.82rem',
                  flexShrink: 0,
                  marginTop: '0.1rem'
                }}
              >
                {idx + 1}
              </span>
              <span style={{ fontSize: '0.92rem', lineHeight: 1.5, color: 'var(--text-primary, #f8fafc)' }}>
                {step}
              </span>
            </li>
          ))}
        </ol>

        {/* Pro Tip */}
        <div
          style={{
            padding: '0.75rem 0.9rem',
            borderRadius: '10px',
            background: 'var(--bg-surface, #1e293b)',
            borderLeft: '4px solid var(--arcade-yellow, #facc15)',
            marginBottom: '0.85rem',
            fontSize: '0.88rem',
            lineHeight: 1.5,
            color: 'var(--text-primary, #f8fafc)'
          }}
        >
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', marginRight: '0.35rem' }}>
            <Sparkles size={15} aria-hidden="true" /> Pro Tip:
          </strong>
          {guide.proTip}
        </div>

        {/* Controls Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            paddingTop: '0.65rem',
            borderTop: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.25))'
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              fontSize: '0.8rem',
              fontFamily: "'Space Mono', monospace",
              color: 'var(--text-secondary, #cbd5e1)'
            }}
          >
            <Keyboard size={15} aria-hidden="true" /> {guide.controls}
          </span>

          <button
            type="button"
            onClick={onClose}
            className="btn-primary"
            style={{
              minHeight: '44px',
              padding: '0.55rem 1.25rem',
              fontWeight: 800,
              cursor: 'pointer'
            }}
          >
            Got It!
          </button>
        </div>
      </div>
    </div>
  );
}
