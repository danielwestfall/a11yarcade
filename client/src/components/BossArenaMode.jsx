// Boss Arena: a top-down co-op boss battle (the Boss Raid and Raid Rush remix).
// Pick a role, move around the boss and step onto question orbs. A right answer fires your role's
// ability if you stand in range. The boss marks every attack on the floor first: you hear whether
// you are in the danger zone and which way is safe, and auto-dodge can step out for you.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArenaLiveRegions, ArenaSettings, useArena } from '../arena';
import { createBattleAudio } from './bossArena/battleAudio';
import { drawArena } from './bossArena/battleDraw';
import { chebyshev, compass, distToBoss, guidedNext, panFor } from './bossArena/battleHelpers';
import './bossArena/battle.css';

const PREFS_KEY = 'a11yarcade_boss_arena';
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; } };
const GLYPH = { circle: '●', square: '■', triangle: '▲', diamond: '◆', star: '★', hexagon: '⬢' };
const fmt = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

function Marker({ color, shape }) {
  return <span className="ba-marker" style={{ color }} aria-hidden="true">{GLYPH[shape] || '●'}</span>;
}

export default function BossArenaMode({ socket, role }) {
  const isHost = role === 'HOST';
  const { announcer, settings, setSettings, reducedMotion, politeRef, assertiveRef } = useArena();
  const audio = useMemo(() => createBattleAudio(), []);
  useEffect(() => () => audio.close(), [audio]);

  const [prefs, setPrefsState] = useState(() => ({ assist: undefined, ...readPrefs() }));
  const setPrefs = (patch) => setPrefsState((prev) => {
    const next = { ...prev, ...patch };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  const assistOn = prefs.assist ?? settings.srMode;

  const [arena, setArena] = useState(null);
  const [st, setSt] = useState(null);
  const [question, setQuestion] = useState(null);
  const [answerResult, setAnswerResult] = useState(null);
  const [danger, setDanger] = useState(null);
  const [finished, setFinished] = useState(null);
  const [error, setError] = useState('');
  const [gotoTarget, setGotoTarget] = useState('');

  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const questionRef = useRef(null);
  const latest = useRef({ st: null, recvAt: 0 });
  const state = useRef({});
  useEffect(() => { state.current = { arena, st, question, danger, settings }; });
  const myId = socket?.id;
  const say = useCallback((text, urgent = false) => announcer.say(text, { urgent }), [announcer]);

  // ------------------------------------------------------------ socket
  useEffect(() => {
    if (!socket) return undefined;
    const on = (ev, fn) => { socket.on(ev, fn); return () => socket.off(ev, fn); };
    const relPan = (x) => panFor(x - (latest.current.st?.squad.find((q) => q.id === socket.id)?.x ?? x));
    const offs = [
      on('ba-started', ({ arena: a, state: s }) => {
        setArena(a); setSt(s); latest.current = { st: s, recvAt: performance.now() }; setFinished(null); setQuestion(null); setAnswerResult(null);
        if (s.status === 'BA_PICK') say(isHost ? `${a.boss.name} appears. The squad is picking roles.` : `${a.boss.name} blocks the way! Pick your role: Shield Breaker, Combo Striker, Medic or Guardian.`, true);
      }),
      on('ba-state', (s) => { latest.current = { st: s, recvAt: performance.now() }; setSt(s); }),
      on('ba-fight', ({ roles }) => {
        const mine = roles.find((r) => r.id === socket.id);
        say(isHost ? 'The fight begins!' : `Fight! You are the ${mine ? state.current.arena?.roles.find((r) => r.id === mine.role)?.name : 'fighter'}. Press N for your next step, Z for where you are.`, true);
        if (!isHost) setTimeout(() => stageRef.current?.focus(), 40);
      }),
      on('ba-question', (q) => {
        setQuestion(q); setAnswerResult(null); audio.pickup();
        say(`Question orb! ${q.question.question} ${q.question.choices.map((c, i) => `${i + 1}: ${c.text}`).join('. ')}`);
      }),
      on('ba-question-expired', () => { setQuestion(null); say('The question orb faded.'); }),
      on('ba-arrived', () => say('Arrived.')),
      on('ba-telegraph', (tg) => {
        if (isHost) { say(`${tg.name} incoming: ${tg.hint}.`, true); return; }
      }),
      on('ba-danger', (d) => {
        setDanger(d);
        const tg = { name: d.name || latest.current.st?.telegraph?.name };
        audio.telegraph(d.inZone);
        if (d.inZone) say(`Danger! ${tg?.name || 'An attack'} is about to hit where you stand. ${d.assisted ? `Auto-dodge is moving you ${d.safe.dir}.` : d.safe ? `Move ${d.safe.dir}, or press G.` : 'Brace!'}`, true);
        else say(`${tg?.name || 'An attack'} incoming. You are safe where you are.`);
      }),
      on('ba-attack', ({ name, hits }) => {
        setDanger(null);
        audio.impact();
        if (isHost) { if (hits.length) say(`${name} hit ${hits.map((h) => h.name).join(', ')}.`); return; }
        const mine = hits.find((h) => h.id === socket.id);
        if (mine?.warded) { audio.blocked(); say(`${name} hit you, but your ward blocked it!`, true); }
        else if (mine?.down) { audio.down(); say(`${name} knocked you down! A Medic can revive you, or you get back up in 20 seconds.`, true); }
        else if (mine) { audio.hurt(); say(`${name} hit you. ${mine.hp} health left.`, true); }
        const others = hits.filter((h) => h.id !== socket.id && h.down);
        if (others.length) say(`${others.map((h) => h.name).join(', ')} went down!`);
      }),
      on('ba-ability', (e) => {
        if (e.kind === 'BREAK' && e.shattered) audio.shatter(relPan(e.x)); else audio.ability(e.kind, relPan(e.x));
        if (e.by !== socket.id) say(e.text);
      }),
      on('ba-revived', ({ by }) => { audio.revive(); say(by ? `${by} revived you!` : 'You got back up.', true); }),
      on('ba-enrage-warning', () => say('One minute left before the boss enrages!', true)),
      on('ba-finished', (d) => {
        setFinished(d); setQuestion(null); setDanger(null);
        if (d.won) audio.victory(); else audio.defeat();
        say(`${d.won ? 'Victory!' : 'Defeat.'} ${d.reason}`, true);
      })
    ];
    socket.emit('ba-sync', {}, (res) => {
      if (!res?.success) return;
      setArena(res.arena); setSt(res.state); latest.current = { st: res.state, recvAt: performance.now() };
      if (res.question) setQuestion({ question: res.question.question, timeLimit: res.question.timeLimit });
    });
    return () => offs.forEach((off) => off());
  }, [socket, audio, say, isHost]);

  useEffect(() => {
    if (!socket || isHost || !arena) return;
    socket.emit('ba-assist', { on: Boolean(assistOn) });
  }, [socket, isHost, arena, assistOn]);

  // Focus the question when it opens
  useEffect(() => {
    if (question) setTimeout(() => questionRef.current?.querySelector('button')?.focus(), 30);
  }, [question]);

  // ------------------------------------------------------------ draw loop and orb sonar
  useEffect(() => {
    if (!arena) return undefined;
    let raf = 0;
    let lastHum = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const { st: s, recvAt } = latest.current;
      const canvas = canvasRef.current;
      if (!s || !canvas) return;
      const t = performance.now();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const view = s.telegraph ? { ...s, telegraph: { ...s.telegraph, msLeft: Math.max(0, s.telegraph.msLeft - (t - recvAt)) } } : s;
      drawArena(ctx, W, H, { arena, state: view, meId: isHost ? null : myId, t, reducedMotion });
      // A soft hum from the nearest orb, so orbs can be found by ear
      if (!isHost && state.current.settings.sonar && s.status === 'BA_FIGHT' && t - lastHum > 1400) {
        lastHum = t;
        const me = s.squad.find((x) => x.id === myId);
        const orb = me && [...s.orbs].sort((a, b) => chebyshev(a, me) - chebyshev(b, me))[0];
        if (orb && me.status === 'UP' && !state.current.question) audio.orbHum(panFor(orb.x - me.x), 1 - Math.min(1, chebyshev(orb, me) / 12));
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [arena, isHost, myId, audio, reducedMotion]);

  // ------------------------------------------------------------ actions
  const ack = (ev, payload) => new Promise((resolve) => socket.emit(ev, payload, (r) => resolve(r || {})));
  const report = (r) => {
    if (!r.success) { setError(r.error || 'That did not work.'); say(r.error || 'That did not work.', true); return false; }
    setError(''); return true;
  };
  const move = async (dx, dy) => {
    audio.unlock();
    const r = await ack('ba-move', { dx, dy });
    if (r.success) audio.step();
    else if (r.bump) { audio.bump(); say(r.error); }
  };
  const goto = async (target) => {
    if (!target) return;
    const r = await ack('ba-goto', { target });
    if (report(r)) say(r.steps ? `Walking to ${r.label}, ${r.steps} steps.` : `You are at ${r.label}.`);
  };
  const fire = async () => {
    const r = await ack('ba-fire', {});
    if (report(r)) say(r.effect.text);
  };
  const pickRole = async (roleId) => {
    const r = await ack('ba-pick-role', { role: roleId });
    if (report(r)) say(`You picked ${arena.roles.find((x) => x.id === roleId).name}.`);
  };
  const answer = async (choiceId) => {
    if (!question) return;
    const r = await ack('ba-answer', { choiceId });
    if (!report(r)) return;
    setQuestion(null);
    setAnswerResult(r);
    if (r.isCorrect) audio.correct(); else audio.wrong();
    const what = r.isCorrect ? (r.effect ? `Correct! ${r.effect.text}` : `Correct! Ability charged (${r.charges}). ${r.hint} Then press F.`) : 'Not quite. New orbs open to you in 3 seconds.';
    say(`${what} ${r.explanation || ''}`, true);
    setTimeout(() => stageRef.current?.focus(), 30);
  };

  const meNow = () => state.current.st?.squad.find((x) => x.id === myId);
  const sayNext = () => {
    const { arena: a, st: s, danger: d, question: q } = state.current;
    const g = guidedNext({ me: meNow(), arena: a, state: s, danger: d, question: q });
    if (g) say(g.text);
    return g;
  };
  const sayWhere = () => {
    const { arena: a, st: s } = state.current;
    const me = meNow();
    if (!me || !a) return;
    const bb = a.bossBox;
    const tile = s.telegraph?.tiles.some((x) => x.x === me.x && x.y === me.y);
    say(`You are at column ${me.x + 1}, row ${me.y + 1}, ${me.hp} health. The boss is ${compass(bb.x + 1 - me.x, bb.y + 1 - me.y)}, ${distToBoss(bb, me)} tiles away. ${me.charges ? `${me.charges} ability ${me.charges === 1 ? 'charge' : 'charges'} stored.` : ''}${tile ? ' You are standing in the danger zone!' : ''}`);
  };
  const saySquad = () => {
    const s = state.current.st;
    const me = meNow();
    if (!s || !me) return;
    say(s.squad.filter((o) => o.id !== me.id).map((o) => `${o.name}, ${o.roleName}, ${o.status === 'DOWN' ? `down, up in ${o.reviveIn} seconds` : `${o.hp} health`}, ${compass(o.x - me.x, o.y - me.y)}`).join('. ') || 'You are fighting alone.');
  };
  const sayBoss = () => {
    const s = state.current.st;
    if (!s) return;
    const up = s.pylons.filter((p) => p.hp > 0);
    say(`${s.boss.name}: ${s.boss.hp} of ${s.boss.maxHp} health. ${up.length ? `${up.length} ${up.length === 1 ? 'shield stands' : 'shields stand'}: ${up.map((p) => `${p.name}, ${p.hp} health`).join('. ')}.` : 'Every shield is down, so the core takes full damage.'} ${fmt(s.timeLeft)} until it enrages.`);
  };

  const onStageKey = (e) => {
    const s = state.current.st;
    if (!s || s.status !== 'BA_FIGHT') return;
    const k = e.code;
    const dirs = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
    if (dirs[k]) { e.preventDefault(); move(...dirs[k]); return; }
    if (e.repeat) return;
    const act = {
      KeyO: () => goto('orb'), KeyG: () => goto('safe'), KeyF: fire, KeyN: sayNext, KeyZ: sayWhere, KeyQ: saySquad, KeyB: sayBoss,
      Escape: () => { socket.emit('ba-stop'); say('Stopped.'); },
      Enter: () => { const g = sayNext(); if (g?.fire) fire(); else if (g?.target) goto(g.target); }
    }[k];
    if (act) { e.preventDefault(); act(); }
  };

  // Number keys answer an open question
  useEffect(() => {
    if (!question || isHost) return undefined;
    const fn = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= question.question.choices.length) { e.preventDefault(); answer(question.question.choices[n - 1].id); }
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  });

  // ------------------------------------------------------------ pieces
  const lives = <ArenaLiveRegions politeRef={politeRef} assertiveRef={assertiveRef} />;
  const me = st?.squad.find((x) => x.id === myId);
  const next = useMemo(() => guidedNext({ me, arena, state: st, danger, question }), [me, arena, st, danger, question]);
  const roleInfo = (id) => arena?.roles.find((r) => r.id === id);

  const header = arena && st && (
    <div className="ba-header">
      <div className="ba-boss">
        <span className="ba-boss__avatar" aria-hidden="true">{st.boss.avatar}</span>
        <div>
          <strong>{st.boss.name}</strong>
          <div className="ba-meter" role="img" aria-label={`Boss health ${st.boss.hp} of ${st.boss.maxHp}`}><span style={{ width: `${(100 * st.boss.hp) / st.boss.maxHp}%` }} /></div>
          <div className="ba-muted">{st.boss.hp}/{st.boss.maxHp} · {st.pylons.filter((p) => p.hp > 0).length} shields up{st.boss.shielded ? ' (core takes reduced damage)' : ''}</div>
        </div>
      </div>
      <div>{st.status === 'BA_PICK' ? `Pick a role · ${st.pickLeft}s` : `Enrage in ${fmt(st.timeLeft)}`}</div>
      {me && st.status !== 'BA_PICK' && (
        <div className="ba-me" aria-hidden="true">
          <Marker color={me.color} shape={me.shape} /> {roleInfo(me.role)?.icon} {me.roleName} · {me.status === 'DOWN' ? `DOWN ${me.reviveIn}s` : `${me.hp} HP`} · charges {me.charges}{me.warded ? ' · warded' : ''}{me.role === 'STRIKER' && me.combo > 1 ? ` · combo ${me.combo}` : ''}
        </div>
      )}
    </div>
  );

  const squadPanel = st && (
    <section className="ba-panel" aria-labelledby="ba-squad">
      <h3 id="ba-squad">Squad</h3>
      <ul className="ba-list">
        {st.squad.map((s) => (
          <li key={s.id}><Marker color={s.color} shape={s.shape} /> {s.name}{s.id === myId ? ' (you)' : ''}: {roleInfo(s.role)?.icon} {s.roleName}{st.status === 'BA_PICK' ? (s.picked ? ' ✓' : ' (choosing)') : ` · ${s.status === 'DOWN' ? `down, up in ${s.reviveIn}s` : `${s.hp} HP`}${s.warded ? ' · warded' : ''}`}</li>
        ))}
      </ul>
    </section>
  );

  const logPanel = st && (
    <section className="ba-panel">
      <h3>Battle log</h3>
      <ul className="ba-list">{st.log.slice().reverse().map((l) => <li key={l.at + l.text}>{l.text}</li>)}</ul>
    </section>
  );

  const finishedPanel = finished && (
    <section className="ba-panel ba-finished" aria-labelledby="ba-fin">
      <h2 id="ba-fin">{finished.won ? 'Victory!' : 'Defeat'}</h2>
      <p>{finished.reason}</p>
      <ol className="ba-list">
        {finished.ranked.map((p) => (
          <li key={p.id}>{p.avatar} <strong>{p.nickname}</strong>, {p.roleName}: {p.score} points · {p.damage} damage · {p.healing} healing · {p.wards} wards · {p.revives} revives · {p.correct}/{p.answered} right</li>
        ))}
      </ol>
    </section>
  );

  const pickPanel = arena && st?.status === 'BA_PICK' && !isHost && (
    <section className="ba-panel ba-pick" aria-labelledby="ba-pick-title">
      <h2 id="ba-pick-title">Pick your role · {st.pickLeft}s</h2>
      <div className="ba-roles" role="radiogroup" aria-labelledby="ba-pick-title">
        {arena.roles.map((r) => (
          <button key={r.id} type="button" role="radio" aria-checked={me?.role === r.id && me?.picked} className={`ba-role${me?.role === r.id ? ' is-on' : ''}`} onClick={() => pickRole(r.id)}>
            <span className="ba-role__icon" aria-hidden="true">{r.icon}</span>
            <strong>{r.name}</strong>
            <span>{r.does}</span>
            <span className="ba-muted">{r.range}</span>
          </button>
        ))}
      </div>
      <p className="ba-muted">{me?.picked ? `You picked ${me.roleName}. Waiting for the squad.` : `Suggested for you: ${me?.roleName}.`}</p>
    </section>
  );

  // ------------------------------------------------------------ host
  if (isHost) {
    return (
      <div className="ba ba--host">
        {lives}
        {!arena && <div className="card" role="status">Waiting for Boss Arena to start…</div>}
        {header}
        {finishedPanel}
        {arena && st && !finished && (
          <div className="ba-grid">
            <canvas ref={canvasRef} className="ba-canvas" role="img" aria-label={`Arena. ${st.boss.name} in the middle with ${st.pylons.filter((p) => p.hp > 0).length} shield pylons. ${st.squad.map((s) => `${s.name}, ${s.roleName}, ${s.hp} health`).join('. ')}`} />
            <div>{squadPanel}{logPanel}</div>
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------ player
  if (!arena || !st) {
    return (
      <div className="ba">
        {lives}
        <div className="card ba-wait" role="status">
          <h2>Boss Arena</h2>
          <p>Waiting for the host to start. Pick a role, move around the boss, grab question orbs and fire your ability with every right answer. Step out of the red striped tiles before the boss attacks.</p>
          <ArenaSettings settings={settings} setSettings={setSettings} idPrefix="ba-wait" />
        </div>
      </div>
    );
  }

  const fighting = st.status === 'BA_FIGHT';
  const up = me?.status === 'UP';
  return (
    <div className="ba">
      {lives}
      {header}
      {finishedPanel}
      {pickPanel}
      {!finished && (
        <div className="ba-grid">
          <div>
            <div
              ref={stageRef}
              className="ba-stage"
              tabIndex={0}
              role="application"
              aria-roledescription="battle arena"
              aria-label="Boss Arena. Arrow keys or W A S D move. O walks to the nearest question orb, G gets you to safety, F fires a stored ability, Enter does your next step and N says it, Z says where you are, Q tells you about the squad, B tells you about the boss, Escape stops walking. Number keys answer questions."
              onKeyDown={onStageKey}
              onPointerDown={() => audio.unlock()}
            >
              <canvas ref={canvasRef} className="ba-canvas" aria-hidden="true" />
            </div>
            {fighting && <p className={`ba-next${danger?.inZone ? ' is-danger' : ''}`} aria-hidden={settings.srMode ? 'true' : undefined}>{next?.text || '…'}</p>}
            {error && <p className="ba-error" role="alert">{error}</p>}
            {fighting && (
              <div className="ba-actions" role="group" aria-label="Actions">
                <button type="button" className="ba-btn ba-btn--main" disabled={!up || (!next?.target && !next?.fire)} onClick={() => (next?.fire ? fire() : goto(next.target))}>Do next step (Enter)</button>
                <button type="button" className="ba-btn" disabled={!up} onClick={() => goto('orb')}>Nearest orb (O)</button>
                <button type="button" className="ba-btn ba-btn--danger" disabled={!up || !st.telegraph} onClick={() => goto('safe')}>Get to safety (G)</button>
                <button type="button" className="ba-btn" disabled={!up || !me?.charges} onClick={fire}>Fire ability (F){me?.charges ? ` · ${me.charges}` : ''}</button>
                <button type="button" className="ba-btn ba-btn--ghost" onClick={sayWhere}>Where am I? (Z)</button>
                <button type="button" className="ba-btn ba-btn--ghost" onClick={saySquad}>Squad (Q)</button>
                <button type="button" className="ba-btn ba-btn--ghost" onClick={sayBoss}>Boss (B)</button>
              </div>
            )}
            {fighting && (
              <div className="ba-goto">
                <label htmlFor="ba-goto">Go to</label>
                <select id="ba-goto" value={gotoTarget} onChange={(e) => setGotoTarget(e.target.value)}>
                  <option value="">Choose…</option>
                  <option value="boss">The boss</option>
                  {st.pylons.filter((p) => p.hp > 0).map((p) => <option key={p.id} value={`pylon:${p.id}`}>{p.name} ({p.hp} health)</option>)}
                  {st.squad.filter((s) => s.id !== myId).map((s) => <option key={s.id} value={`ally:${s.id}`}>{s.name}, {s.roleName}{s.status === 'DOWN' ? ' (down)' : ''}</option>)}
                  <option value="orb">Nearest question orb</option>
                </select>
                <button type="button" className="ba-btn" disabled={!up || !gotoTarget} onClick={() => goto(gotoTarget)}>Go</button>
              </div>
            )}
            {question && (
              <section className="ba-panel ba-question" ref={questionRef} aria-labelledby="ba-q-title">
                <h3 id="ba-q-title">Question orb: answer to fire {me ? roleInfo(me.role)?.name : 'your ability'}</h3>
                <p className="ba-q">{question.question.question}</p>
                <div className="ba-choices">
                  {question.question.choices.map((c, i) => (
                    <button key={c.id} type="button" className="ba-btn ba-choice" onClick={() => answer(c.id)}><span className="ba-key">{i + 1}</span> {c.text}</button>
                  ))}
                </div>
              </section>
            )}
            {answerResult && (
              <section className={`ba-panel ba-result ${answerResult.isCorrect ? 'is-right' : 'is-wrong'}`} role="status">
                <strong>{answerResult.isCorrect ? (answerResult.effect ? `✓ ${answerResult.effect.text}` : `✓ Charged. ${answerResult.hint}`) : '✕ Not quite.'}</strong> {answerResult.explanation}
              </section>
            )}
          </div>
          <div>
            {squadPanel}
            {logPanel}
            <details className="ba-panel">
              <summary>Battle settings</summary>
              <label className="arena-settings__row" htmlFor="ba-assist">
                <input id="ba-assist" type="checkbox" checked={Boolean(assistOn)} onChange={(e) => setPrefs({ assist: e.target.checked })} />
                Auto-dodge: walk out of danger zones by yourself when an attack is marked
              </label>
              <ArenaSettings settings={settings} setSettings={setSettings} idPrefix="ba" />
            </details>
          </div>
        </div>
      )}
    </div>
  );
}
