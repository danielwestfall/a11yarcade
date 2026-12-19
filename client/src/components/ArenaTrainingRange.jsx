// Arena Training Range: a short solo warm-up that shows off the shared arena kit.
// Six everyday barriers stand around you. Find each one, blast it, and read why the fix matters.
import { useCallback, useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ArenaLiveRegions, ArenaSettings, ArenaStage, ringBearings, useArena } from '../arena';

const BARRIERS = [
  { label: 'Image with no alt text', fix: 'Fixed: the image now has alt text that says what it shows.', cite: 'WCAG 2.2 SC 1.1.1 Non-text Content', shape: 'triangle', color: '#f87171' },
  { label: 'Stairs-only entrance', fix: 'Fixed: a ramp at 1:12 now runs beside the steps.', cite: 'ADA Standards 405.2', shape: 'diamond', color: '#38bdf8' },
  { label: 'Video with no captions', fix: 'Fixed: the video now has accurate captions.', cite: 'WCAG 2.2 SC 1.2.2 Captions (Prerecorded)', shape: 'circle', color: '#f59e0b' },
  { label: 'Keyboard-trap pop-up', fix: 'Fixed: the pop-up closes with Escape and returns focus.', cite: 'WCAG 2.2 SC 2.1.2 No Keyboard Trap', shape: 'square', color: '#10b981' },
  { label: 'Heavy door with a round knob', fix: 'Fixed: a lever handle and a push-button opener.', cite: 'ADA Standards 309.4 and 404.2.7', shape: 'triangle', color: '#c084fc' },
  { label: 'Low-contrast billboard', fix: 'Fixed: text now meets a 4.5 to 1 contrast ratio.', cite: 'WCAG 2.2 SC 1.4.3 Contrast (Minimum)', shape: 'diamond', color: '#facc15' }
];

function freshTargets() {
  const bearings = ringBearings(BARRIERS.length);
  return BARRIERS.map((b, i) => ({ ...b, id: `b${i}`, bearing: bearings[i], done: false }));
}

export default function ArenaTrainingRange({ onBack }) {
  const { audio, announcer, settings, setSettings, reducedMotion, politeRef, assertiveRef } = useArena();
  const [targets, setTargets] = useState(freshTargets);
  const [log, setLog] = useState([]);
  const [misses, setMisses] = useState(0);
  const [startedAt, setStartedAt] = useState(null);
  const [finishedIn, setFinishedIn] = useState(null);
  const stageRef = useRef(null);

  const left = useMemo(() => targets.filter((t) => !t.done).length, [targets]);

  const onHit = useCallback((t) => {
    const start = startedAt ?? performance.now();
    if (startedAt === null) setStartedAt(start);
    audio.fix();
    setTargets((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: true } : x)));
    setLog((prev) => [{ id: t.id, label: t.label, fix: t.fix, cite: t.cite }, ...prev]);
    const remaining = left - 1;
    if (remaining <= 0) {
      const secs = Math.round((performance.now() - start) / 100) / 10;
      setFinishedIn(secs);
      announcer.say(`${t.fix} That's every barrier. Range cleared in ${secs} seconds.`, { urgent: true });
    } else {
      announcer.say(`${t.fix} ${remaining} to go.`, { urgent: true });
    }
  }, [announcer, audio, left, startedAt]);

  const onMiss = useCallback(() => {
    if (startedAt === null) setStartedAt(performance.now());
    setMisses((m) => m + 1);
    announcer.say('Missed. Aim at a target first: press T or choose Next target.');
  }, [announcer, startedAt]);

  const restart = () => {
    setTargets(freshTargets());
    setLog([]);
    setMisses(0);
    setStartedAt(null);
    setFinishedIn(null);
    announcer.say('New range. Six barriers are standing around you.');
    stageRef.current?.focus();
  };

  return (
    <div className="card" style={{ maxWidth: '1100px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <ArenaLiveRegions politeRef={politeRef} assertiveRef={assertiveRef} />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <button type="button" className="arena__btn" onClick={onBack}><ArrowLeft size={18} aria-hidden="true" /> Back to the solo arcade</button>
        <p style={{ margin: 0, fontWeight: 700 }} aria-live="off">
          Barriers left: {left} of {targets.length} · Misses: {misses}
        </p>
      </div>
      <div>
        <h2 style={{ margin: '0 0 0.25rem' }}>Arena Training Range</h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          Six barriers stand all around you. Turn or press Next target to aim, listen for the sonar double-ping, then blast.
          This range is a preview of the A11y-blaster-style arena that the party games are moving to.
        </p>
      </div>

      <ArenaStage
        ref={stageRef}
        targets={targets}
        onHit={onHit}
        onMiss={onMiss}
        audio={audio}
        announcer={announcer}
        layout={settings.layout}
        srMode={settings.srMode}
        reducedMotion={reducedMotion}
        sonar={settings.sonar}
        disabled={finishedIn !== null}
        label="Training range"
      />

      {finishedIn !== null && (
        <div role="group" aria-labelledby="range-done" style={{ textAlign: 'center' }}>
          <h3 id="range-done" style={{ margin: '0 0 0.4rem' }}>Range cleared in {finishedIn} seconds with {misses} miss{misses === 1 ? '' : 'es'}.</h3>
          <button type="button" className="arena__btn arena__btn--fire" onClick={restart}>Run the range again</button>
        </div>
      )}

      <ArenaSettings settings={settings} setSettings={setSettings} idPrefix="range" />

      {log.length > 0 && (
        <section aria-labelledby="range-log-h">
          <h3 id="range-log-h" style={{ margin: '0 0 0.4rem' }}>What you fixed</h3>
          <ul style={{ margin: 0, paddingLeft: '1.2rem', display: 'grid', gap: '0.35rem' }}>
            {log.map((e) => (
              <li key={e.id}><strong>{e.label}.</strong> {e.fix} <em>({e.cite})</em></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
