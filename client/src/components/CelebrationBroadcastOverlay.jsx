import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { soundManager } from '../utils/sound';
import { fireConfetti } from '../utils/confetti';

export default function CelebrationBroadcastOverlay({ eventData, onDismiss }) {
  const [paused, setPaused] = useState(false);
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!eventData) return;

    if (eventData.soundId) {
      soundManager.playSoundById(eventData.soundId);
    }

    fireConfetti({
      particleCount: 60,
      spread: 80,
      origin: { y: 0.25 },
      colors: ['#f59e0b', '#ec4899', '#38bdf8', '#10b981', '#ffffff']
    });
  }, [eventData]);

  useEffect(() => {
    if (!eventData || paused) return undefined;
    const timer = setTimeout(() => {
      if (dismissRef.current) dismissRef.current();
    }, 4300);
    return () => clearTimeout(timer);
  }, [eventData, paused]);

  if (!eventData) return null;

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
        top: '20px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 10000,
        maxWidth: '94vw',
        width: '560px',
        background: 'var(--bg-surface-elevated)',
        border: '3px solid var(--arcade-amber)',
        borderRadius: '14px',
        padding: '1.15rem 1.4rem',
        boxShadow: '0 0 32px rgba(245, 158, 11, 0.35), 0 10px 36px rgba(0, 0, 0, 0.45)',
        textAlign: 'center',
        animation: 'slideDownBounce 0.35s ease-out forwards',
        color: 'var(--text-primary)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.65rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: 1, justifyContent: 'center' }}>
          <span style={{ fontSize: '2.2rem', flexShrink: 0 }} aria-hidden="true">
            {eventData.icon || '🎉'}
          </span>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: '0.75rem', fontFamily: "'Space Mono', monospace", color: 'var(--arcade-amber)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              🏆 PODIUM CHAMPION CELEBRATION
            </div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--text-primary)', fontFamily: "'Space Grotesk', sans-serif" }}>
              {eventData.nickname} FIRED {String(eventData.soundName || 'CELEBRATION').toUpperCase()}!
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onDismiss && onDismiss()}
          aria-label="Dismiss celebration broadcast"
          style={{
            background: 'transparent',
            border: '1px solid var(--border-color)',
            borderRadius: '8px',
            color: 'var(--text-primary)',
            cursor: 'pointer',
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

      <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: '0.35rem' }}>
        Live sound effect & confetti broadcast to all arcade participants!
      </div>
    </div>
  );
}
