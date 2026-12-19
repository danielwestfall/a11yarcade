import React from 'react';
import { Crosshair, Users, Ear } from 'lucide-react';

// Headline game: A11y-blaster, the first-person "blast the barrier" game, served from /blaster/.
// It runs as its own page (canvas, Web Audio and its own keyboard model), and its co-op rooms
// run through this Arcade's server.
const BLASTER_URL = `${import.meta.env.BASE_URL}blaster/`;

export default function HeadlineGameBanner() {
  return (
    <section className="headline-game" aria-labelledby="headline-game-title">
      <img
        className="headline-game__art"
        src={`${BLASTER_URL}assets/remediator.png`}
        alt=""
        width="160"
        height="160"
        loading="lazy"
      />
      <div className="headline-game__body">
        <p className="headline-game__eyebrow">Headline game</p>
        <h2 id="headline-game-title" className="headline-game__title">A11y-blaster</h2>
        <p className="headline-game__tag">
          Roam a city and a public complex full of barriers, from stairs-only doors to keyboard-trap pop-ups,
          and blast each one into something everybody can use.
        </p>
        <ul className="headline-game__features">
          <li><Users size={16} aria-hidden="true" /> Up to 10 players fix one city together</li>
          <li><Ear size={16} aria-hidden="true" /> Screen reader mode and a spatial sonar beacon</li>
          <li><Crosshair size={16} aria-hidden="true" /> Keyboard, switch, touch and gamepad controls</li>
        </ul>
        <a className="headline-game__play" href={BLASTER_URL}>
          Play A11y-blaster
        </a>
      </div>
    </section>
  );
}
