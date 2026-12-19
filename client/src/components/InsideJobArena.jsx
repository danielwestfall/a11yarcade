// Inside Job: the Saboteur remix in first person. You stand in the server room.
// Server racks, your crewmates' consoles and the emergency alarm stand around you.
//  - Blast a rack to patch it (2 AP). The Saboteur can switch to the glitch tool and corrupt it instead.
//  - Blast a crewmate's console to run an Audit Ping on them (3 AP).
//  - Blast the alarm twice to call an Emergency Standup (4 AP); the second blast confirms it.
//  - When a rack loses integrity, a siren sounds from that rack's direction, so you can hear where the attack is.
// Everything is a button as well as a key, and screen reader mode narrates every move (see the arena kit).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArenaLiveRegions, ArenaSettings, ArenaStage, AUDIT_COST, describeDirection, layoutServerRoom, PATCH_COST,
  relativeAngle, shortRackName, STANDUP_COST, useArena
} from '../arena';

const short = (need, have) => `You need ${need} AP and have ${have}. Answer drills to earn more.`;
const RACK_COLORS = ['#38bdf8', '#f59e0b', '#c084fc', '#10b981', '#f87171', '#facc15'];
const ALARM_CONFIRM_MS = 4000;
const ACTION_TIMEOUT_MS = 4000;

// Resolve a callback-style or promise action, with a timeout so the arena never hangs on a lost reply
function settle(result) {
  return Promise.race([
    Promise.resolve(result),
    new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: 'No answer from the server. Try again.' }), ACTION_TIMEOUT_MS))
  ]);
}

