# Tangle Town: asset list

Tangle Town is a top-down social deduction game. A crew walks a small town fixing inaccessible places, while one secret Tangler ruins fixes right beside them. The game draws everything in code for now: colored tiles, shape markers for players and state icons for sites. Each asset below replaces one of those stand-ins.

Put all files in `client/public/arena/tangle-town/`. See [README.md](README.md) for the format, loudness and accessibility rules that apply to everything.

**View:** straight top-down (orthographic), with the camera looking directly down. It is not isometric. One map tile is 64 x 64 px at full size. The town is 40 x 24 tiles.

## Art

### 1. Ground and wall tiles: `tiles.webp`
- **Size:** a sheet of 64 x 64 px tiles, 8 across, with no padding.
- **Transparency:** none. Every tile is fully opaque.
- **Tiles, in order:**
  1. Street asphalt (plain)
  2. Street asphalt (variation)
  3. Main Street paving stones
  4. Main Street paving stones (variation)
  5. Indoor floor: office carpet
  6. Indoor floor: library wood
  7. Indoor floor: clinic tile
  8. Indoor floor: station terrazzo
  9. Indoor floor: town hall parquet
  10. Wall seen from above, straight
  11. Wall corner
  12. Wall end
  13. Doorway with an open door
- **Rules:** keep all floors low in contrast and fairly dark, because white labels and colored player markers sit on top. Walls must be clearly lighter or darker than every floor next to them, at least 3 to 1 (WCAG 1.4.11).
- **Prompt:** "Top-down orthographic game tileset, 64 x 64 pixel tiles in one row, no perspective, clean stylized illustration. Tiles: plain dark asphalt street, a second asphalt variation, two grey paving-stone plaza tiles, dark blue office carpet, warm wood floor, pale clinic floor tile, speckled terrazzo, parquet floor, a light stone wall seen from directly above as a straight segment, a corner and an end cap, and a doorway with an open door. Muted, low-contrast floors so overlaid icons stay readable. No text."

### 2. Building roofs: `roof-office.webp`, `roof-townhall.webp`, `roof-library.webp`, `roof-clinic.webp`, `roof-transit.webp`
- **Size:** office, library, clinic and station are 768 x 512 (12 x 8 tiles). Town hall is 640 x 448 (10 x 7 tiles).
- **Transparency:** yes, everything outside the roof outline.
- **Use:** shown on the host's whole-town map, and in the player view while the player is outside the building. Each roof has to identify its building by shape and symbol, not by color alone: a gear for the office, a column front for town hall, a book for the library, a plus for the clinic and a train for the station.
- **Prompt:** "Top-down orthographic roof of a small [office building / town hall / library / clinic / transit station] for a cozy town map game. Flat roof details, solar panels or vents, and one large simple emblem in the middle: [a gear / classical columns / an open book / a medical plus / a train]. Transparent background outside the roof. Stylized, clean, readable when small. No text."

### 3. Mission site markers: `site-<id>.webp` in four states
- **Size:** 128 x 128 each, with a transparent background.
- **States:** each site needs four files: `-barrier`, `-audited`, `-fixed` and `-tangled`, for example `site-main-curbcut-barrier.webp`. The shape of each state must differ, not only its color:
  - **Barrier:** the problem, shown plainly.
  - **Audited:** the problem with a clipboard and caution cones.
  - **Fixed:** the solution, with a small check badge.
  - **Tangled:** a messy, knotted tangle of yarn over the site and a warning sign.
- **Sites:**

| id | Barrier | Fixed |
| --- | --- | --- |
| `office-checkout` | A laptop showing a broken checkout page | A laptop with a clean, labeled form |
| `library-kiosk` | A video kiosk with no captions | The kiosk with a caption bar |
| `clinic-intake` | A tablet with a cramped form | The tablet with large labeled fields |
| `transit-app` | A phone showing a map-only trip planner | The phone with a step list beside the map |
| `townhall-statement` | A web page with a missing contact box | The page with a contact box and an accessibility icon |
| `main-curbcut` | A sidewalk ending in a high curb | A curb ramp with yellow tactile warning dots |
| `transit-signs` | A glossy, low-contrast sign | A matte high-contrast sign with raised tactile and braille strip |
| `library-ramp` | Steps up to a door | A gentle ramp with handrails beside the steps |
| `clinic-counter` | A high counter with a rack in the way | A lowered counter section with clear floor space |
| `townhall-loop` | A meeting room with an unplugged amplifier | An amplifier with a hearing loop symbol on the wall |

- **Prompt (per site and state):** "Top-down game icon of [site, state description], centered, bold dark outline, chunky readable shapes, transparent background, 128 x 128, stylized illustration matching a cozy town tileset. No text or letters."

