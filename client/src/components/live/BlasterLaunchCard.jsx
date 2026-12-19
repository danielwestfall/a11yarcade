// Live Meeting Mode: launch one shared A11y-blaster city for the whole room.
// Host: a button that opens a blaster room, then a link to open it (new tab, so this lobby stays open).
// Players: once the host launches, a link that joins that room straight away.
import { useEffect, useRef } from 'react';
import { Crosshair, ExternalLink } from 'lucide-react';

const BLASTER_URL = `${import.meta.env.BASE_URL}blaster/`;

function blasterLink({ code, name, asHost }) {
  const q = new URLSearchParams();
  if (asHost) q.set('host', code);
  else { q.set('room', code); q.set('join', '1'); }
  if (name) q.set('name', String(name).slice(0, 16));
  return `${BLASTER_URL}?${q.toString()}`;
}

export default function BlasterLaunchCard({ role, code, nickname, onLaunch, onEnd, busy }) {
  const linkRef = useRef(null);
  const isHost = role === 'HOST';

  // Host asked for the room, so move focus to its new link. Players only get a status message.
  useEffect(() => {
    if (isHost && code && linkRef.current) linkRef.current.focus();
  }, [isHost, code]);

  if (!isHost && !code) return null;

  return (
    <section className="blaster-launch" aria-labelledby="blaster-launch-title">
      <Crosshair size={28} aria-hidden="true" className="blaster-launch__icon" />
      <div className="blaster-launch__body">
        <h2 id="blaster-launch-title" className="blaster-launch__title">
          {isHost ? 'Play A11y-blaster together' : 'The host started A11y-blaster'}
        </h2>
        <p className="blaster-launch__text" role={isHost ? undefined : 'status'}>
          {isHost
            ? (code
              ? `Room ${code.split('').join(' ')} is ready. Open it, and everyone in this lobby gets a link to join you. Up to 10 players.`
              : 'Open one shared city for the whole room. Everyone fixes barriers together, then you all come back here.')
            : `Join room ${code.split('').join(' ')} to fix the city together. This lobby stays open in its own tab.`}
        </p>
        <div className="blaster-launch__actions">
          {isHost && !code && (
            <button type="button" className="blaster-launch__btn" onClick={onLaunch} disabled={busy}>
              {busy ? 'Opening a room…' : 'Launch A11y-blaster for everyone'}
            </button>
          )}
          {code && (
            <a
              ref={linkRef}
              className="blaster-launch__btn"
              href={blasterLink({ code, name: nickname, asHost: isHost })}
              target="_blank"
              rel="noopener"
            >
              {isHost ? 'Open A11y-blaster as host' : 'Join A11y-blaster'}
              <ExternalLink size={16} aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
          {isHost && code && (
            <button type="button" className="blaster-launch__btn blaster-launch__btn--quiet" onClick={onEnd}>
              Stop offering the link
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