export default function InsideJobArena({
  racks,
  crew,
  ap,
  isSaboteur,
  onPatch,
  onAudit,
  onStandup,
  disabled = false
}) {
  const { audio, announcer, settings, setSettings, reducedMotion, politeRef, assertiveRef } = useArena();
  const [tool, setTool] = useState('patch');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [status, setStatus] = useState('');
  const stageRef = useRef(null);
  const alarmArmedAt = useRef(0);
  const ownGlitch = useRef(null);
  const prevProgress = useRef(null);
  const apRef = useRef(ap);
  useEffect(() => { apRef.current = ap; }, [ap]);

  const glitching = isSaboteur && tool === 'glitch';

  // Bearings depend only on who is in the room, so racks and consoles never jump while you play
  const rackKey = racks.map((r) => r.id).join('|');
  const crewKey = crew.map((c) => c.id).join('|');
  const bearings = useMemo(
    () => layoutServerRoom(rackKey ? rackKey.split('|') : [], crewKey ? crewKey.split('|') : []),
    [rackKey, crewKey]
  );

  const targets = useMemo(() => {
    const list = racks.map((r, i) => {
      const secured = r.progress >= 100;
      return {
        id: `rack:${r.id}`,
        kind: 'rack',
        ref: r,
        label: `${shortRackName(r.name)} rack, ${r.progress}%`,
        doneLabel: `Secured: ${shortRackName(r.name)}`,
        // A secured rack is done for auditors, but the Saboteur can still glitch it
        done: secured && !glitching,
        shape: 'square',
        color: RACK_COLORS[i % RACK_COLORS.length],
        bearing: bearings.racks[r.id] ?? 0
      };
    });
    crew.forEach((c) => {
      list.push({
        id: `crew:${c.id}`,
        kind: 'crew',
        ref: c,
        label: `${c.name}'s console`,
        doneLabel: `${c.name}, ejected`,
        done: Boolean(c.isFrozen),
        shape: 'circle',
        color: '#e2e8f0',
        bearing: bearings.crew[c.id] ?? 0
      });
    });
    list.push({ id: 'alarm', kind: 'alarm', label: 'Emergency alarm', shape: 'triangle', color: '#ef4444', bearing: bearings.alarm, done: false });
    return list;
  }, [racks, crew, bearings, glitching]);

  // Glitch sirens: a rack that lost integrity sounds from where it stands
  useEffect(() => {
    const now = Object.fromEntries(racks.map((r) => [r.id, r.progress]));
    const before = prevProgress.current;
    prevProgress.current = now;
    if (!before) return;
    for (const r of racks) {
      if (before[r.id] === undefined || r.progress >= before[r.id]) continue;
      if (ownGlitch.current === r.id) { ownGlitch.current = null; continue; }
      const heading = stageRef.current?.getHeading?.() ?? 0;
      const rel = relativeAngle(bearings.racks[r.id] ?? 0, heading);
      audio.alarm(rel);
      announcer.say(`Glitch alarm! ${shortRackName(r.name)} rack dropped to ${r.progress}%. It is ${describeDirection(rel)}.`, { urgent: true });
    }
  }, [racks, bearings, audio, announcer]);

  const onHit = useCallback(async (t) => {
    if (busy || disabled) return;
    if (t.kind === 'rack') {
      if (apRef.current < PATCH_COST) { announcer.say(`${glitching ? 'Glitch' : 'Patch'} needs ${PATCH_COST} AP. ${short(PATCH_COST, apRef.current)}`, { urgent: true }); return; }
      setBusy(true);
      if (glitching) ownGlitch.current = t.ref.id;
      const res = await settle(onPatch(t.ref.id, glitching));
      setBusy(false);
      if (!res?.ok) { ownGlitch.current = null; announcer.say(res?.error || 'That did not go through.', { urgent: true }); return; }
      const name = shortRackName(t.ref.name);
      if (glitching) {
        audio.hurt();
        const msg = `Glitch injected into ${name}. Compliance down 5 percent. ${res.ap ?? apRef.current} AP left.`;
        setStatus(msg);
        announcer.say(msg, { urgent: true });
      } else {
        audio.fix();
        const msg = `Patched ${name}. Compliance up 5 percent. ${res.ap ?? apRef.current} AP left.`;
        setStatus(msg);
        announcer.say(msg, { urgent: true });
      }
      return;
    }
    if (t.kind === 'crew') {
      if (apRef.current < AUDIT_COST) { announcer.say(`Audit Ping needs ${AUDIT_COST} AP. ${short(AUDIT_COST, apRef.current)}`, { urgent: true }); return; }
      setBusy(true);
      const res = await settle(onAudit(t.ref.id));
      setBusy(false);
      if (!res?.ok) { announcer.say(res?.error || 'The audit did not go through.', { urgent: true }); return; }
      const r = res.report;
      setReport(r);
      const msg = `Audit Ping on ${r.name}: ${r.accuracy}% recent accuracy${r.answersCount === 0 ? ' (no answers yet)' : r.answersCount !== undefined ? ` over ${r.answersCount} answers` : ''}. ${r.suspicion} suspicion.`;
      setStatus(msg);
      announcer.say(msg, { urgent: true });
      return;
    }
    if (t.kind === 'alarm') {
      if (apRef.current < STANDUP_COST) { announcer.say(`An Emergency Standup needs ${STANDUP_COST} AP. ${short(STANDUP_COST, apRef.current)}`, { urgent: true }); return; }
      const now = Date.now();
      if (now - alarmArmedAt.current > ALARM_CONFIRM_MS) {
        alarmArmedAt.current = now;
        announcer.say(`Alarm armed. Blast it again within ${ALARM_CONFIRM_MS / 1000} seconds to call an Emergency Standup for ${STANDUP_COST} AP.`, { urgent: true });
        return;
      }
      alarmArmedAt.current = 0;
      setBusy(true);
      const res = await settle(onStandup());
      setBusy(false);
      if (!res?.ok) announcer.say(res?.error || 'The standup did not go through.', { urgent: true });
    }
  }, [busy, disabled, glitching, onPatch, onAudit, onStandup, announcer, audio]);

  const onMiss = useCallback(() => {
    announcer.say('Nothing there. Aim at a rack, a console or the alarm first: press T or choose Next target.');
  }, [announcer]);

  const switchTool = useCallback((next) => {
    setTool(next);
    announcer.say(next === 'glitch'
      ? 'Glitch tool ready. Blasting a rack now corrupts it. Press G to go back to patching.'
      : 'Patch tool ready. Blasting a rack now repairs it.');
  }, [announcer]);

  // G swaps tools for the Saboteur. Only when the arena did not already use the key.
  const onKeyDown = (e) => {
    if (!isSaboteur || e.defaultPrevented || e.repeat || e.code !== 'KeyG') return;
    if (!e.target.closest?.('.arena__stage')) return;
    e.preventDefault();
    switchTool(glitching ? 'patch' : 'glitch');
  };

  const hint = `Server room. Racks are squares, crew consoles are circles, the alarm is a red triangle behind you. Blast a rack to ${glitching ? 'glitch' : 'patch'} it for ${PATCH_COST} AP, a console to audit that player for ${AUDIT_COST} AP, or the alarm twice for a standup at ${STANDUP_COST} AP.${isSaboteur ? ' Press G to swap patch and glitch tools.' : ''}`;

  return (
    <section className="inside-job" aria-labelledby="inside-job-title" onKeyDown={onKeyDown}>
      <ArenaLiveRegions politeRef={politeRef} assertiveRef={assertiveRef} />
      <div className="inside-job__bar">
        <h3 id="inside-job-title" className="inside-job__title">Inside Job: the server room</h3>
        <span className="inside-job__ap">{ap} AP</span>
      </div>
      {isSaboteur && (
        <div className="inside-job__tools" role="radiogroup" aria-label="Rack tool">
          <button type="button" role="radio" aria-checked={!glitching} className={`arena__btn${!glitching ? ' is-on' : ''}`} onClick={() => switchTool('patch')}>
            🛠️ Patch tool
          </button>
          <button type="button" role="radio" aria-checked={glitching} className={`arena__btn${glitching ? ' is-on inside-job__glitch' : ''}`} onClick={() => switchTool('glitch')}>
            😈 Glitch tool
          </button>
        </div>
      )}
      <ArenaStage
        ref={stageRef}
        targets={targets}
        onHit={onHit}
        onMiss={onMiss}
        announcer={announcer}
        audio={audio}
        layout={settings.layout}
        srMode={settings.srMode}
        reducedMotion={reducedMotion}
        sonar={settings.sonar}
        disabled={disabled || busy}
        label={`Server room${glitching ? ', glitch tool' : ''}`}
        hint={hint}
        scene="serverRoom"
      />
      <p className="inside-job__legend">
        ■ Racks: blast to {glitching ? 'glitch' : 'patch'} ({PATCH_COST} AP). ● Consoles: Audit Ping ({AUDIT_COST} AP). ▲ Alarm: blast twice for a standup ({STANDUP_COST} AP).
        A siren plays from a rack's direction when it is glitched.
      </p>
      {status && <p className="inside-job__status">{status}</p>}
      {report && (
        <div className={`inside-job__report inside-job__report--${String(report.suspicion).toLowerCase()}`}>
          <strong>{report.avatar} {report.name}</strong>: {report.accuracy}% recent accuracy, {report.suspicion} suspicion
        </div>
      )}
      <details className="inside-job__settings">
        <summary>Arena settings</summary>
        <ArenaSettings settings={settings} setSettings={setSettings} idPrefix="inside-job" />
      </details>
    </section>
  );
}
