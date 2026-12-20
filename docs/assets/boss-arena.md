# Boss Arena: asset list

Boss Arena is a top-down co-op boss battle, a remix of Boss Raid and Raid Rush. The squad moves around the boss on a 15 x 11 tile arena. Question orbs pop up on the floor, and a right answer fires the player's role ability: Shield Breaker, Combo Striker, Accessibility Medic or Guardian. Three shield pylons, named after the chosen boss's shields, stand around the arena, and the boss marks every attack on the floor before it lands.

The game draws everything in code for now. Each asset below replaces one of those stand-ins, and a missing file falls back to the code drawing. Put all files in `client/public/arena/boss-arena/`. See [README.md](README.md) for the format, loudness and accessibility rules that apply to everything.

**View:** a straight top-down (orthographic) view in a bright, friendly creature-battle style. It is not isometric. One tile is 64 x 64 px at full size. The boss takes up 3 x 3 tiles in the middle.

## Art

### 1. Arena floor tiles: `floor.webp`
- **Size:** a sheet of 64 x 64 px tiles, 6 across, with no padding.
- **Tiles, in order:** grass, grass (variation), stone path, stone path (variation), arena edge, arena corner.
- **Rules:** keep the floor low in contrast and mid-dark, because red striped danger tiles, yellow orbs and colored player tokens sit on top. Nothing on the floor may look like a danger tile or an orb.
- **Prompt:** "Top-down orthographic tileset for a friendly creature-battle arena, 64 x 64 pixel tiles in one row: two soft green grass tiles, two worn stone path tiles, an arena edge with a low hedge and an arena corner. Muted, low-contrast, stylized. No text."

### 2. Bosses: `boss-<id>.webp`
- **Files:** one per boss in `data/boss_raids.json`: `boss-boss-monolith-01.webp` (The GigaCorp Compliance Monolith), `boss-boss-hydra-was-02.webp` (The Legacy SPA Hydration Hydra) and `boss-boss-megolith-ads-03.webp` (The Un-Tagged PDF Megolith).
- **Size:** 384 x 384, seen from above with a slight lean so its face shows, transparent background.
- **States:** a second file for each boss, ending `-shielded`, with a glowing barrier around it. The barrier has to change the outline as well as the color, so it is a dome with hexagon panels, not only a tint.
- **Prompt:** "Top-down view, slightly tilted, of a big comic boss creature for a co-op accessibility game: [a grey office tower monolith with angry server-rack eyes and tangled cables / a many-headed hydra made of broken web page div boxes and tangled code / a giant flat scanned paper document golem with smudged ink and no tags]. Centered on a transparent 384 x 384 canvas, bold outline, readable when small, friendly-scary. No text, no logos."

### 3. Shield pylons: `pylon.webp` and `pylon-broken.webp`
- **Size:** 128 x 192 each, transparent background.
- **Rules:** the broken pylon must have a clearly different silhouette (cracked in half, lying in pieces), not just a darker color. Keep the area just above the top of the pylon calm, because the game puts the shield's name there, with its health bar below.
- **Prompt:** "Top-down slightly tilted view of a glowing purple crystal pylon on a stone base for a game arena, centered on a transparent 128 x 192 canvas, bold outline. Second version: the same pylon cracked in half with pieces on the ground and no glow. No text."

### 4. Question orb: `orb.webp`, plus `orb-glow-1.webp` to `orb-glow-4.webp`
- **Size:** 96 x 96 each, transparent background.
- **Rules:** a bright yellow orb with a big question mark shape built into the art is fine, since it is a symbol and not a word. The glow frames animate slowly (the code sets about 2 frames a second and turns them off for reduced motion).
- **Prompt:** "A glowing golden orb with a bold question-mark symbol inside, floating slightly, for a top-down game, centered on a transparent 96 x 96 canvas. Four frames of a gentle soft pulse. No letters."

### 5. Fighters: `fighter-<role>-<color>.webp`
- **Roles:** breaker, striker, medic, guardian. **Colors:** red, blue, yellow, green, purple, orange, pink, white, teal, lime, rose, sky.
- **Size:** 128 x 128, top-down with a slight tilt, facing down, transparent background.
- **Rules:** each role has its own silhouette and prop, so roles are never told apart by color: the Breaker carries a big hammer, the Striker has twin lightning gloves, the Medic carries a cross-marked satchel, and the Guardian holds a tall round shield. The player's color is the outfit. Also make a `-down` version of each role, lying down with stars overhead.
- **Prompt:** "Top-down slightly tilted chibi hero for a co-op creature-battle game, [role: holding a big hammer / with lightning gloves / carrying a satchel with a plus sign / holding a tall round shield], wearing a [color] outfit, facing the viewer, centered on a transparent 128 x 128 canvas, bold outline, readable when small. No text."

