# Street Sprint: asset list

Street Sprint is a street race around a downtown loop, a remix of Grand Prix. Racers steer between three lanes to dodge obstacles, draft and fire nitro. At every question curve the whole field gets the same question, and the fastest right answer takes the inside line and the lead. There are two views, and players switch between them with C:

- **In-car cockpit:** a pseudo-3D road seen from behind the wheel, with the hood at the bottom of the screen and the skyline on the horizon.
- **Top-down chase camera:** a straight top-down (orthographic) view that follows your car, with a mini-map. The host's screen shows the whole track this way.

The game draws everything in code for now. Each asset below replaces one of those stand-ins, and a missing file falls back to the code drawing. Put all files in `client/public/arena/street-sprint/`. See [README.md](README.md) for the format, loudness and accessibility rules that apply to everything.

**Track:** the Downtown Loop is a rounded rectangle 1,640 m long, with straights of 380 m and 220 m and four right-hand curves: Library Corner, Clinic Bend, Town Hall Hairpin and Station Turn. Every curve turns right, so the right lane is the inside line.

## Art: in-car view

### 1. Skyline: `skyline.webp`
- **Size:** 2048 x 320, and it must tile left to right with no seam, because it scrolls as the road turns.
- **Transparency:** yes, above the rooftops. The sky gradient is drawn by the code behind it.
- **Rules:** keep the silhouettes dark and simple. The bottom 20 px sit on the horizon line, so they should be solid.
- **Prompt:** "A seamless horizontally tiling city skyline silhouette for a racing game at sunset, 2048 x 320, deep indigo buildings of mixed heights with small warm lit windows, a library dome, a clock tower and a train station roof among ordinary towers. Transparent sky above the buildings. Flat stylized shapes, no text, no logos."

### 2. Cockpit hood and dashboard: `hood-<color>.webp`
- **Size:** 1920 x 360 each, with a transparent background above the hood line.
- **Colors:** one file per car color: red, blue, yellow, green, purple, orange, pink, white, teal, lime, rose, sky. Each hood also carries its car's shape emblem in the middle (circle, square, triangle, diamond, star or hexagon, in the order of the colors, repeating), so the car is never told apart by color alone.
- **Rules:** the center 400 px of the top edge stays low, because the road and the car ahead show there. No speedometer or numbers: the game draws its own dashboard text.
- **Prompt:** "First-person view over the curved hood of a small friendly street race car, [color] paint, a simple raised [shape] emblem in the middle of the hood, seen from the driver's seat, bottom of a 1920 x 360 frame, transparent above the hood. Clean stylized look, soft reflections, no text, no brand logos."

### 3. Rival car, seen from behind: `car-rear-<color>.webp`
- **Size:** 256 x 192 each, transparent background.
- **Colors and emblems:** the same 12 as the hoods. The rear window shows the shape emblem large and clear.
- **Rules:** the game scales these from about 24 px to 300 px wide. The silhouette and the emblem must read at 24 px. Brake lights are red, but braking is never shown by color alone.
- **Prompt:** "Rear view of a small rounded street race car for an arcade racing game, [color] paint, a large simple [shape] emblem in the rear window, two tail lights, dark tires, centered on a transparent 256 x 192 canvas. Bold outline, stylized, no text, no logos."

### 4. Obstacles, seen from behind: `ob-pothole.webp`, `ob-cones.webp`, `ob-van.webp`, `ob-scooter.webp`
- **Size:** 256 x 192 each, transparent background. The pothole is flat, so its art sits in the bottom 60 px.
- **Rules:** each obstacle needs a different silhouette, because players tell them apart by shape: a dark hole with a hazard ring, a row of three cones, a boxy van, and a single rental scooter lying on its side. Keep a calm area above each one, because the game puts a name label there.
- **Prompt:** "Arcade racing game road obstacle seen from behind at road level, centered on a transparent 256 x 192 canvas: [a pothole with a yellow hazard ring painted around it / three orange traffic cones in a row / a white double-parked delivery van with its hazard lights on / a shared e-scooter lying in the road]. Bold outline, stylized, no text, no logos."

## Art: top-down view

### 5. Road and verge tiles: `road-tiles.webp`
- **Size:** a sheet of 128 x 128 px tiles, 6 across, with no padding.
- **Tiles, in order:** straight asphalt with two dashed lane lines (3 lanes), the same with a curb on one side, a curve inner corner, a curve outer corner, the checkered start and finish strip, and grass or sidewalk verge.
- **Rules:** asphalt dark and plain, lane lines yellow and dashed, curbs white. At least 3 to 1 contrast between the road and the verge (WCAG 1.4.11).
- **Prompt:** "Top-down orthographic tiles for a three-lane city street racing track, 128 x 128 pixel tiles in one row: straight dark asphalt with two dashed yellow lane lines, the same with a white curb on one side, an inner curve corner, an outer curve corner, a checkered start and finish line, and a grass verge with a sidewalk edge. Clean stylized, no text."

