import React from 'react';
import { getGameArtwork } from '../utils/gameArtwork';

export default function GameArtBanner({ mode, title, subtitle, accent = 'var(--arcade-cyan, #38bdf8)', compact = false }) {
  const art = getGameArtwork(mode);
  return (
    <div
      style={{
        position: 'relative',
        borderRadius: '12px',
        overflow: 'hidden',
        border: `2px solid ${accent}`,
        aspectRatio: compact ? '28 / 9' : '21 / 9',
        maxHeight: compact ? '155px' : '210px',
        width: '100%',
        marginBottom: '1rem',
        background: '#090d16'
      }}
    >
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
          background: 'linear-gradient(180deg, rgba(9, 13, 22, 0.1) 0%, rgba(9, 13, 22, 0.84) 100%)'
        }}
      />
      {(title || subtitle) && (
        <div className="art-banner-overlay-text" style={{ position: 'absolute', bottom: '0.7rem', left: '1rem', right: '1rem' }}>
          {title && (
            <div className="art-banner-overlay-title" style={{ fontSize: compact ? '1.2rem' : '1.45rem', fontWeight: 900, fontFamily: "'Space Grotesk', sans-serif", textShadow: '0 2px 8px rgba(0,0,0,0.8)', lineHeight: 1.2 }}>
              {title}
            </div>
          )}
          {subtitle && (
            <div className="art-banner-overlay-subtitle" style={{ fontSize: '0.78rem', fontFamily: "'Space Mono', monospace", marginTop: '0.2rem', textShadow: '0 1px 6px rgba(0,0,0,0.85)' }}>
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
