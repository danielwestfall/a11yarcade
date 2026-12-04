import React, { useState, useEffect } from 'react';
import { Volume2, MessageSquareQuote, Shuffle, VolumeX } from 'lucide-react';
import { getRandomCoachQuote } from '../utils/coachQuotes';
import { soundManager } from '../utils/sound';

export default function CoachFeedbackCard({ isCorrect, autoPlaySound = false }) {
  const [state, setState] = useState(() => ({
    forCorrect: isCorrect,
    quoteData: getRandomCoachQuote(isCorrect)
  }));
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Refresh meme reaction synchronously during render when `isCorrect` prop flips (React-recommended pattern, zero cascading effect)
  let quoteData = state.quoteData;
  if (state.forCorrect !== isCorrect) {
    const fresh = getRandomCoachQuote(isCorrect);
    quoteData = fresh;
    setState({ forCorrect: isCorrect, quoteData: fresh });
  }

  useEffect(() => {
    if (autoPlaySound) {
      soundManager.playCoachFeedback(isCorrect);
    }
  }, [isCorrect, autoPlaySound]);

  // Cancel any ongoing speech synthesis on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleNextMeme = () => {
    soundManager.playClick();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
    setState((prev) => ({
      forCorrect: isCorrect,
      quoteData: getRandomCoachQuote(isCorrect, prev.quoteData?.name)
    }));
  };

  const handlePlaySound = () => {
    soundManager.playCoachFeedback(isCorrect);
  };

  const handleSpeakQuote = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(quoteData.quote);
    utterance.rate = 0.98;
    utterance.pitch = 1.0;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  const accentColor = isCorrect ? 'var(--arcade-green, #10b981)' : 'var(--arcade-yellow, #f59e0b)';
  const onAccentColor = isCorrect ? 'var(--on-arcade-green, #090d16)' : 'var(--on-arcade-yellow, #090d16)';

  return (
    <aside
      className="coach-feedback-card"
      aria-label={`Bit-Bot A11y Meme Reaction: ${quoteData.memeTitle}`}
      style={{
        background: 'var(--bg-surface-elevated, #0f172a)',
        border: `2px solid ${accentColor}`,
        borderRadius: 'var(--radius-sm, 10px)',
        padding: '1rem 1.15rem',
        marginTop: '0.75rem',
        marginBottom: '0.75rem',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
        color: 'var(--text-primary, #f8fafc)'
      }}
    >
      {/* Header Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
          marginBottom: '0.75rem',
          borderBottom: '1px solid var(--border-color, rgba(148, 163, 184, 0.25))',
          paddingBottom: '0.5rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '0.2rem 0.55rem',
              borderRadius: '999px',
              background: accentColor,
              color: onAccentColor,
              fontFamily: "'Space Mono', monospace",
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              textTransform: 'uppercase'
            }}
          >
            {quoteData.memeTitle}
          </span>
          <span
            style={{
              fontFamily: "'Space Mono', monospace",
              fontSize: '0.78rem',
              fontWeight: 700,
              color: 'var(--text-secondary, #cbd5e1)'
            }}
          >
            • {quoteData.topic}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handlePlaySound}
            title={isCorrect ? 'Play Celebration SFX' : 'Play Comedy SFX'}
            aria-label={isCorrect ? 'Play celebration sound effect' : 'Play comedy trombone sound effect'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: '44px',
              minHeight: '44px',
              padding: '0.35rem 0.6rem',
              background: 'var(--bg-surface, #1e293b)',
              border: `1.5px solid ${accentColor}`,
              borderRadius: '6px',
              color: 'var(--text-primary, #f8fafc)',
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 700,
              gap: '0.3rem'
            }}
          >
            <Volume2 size={16} aria-hidden="true" />
            <span style={{ fontFamily: "'Space Mono', monospace" }}>
              {isCorrect ? 'SFX' : 'Wah-Wah'}
            </span>
          </button>

          {typeof window !== 'undefined' && 'speechSynthesis' in window && (
            <button
              type="button"
              onClick={handleSpeakQuote}
              title={isSpeaking ? 'Stop readout' : 'Read meme caption aloud'}
              aria-label={isSpeaking ? 'Stop reading caption aloud' : 'Read meme caption aloud'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '44px',
                minHeight: '44px',
                padding: '0.35rem 0.6rem',
                background: 'var(--bg-surface, #1e293b)',
                border: '1.5px solid var(--border-color, rgba(148, 163, 184, 0.4))',
                borderRadius: '6px',
                color: 'var(--text-primary, #f8fafc)',
                cursor: 'pointer',
                fontSize: '0.78rem',
                fontWeight: 700,
                gap: '0.3rem'
              }}
            >
              {isSpeaking ? <VolumeX size={16} aria-hidden="true" /> : <MessageSquareQuote size={16} aria-hidden="true" />}
              <span style={{ fontFamily: "'Space Mono', monospace" }}>
                {isSpeaking ? 'Stop' : 'Read'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleNextMeme}
            title="Show another Bit-Bot A11y meme"
            aria-label="Show another Bit-Bot accessibility meme"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: '44px',
              minHeight: '44px',
              padding: '0.35rem 0.6rem',
              background: 'var(--bg-surface, #1e293b)',
              border: '1.5px solid var(--border-color, rgba(148, 163, 184, 0.4))',
              borderRadius: '6px',
              color: 'var(--text-primary, #f8fafc)',
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 700,
              gap: '0.3rem'
            }}
          >
            <Shuffle size={16} aria-hidden="true" />
            <span style={{ fontFamily: "'Space Mono', monospace" }}>Next</span>
          </button>
        </div>
      </div>

      {/* Meme Artwork + High-Contrast Caption Box (never text over image!) */}
      <div
        className="coach-quote-body"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
          flexWrap: 'wrap'
        }}
      >
        <div
          style={{
            flexShrink: 0,
            width: '156px',
            borderRadius: '8px',
            overflow: 'hidden',
            border: `2px solid ${accentColor}`,
            background: '#0b1120'
          }}
        >
          <img
            src={quoteData.memeImage}
            alt={quoteData.memeAlt}
            loading="lazy"
            width={156}
            height={117}
            style={{
              display: 'block',
              width: '100%',
              height: 'auto',
              objectFit: 'cover'
            }}
          />
        </div>

        <div style={{ flex: 1, minWidth: '210px' }}>
          <div
            style={{
              fontFamily: "'Space Grotesk', sans-serif",
              fontWeight: 800,
              fontSize: '0.85rem',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              color: 'var(--text-secondary, #cbd5e1)',
              marginBottom: '0.35rem'
            }}
          >
            {quoteData.name}
          </div>
          <blockquote
            style={{
              margin: 0,
              padding: '0.65rem 0.85rem',
              background: 'var(--bg-surface, #1e293b)',
              borderLeft: `4px solid ${accentColor}`,
              borderRadius: '6px',
              color: 'var(--text-primary, #f8fafc)',
              fontSize: '1rem',
              fontWeight: 600,
              lineHeight: 1.55,
              fontFamily: "'Space Grotesk', system-ui, sans-serif"
            }}
          >
            {quoteData.quote}
          </blockquote>
        </div>
      </div>
    </aside>
  );
}
