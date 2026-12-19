# Inside Job: asset list

Inside Job is the first-person remix of Saboteur in the Server Room. You stand in the middle of a server room. Racks, your crewmates' consoles and a red emergency alarm stand in a ring around you. Answering drills earns Action Points. Blasting a rack patches it (or glitches it, if you're the Saboteur). Blasting a console runs an Audit Ping on that player, and blasting the alarm twice calls an Emergency Standup. When a rack is glitched, a siren sounds from that rack's direction.

The game runs now with stand-ins drawn in code: a procedural server room backdrop, plus squares, circles and a triangle for the targets. Each asset below replaces one of those.

All files go in `client/public/arena/inside-job/`. See [README.md](README.md) for the format, loudness and accessibility rules that apply to everything.

## Art

### 1. Server room panorama: `backdrop.webp`
- **Size:** 3200 x 900, no transparency.
- **Use:** It's the backdrop for the whole room, and it scrolls sideways as the player turns. One image width covers 180 degrees, so the image is tiled twice to go all the way round. The left and right edges must join seamlessly.
- **Safe areas:** The bottom 38% is the floor. Keep it dark and low in detail, because white labels sit there. The horizon is at 62% height.
- **Prompt:** "Seamless horizontally tiling panorama of a modern data center, viewed from the middle of the room at standing eye height. Long rows of tall black server racks recede on both sides. Small status lights in green, blue and amber glow on the racks. Deep navy and indigo lighting with cool cyan rim light, and a polished dark floor with faint reflections and a subtle tile grid. Stylized, clean, slightly illustrated game art. Not photoreal. No people, no text, no logos, no screens with words. The lower third is a dark, calm floor. The left and right edges match exactly so the image tiles."

### 2. Server rack target: `rack.webp`, `rack-damaged.webp`, `rack-secured.webp`
- **Size:** 512 x 512 each, with a transparent background.
- **Use:** This is the target for one subsystem rack. It's drawn at 48 to 400 px tall, and its color is tinted in code per rack, so make it mostly neutral grays with one tintable panel.
- **States:** Use the same rack in all three files, at the same pose and position.
  - **Normal:** the rack as it is.
  - **Damaged:** sparks, a cracked side panel and a hazard stripe across the front.
  - **Secured:** a large padlock shield badge on the front.
  The shape of each state has to differ, not just its color.
- **Prompt:** "Single front-facing server rack cabinet as a game sprite, centered, on a fully transparent background. Bold dark outline, chunky readable silhouette, and a light-gray front panel that can be tinted. Stylized illustrated game art in the same style as the panorama. No text or numbers. Variant B: the same rack, damaged, with a cracked side panel, a few sparks and a yellow-black hazard stripe. Variant C: the same rack, secured, with a large padlock-and-shield badge across the front."

### 3. Crewmate console: `console.webp`, `console-ejected.webp`
- **Size:** 512 x 512 each, with a transparent background.
- **Use:** This is the target for each crewmate's terminal. The player's emoji avatar is drawn on the screen area in code, so leave a plain dark screen in the middle third.
- **States:**
  - **Normal:** the console as it is.
  - **Ejected:** the screen dark, with a large X-shaped barrier tape across the console.
- **Prompt:** "Standing computer workstation console as a game sprite, front view, centered, on a fully transparent background. A large plain dark screen fills the middle third, with no content on it. A short pedestal base and a bold dark outline. Stylized illustrated game art in the same style as the panorama. No text. Variant B: the same console switched off, with yellow barrier tape in a big X across it."

### 4. Emergency alarm: `alarm.webp`, `alarm-armed.webp`
- **Size:** 512 x 512 each, with a transparent background.
- **Use:** This is the alarm target behind the player. The armed state shows after the first blast, while the game waits for the confirming second blast.
- **States:**
  - **Normal:** a big red mushroom button under a flip-up cover.
  - **Armed:** the cover is open, and there's a bright ring around the button.
- **Prompt:** "Big red emergency stop button on a wall-mounted yellow-and-black housing with a clear flip-up safety cover, game sprite, front view, centered, on a fully transparent background, with a bold dark outline. Variant B: the same button with the cover flipped open and a glowing white ring around the button."