### 6. Effects: `fx-break.webp`, `fx-strike.webp`, `fx-heal.webp`, `fx-ward.webp`, `fx-impact.webp`
- **Size:** 256 x 256 each, transparent, as 4-frame horizontal strips (1024 x 256).
- **Rules:** no full-screen flashes. Nothing flashes more than 3 times a second.
- **Prompt:** "A four-frame effect strip for a top-down game on a transparent background: [purple crystal shards breaking / a yellow lightning strike / soft green healing sparkles rising / a blue hexagon dome forming / a red ground shockwave ring]. Stylized, bold, no text."

### 7. Danger tile overlay: `danger.webp`
- **Size:** 64 x 64, partly transparent.
- **Rules:** red diagonal stripes and a central warning-triangle symbol, so danger reads without color. Keep it see-through enough that tokens on the tile stay visible.
- **Prompt:** "A 64 x 64 game tile overlay with red and white diagonal warning stripes and a bold warning triangle in the middle, partly transparent so the floor shows through. No text."

## Audio

Every sound effect is mono, because the game pans it toward where it happens.

| File | Length | Use | Prompt |
| --- | --- | --- | --- |
| `step.ogg` | 0.04 s | Your step | "One soft footstep on grass." |
| `bump.ogg` | 0.1 s | Walking into the boss or a wall | "A soft muffled thud." |
| `orb-hum.ogg` | 0.15 s | The nearest orb hums from where it is | "A short soft sine-like chime, mid pitch, gentle." |
| `pickup.ogg` | 0.15 s | You opened an orb | "A quick rising sparkle pickup sound." |
| `telegraph-danger.ogg` | 3.0 s | An attack will hit where you stand | "Fast urgent pulsing beeps that speed up over exactly 3 seconds, alarming but not harsh." |
| `telegraph-safe.ogg` | 1.0 s | An attack is coming, but not at you | "A low distant rumble." |
| `impact.ogg` | 0.4 s | The attack lands | "A heavy ground slam with a short shockwave." |
| `hurt.ogg` | 0.25 s | You were hit | "A short cartoony ouch thump, no voice." |
| `blocked.ogg` | 0.2 s | Your ward blocked a hit | "A bright glassy shield ping." |
| `down.ogg` / `revive.ogg` | 0.6 s each | You went down / got back up | "A falling four-note tone" and "a rising four-note tone." |
| `break.ogg` | 0.3 s | A Breaker hit a pylon | "A crystal crack with a hammer thud." |
| `shatter.ogg` | 0.5 s | A pylon broke | "A crystal pylon shattering into chimes." |
| `strike.ogg` | 0.25 s | A Striker hit the boss | "A quick electric zap and punch." |
| `heal.ogg` | 0.3 s | A Medic healed | "Three soft rising sparkle notes." |
| `ward.ogg` | 0.3 s | A Guardian warded | "A rising shimmer forming a bubble." |
| `correct.ogg` / `wrong.ogg` | 0.3 s each | Your answer | "A quick upward two-note chime" and "a soft downward two-note tone, friendly." |
| `victory.ogg` / `defeat.ogg` | 1.2 s each | The end of the fight | "A bright short victory fanfare" and "a gentle descending sad trombone-free melody." |

### Music: `music-battle.ogg` and `music-enrage.ogg`
- **Battle:** 32 bars at about 132 BPM, looping seamlessly. "Upbeat heroic creature-battle music with bright synth brass, driving drums and a catchy lead, no vocals."
- **Enrage (last minute):** 16 bars at about 150 BPM, looping seamlessly. "The same theme, faster and more urgent, with a pulsing bass, no vocals."
- Keep both sparse between 500 Hz and 1.1 kHz, where the orb hum and warnings sit, and keep them well under the sound effects. Music never carries game information.

## How the files are used (for whoever wires them in)
- `client/src/components/bossArena/battleDraw.js` draws the arena. Floor, bosses, pylons, orbs, fighters, effects and danger tiles replace the code-drawn shapes there. A missing file falls back to the current drawing.
- `client/src/components/bossArena/battleAudio.js` holds the sounds. Files replace the synth tones with the same names, and the synth stays as the fallback.