### 6. Cars from above: `car-top-<color>.webp`
- **Size:** 96 x 192 each, pointing up, transparent background.
- **Colors and emblems:** the same 12, with the shape emblem on the roof.
- **Prompt:** "Top-down view of a small rounded street race car pointing up, [color] paint, a large simple [shape] emblem on the roof, centered on a transparent 96 x 192 canvas. Bold dark outline, stylized, no text."

### 7. Obstacles from above: `ob-top-pothole.webp`, `ob-top-cones.webp`, `ob-top-van.webp`, `ob-top-scooter.webp`
- **Size:** 96 x 96 each (the van is 96 x 192), transparent background.
- **Prompt:** "Top-down view of [a pothole with a yellow hazard ring / three orange traffic cones / a white delivery van / an e-scooter lying on its side] for a racing game map, centered on a transparent canvas. Bold outline, stylized, no text."

### 8. Town blocks inside the loop: `blocks.webp`
- **Size:** 1024 x 640, opaque.
- **Use:** fills the inside of the loop on the top-down map: a library, a clinic, a town hall and a station with plazas and trees, as rooftops seen from above.
- **Prompt:** "Top-down orthographic view of four small downtown city blocks for a racing game map, 1024 x 640: a library with a dome, a clinic with a plus on its roof, a town hall with a column front, and a train station, with plazas, trees and sidewalks between them. Muted colors, stylized, no text."

## Audio

Every sound effect is mono, because the game pans it toward the lane it comes from.

| File | Length | Use | Prompt |
| --- | --- | --- | --- |
| `engine-loop.ogg` | 2.0 s loop | Your engine. The game changes its pitch with your speed, so record it at one steady speed. | "A small sporty car engine at steady mid revs, smooth and warm, seamlessly looping, no gear changes." |
| `warn.ogg` | 0.06 s | An obstacle ahead in another lane. It repeats faster as the obstacle gets close. | "One short soft triangle-wave blip, mid pitch." |
| `warn-mine.ogg` | 0.06 s | An obstacle ahead in your lane. It has to sound clearly more urgent than `warn.ogg`. | "One short bright square-wave blip, higher pitch, urgent but not harsh." |
| `lane.ogg` | 0.08 s | You changed lanes | "A quick upward tire-squeak swish." |
| `edge.ogg` | 0.1 s | You tried to drive off the road | "A short low rumble-strip thud." |
| `crash.ogg` | 0.4 s | You hit an obstacle | "A cartoony crunch and thump of a small car hitting cones, not scary." |
| `nitro.ogg` | 0.6 s | Nitro fires | "A rising rocket whoosh with a burst of air." |
| `whoosh.ogg` | 0.3 s | You pass someone | "A short car-passing whoosh." |
| `countdown.ogg` / `go.ogg` | 0.2 s / 0.5 s | The start lights | "Three identical short start-light beeps" and "one longer higher go beep." |
| `curve.ogg` | 0.3 s | A question curve begins | "A quick rising three-note chime, like a game show buzzer but friendly." |
| `lock-in.ogg` | 0.05 s | You locked in an answer | "A tiny crisp click." |
| `inside-line.ogg` | 0.5 s | You took the inside line | "A short triumphant four-note fanfare." |
| `correct.ogg` / `wrong.ogg` | 0.3 s each | Your curve answer | "A quick upward two-note chime" and "a soft downward two-note tone, friendly." |
| `lap.ogg` | 0.3 s | New lap | "Two quick rising notes." |
| `finish.ogg` | 1.0 s | You crossed the line | "A bright checkered-flag fanfare." |

### Music: `music-race.ogg` and `music-curve.ogg`
- **Race:** 32 bars at about 140 BPM, looping seamlessly. "Upbeat retro arcade racing music with driving synth bass, punchy drums and a bright lead, no vocals."
- **Curve question:** 8 bars at about 100 BPM, looping seamlessly. "A tense ticking underscore for a quiz moment in a racing game, with a low pulse and soft synth stabs, no vocals."
- Keep both sparse between 500 Hz and 1.1 kHz, where the obstacle warnings sit, and keep them well under the sound effects. Music never carries game information.

## How the files are used (for whoever wires them in)
- `client/src/components/sprint/sprintDraw.js` draws both views. Skyline, hoods, cars, obstacles, road tiles and blocks replace the code-drawn shapes there. A missing file falls back to the current drawing.
- `client/src/components/sprint/sprintAudio.js` holds the sounds. Files replace the synth tones with the same names, and the synth stays as the fallback.