### 5. Glitch overlay frames: `glitch-0.webp` to `glitch-3.webp`
- **Size:** 512 x 512 each, with a transparent background.
- **Use:** These frames are laid over a rack for about one second when it's glitched. The code plays at most 3 frames a second and skips them when reduced motion is on.
- **Prompt:** "Four frames of a digital glitch effect for a game overlay, on a fully transparent background: magenta and cyan horizontal slice offsets, small pixel blocks and a few short static lines. Each frame is different. The effect is centered and covers about 70% of the canvas. No text, no symbols, and no large bright flashes."

### 6. Cabinet card art: `card.webp`
- **Size:** 1200 x 630, no transparency.
- **Use:** This is the card for the game in the Arcade hub and the link preview image. The left 45% sits behind the title, so keep it darker and simpler.
- **Prompt:** "Key art for a game called Inside Job: a first-person view inside a dark data center, with a crosshair aimed at a server rack that is glowing with a magenta glitch. A shadowy figure with a hood stands among the racks in the background. Cool navy and cyan palette with magenta accents. Stylized illustrated game art. The left side is darker and calmer, for a title. No text or logos."

## Audio

### 7. Room ambience loop: `ambience.ogg`
- **Length:** 60 to 90 s, looping seamlessly.
- **Use:** It plays quietly under the whole round.
- **Prompt:** "Seamless looping ambience of a server room: a steady low fan hum, soft air conditioning, and occasional faint relay clicks and hard-drive ticks. Calm and even, with no sudden events. Keep it mostly below 500 Hz, with very little energy between 700 Hz and 1.1 kHz."

### 8. Music loop: `music.ogg`
- **Length:** 32 bars at about 100 BPM, looping seamlessly.
- **Use:** It plays during the drill phase, at about 40% of the effects volume. The game also needs to run fine with music off, so no game information is in the music.
- **Prompt:** "Seamless looping stealth-tech music for a social deduction game. Muted synth bass pulse, soft analog arpeggio, light glitchy percussion and a tense but not stressful mood. 100 BPM, 32 bars, no vocals. Leave the 700 Hz to 1.1 kHz range sparse, so sonar pings cut through."

### 9. Standup sting: `standup.ogg`
- **Length:** 2 to 3 s.
- **Use:** It plays once when an Emergency Standup is called.
- **Prompt:** "Short dramatic sting for an emergency meeting being called in a game: a rising synth swell, a low impact hit and a brief alarm-like motif at the end. 2 to 3 seconds, mono, no voice."

### 10. Sound effects (mono, short)
| File | Length | Use | Prompt |
| --- | --- | --- | --- |
| `patch.ogg` | 0.4 to 0.6 s | A rack is patched | "Satisfying techy repair sound: a quick upward three-note chime with a soft mechanical latch click at the end. Bright but not harsh." |
| `glitch.ogg` | 0.4 to 0.6 s | The Saboteur glitches a rack | "Short corrupted-data glitch: a bit-crushed downward zap with stuttering digital noise. It has to sound clearly different from the patch chime, falling where the chime rises." |
| `siren.ogg` | 0.6 to 0.8 s | The alarm from a glitched rack, panned by the game | "Two-tone electronic alert siren, high-low-high-low, crisp square-wave character, mono, no reverb tail longer than 0.2 s." |
| `audit.ogg` | 0.5 s | An Audit Ping runs | "Scanner sweep: a soft rising sine sweep followed by a single clean radar blip." |
| `alarm-armed.ogg` | 0.3 s | The first blast on the alarm (waiting for confirmation) | "A safety cover flipping open: a plastic click followed by one short low warning beep." |
| `denied.ogg` | 0.3 s | Not enough AP for the action | "A soft two-note descending 'nope' buzz, friendly, not harsh." |

## How the files are used (for whoever wires them in)
- `ArenaStage` takes `scene="serverRoom"`. Once `backdrop.webp` exists, it replaces the procedural room.
- Target sprites map to the target kinds in `client/src/components/InsideJobArena.jsx` (`rack`, `crew`, `alarm`). Each target's state picks its sprite: `done` or secured for racks, `isFrozen` for crew, and armed for the alarm.
- Sounds replace the synth tones in `client/src/arena/audio.js` (`fix`, `hurt`, `alarm`). The synth stays as the fallback if a file fails to load.
