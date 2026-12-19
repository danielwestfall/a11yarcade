// Tangle Town: crew vs. one secret Tangler in a top-down town.
// Players walk the town, audit and fix inaccessible places, and catch the Tangler, who ruins fixes
// right beside them. Everything works by keyboard, switch (Go-to + one action), touch and screen reader:
// Guided mode always offers one next step, and every sound that matters is panned toward where it happens.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArenaLiveRegions, ArenaSettings, useArena } from '../arena';
import TownCanvas from './tangle/TownCanvas';
import { createTownAudio } from './tangle/townAudio';
import { useTownVoice } from './tangle/useTownVoice';
import { chebyshev, describeOffset, guidedNext, panFor, siteStatus, zoneAt } from './tangle/townGeometry';
import './tangle/tangle.css';

const PREFS_KEY = 'a11yarcade_tangle';
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; } };

const QUICK = [
  { id: 'SAW', label: 'I saw ___ at ___', needs: ['player', 'site'] },
  { id: 'HELP', label: 'Help me at ___', needs: ['site'] },
  { id: 'WAS_AT', label: 'I was at ___', needs: ['site'] },
  { id: 'WITH_ME', label: '___ was with me', needs: ['player'] },
  { id: 'TRUST', label: 'I trust ___', needs: ['player'] },
  { id: 'SUS', label: '___ is suspicious', needs: ['player'] },
  { id: 'WHERE', label: 'Where is everyone?', needs: [] },
  { id: 'NOT_ME', label: "It wasn't me!", needs: [] },
  { id: 'SKIP', label: "I'm skipping this vote", needs: [] }
];

const fmt = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
const SHAPE_GLYPH = { circle: '●', square: '■', triangle: '▲', diamond: '◆', star: '★', hexagon: '⬢' };

function Marker({ color, shape }) {
  return <span className="tt-marker" style={{ color }} aria-hidden="true">{SHAPE_GLYPH[shape] || '●'}</span>;
}