### 4. Player markers: `player-<shape>.webp` (circle, square, triangle, diamond, star, hexagon) and `player-tied.webp`
- **Size:** 96 x 96 each, with a transparent background.
- **Use:** the game tints each marker with the player's color, so draw them white or light grey with a dark outline. The shape must stay recognizable at 32 px.
- **Tied overlay:** `player-tied.webp` is a loop of rope and a small wrench, drawn over a marker for tied-up players.
- **Prompt:** "Top-down game token in the shape of a [circle / square / triangle / diamond / star / hexagon]. A friendly little worker seen from above: a hard-hat-like cap on top and shoulders visible. Plain white and light grey so it can be tinted, a thick dark outline, a transparent background, 96 x 96. No text." For the overlay: "A loop of rope and a small wrench crossing over the center, transparent background, the same style."

### 5. Town hall bell: `bell.webp`
- **Size:** 96 x 96, with a transparent background.
- **Prompt:** "Top-down game icon of a brass hand bell on a small wooden stand, bold dark outline, transparent background, 96 x 96."

### 6. Cabinet card art: `card.webp`
- **Size:** 1200 x 630, no transparency.
- **Use:** this is the Arcade cabinet card and the link preview. The left 45% sits behind the title, so keep it calmer there.
- **Prompt:** "Key art for a game called Tangle Town: a cheerful top-down view of a small town with workers fixing a curb ramp, a library ramp and a kiosk. One hooded figure is secretly knotting a ball of yarn around a construction site. Warm evening light, teal and orange palette, stylized illustration. The left side is calmer, for a title. No text or logos."

## Audio

Every sound effect is mono, because the game pans it toward where it happens.

| File | Length | Use | Prompt |
| --- | --- | --- | --- |
| `step.ogg` | 0.05 s | Your own footstep | "One soft footstep on pavement, very short, dry." |
| `footstep-other.ogg` | 0.05 s | Another player's footstep | "One soft footstep on pavement, slightly duller and lower than a normal step." |
| `bump.ogg` | 0.15 s | Walking into a wall | "A soft muffled thud against a wall, friendly, not harsh." |
| `tangle-loop.ogg` | 4.0 s | The tangling sound. It plays for the whole 4-second hold and is panned toward the Tangler. | "A rising, grinding, scratchy mechanical sound, like a crank being wound and yarn being yanked, building tension over exactly 4 seconds. Clearly different from footsteps and work sounds, and not scary." |
| `tangle-snap.ogg` | 0.8 s | A tangle completes | "A sharp twang and snap followed by two quick two-tone alert beeps." |
| `fixed.ogg` | 0.7 s | A site is fixed | "A bright rising four-note chime with a satisfying click at the end." |
| `correct.ogg` | 0.3 s | Correct answer | "A quick upward two-note chime." |
| `wrong.ogg` | 0.3 s | Wrong answer | "A soft downward two-note tone, friendly." |
| `witness.ogg` | 0.3 s | You saw the Tangler at work | "A short attention ping, two rising sine notes, like a camera noticing something." |
| `bell.ogg` | 1.8 s | A meeting is called | "A brass hand bell rung three times." |
| `chat.ogg` | 0.1 s | A chat message arrives | "A tiny soft pop." |
| `site-hum-open.ogg` | 1.0 s loop | The beacon near an open site | "A soft, warm work hum with faint tool taps, seamlessly looping." |
| `site-hum-fixed.ogg` | 1.0 s loop | The beacon near a fixed site | "A calm, bright, gentle tone, seamlessly looping." |
| `site-hum-tangled.ogg` | 1.0 s loop | The beacon near a tangled site | "A low, uneasy buzzing hum, seamlessly looping." |

### Music: `music-town.ogg` and `music-meeting.ogg`
- **Town:** 32 bars at about 96 BPM, looping seamlessly. "Light, curious small-town music for a social deduction game, with pizzicato strings, marimba and soft brushed drums, a hint of mystery, and no vocals."
- **Meeting:** 16 bars at about 80 BPM, looping seamlessly. "A tense but friendly town-meeting underscore, with a ticking clock feel, low strings and soft piano, and no vocals."
- Keep both sparse between 700 Hz and 1.1 kHz, and keep them well under the sound effects. Music never carries game information.

## How the files are used (for whoever wires them in)
- `client/src/components/tangle/TownCanvas.jsx` draws the town. Tiles, roofs, site markers, player markers and the bell replace the code-drawn shapes there. A missing file falls back to the current drawing.
- `client/src/components/tangle/townAudio.js` holds the sounds. Files replace the synth tones with the same names, and the synth stays as the fallback.
