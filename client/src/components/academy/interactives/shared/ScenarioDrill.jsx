// Shared multiple-choice "scenario drill" pieces used by the Academy case-study labs.
// Previously copy-pasted (~80 lines) into nine labs; centralized so styling and a11y fixes land once.

const OPTION_ROW_STYLE = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: '0.75rem',
  padding: '0.75rem 1rem',
  borderRadius: '6px',
  textAlign: 'left',
  transition: 'all 0.15s ease'
};

const BADGE_STYLE = {
  width: '24px',
  height: '24px',
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontWeight: 700,
  fontSize: '0.75rem',
  flexShrink: 0
};

// #b91c1c keeps white badge text at 6.5:1 (the old #ef4444 was 3.8:1, below WCAG 1.4.3 AA)
const WRONG_STRONG = '#b91c1c';
const WRONG_BORDER = '#ef4444';

/** Answer options; after answering, highlights the correct option and the learner's wrong pick. */
export function ScenarioOptions({ options, selectedOption, isAnswered, onSelect }) {
  return options.map((opt) => {
    const isChosen = selectedOption === opt.id;
    let optBorder = 'var(--border-color)';
    let optBg = 'var(--bg-secondary)';
    if (isAnswered) {
      if (opt.isCorrect) {
        optBorder = 'var(--arcade-green)';
        optBg = 'rgba(16, 185, 129, 0.12)';
      } else if (isChosen) {
        optBorder = WRONG_BORDER;
        optBg = 'rgba(239, 68, 68, 0.12)';
      }
    }
    const badgeBg = isAnswered && opt.isCorrect
      ? 'var(--arcade-green)'
      : isAnswered && isChosen ? WRONG_STRONG : 'rgba(255,255,255,0.1)';
    return (
      <button
        key={opt.id}
        type="button"
        onClick={() => onSelect(opt.id)}
        disabled={isAnswered}
        style={{
          ...OPTION_ROW_STYLE,
          background: optBg,
          border: `1px solid ${optBorder}`,
          cursor: isAnswered ? 'default' : 'pointer'
        }}
      >
        <div
          style={{
            ...BADGE_STYLE,
            background: badgeBg,
            color: isAnswered && (opt.isCorrect || isChosen) ? '#ffffff' : 'var(--text-primary)'
          }}
        >
          {opt.id}
        </div>
        <div style={{ fontSize: '0.85rem', lineHeight: 1.45, color: 'var(--text-primary)' }}>
          {opt.text}
        </div>
      </button>
    );
  });
}

/** Post-answer rationale banner. */
export function ScenarioRationale({ isCorrect, correctLabel, incorrectLabel, explanation }) {
  return (
    <div
      style={{
        padding: '0.85rem',
        borderRadius: '6px',
        background: isCorrect ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
        border: `1px solid ${isCorrect ? 'var(--arcade-green)' : WRONG_BORDER}`,
        fontSize: '0.85rem',
        lineHeight: 1.5,
        color: 'var(--text-primary)'
      }}
    >
      <strong>{isCorrect ? correctLabel : incorrectLabel}</strong> {explanation}
    </div>
  );
}
