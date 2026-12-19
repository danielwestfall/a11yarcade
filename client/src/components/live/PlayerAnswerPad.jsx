// Classic: cadet answer pad, with an optional Target Range arena (answers as targets to blast)
import QuestionMascotCompanion from '../QuestionMascotCompanion';
import { SHAPE_ICONS, SHAPE_NAMES } from './liveConstants';
import { ArenaLiveRegions, TargetRangeBoard, useArena } from '../../arena';

export default function PlayerAnswerPad({ currentQuestionData, submitPlayerChoice, timerLeft }) {
  const arena = useArena();
  const inArena = arena.settings.answerMode === 'arena';
  const q = currentQuestionData?.question || currentQuestionData;
  const arenaChoices = (q?.choices || []).map((c) => ({ id: c.id, text: c.text || `Option ${c.id}`, shape: c.shape }));

  const modeToggle = (
    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minHeight: '44px', fontWeight: 700 }}>
      <input
        type="checkbox"
        checked={inArena}
        onChange={(e) => arena.setSettings({ answerMode: e.target.checked ? 'arena' : 'buttons' })}
        style={{ width: '1.25rem', height: '1.25rem' }}
      />
      Answer in the arena: blast the right answer (Target Range)
    </label>
  );

  if (inArena && arenaChoices.length) {
    return (
      <div style={{ maxWidth: '1000px', margin: '0 auto', width: '100%' }}>
        <ArenaLiveRegions politeRef={arena.politeRef} assertiveRef={arena.assertiveRef} />
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
          {modeToggle}
          {timerLeft > 0 && <span style={{ fontWeight: 800, color: '#38bdf8' }}>{timerLeft}s remaining</span>}
        </div>
        {q?.question && <p style={{ fontWeight: 800, fontSize: '1.15rem', margin: '0 0 0.6rem' }}>{q.question}</p>}
        <TargetRangeBoard
          questionId={q?.id || q?.question}
          questionText={q?.question || 'Pick an answer.'}
          choices={arenaChoices}
          onAnswer={submitPlayerChoice}
          arena={arena}
        />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '540px', margin: '0 auto', width: '100%' }}>
      {modeToggle}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', color: 'var(--text-secondary)' }}>
        <span>Question in progress...</span>
        {timerLeft > 0 && <span style={{ fontWeight: 800, color: '#38bdf8' }}>{timerLeft}s remaining</span>}
      </div>

      {currentQuestionData?.question && (
        <QuestionMascotCompanion question={currentQuestionData.question} compact={true} />
      )}

      {/* Dynamic Answers Grid (Supports True/False 2-choice & Multiple Choice 4-choice) */}
      <div
        className="answers-grid"
        style={(currentQuestionData?.question?.choices || currentQuestionData?.choices)?.length === 2 ? { gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' } : {}}
      >
        {(currentQuestionData?.question?.choices || currentQuestionData?.choices || [
          { id: 'A', text: 'Option A', shape: 'triangle' },
          { id: 'B', text: 'Option B', shape: 'diamond' },
          { id: 'C', text: 'Option C', shape: 'circle' },
          { id: 'D', text: 'Option D', shape: 'square' }
        ]).map((c, idx) => {
          const shapeIcon = SHAPE_ICONS[c.shape] || '▲';
          const shapeName = SHAPE_NAMES[c.shape] || 'Shape';
          const isTwoChoice = (currentQuestionData?.question?.choices || currentQuestionData?.choices)?.length === 2;
          const keyShortcut = isTwoChoice ? (idx === 0 ? '1 / T' : '2 / F') : `${idx + 1}`;
          return (
            <button
              key={c.id}
              type="button"
              className={`answer-btn ${c.shape}`}
              onClick={() => submitPlayerChoice(c.id)}
              aria-label={`${c.text || `Option ${c.id}`}: ${shapeName}`}
              style={{ minHeight: '120px', fontSize: '1.25rem' }}
            >
              <span className="shape-badge" style={{ fontSize: '2rem', width: '56px', height: '56px' }}>{shapeIcon}</span>
              <span style={{ fontWeight: 800 }}>{c.text || `Option ${c.id}`}</span>
              <span className="shape-badge-key">{keyShortcut}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
