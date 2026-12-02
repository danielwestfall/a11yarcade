import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { soundManager } from '../utils/sound';

export default function TauntNotificationToast({ taunt, onDismiss }) {
  const [paused, setPaused] = useState(false);
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!taunt) return;
    if (taunt.soundFx) {
      soundManager.playSoundById(taunt.soundFx);
    }
  }, [taunt]);

  useEffect(() => {
    if (!taunt || paused) return undefined;
    const timer = setTimeout(() => {
      if (dismissRef.current) dismissRef.current();
    }, 4800);
    return () => clearTimeout(timer);
  }, [taunt, paused]);

  if (!taunt) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      style={{
        position: 'fixed',
        top: '24px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 9999,
        maxWidth: '92vw',
        width: '540px',
        background: 'var(--bg-surface)',
        border: '2px solid var(--border-bright, #ec4899)',
        borderRadius: '12px',
        boxShadow: '0 0 32px rgba(236, 72, 153, 0.3), 0 8px 32px rgba(0, 0, 0, 0.45)',
        padding: '1rem 1.25rem',
        animation: 'slideDownBounce 0.4s ease-out forwards',
        color: 'var(--text-primary)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <span style={{ fontSize: '1.8rem', flexShrink: 0 }} aria-hidden="true">
            {taunt.avatar || '🎮'}
          </span>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <strong style={{ color: 'var(--text-primary)', fontSize: '1rem', fontFamily: "'Space Grotesk', sans-serif" }}>
                {taunt.nickname}
              </strong>
              <span
                className="badge-dark-bg"
                style={{
                  fontSize: '0.72rem',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '4px',
                  background: '#831843',
                  color: '#ffffff',
                  fontFamily: "'Space Mono', monospace",
                  fontWeight: 700
                }}
              >
                🔥 FIRED A TAUNT!
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Broadcast to all players in the room
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onDismiss && onDismiss()}
          aria-label="Dismiss taunt alert"
          style={{
            background: 'transparent',
            border: '1px solid var(--border-color)',
            borderRadius: '8px',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            padding: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: '44px',
            minHeight: '44px',
            flexShrink: 0
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <blockquote
        style={{
          margin: '0.75rem 0 0 0',
          padding: '0.75rem 1rem',
          background: 'var(--bg-surface-elevated)',
          borderLeft: '4px solid var(--arcade-purple, #ec4899)',
          borderRadius: '6px',
          fontSize: '1.05rem',
          fontStyle: 'italic',
          lineHeight: 1.5,
          color: 'var(--text-primary)',
          fontFamily: "'Space Grotesk', sans-serif"
        }}
      >
        "{taunt.tauntText}"
      </blockquote>
    </div>
  );
}
