// Street Sprint: race a downtown loop (the Grand Prix remix).
// Steer between three lanes to dodge obstacles, draft and fire nitro. At every curve the whole field
// gets the same question: the fastest right answer takes the inside line and the lead.
// Two views, switched with C: an in-car cockpit and a top-down chase camera. Everything works by
// keyboard, touch and screen reader, and obstacle warnings beep from the lane they are in.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArenaLiveRegions, ArenaSettings, useArena } from '../arena';
import { createSprintAudio } from './sprint/sprintAudio';
import { drawCockpit, drawTopDown } from './sprint/sprintDraw';
import {
  LANE_LABELS, LANE_SHORT, OBSTACLE_NAMES, buildTrack, describeNear, describeRace, dodgeAdvice, lapOf, obstaclesAhead, ordinal
} from './sprint/trackGeometry';
import './sprint/sprint.css';

const PREFS_KEY = 'a11yarcade_sprint';
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; } };
const GLYPH = { circle: '●', square: '■', triangle: '▲', diamond: '◆', star: '★', hexagon: '⬢' };
const WARN_RANGE = 90;

function Marker({ color, shape }) {
  return <span className="ss-marker" style={{ color }} aria-hidden="true">{GLYPH[shape] || '●'}</span>;
}

export default function StreetSprintMode({ socket, role }) {
  const isHost = role === 'HOST';
  const { announcer, settings, setSettings, reducedMotion, politeRef, assertiveRef } = useArena();
  const audio = useMemo(() => createSprintAudio(), []);
  useEffect(() => () => audio.close(), [audio]);

  const [prefs, setPrefsState] = useState(() => ({ view: undefined, assist: undefined, engine: true, ...readPrefs() }));
  const setPrefs = (patch) => setPrefsState((prev) => {
    const next = { ...prev, ...patch };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  const view = isHost ? 'top' : (prefs.view || (reducedMotion ? 'top' : 'cockpit'));
  const assistOn = prefs.assist ?? settings.srMode;

  const [info, setInfo] = useState(null);
  const [status, setStatus] = useState(null);
  const [hud, setHud] = useState(null);
  const [curve, setCurve] = useState(null);
  const [result, setResult] = useState(null);
  const [finished, setFinished] = useState(null);
  const [countdown, setCountdown] = useState(null);
  const [error, setError] = useState('');
  const [clock, setClock] = useState(0);

  const g = useMemo(() => (info ? buildTrack(info.track) : null), [info]);
  const roster = useMemo(() => info?.roster || [], [info]);

  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const choicesRef = useRef(null);
  const live = useRef({ cars: new Map(), recvAt: 0, status: null, disp: new Map(), warned: new Set(), nextBeep: new Map(), place: 0, lap: 0, placeSaidAt: 0, hudAt: 0 });
  const state = useRef({});
  useEffect(() => { state.current = { info, g, prefs, curve, status, settings, assistOn, roster, view }; });

  const myId = socket?.id;
  const say = useCallback((text, urgent = false) => announcer.say(text, { urgent }), [announcer]);

  // ------------------------------------------------------------ socket
  useEffect(() => {
    if (!socket) return undefined;
    const on = (ev, fn) => { socket.on(ev, fn); return () => socket.off(ev, fn); };
    const L = live.current;
    const offs = [
      on('ss-race-started', (d) => {
        setInfo(d); setStatus(d.status); setFinished(null); setResult(null); setCurve(null);
        L.cars = new Map(); L.disp = new Map(); L.warned = new Set(); L.nextBeep = new Map(); L.lap = 0; L.place = 0;
        if (d.status === 'SS_COUNTDOWN') {
          say(isHost
            ? `Street Sprint: ${d.laps} ${d.laps === 1 ? 'lap' : 'laps'} of the ${d.track.name}, ${d.quizCurves} question curves.`
            : `Street Sprint! ${d.laps} ${d.laps === 1 ? 'lap' : 'laps'}, ${d.quizCurves} question curves. Left and right arrows change lanes, up arrow fires nitro, C switches view, Z tells you where you are.`, true);
        }
      }),
      on('ss-countdown', ({ left }) => { setCountdown(left); audio.countdown(false); say(String(left), true); }),
      on('ss-go', (d) => {
        setCountdown(null); setStatus('SS_RACE'); setResult(null);
        audio.countdown(true);
        say(d?.after === undefined ? 'Go!' : 'Back on the gas!', true);
        if (!isHost) setTimeout(() => stageRef.current?.focus(), 30);
      }),
      on('ss-tick', (d) => {
        L.cars = new Map(d.cars.map((c) => [c.id, c]));
        L.recvAt = performance.now();
        L.status = d.status;
      }),
      on('ss-lane', ({ lane, assist }) => { if (assist) say(`Assist moved you to the ${LANE_LABELS[lane]}.`); }),
      on('ss-hit', ({ name }) => { audio.crash(); say(`Hit the ${name}! You slowed down.`, true); }),
      on('ss-curve', (d) => {
        setCurve({ ...d, endsAt: Date.now() + d.timeLimit * 1000, answered: false, ms: null, count: 0, total: state.current.roster.length });
        setStatus('SS_CURVE');
        audio.curve();
        const q = d.question;
        say(`Curve question at ${d.name}! Fastest right answer takes the inside line. ${q.question} ${q.choices.map((c, i) => `${i + 1}: ${c.text}`).join('. ')}`, true);
        if (!isHost) setTimeout(() => choicesRef.current?.querySelector('button')?.focus(), 40);
      }),
      on('ss-answered', ({ count, total }) => setCurve((c) => (c ? { ...c, count, total } : c))),
      on('ss-curve-result', (r) => {
        setResult(r); setCurve(null); setStatus('SS_RESULT');
        if (isHost) { say(r.winnerName ? `${r.winnerName} took the inside line at ${r.name}!` : `Nobody got ${r.name} right.`, true); return; }
        const idx = r.order.findIndex((o) => o.id === socket.id);
        const mine = r.order[idx];
        const place = r.standings.find((s) => s.id === socket.id)?.place;
        let text;
        if (r.winnerId === socket.id) { audio.insideLine(); text = `You took the inside line at ${r.name} and the lead! Plus 2 nitro.`; }
        else if (mine?.correct) { audio.correct(); text = `Correct, ${ordinal(idx + 1)} fastest. You gained ground and 1 nitro. ${r.winnerName} took the inside line.`; }
        else if (mine?.answered) { audio.wrong(); text = `Not quite. The answer was: ${String(r.correctText).replace(/[.\s]+$/, '')}. You ran wide.${r.winnerName ? ` ${r.winnerName} took the inside line.` : ''}`; }
        else { audio.wrong(); text = `Time ran out, so you ran wide.${r.winnerName ? ` ${r.winnerName} took the inside line.` : ''}`; }
        say(`${text} You are ${ordinal(place || 1)}. ${r.explanation || ''}`, true);
      }),
      on('ss-car-finished', ({ id, name, rank }) => {
        if (id === socket.id) { audio.finish(); say(`You crossed the line ${ordinal(rank)}!`, true); }
        else say(`${name} finished ${ordinal(rank)}.`);
      }),
      on('ss-race-finished', (d) => {
        setFinished(d); setStatus('SS_PODIUM'); audio.engineSet(0, { on: false });
        const w = d.ranked[0];
        say(`Race over. ${w ? `${w.nickname} wins.` : ''}`, true);
      })
    ];
    socket.emit('ss-sync', {}, (res) => {
      if (!res?.success) return;
      setInfo(res.info); setStatus(res.info.status);
      L.cars = new Map(res.cars.map((c) => [c.id, c])); L.recvAt = performance.now(); L.status = res.info.status;
      if (res.curve) setCurve({ ...res.curve, endsAt: Date.now() + res.curve.timeLeft * 1000, count: 0, total: res.info.roster.length });
    });
    return () => offs.forEach((off) => off());
  }, [socket, audio, say, isHost]);

  // Tell the server about steering assist
  useEffect(() => {
    if (!socket || isHost || !info) return;
    socket.emit('ss-assist', { on: Boolean(assistOn) });
  }, [socket, isHost, info, assistOn]);

  // A second hand for the curve timer
  useEffect(() => {
    if (!curve) return undefined;
    const id = setInterval(() => setClock(Date.now()), 250);
    return () => clearInterval(id);
  }, [curve]);

  // ------------------------------------------------------------ render loop
  useEffect(() => {
    if (!g || !info) return undefined;
    let raf = 0;
    const names = new Map(info.roster.map((r) => [r.id, r]));
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const L = live.current;
      const st = state.current;
      const t = performance.now();
      const racing = L.status === 'SS_RACE';
      const ahead = racing ? Math.min(0.3, (t - L.recvAt) / 1000) : 0;
      const cars = [];
      for (const c of L.cars.values()) {
        const target = c.finished ? c.s : c.s + c.v * ahead;
        let d = L.disp.get(c.id);
        if (!d) { d = { s: target, laneF: c.lane }; L.disp.set(c.id, d); }
        const gap = target - d.s;
        d.s += Math.abs(gap) > 40 ? gap * 0.08 : gap * 0.5;
        d.laneF = reducedMotion ? c.lane : d.laneF + (c.lane - d.laneF) * 0.25;
        const r = names.get(c.id) || {};
        cars.push({ ...c, s: d.s, laneF: d.laneF, color: r.color || '#94a3b8', shape: r.shape, name: r.name || 'Racer' });
      }
      const me = L.cars.get(myId);
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const W = canvas.clientWidth;
        const H = canvas.clientHeight;
        if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const scene = { g, cars, meId: isHost ? null : myId, obstacles: info.obstacles, curves: info.curves, full: isHost, reducedMotion, t, curveActive: L.status === 'SS_CURVE' };
        if (st.view === 'cockpit' && !isHost) drawCockpit(ctx, W, H, scene); else drawTopDown(ctx, W, H, scene);
      }

      const order = [...L.cars.values()].sort((a, b) => (a.rank && b.rank ? a.rank - b.rank : a.rank ? -1 : b.rank ? 1 : b.s - a.s));
      if (!isHost && me) {
        // Engine
        audio.engineSet(me.v, { nitro: me.nitro, on: Boolean(st.prefs.engine) && !me.finished && L.status !== 'SS_PODIUM' });
        // Obstacle warnings: beeps from the obstacle's lane, faster and louder as it nears
        const obs = obstaclesAhead({ me, obstacles: info.obstacles, within: WARN_RANGE });
        if (racing && st.settings.sonar) {
          for (const o of obs) {
            const dist = o.s - me.s;
            const next = L.nextBeep.get(o.id) || 0;
            if (t < next) continue;
            const near = 1 - dist / WARN_RANGE;
            audio.warn((o.lane - me.lane) * 0.75, near, o.lane === me.lane);
            L.nextBeep.set(o.id, t + 130 + (dist / WARN_RANGE) * 650);
          }
        }
        // Spoken warning once per obstacle in your lane
        if (racing && !st.assistOn) {
          const adv = dodgeAdvice(me, info.obstacles, 80);
          if (adv && !L.warned.has(adv.block.id)) {
            L.warned.add(adv.block.id);
            say(`${OBSTACLE_NAMES[adv.block.type]} ahead in your lane, ${adv.dist} meters.${adv.dir ? ` Move ${adv.dir}.` : ''}`, true);
          }
        }
        // Lap and place changes
        const lap = Math.min(info.laps, lapOf(g, me.s));
        if (L.lap && lap > L.lap) { audio.lap(); say(lap === info.laps ? 'Final lap!' : `Lap ${lap} of ${info.laps}.`, true); }
        L.lap = lap;
        const place = order.findIndex((c) => c.id === myId) + 1;
        if (L.place && place !== L.place && racing) {
          if (place < L.place) audio.whoosh(0.4);
          if (t - L.placeSaidAt > 2500) { say(`You are ${ordinal(place)}.`); L.placeSaidAt = t; }
        }
        L.place = place;
      }

      // Heads-up display, four times a second
      if (t - L.hudAt > 250) {
        L.hudAt = t;
        const standings = order.map((c, i) => ({ id: c.id, place: i + 1, name: names.get(c.id)?.name || 'Racer', marker: names.get(c.id), finished: c.finished, gap: Math.round(c.s - (order[0]?.s || 0)) }));
        let radar = null;
        if (me) {
          radar = [0, 1, 2].map((lane) => {
            const o = info.obstacles.find((x) => x.lane === lane && x.s > me.s && x.s - me.s <= 120);
            const car = [...L.cars.values()].find((c) => c.id !== myId && c.lane === lane && Math.abs(c.s - me.s) <= 25);
            return { lane, me: me.lane === lane, obstacle: o ? { name: OBSTACLE_NAMES[o.type], dist: Math.round(o.s - me.s) } : null, car: car ? names.get(car.id)?.name : null };
          });
        }
        setHud({
          me: me ? { ...me, place: order.findIndex((c) => c.id === myId) + 1, lap: Math.min(info.laps, lapOf(g, me.s)) } : null,
          standings, radar
        });
      }
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); audio.engineSet(0, { on: false }); };
  }, [g, info, isHost, myId, audio, say, reducedMotion]);

  // ------------------------------------------------------------ actions
  const ack = (ev, payload) => new Promise((resolve) => socket.emit(ev, payload, (r) => resolve(r || {})));
  const changeLane = async (dir) => {
    audio.unlock();
    const r = await ack('ss-lane', { dir });
    if (r.success) { audio.lane(dir * 0.6); say(LANE_LABELS[r.lane]); setError(''); }
    else if (r.edge) { audio.edge(); say(r.error); }
  };
  const nitro = async () => {
    const r = await ack('ss-nitro', {});
    if (r.success) { audio.nitro(); say(`Nitro! ${r.charges} left.`); setError(''); }
    else { setError(r.error); say(r.error); }
  };
  const answer = async (choiceId) => {
    if (!curve || curve.answered) return;
    const r = await ack('ss-answer', { choiceId });
    if (!r.success) { setError(r.error); say(r.error, true); return; }
    audio.lockIn();
    setCurve((c) => (c ? { ...c, answered: true, ms: r.ms, choiceId } : c));
    say(`Locked in at ${(r.ms / 1000).toFixed(1)} seconds. Waiting for the others.`);
  };
  const toggleView = () => {
    const next = view === 'cockpit' ? 'top' : 'cockpit';
    setPrefs({ view: next });
    say(next === 'cockpit' ? 'In-car view.' : 'Top-down view.');
  };
  const sayStatus = () => {
    const { g: gg, info: inf } = state.current;
    const me = live.current.cars.get(myId);
    if (!gg || !me) return;
    say(describeRace({ g: gg, me, cars: [...live.current.cars.values()], curves: inf.curves, raceLength: inf.raceLength }));
  };
  const sayNear = () => {
    const me = live.current.cars.get(myId);
    say(describeNear({ me, cars: [...live.current.cars.values()], roster }));
  };
  const sayRoad = () => {
    const me = live.current.cars.get(myId);
    if (!me || !info) return;
    const obs = obstaclesAhead({ me, obstacles: info.obstacles, within: 150 });
    say(obs.length ? obs.map((o) => `${OBSTACLE_NAMES[o.type]} in the ${LANE_LABELS[o.lane]}${o.lane === me.lane ? ' (your lane)' : ''}, ${Math.round(o.s - me.s)} meters`).join('. ') : 'The road ahead is clear for 150 meters.');
  };

  const onStageKey = (e) => {
    const k = e.code;
    const racingNow = ['SS_RACE', 'SS_COUNTDOWN'].includes(state.current.status);
    const map = {
      ArrowLeft: () => changeLane(-1), KeyA: () => changeLane(-1),
      ArrowRight: () => changeLane(1), KeyD: () => changeLane(1),
      ArrowUp: nitro, KeyW: nitro, Space: nitro,
      KeyC: toggleView, KeyZ: sayStatus, KeyQ: sayNear, KeyX: sayRoad
    };
    const fn = map[k];
    if (!fn) return;
    if (e.repeat && !['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(k)) return;
    if (!racingNow && ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'ArrowUp', 'KeyW', 'Space'].includes(k)) return;
    e.preventDefault();
    fn();
  };

  // Number keys answer a curve question
  useEffect(() => {
    if (!curve || curve.answered || isHost) return undefined;
    const fn = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= curve.question.choices.length) { e.preventDefault(); answer(curve.question.choices[n - 1].id); }
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  });

  // ------------------------------------------------------------ pieces
  const lives = <ArenaLiveRegions politeRef={politeRef} assertiveRef={assertiveRef} />;
  const secondsLeft = curve ? Math.min(curve.timeLimit ?? 15, Math.max(0, Math.ceil((curve.endsAt - (clock || 0)) / 1000))) : 0;
  const me = hud?.me;

  const header = info && (
    <div className="ss-header">
      <div><strong>Street Sprint</strong> · {info.track.name} · {info.laps} {info.laps === 1 ? 'lap' : 'laps'}</div>
      {me && (
        <div className="ss-hud" aria-hidden="true">
          <span><b>{ordinal(me.place)}</b> of {hud.standings.length}</span>
          <span>Lap {me.lap}/{info.laps}</span>
          <span>{Math.round(me.v * 3.6)} km/h</span>
          <span>Nitro {'🔥'.repeat(me.charges) || '–'}</span>
          <span>{LANE_SHORT[me.lane]} lane</span>
        </div>
      )}
      {!isHost && <button type="button" className="ss-btn ss-btn--ghost" onClick={toggleView}>{view === 'cockpit' ? 'Switch to top-down (C)' : 'Switch to in-car (C)'}</button>}
    </div>
  );

  const standingsPanel = hud && (
    <section className="ss-panel" aria-labelledby="ss-standings">
      <h3 id="ss-standings">Standings</h3>
      <ol className="ss-standings">
        {hud.standings.map((r) => (
          <li key={r.id} className={r.id === myId ? 'is-me' : ''}>
            <Marker color={r.marker?.color} shape={r.marker?.shape} /> {r.name}{r.id === myId ? ' (you)' : ''}{r.finished ? ' 🏁' : r.place > 1 ? ` · ${Math.abs(r.gap)} m back` : ''}
          </li>
        ))}
      </ol>
    </section>
  );

  const curvePanel = curve && (
    <section className="ss-panel ss-curve" aria-labelledby="ss-curve-title">
      <h2 id="ss-curve-title">{curve.name}: {isHost ? 'question curve' : 'answer fast for the inside line'} · {secondsLeft}s</h2>
      <p className="ss-question">{curve.question.question}</p>
      {isHost ? (
        <ol className="ss-host-choices">{curve.question.choices.map((c) => <li key={c.id}>{c.text}</li>)}</ol>
      ) : (
        <div className="ss-choices" ref={choicesRef}>
          {curve.question.choices.map((c, i) => (
            <button key={c.id} type="button" className={`ss-btn ss-choice${curve.choiceId === c.id ? ' is-on' : ''}`} disabled={curve.answered} aria-pressed={curve.choiceId === c.id} onClick={() => answer(c.id)}>
              <span className="ss-key">{i + 1}</span> {c.text}
            </button>
          ))}
        </div>
      )}
      <p className="ss-muted">{curve.answered ? `Locked in at ${(curve.ms / 1000).toFixed(1)}s. ` : ''}{curve.count} of {curve.total} have answered.</p>
    </section>
  );

  const resultPanel = result && (
    <section className="ss-panel ss-result" role="status">
      <strong>{result.winnerName ? `${result.winnerName} took the inside line at ${result.name}!` : `Nobody got ${result.name} right.`}</strong>
      <div>Answer: {result.correctText}</div>
      {result.explanation && <div className="ss-muted">{result.explanation}</div>}
      <ol className="ss-order">
        {result.order.map((o) => <li key={o.id}>{o.name}: {o.correct ? `✓ ${(o.ms / 1000).toFixed(1)}s, ${o.line === 'inside' ? 'inside line' : 'clean line'}` : o.answered ? '✕ ran wide' : '… no answer, ran wide'}</li>)}
      </ol>
    </section>
  );

  const finishedPanel = finished && (
    <section className="ss-panel ss-finished" aria-labelledby="ss-fin">
      <h2 id="ss-fin">Checkered flag!</h2>
      <ol className="ss-podium">
        {finished.ranked.map((p) => (
          <li key={p.id}>{p.avatar} <strong>{p.nickname}</strong>: {ordinal(p.rank)}, {p.score} points, {p.correct} curves right, {p.insideLines} inside lines, {p.hits} bumps</li>
        ))}
      </ol>
    </section>
  );

  // ------------------------------------------------------------ host
  if (isHost) {
    return (
      <div className="ss ss--host">
        {lives}
        {!info && <div className="card" role="status">Waiting for Street Sprint to start…</div>}
        {header}
        {finishedPanel}
        {info && !finished && (
          <div className="ss-grid">
            <div>
              <canvas ref={canvasRef} className="ss-canvas ss-canvas--full" role="img" aria-label={`Track map of the ${info.track.name}. ${hud ? hud.standings.map((r) => `${ordinal(r.place)} ${r.name}`).join(', ') : ''}`} />
              {countdown && <p className="ss-countdown" role="status">{countdown}</p>}
              {curvePanel}
              {resultPanel}
            </div>
            <div>{standingsPanel}</div>
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------ player
  if (!info) {
    return (
      <div className="ss">
        {lives}
        <div className="card ss-wait" role="status">
          <h2>Street Sprint</h2>
          <p>Waiting for the host to start. Steer between three lanes, dodge obstacles and fire nitro. At every curve the fastest right answer takes the inside line and the lead.</p>
          <ArenaSettings settings={settings} setSettings={setSettings} idPrefix="ss-wait" />
        </div>
      </div>
    );
  }

  const racing = status === 'SS_RACE' || status === 'SS_COUNTDOWN';
  return (
    <div className="ss">
      {lives}
      {header}
      {finishedPanel}
      {!finished && (
        <div className="ss-grid">
          <div>
            <div
              ref={stageRef}
              className="ss-stage"
              tabIndex={0}
              role="application"
              aria-roledescription="race"
              aria-label="Street Sprint. Left and right arrows change lanes, up arrow or space fires nitro, Z says your place and the next curve, Q says who is near, X reads the road ahead, C switches between in-car and top-down views. Number keys answer curve questions."
              onKeyDown={onStageKey}
              onPointerDown={() => audio.unlock()}
            >
              <canvas ref={canvasRef} className="ss-canvas" aria-hidden="true" />
              {countdown && <div className="ss-countdown" aria-hidden="true">{countdown}</div>}
            </div>
            {hud?.radar && (
              <ul className="ss-radar" aria-label="Lanes ahead">
                {hud.radar.map((l) => (
                  <li key={l.lane} className={`${l.me ? 'is-me' : ''}${l.obstacle ? ' has-ob' : ''}`}>
                    <strong>{LANE_SHORT[l.lane]}{l.me ? ' · you' : ''}</strong>
                    <span>{l.obstacle ? `${l.obstacle.name}, ${l.obstacle.dist} m` : 'clear'}{l.car ? ` · ${l.car} beside` : ''}</span>
                  </li>
                ))}
              </ul>
            )}
            {error && <p className="ss-error" role="alert">{error}</p>}
            <div className="ss-actions" role="group" aria-label="Driving">
              <button type="button" className="ss-btn" disabled={!racing} onClick={() => changeLane(-1)}>◀ Left lane</button>
              <button type="button" className="ss-btn ss-btn--main" disabled={status !== 'SS_RACE' || !me?.charges} onClick={nitro}>Nitro ({me?.charges ?? 0})</button>
              <button type="button" className="ss-btn" disabled={!racing} onClick={() => changeLane(1)}>Right lane ▶</button>
              <button type="button" className="ss-btn ss-btn--ghost" onClick={sayStatus}>Where am I? (Z)</button>
              <button type="button" className="ss-btn ss-btn--ghost" onClick={sayNear}>Who is near? (Q)</button>
              <button type="button" className="ss-btn ss-btn--ghost" onClick={sayRoad}>Road ahead (X)</button>
            </div>
            {curvePanel}
            {resultPanel}
          </div>
          <div>
            {standingsPanel}
            <details className="ss-panel">
              <summary>Race settings</summary>
              <label className="arena-settings__row" htmlFor="ss-assist">
                <input id="ss-assist" type="checkbox" checked={Boolean(assistOn)} onChange={(e) => setPrefs({ assist: e.target.checked })} />
                Steering assist: the car changes lanes by itself to miss obstacles
              </label>
              <label className="arena-settings__row" htmlFor="ss-engine">
                <input id="ss-engine" type="checkbox" checked={Boolean(prefs.engine)} onChange={(e) => setPrefs({ engine: e.target.checked })} />
                Engine sound
              </label>
              <label className="arena-settings__row" htmlFor="ss-view">
                <input id="ss-view" type="checkbox" checked={view === 'cockpit'} onChange={toggleView} />
                In-car view (off: top-down view)
              </label>
              <ArenaSettings settings={settings} setSettings={setSettings} idPrefix="ss" />
            </details>
          </div>
        </div>
      )}
    </div>
  );
}