export default function TangleTownMode({ socket, role }) {
  const isHost = role === 'HOST';
  const { announcer, settings, setSettings, politeRef, assertiveRef } = useArena();
  const audio = useMemo(() => createTownAudio(), []);
  useEffect(() => () => audio.close(), [audio]);
  const voice = useTownVoice(isHost ? null : socket);
  const { setPositions, setTalking } = voice;

  const [prefs, setPrefsState] = useState(() => ({ guided: undefined, tangleToggle: false, ...readPrefs() }));
  const setPrefs = (patch) => setPrefsState((prev) => {
    const next = { ...prev, ...patch };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  const guided = prefs.guided ?? settings.srMode; // on by default with screen reader mode

  const [map, setMap] = useState(null);
  const [pub, setPub] = useState(null);
  const [me, setMe] = useState(null);
  const [view, setView] = useState(null);
  const [work, setWork] = useState(null); // { site, stage, question, specialist, credit }
  const [result, setResult] = useState(null);
  const [chat, setChat] = useState([]);
  const [notes, setNotes] = useState([]);
  const [finished, setFinished] = useState(null);
  const [meetingResult, setMeetingResult] = useState(null);
  const [myVote, setMyVote] = useState(null);
  const [error, setError] = useState('');
  const [chatText, setChatText] = useState('');
  const [quick, setQuick] = useState(null); // { id, player, site }
  const [gotoTarget, setGotoTarget] = useState('');

  const stageRef = useRef(null);
  const meetingRef = useRef(null);
  const workRef = useRef(null);
  const state = useRef({});
  useEffect(() => { state.current = { map, pub, me, view, work, guided, prefs, voiceJoined: voice.joined, talking: voice.talking }; });
  const prevOthers = useRef(new Map());

  const say = useCallback((text, urgent = false) => announcer.say(text, { urgent }), [announcer]);
  const relPan = (x) => panFor(x - (state.current.view?.x ?? x));

  const speakNext = useCallback(() => {
    const { map: m, me: mine, view: v, pub: p } = state.current;
    const g = guidedNext({ map: m, me: mine, view: v, sites: p?.sites || [] });
    if (g) say(g.text);
    return g;
  }, [say]);

  // ------------------------------------------------------------ socket
  useEffect(() => {
    if (!socket) return undefined;
    const on = (ev, fn) => { socket.on(ev, fn); return () => socket.off(ev, fn); };
    const offs = [
      on('tt-game-started', (d) => {
        setMap(d.map); setPub(d); setFinished(null); setChat([]); setNotes([]); setWork(null); setResult(null);
        say(isHost ? 'Tangle Town has started.' : 'Tangle Town has started. Press Z any time to hear where you are, and N for your next step.', true);
      }),
      on('tt-state', (d) => setPub(d)),
      on('tt-clock', ({ timeLeft, meter }) => setPub((p) => (p ? { ...p, timeLeft, meter } : p))),
      on('tt-you', (d) => setMe({ ...d, readyAt: d.tangleReadyIn ? Date.now() + d.tangleReadyIn * 1000 : 0 })),
      on('tt-view', (v) => {
        const old = state.current.view;
        if (old && (old.x !== v.x || old.y !== v.y)) audio.step(0);
        // Footsteps and who comes into view
        const seen = prevOthers.current;
        const next = new Map();
        for (const o of v.others) {
          next.set(o.id, o);
          const was = seen.get(o.id);
          const near = 1 - Math.min(1, chebyshev(o, v) / 6);
          if (was && (was.x !== o.x || was.y !== o.y)) audio.footstep(panFor(o.x - v.x), near);
          if (!was) say(`${o.name} came into view, ${describeOffset(v, o)}.`);
        }
        for (const [id, o] of seen) if (!next.has(id)) say(`${o.name} is out of sight.`);
        prevOthers.current = next;
        if (old && old.zone !== v.zone) say(`Entered ${v.zoneName}.`);
        setPositions({ x: v.x, y: v.y }, v.others);
        setView({ ...v, at: Date.now() });
      }),
      on('tt-arrived', ({ target }) => {
        say(`You reached ${target}.`);
        if (state.current.guided) setTimeout(() => speakNext(), 400);
      }),
      on('tt-bump', () => audio.bump()),
      on('tt-witness', (w) => {
        audio.witness(relPan(w.x));
        const text = `You saw ${w.name} (${w.color}) fiddling with ${w.siteName}.`;
        setNotes((n) => [{ text, at: Date.now() }, ...n].slice(0, 12));
        say(text, true);
      }),
      on('tt-tangle-sound', (s) => {
        const v = state.current.view;
        audio.tangleGrind(relPan(s.x), s.ms, s.muffled);
        say(`Tangling sound${v ? `, ${describeOffset(v, s)}` : ''}, in ${s.zoneName}!`, true);
      }),
      on('tt-tangle-cancelled', ({ reason }) => { if (reason !== 'meeting') say('Tangle stopped.'); }),
      on('tt-tangled', (d) => {
        audio.snap(relPan(d.x));
        say(`${d.siteName} was tangled! Someone ${d.tangleText}.${d.victimName ? ` ${d.victimName} is tied up ${d.tiedText}.` : ''}`, true);
      }),
      on('tt-tied-up', (d) => {
        setWork(null);
        say(`You are tied up ${d.tiedText} for the rest of the game. You can read chat and talk in meetings, but you can no longer move, work, report or vote.`, true);
      }),
      on('tt-fixed', (d) => { audio.fixed(relPan(d.x)); say(`${d.siteName} is fixed and accessible!`, true); }),
      on('tt-chat-msg', (m) => {
        setChat((c) => [...c, m].slice(-60));
        audio.chat();
        if (m.fromId !== socket.id) say(`${m.name}${m.scope === 'nearby' ? ' nearby' : ''} ${m.caption ? 'said aloud' : 'says'}: ${m.text}`);
      }),
      on('tt-meeting', (d) => {
        setPub(d); setWork(null); setResult(null); setMyVote(null); setMeetingResult(null);
        setChat((c) => c.filter((m) => m.scope === 'meeting').slice(-20));
        audio.bell();
        const m = d.meeting;
        const ev = m.evidence;
        say(`${m.reason === 'REPORT' ? `${m.calledBy} reported a tangle at ${m.siteName}.` : `${m.calledBy} rang the bell.`} Meeting for ${m.timeLeft} seconds.${ev ? ` Footprints in that area in the 15 seconds before: ${ev.footprints.join(', ') || 'none'}.` : ''} Chat reaches everyone now. Vote when you are ready.`, true);
        setTimeout(() => meetingRef.current?.focus(), 50);
      }),
      on('tt-meeting-tick', ({ timeLeft, voted }) => setPub((p) => (p?.meeting ? { ...p, meeting: { ...p.meeting, timeLeft, voted } } : p))),
      on('tt-meeting-result', (r) => {
        setMeetingResult(r);
        say(r.ejectedName ? `${r.ejectedName} was voted out. ${r.wasTangler ? 'They were the Tangler!' : 'They were not the Tangler.'}` : 'No one was voted out.', true);
        setTimeout(() => { stageRef.current?.focus(); if (state.current.guided) speakNext(); }, 4300);
      }),
      on('tt-game-finished', (d) => { setFinished(d); say(`${d.reason} The Tangler was ${d.tanglerName}.`, true); })
    ];
    socket.emit('tt-sync', {}, (res) => {
      if (res?.success) { setMap(res.map); setPub(res.state); if (res.view) setView(res.view); }
    });
    return () => offs.forEach((off) => off());
  }, [socket, audio, say, speakNext, isHost, setPositions]);

  // Site beacons: a soft hum from each nearby site, panned, so sites can be found by ear
  useEffect(() => {
    if (isHost || !settings.sonar) return undefined;
    const id = setInterval(() => {
      const { view: v, pub: p } = state.current;
      if (!v || p?.status !== 'TT_PLAY') return;
      for (const s of p.sites) {
        const d = chebyshev(s, v);
        if (d > 8) continue;
        audio.siteHum(panFor(s.x - v.x), 1 - d / 9, s.stage === 'FIXED' ? 'fixed' : s.stage === 'TANGLED' ? 'tangled' : 'open');
      }
    }, 1800);
    return () => clearInterval(id);
  }, [audio, isHost, settings.sonar]);

  // ------------------------------------------------------------ actions
  const ack = (ev, payload) => new Promise((resolve) => socket.emit(ev, payload, (r) => resolve(r || {})));
  const report = (r, okText) => {
    if (!r.success) { setError(r.error || 'That did not work.'); say(r.error || 'That did not work.', true); return false; }
    setError(''); if (okText) say(okText); return true;
  };

  const move = (dx, dy) => socket.emit('tt-move', { dx, dy });
  const goto = async (target) => {
    if (!target) return;
    const r = await ack('tt-goto', { target });
    if (report(r)) say(r.steps ? `Walking to ${r.label}, ${r.steps} steps. Press Escape to stop.` : `You are at ${r.label}.`);
  };
  const doWork = async () => {
    const r = await ack('tt-work', {});
    if (!report(r)) return;
    setResult(null);
    setWork(r);
    say(`${r.stage === 'audit' ? 'Audit' : 'Fix'} ${r.site.name}${r.specialist ? ', your specialty' : ''}. ${r.question.question} ${r.question.choices.map((c, i) => `${i + 1}: ${c.text}`).join('. ')}`);
    setTimeout(() => workRef.current?.querySelector('button')?.focus(), 30);
  };
  const answer = async (choiceId) => {
    const r = await ack('tt-answer', { choiceId });
    if (!report(r)) return;
    setResult(r);
    if (r.isCorrect) audio.correct(); else audio.wrong();
    const step = r.site.stage === 'FIXED' ? `${r.site.name} is fixed!` : `${r.site.name}: ${siteStatus(r.site)}.`;
    say(`${r.isCorrect ? 'Correct.' : `Not quite. You can try this site again in ${r.lockSeconds} seconds.`} ${r.explanation || ''} ${step} Press E to keep working.`, true);
    setWork(null);
    setTimeout(() => stageRef.current?.focus(), 30);
  };
  const tangleStart = async () => {
    const r = await ack('tt-tangle-start', {});
    if (report(r)) say(`Tangling ${r.siteName}. Stay still for 4 seconds.${state.current.prefs.tangleToggle ? ' Press T again to stop.' : ' Keep holding.'}`);
  };
  const tangleCancel = () => socket.emit('tt-tangle-cancel');
  const doReport = async () => report(await ack('tt-report', {}));
  const ringBell = async () => report(await ack('tt-ring-bell', {}));
  const vote = async (suspectId) => {
    const r = await ack('tt-vote', { suspectId });
    if (report(r)) { setMyVote(suspectId); say(suspectId === 'SKIP' ? 'You skipped.' : 'Vote cast.'); }
  };
  const sendChat = async (payload) => {
    const r = await ack('tt-chat', payload);
    if (report(r)) { setChatText(''); setQuick(null); }
  };

  const whereAmI = () => {
    const { view: v, pub: p, map: m } = state.current;
    if (!v || !p) return;
    const near = p.sites.filter((s) => chebyshev(s, v) <= 8).map((s) => `${s.name}, ${siteStatus(s)}, ${describeOffset(v, s)}`);
    const zone = zoneAt(m, v.x, v.y);
    say(`You are in ${zone.name}. ${near.length ? near.join('. ') : 'No mission sites nearby.'}`);
  };
  const whoIsNear = () => {
    const v = state.current.view;
    if (!v) return;
    say(v.others.length ? v.others.map((o) => `${o.name}${o.status === 'TIED' ? ', tied up' : ''}${o.working ? ', working' : ''}, ${describeOffset(v, o)}`).join('. ') : 'No one is in sight.');
  };

  // Push-to-talk: hold V or the Talk button, or press once to start and again to stop
  const talkDown = () => {
    if (state.current.prefs.tangleToggle) setTalking(!state.current.talking);
    else setTalking(true);
  };
  const talkUp = () => { if (!state.current.prefs.tangleToggle) setTalking(false); };
  const joinVoice = async () => {
    audio.unlock();
    if (await voice.join()) say(`Voice is on. Hold V or the Talk button to speak${state.current.prefs.tangleToggle ? ', or press it once to start and once to stop' : ''}. During play only people who can see you hear you.`);
  };
  const leaveVoice = () => { voice.leave(); say('Voice is off.'); };

  const onStageKey = (e) => {
    const { pub: p, me: mine, prefs: pr } = state.current;
    if (!p || p.status !== 'TT_PLAY') return;
    const k = e.code;
    const dirs = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
    if (dirs[k]) { e.preventDefault(); move(...dirs[k]); return; }
    if (e.repeat) return;
    if (k === 'KeyV' && state.current.voiceJoined) { e.preventDefault(); talkDown(); return; }
    const act = {
      KeyE: doWork, Space: doWork, KeyR: doReport, KeyB: ringBell, KeyZ: whereAmI, KeyQ: whoIsNear, KeyN: speakNext,
      Escape: () => { socket.emit('tt-stop'); say('Stopped.'); },
      Enter: () => { const g = speakNext(); if (g?.target) goto(g.target); }
    }[k];
    if (act) { e.preventDefault(); act(); return; }
    if (k === 'KeyT' && mine?.isTangler) {
      e.preventDefault();
      if (pr.tangleToggle) { if (state.current.view?.tangling) tangleCancel(); else tangleStart(); } else tangleStart();
    }
  };
  const onStageKeyUp = (e) => {
    if (e.code === 'KeyV' && state.current.voiceJoined) talkUp();
    if (e.code === 'KeyT' && state.current.me?.isTangler && !state.current.prefs.tangleToggle) tangleCancel();
  };

  // Number keys answer while a question is open
  useEffect(() => {
    if (!work) return undefined;
    const fn = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= work.question.choices.length) { e.preventDefault(); answer(work.question.choices[n - 1].id); }
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  });

  // ------------------------------------------------------------ render pieces
  const sites = useMemo(() => pub?.sites || [], [pub]);
  const rosterList = pub?.roster || [];
  const meeting = pub?.status === 'TT_MEETING' ? pub.meeting : null;
  const myStatus = me?.status || 'ACTIVE';
  const canAct = myStatus === 'ACTIVE' && pub?.status === 'TT_PLAY';
  const next = useMemo(() => guidedNext({ map, me, view, sites }), [map, me, view, sites]);
  const nearSite = view ? sites.find((s) => chebyshev(s, view) <= 1) : null;
  // Tangle kit countdown, refreshed by each view update
  const kitLeft = me?.readyAt && view ? Math.max(0, Math.ceil((me.readyAt - view.at) / 1000)) : 0;

  const chatPanel = (
    <section className="tt-panel tt-chat" aria-labelledby="tt-chat-title">
      <h3 id="tt-chat-title">Chat <span className="tt-scope">{meeting ? 'Everyone (meeting)' : 'Nearby only'}</span></h3>
      <ol className="tt-chat__log" role="log" aria-label="Chat messages">
        {chat.length === 0 && <li className="tt-muted">No messages yet.</li>}
        {chat.map((m) => (
          <li key={m.id}><Marker color={m.color} shape={m.shape} /> <strong>{m.name}</strong>{m.scope === 'nearby' ? ' (nearby)' : ''}{m.caption ? <> <span aria-label="said aloud" title="Voice caption">🎙</span></> : ''}: {m.text}</li>
        ))}
      </ol>
      {myStatus === 'ACTIVE' ? (
        <>
          <div className="tt-quick" role="group" aria-label="Quick phrases">
            {QUICK.filter((q) => meeting || q.id !== 'SKIP').map((q) => (
              <button key={q.id} type="button" className="tt-chip" onClick={() => (q.needs.length ? setQuick({ id: q.id, player: '', site: '' }) : sendChat({ phrase: q.id }))}>{q.label}</button>
            ))}
          </div>
          {quick && (
            <div className="tt-quick__fill" role="group" aria-label="Fill in the phrase">
              {QUICK.find((q) => q.id === quick.id).needs.includes('player') && (
                <label>Player
                  <select value={quick.player} onChange={(e) => setQuick({ ...quick, player: e.target.value })} autoFocus>
                    <option value="">Choose…</option>
                    {rosterList.filter((r) => r.id !== me?.id).map((r) => <option key={r.id} value={r.id}>{r.name} ({r.colorName})</option>)}
                  </select>
                </label>
              )}
              {QUICK.find((q) => q.id === quick.id).needs.includes('site') && (
                <label>Place
                  <select value={quick.site} onChange={(e) => setQuick({ ...quick, site: e.target.value })}>
                    <option value="">Choose…</option>
                    {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    <option value="townhall-bell">The town hall bell</option>
                  </select>
                </label>
              )}
              <button type="button" className="tt-btn" onClick={() => sendChat({ phrase: quick.id, playerId: quick.player, siteId: quick.site })}>Send</button>
              <button type="button" className="tt-btn tt-btn--ghost" onClick={() => setQuick(null)}>Cancel</button>
            </div>
          )}
          <form className="tt-chat__form" onSubmit={(e) => { e.preventDefault(); if (chatText.trim()) sendChat({ text: chatText }); }}>
            <label htmlFor="tt-chat-input" className="tt-sr">Message</label>
            <input id="tt-chat-input" value={chatText} maxLength={160} onChange={(e) => setChatText(e.target.value)} placeholder={meeting ? 'Message everyone' : 'Message players near you'} />
            <button type="submit" className="tt-btn">Send</button>
          </form>
        </>
      ) : (
        <p className="tt-muted">You can read chat, but tied-up and voted-out players cannot post.</p>
      )}
    </section>
  );

  const voiceMuted = myStatus !== 'ACTIVE';
  const hearers = voice.lists.speakTo.length;
  const voicePanel = (
    <section className="tt-panel tt-voice" aria-labelledby="tt-voice-title">
      <h3 id="tt-voice-title">Voice <span className="tt-scope">{meeting ? 'Everyone (meeting)' : 'Nearby only'}</span></h3>
      {!voice.joined ? (
        <>
          <p className="tt-muted">Push-to-talk voice. During play only players who can see you hear you; in meetings everyone does. Tied-up and voted-out players are muted.</p>
          <button type="button" className="tt-btn" onClick={joinVoice}>Join voice</button>
        </>
      ) : (
        <>
          {voiceMuted ? (
            <p className="tt-muted" role="status">{myStatus === 'TIED' ? 'You are tied up, so your microphone is muted. You can still listen.' : 'You are out of the game, so your microphone is muted.'}</p>
          ) : (
            <button
              type="button"
              className={`tt-btn tt-btn--main tt-talk${voice.talking ? ' is-on' : ''}`}
              aria-pressed={voice.talking}
              onPointerDown={talkDown}
              onPointerUp={talkUp}
              onPointerLeave={() => { if (voice.talking && !prefs.tangleToggle) talkUp(); }}
              onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); talkDown(); } }}
              onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') talkUp(); }}
            >
              {voice.talking ? '🎙 Talking…' : prefs.tangleToggle ? 'Talk (V): press to start' : 'Hold to talk (V)'}
            </button>
          )}
          <p className="tt-muted" aria-live="polite">
            {voiceMuted ? `${voice.lists.hearFrom.length} voices in range.` : `${hearers} ${hearers === 1 ? 'player' : 'players'} can hear you. ${voice.peerCount} connected.`}
          </p>
          {voice.captionsSupported && (
            <label className="arena-settings__row" htmlFor="tt-captions">
              <input id="tt-captions" type="checkbox" checked={voice.captionOn} onChange={(e) => voice.toggleCaptions(e.target.checked)} />
              Caption what I say into chat, for players who read instead of listen
            </label>
          )}
          <button type="button" className="tt-btn tt-btn--ghost" onClick={leaveVoice}>Leave voice</button>
        </>
      )}
      {voice.error && <p className="tt-error" role="alert">{voice.error}</p>}
    </section>
  );

  const meetingPanel = meeting && (
    <section className="tt-panel tt-meeting" aria-labelledby="tt-meeting-title" ref={meetingRef} tabIndex={-1}>
      <h2 id="tt-meeting-title">Town meeting · {fmt(meeting.timeLeft)}</h2>
      <p>{meeting.reason === 'REPORT' ? `${meeting.calledBy} reported a tangle at ${meeting.siteName}.` : `${meeting.calledBy} rang the town hall bell.`}</p>
      {meeting.evidence && (
        <div className="tt-evidence">
          <strong>Evidence:</strong> someone {meeting.evidence.tangleText} {meeting.evidence.secondsAgo} seconds ago.
          {meeting.evidence.tiedName && <> {meeting.evidence.tiedName} is tied up.</>}
          <div>Footprints in that area in the 15 seconds before: {meeting.evidence.footprints.join(', ') || 'none'}.</div>
        </div>
      )}
      {!isHost && myStatus === 'ACTIVE' && (
        <div className="tt-vote" role="group" aria-label="Vote">
          {rosterList.filter((r) => r.status === 'ACTIVE' && r.id !== me?.id).map((r) => (
            <button key={r.id} type="button" className={`tt-btn${myVote === r.id ? ' is-on' : ''}`} aria-pressed={myVote === r.id} onClick={() => vote(r.id)}>
              <Marker color={r.color} shape={r.shape} /> Vote {r.name}
            </button>
          ))}
          <button type="button" className={`tt-btn tt-btn--ghost${myVote === 'SKIP' ? ' is-on' : ''}`} aria-pressed={myVote === 'SKIP'} onClick={() => vote('SKIP')}>Skip vote</button>
        </div>
      )}
      <p className="tt-muted">{meeting.voted.length} of {rosterList.filter((r) => r.status === 'ACTIVE').length} have voted.</p>
    </section>
  );

  const header = pub && (
    <div className="tt-header">
      <div><strong>Tangle Town</strong> · {pub.world === 'both' ? 'Digital and built' : pub.world === 'digital' ? 'Digital accessibility' : 'Built environment'}</div>
      <div aria-label={`Town fixed ${pub.meter} percent`} className="tt-meter"><span style={{ width: `${pub.meter}%` }} /></div>
      <div>{pub.meter}% fixed · {fmt(pub.timeLeft)} left</div>
    </div>
  );

  const finishedPanel = finished && (
    <section className="tt-panel tt-finished" aria-labelledby="tt-fin-title">
      <h2 id="tt-fin-title">{finished.crewWon ? 'The crew wins!' : 'The Tangler wins!'}</h2>
      <p>{finished.reason} The Tangler was <strong>{finished.tanglerName}</strong>.</p>
      <ol className="tt-podium">
        {finished.ranked.map((p) => (
          <li key={p.id}>{p.avatar} <strong>{p.nickname}</strong>, {p.isTangler ? 'the Tangler' : p.role}: {p.score} points, {p.correct} correct, {p.fixes} sites finished{p.status !== 'ACTIVE' ? ` (${p.status === 'TIED' ? 'tied up' : 'voted out'})` : ''}</li>
        ))}
      </ol>
    </section>
  );

  const lives = <ArenaLiveRegions politeRef={politeRef} assertiveRef={assertiveRef} />;

  // ------------------------------------------------------------ host screen
  if (isHost) {
    return (
      <div className="tt tt--host">
        {lives}
        {!pub && <div className="card" role="status">Waiting for Tangle Town to start…</div>}
        {header}
        {finishedPanel}
        {pub && !finished && (
          <div className="tt-host-grid">
            <TownCanvas map={map} sites={sites} full label={`Town map. ${sites.map((s) => `${s.name}: ${siteStatus(s)}`).join('. ')}`} className="tt-canvas--full" />
            <div>
              {meetingPanel}
              <section className="tt-panel">
                <h3>Sites</h3>
                <ul className="tt-list">{sites.map((s) => <li key={s.id}><strong>{s.name}</strong> ({s.roleName}): {siteStatus(s)}</li>)}</ul>
              </section>
              <section className="tt-panel">
                <h3>Crew</h3>
                <ul className="tt-list">{rosterList.map((r) => <li key={r.id}><Marker color={r.color} shape={r.shape} /> {r.name}, {r.roleName}{r.status !== 'ACTIVE' ? ` · ${r.status === 'TIED' ? 'tied up' : r.status === 'EJECTED' ? 'voted out' : 'left'}` : ''}</li>)}</ul>
              </section>
              <section className="tt-panel">
                <h3>Town news</h3>
                <ul className="tt-list">{(pub.log || []).slice().reverse().map((l) => <li key={l.at + l.text}>{l.text}</li>)}</ul>
              </section>
              {meeting && chatPanel}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------ player screen
  if (!pub || !map) {
    return (
      <div className="tt">
        {lives}
        <div className="card tt-wait" role="status">
          <h2>Tangle Town</h2>
          <p>Waiting for the host to start. Walk the town with the arrow keys or the Go-to list, fix inaccessible places, and catch the Tangler before the clock runs out.</p>
          <ArenaSettings settings={settings} setSettings={setSettings} idPrefix="tt-wait" />
        </div>
      </div>
    );
  }

  return (
    <div className="tt">
      {lives}
      {header}
      {me && (
        <div className={`tt-role${me.isTangler ? ' tt-role--tangler' : ''}`}>
          <Marker color={me.color} shape={me.shape} />
          <div>
            <strong>{me.isTangler ? `Secret: you are the Tangler (cover role: ${me.roleName})` : `You are the ${me.roleName}`}</strong>
            <div className="tt-muted">{me.colorName} {me.shape} · {myStatus === 'ACTIVE' ? (me.isTangler ? `Tangle kit ${kitLeft ? `recharging, ${kitLeft}s` : 'ready'}` : 'Your specialty sites clear twice as fast') : myStatus === 'TIED' ? 'Tied up' : 'Voted out'}</div>
          </div>
        </div>
      )}
      {finishedPanel}
      {meetingResult && pub.status === 'TT_RESULT' && (
        <p className="tt-panel" role="status">{meetingResult.ejectedName ? `${meetingResult.ejectedName} was voted out. ${meetingResult.wasTangler ? 'They were the Tangler!' : 'They were not the Tangler.'}` : 'No one was voted out.'}</p>
      )}
      {!finished && (meeting ? (
        <div className="tt-grid">{meetingPanel}<div>{voicePanel}{chatPanel}</div></div>
      ) : (
        <div className="tt-grid">
          <div>
            <div
              ref={stageRef}
              className="tt-stage"
              tabIndex={0}
              role="application"
              aria-roledescription="town map"
              aria-label="Tangle Town. Arrow keys or W A S D walk. Enter walks to your next step, N says it, E works at a site, R reports a tangle, B rings the bell, Z says where you are, Q says who is near, V is push-to-talk once voice is on, Escape stops walking."
              onKeyDown={onStageKey}
              onKeyUp={onStageKeyUp}
              onPointerDown={() => audio.unlock()}
            >
              {view && <TownCanvas map={map} view={view} sites={sites} me={me} label={`${view.zoneName}. ${view.others.length} people in sight.`} />}
            </div>
            <p className="tt-next" aria-hidden={guided ? 'true' : undefined}>{next?.text || '…'}</p>
            {error && <p className="tt-error" role="alert">{error}</p>}
            <div className="tt-actions" role="group" aria-label="Actions">
              <button type="button" className="tt-btn tt-btn--main" disabled={!canAct || !next?.target} onClick={() => goto(next.target)}>Walk to next step (Enter)</button>
              <button type="button" className="tt-btn" disabled={!canAct || !nearSite} onClick={doWork}>Work here (E)</button>
              <button type="button" className="tt-btn" disabled={!canAct} onClick={doReport}>Report tangle (R)</button>
              <button type="button" className="tt-btn" disabled={!canAct || me?.bellUsed} onClick={ringBell}>Ring bell (B)</button>
              {me?.isTangler && (
                prefs.tangleToggle ? (
                  <button type="button" className="tt-btn tt-btn--tangle" disabled={!canAct} onClick={() => (view?.tangling ? tangleCancel() : tangleStart())}>{view?.tangling ? 'Stop tangling' : 'Start tangling (T)'}</button>
                ) : (
                  <button type="button" className="tt-btn tt-btn--tangle" disabled={!canAct} onPointerDown={tangleStart} onPointerUp={tangleCancel} onPointerLeave={() => view?.tangling && tangleCancel()} onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tangleStart(); } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') tangleCancel(); }}>Hold to tangle (T)</button>
                )
              )}
              <button type="button" className="tt-btn tt-btn--ghost" onClick={whereAmI}>Where am I? (Z)</button>
              <button type="button" className="tt-btn tt-btn--ghost" onClick={whoIsNear}>Who is near? (Q)</button>
            </div>
            {view?.tangling && <p className="tt-tangling" role="status">Tangling… {Math.ceil(view.tangleLeftMs / 1000)}s. Moving cancels it.</p>}
            <div className="tt-goto">
              <label htmlFor="tt-goto">Go to</label>
              <select id="tt-goto" value={gotoTarget} onChange={(e) => setGotoTarget(e.target.value)}>
                <option value="">Choose a place…</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.roleName}): {siteStatus(s)}{view ? `, ${describeOffset(view, s)}` : ''}</option>
                ))}
                <option value="bell">Town hall bell</option>
              </select>
              <button type="button" className="tt-btn" disabled={!canAct || !gotoTarget} onClick={() => goto(gotoTarget)}>Go</button>
              <button type="button" className="tt-btn tt-btn--ghost" onClick={() => socket.emit('tt-stop')}>Stop</button>
            </div>
            {work && (
              <section className="tt-panel tt-work" ref={workRef} aria-labelledby="tt-work-title">
                <h3 id="tt-work-title">{work.stage === 'audit' ? 'Audit' : 'Fix'}: {work.site.name}{work.specialist ? ' (your specialty)' : ''}</h3>
                <p className="tt-question">{work.question.question}</p>
                <div className="tt-choices">
                  {work.question.choices.map((c, i) => (
                    <button key={c.id} type="button" className="tt-btn tt-choice" onClick={() => answer(c.id)}><span className="tt-key">{i + 1}</span> {c.text}</button>
                  ))}
                </div>
              </section>
            )}
            {result && (
              <section className={`tt-panel tt-result ${result.isCorrect ? 'is-right' : 'is-wrong'}`} role="status">
                <strong>{result.isCorrect ? '✓ Correct' : '✕ Not quite'}</strong> {result.explanation}
              </section>
            )}
          </div>
          <div>
            {voicePanel}
            {chatPanel}
            {notes.length > 0 && (
              <section className="tt-panel">
                <h3>Things you saw</h3>
                <ul className="tt-list">{notes.map((n) => <li key={n.at}>{n.text}</li>)}</ul>
              </section>
            )}
            <section className="tt-panel">
              <h3>Crew</h3>
              <ul className="tt-list">{rosterList.map((r) => <li key={r.id}><Marker color={r.color} shape={r.shape} /> {r.name}, {r.roleName}{r.status !== 'ACTIVE' ? ` · ${r.status === 'TIED' ? 'tied up' : r.status === 'EJECTED' ? 'voted out' : 'left'}` : ''}</li>)}</ul>
            </section>
            <details className="tt-panel">
              <summary>Game settings</summary>
              <label className="arena-settings__row" htmlFor="tt-guided">
                <input id="tt-guided" type="checkbox" checked={Boolean(guided)} onChange={(e) => setPrefs({ guided: e.target.checked })} />
                Guided mode: the game always offers one next step and walks you there
              </label>
              <label className="arena-settings__row" htmlFor="tt-toggle">
                <input id="tt-toggle" type="checkbox" checked={Boolean(prefs.tangleToggle)} onChange={(e) => setPrefs({ tangleToggle: e.target.checked })} />
                Press to start and press to stop, instead of holding (for actions you hold)
              </label>
              <ArenaSettings settings={settings} setSettings={setSettings} idPrefix="tt" />
            </details>
          </div>
        </div>
      ))}
    </div>
  );
}
