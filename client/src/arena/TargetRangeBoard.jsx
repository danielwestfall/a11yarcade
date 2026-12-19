// Target Range board: a question's answers stand as targets around you. Blast the right one.
// Used by the solo Target Range cabinet and by Live Meeting players who choose to answer in the arena.
// Number keys 1-4 still answer directly, so nobody is forced to aim.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import ArenaStage from './ArenaStage';
import { createArmingGuard } from './arming';
import { ringBearings } from './geometry';

const SHAPE_ORDER = ['triangle', 'diamond', 'circle', 'square'];
const SHAPE_COLORS = { triangle: '#ef4444', diamond: '#38bdf8', circle: '#f59e0b', square: '#10b981' };
const UNLOCK_MS = 900;

export default function TargetRangeBoard({
  questionId,
  questionText,
  choices,
  onAnswer,
  disabled = false,
  arena,
  spreadDeg = 240,
  label = 'Target Range'
}) {
  const { audio, announcer, settings, reducedMotion } = arena;
  const guardRef = useRef(createArmingGuard(UNLOCK_MS));
  const answeredRef = useRef(false);
  const stageRef = useRef(null);

  // Callers often pass a fresh choices array each render; only a new question should reset the board
  const choiceKey = choices.map((c) => `${c.id}:${c.text}`).join('|');

  const targets = useMemo(() => {
    const bearings = ringBearings(choices.length, (spreadDeg * Math.PI) / 180);
    return choices.map((c, i) => {
      const shape = c.shape || SHAPE_ORDER[i % 4];
      return {
        id: c.id,
        label: `${i + 1}. ${c.text}`,
        shape,
        color: SHAPE_COLORS[shape] || '#38bdf8',
        bearing: bearings[i],
        done: false
      };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceKey, spreadDeg]);

  // New question: re-arm, read it out, and put the arena under the player's keys
  useEffect(() => {
    answeredRef.current = false;
    guardRef.current.open();
    announcer.say(`${questionText} Answers: ${choices.map((c, i) => `${i + 1}: ${c.text}`).join('. ')}. Aim and blast, or press the answer's number.`);
    stageRef.current?.focus();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionId, choiceKey, announcer]);

  const answer = useCallback((id) => {
    if (answeredRef.current || disabled) return false;
    if (!guardRef.current.isReady()) {
      announcer.say('The targets are still rising. Try again in a moment.');
      return false;
    }
    answeredRef.current = true;
    guardRef.current.close();
    onAnswer(id);
    return true;
  }, [announcer, disabled, onAnswer]);

  const onHit = useCallback((t) => { answer(t.id); }, [answer]);

  // Number keys answer straight away (with the same unlock delay as blasting)
  const onKeyDownCapture = (e) => {
    if (e.repeat) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= choices.length) {
      e.preventDefault();
      e.stopPropagation();
      if (answer(choices[n - 1].id)) audio.fire();
    }
  };

  return (
    <div onKeyDownCapture={onKeyDownCapture}>
      <ArenaStage
        ref={stageRef}
        targets={targets}
        onHit={onHit}
        onMiss={() => announcer.say('Missed. Press T to aim at the next answer.')}
        audio={audio}
        announcer={announcer}
        layout={settings.layout}
        srMode={settings.srMode}
        reducedMotion={reducedMotion}
        sonar={settings.sonar}
        disabled={disabled}
        label={label}
        hint="Arrow keys turn, T aims at the next answer, Space blasts, number keys answer directly, Q reads every answer."
      />
    </div>
  );
}
