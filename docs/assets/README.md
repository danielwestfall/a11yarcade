# Game asset lists

Each arena game has its own asset list in this folder. The lists say what art and audio a game needs, where each file goes, and a ready-to-use prompt for the agent that makes it. Every game already runs without these files: the code draws a stand-in, and the real asset replaces it once the file is in place.

| Game | Remix of | List |
| --- | --- | --- |
| Inside Job | Saboteur in the Server Room | [inside-job.md](inside-job.md) |
| Tangle Town | New mode (crew vs. a secret Tangler) | [tangle-town.md](tangle-town.md) |
| Street Sprint | Grand Prix | [street-sprint.md](street-sprint.md) |
| Boss Arena | Boss Raid and Raid Rush | [boss-arena.md](boss-arena.md) |

## Rules for every asset

These apply to every list unless an entry says otherwise.

**Where files go.** Put each file at the path in its entry, under `client/public/arena/<game>/`. Keep the file name exactly as listed, because the code looks for that name.

**Images**
- Format: `.webp` (quality 85) for anything with transparency or large backdrops. Use `.png` only where an entry asks for it.
- Transparent means a real alpha channel. Don't use a checkerboard or a solid color as a stand-in for transparency.
- Sprites are centered in the canvas with even padding, so the code can line them up by their center.
- Sprites are shown at many sizes, from about 48 px up to about 400 px tall. Make them read clearly when small: bold silhouettes, a dark outline of 2 to 4 px at full size, and no fine detail that carries meaning.
- Don't put any text, letters or numbers in the art. The game draws its own labels so they can be translated, read by screen readers and resized.
- Never let color alone carry meaning. When states differ (healthy, damaged, secured), change the shape or the icon as well as the color.
- Nothing may flash more than 3 times a second (WCAG 2.3.1). Animated pieces come as separate frames, and the code sets the timing and turns them off for reduced motion.
- Keep the area behind on-screen labels calm and fairly dark, because the game puts white text on top. Each entry says where that area is.

**Audio**
- Format: `.ogg` (Vorbis, about q5), 44.1 kHz. Add an `.mp3` copy with the same name for Safari.
- Loudness: about -16 LUFS integrated for music, and peaks no higher than -1 dBTP for everything.
- Music loops must loop with no gap or click. Say the loop length in bars and BPM in the file's metadata or the pull request.
- Sound effects are mono. The game pans them in stereo itself, because the panning tells players where things are.
- Gameplay information must never be carried only by music. Music sits under the game's sonar, alarms and announcements, so keep it out of the 700 Hz to 1.1 kHz band where the sonar pings.
- Every sound effect has to be easy to tell apart from the others by rhythm or pitch shape, not only by timbre.

**Licensing.** Only use material you have the rights to use. No sampled commercial music, no real logos, and no likenesses of real people.
