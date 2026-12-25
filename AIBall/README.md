# Physics Studio

A local desktop-browser app for making short, satisfying physics videos (Shorts / Reels / TikTok style). It has **21 templates** and an **Auto Studio** that plans, checks and renders a stream of videos that never repeat.

| Category         | Templates                                                                                 |
| ---------------- | ----------------------------------------------------------------------------------------- |
| Multiplication   | Ball Multiplier, Crush & Double, Cut & Multiply, Pinball Multiplier                       |
| Races            | Ball Race, Portal Maze                                                                    |
| Escape           | Ball Escape, Escape Race                                                                  |
| Merge & evolve   | Drop & Merge                                                                              |
| Competition      | Colour Takeover, Plinko Competition, Magnet Arena, Obstacle Tournament, Power Quest Arena |
| Destruction      | Break the Walls, Tower Collapse                                                           |
| Forces & gravity | Gravity Switch, Black Hole Collector                                                      |
| Survival         | Ball Survival                                                                             |
| Transformation   | Shape Evolution                                                                           |
| Chain reactions  | Chain Reaction                                                                            |

**Studio**: tune any template in a live 9:16 preview and render a deterministic MP4 (H.264 + AAC).

**Auto Studio**: generate unique concepts for today, tomorrow, the next 7 days or a long plan of up to a year. Review, edit and approve them, then render them through a persistent queue. Each video gets a metadata JSON file and a thumbnail, and can optionally be uploaded to your own Google Drive.

Everything runs on your own computer. There are no accounts, no database, no paid APIs and nothing is hosted. There is also **no scheduler**: nothing runs on its own. Videos are generated and rendered when you press a button in the app (or run the command line), and the queue picks up where it stopped the next time you press **Start queue**.

---

## 1. Windows prerequisites

| Requirement    | Version                                  | Notes                                                                          |
| -------------- | ---------------------------------------- | ------------------------------------------------------------------------------ |
| Windows        | 10 or 11, 64-bit                         | Other OSes work, but Windows is the target.                                    |
| Node.js        | **20.19+ or 22+** (LTS; tested on 22.2)  | https://nodejs.org (the "LTS" installer). Includes npm.                        |
| FFmpeg         | any recent build with libx264 + AAC      | **Optional**: a static FFmpeg is installed automatically with npm (see below). |
| Browser        | Chrome, Edge or another Chromium browser | Needs OffscreenCanvas and Web Audio. Firefox also works.                       |
| Google account | —                                        | Only needed for the optional Drive upload.                                     |

Check Node in PowerShell:

```powershell
node -v
npm -v
```

### FFmpeg

You do not need to install anything by hand. `npm install` pulls in `ffmpeg-static` and `ffprobe-static`, which are FFmpeg 6.1 builds with libx264 and AAC.

The app looks for FFmpeg in this order:

1. `FFMPEG_PATH` / `FFPROBE_PATH` in `.env`
2. `ffmpeg` / `ffprobe` on your `PATH`
3. the bundled binaries

To use a system-wide FFmpeg instead:

```powershell
winget install Gyan.FFmpeg
# then open a NEW terminal so PATH is refreshed
ffmpeg -version
```

Check what the app will use:

```powershell
npm run check-ffmpeg
```

If FFmpeg is missing, the app shows a banner with these instructions and a **Check again** button.

---

## 2. Install

```powershell
cd path\to\physics-studio
npm install
copy .env.example .env      # optional; needed only for Google Drive or custom paths
```

`npm install` also downloads two native packages:

- `@napi-rs/canvas`, the Skia renderer used for video export (prebuilt for Windows x64; no Visual Studio needed)
- `esbuild`

---

## 3. Start the app

### Development mode (hot reload)

```powershell
npm run dev
```

Open **http://localhost:5180**.

One Node process serves both the UI (through Vite middleware) and the local API. The server listens on `127.0.0.1` only, so nothing on your network can reach it.

### Production mode

```powershell
npm run build
npm start
```

Then open http://localhost:5180 again.

### Other scripts

| Command                 | What it does                                                  |
| ----------------------- | ------------------------------------------------------------- |
| `npm test`              | Runs the full test suite (Vitest).                            |
| `npm run typecheck`     | Runs the TypeScript checks.                                   |
| `npm run lint`          | Runs ESLint.                                                  |
| `npm run check-ffmpeg`  | Shows which FFmpeg/FFprobe the app will use.                  |
| `npm run render -- …`   | Renders a video from the command line (see §6).               |
| `npm run generate -- …` | Plans / renders unique videos from the command line (see §7). |

---

## 4. Using the app

The top bar switches between the pages: **Studio**, **Dashboard**, **Templates**, **Auto Studio**, **Calendar**, **History** and **Settings**. The Studio page works as described below; the other pages are covered in §7.

- **Left sidebar**: pick one of the 21 templates, grouped by category (with a search box). Each template keeps its own settings, saved automatically in the browser's localStorage.
- **Center**: the 9:16 preview.
  - Play, Pause, Restart, Fullscreen.
  - Shows simulation time, ball count and FPS.
  - The preview loops at the export duration, so you see exactly what will be rendered.
- **Right sidebar**: collapsible settings sections.
  - Sections: Physics, Balls, Environment, Template settings, Video profile, Opening, Camera, Slow motion, Entertainment, Ending, Appearance, Text overlays, Audio, Video export (which also holds the output folder and the auto-upload option).
  - Most settings apply live. Settings marked **↻** restart the simulation.
  - **Reset … to defaults** (bottom of the left sidebar) resets only the current template.
- **Top bar**:
  - **New simulation** starts again with a new random seed.
  - **Render Video** starts an export.
  - **Upload to Google Drive** uploads the latest render.

### Video profiles (cinematic presentation)

How a video is _shown_ is separate from what _happens_ in it. The **Video profile** section picks a preset; the sections below it (Opening, Camera, Slow motion, Entertainment, Ending) fine-tune it, and changing any value turns the profile into **Custom**.

| Profile                                | What it does                                                                                                                                                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Classic**                            | The original look: 3 s countdown, fixed full view, full leaderboard, no announcements. Every concept made before profiles existed uses it, so old videos re-render as they were.                                                                  |
| **Cinematic** (default for new videos) | 1.8 s countdown, camera that follows the pack and leans into the final stretch, top-3 board, bigger glossy racers with speed trails, event announcements, slow motion on genuinely close finishes, winner celebration and "Did you pick …?" line. |
| **High energy**                        | Faster cuts: tighter camera, shorter gaps between announcements, stronger zoom.                                                                                                                                                                   |
| **Satisfying**                         | Calm: gentle camera, no hype text, long smooth endings.                                                                                                                                                                                           |
| **Minimal**                            | Clean screen: no announcements, leader-only board.                                                                                                                                                                                                |

What the presentation layer guarantees:

- **It never changes the outcome.** Camera, slow motion, announcements, racer size, trails and particles are drawn on top of the simulation; the same seed gives the same winner with any profile. (Exception, by design: the classic profile keeps the original race pacing, the others pace Ball Race, Portal Maze and Escape Race to about a minute.)
- **Announcements come from real events only**: NEW LEADER! when the lead really changes, FINAL STRETCH! at 80% of the course, PHOTO FINISH! only when the runner-up really crossed within ~0.7 s (or would have, by its measured pace).
- **Slow motion stretches video time, not physics time.** It is bounded (Maximum extra time, 1–4 s) and only long for close finishes.
- **Racer size on screen** is visual only — the physics radius is unchanged.
- The video ends 1.5–3.5 s after the winner (Winner celebration) when _End the video after the winner_ is on; otherwise it runs to the requested duration.

### Determinism

Physics run at a fixed 240 Hz timestep with a seeded random generator. The same template, settings and seed always give the same video, frame for frame, whatever the frame rate or resolution you export at. Change the **Seed** to get a different variation. The presentation is planned once from a deterministic pre-pass and shared by every render thread, so the camera, slow motion, announcements and sound cues are identical on every render. Visual effects (particles) use their own random stream, so switching them on or off never changes a result.

### Audio

All sound effects are synthesized by the app; no sample files are used. In the Audio section you can:

- turn each effect on or off, set volumes, or mute everything;
- import your own background music (MP3/WAV/OGG/M4A). It loops to fill the video.

The export uses a limiter, so the audio does not clip.

---

## 5. Rendering a video

1. Choose the export settings in **Video export**:
   - aspect ratio: 9:16, 16:9 or 1:1;
   - resolution: 720p, 1080p (default), 1440p or 2160p;
   - 30 or 60 fps;
   - duration: 15, 30, 60, 90 or 120 s, or a custom value;
   - quality.
2. Optionally change the **Output folder** at the bottom of the Video export section. The default is `output\` in the project folder.
3. Click **Render Video**. The bottom panel shows the frame progress, status and ETA, and has a **Cancel** button.
4. When it finishes you can play the video in the panel, **Download MP4**, or **Upload to Drive**.

Files are named `<template>_<YYYY-MM-DD>_<NNN>.mp4`, for example `ball-multiplier_2026-12-16_001.mp4`. The number increases per day, so nothing is ever overwritten.

### Speed

Rendering is done offline: each frame is simulated and drawn exactly, then encoded. It is not a screen recording, so frames are never dropped.

- Frames are drawn by several worker threads in parallel. The default is CPU cores − 1, at most 6.
- Override the thread count with `RENDER_THREADS=4` in `.env`.
- Typical speed on a modern 8-core PC is about 25–60 frames per second at 1080p. 4K is several times slower.

---

## 6. Command-line rendering (optional)

```powershell
npm run render -- --template ball-escape --duration 30 --fps 60 --resolution 1080 --seed 42
npm run render -- --template crush-double --aspect 1:1 --quality high --out C:\Videos\crush.mp4
npm run render -- --template ball-multiplier --settings my-settings.json
```

| Option         | Values                                                                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `--template`   | any template id, e.g. `ball-race`, `portal-maze`, `plinko`, `ball-multiplier`                                                                  |
| `--duration`   | seconds                                                                                                                                        |
| `--fps`        | `30` or `60`                                                                                                                                   |
| `--resolution` | `720`, `1080`, `1440`, `2160`                                                                                                                  |
| `--aspect`     | `9:16`, `16:9`, `1:1`                                                                                                                          |
| `--quality`    | `standard`, `high`, `maximum`                                                                                                                  |
| `--seed`       | any integer                                                                                                                                    |
| `--profile`    | `classic`, `cinematic`, `energy`, `satisfying`, `minimal` (presentation profile; a `--settings` file without a `cinema` block renders classic) |
| `--settings`   | JSON file with the same shape as a template's settings; it is merged over the defaults                                                         |
| `--out`        | output file path                                                                                                                               |

---

## 7. Auto Studio — unique videos

### The pages

- **Dashboard**:
  - counts by status;
  - the **Generate now / Generate today / Generate tomorrow / Generate next 7 days** buttons, with videos per day, an optional fixed template and "Render right away";
  - queue controls with progress and ETA;
  - today's videos, the latest renders, failures with **Retry**, novelty shortfalls and template usage.
- **Templates**: every template with a real preview frame, category, mechanics and usage statistics.
  - **Open in Studio**.
  - Include it in automatic generation or not ("Auto").
  - Mark it as a favourite (picked 1.5× as often).
  - Set its weight.
- **Auto Studio**:
  - **New plan**:
    - length: 7 / 30 / 90 / 180 / 365 days or a custom number;
    - videos per day: 1 / 2 / 3 / 5 or a custom number;
    - start date;
    - mode: _pre-planned_ (every day now) or _adaptive_ (one day at a time, using what has been rendered so far);
    - optional template, minimum novelty and name.
  - The review table: **Approve**, **Edit** (hook, name, date, duration and every template setting), **Regenerate**, **Reject**, **Retry**.
  - The render queue: **Start / Resume**, **Pause after current**, **Cancel current**, reorder (▲ ▼ ⤒) and remove.
  - **Delete plan** removes the plan and all its videos from the history and the queue.
- **Calendar**: a month view of every planned and rendered video by planning date. **+ Plan** adds concepts to a future day.
- **History**:
  - every video, with search, status / template / date filters, favourites, sorting and **Export JSON / CSV**;
  - the detail panel: the video player, the novelty breakdown (closest earlier video and per-feature similarity), the preflight report, the concept structure, fingerprints and the log;
  - actions: **Use in Studio** (loads the exact settings, so you can reproduce or tweak it), **Make a variation**, **Edit**, **Approve**, **Retry / Re-render**, **Upload to Drive**, **Favourite**, **Reject**, **Delete**;
  - deleting many at once: tick rows (or **Select page**) and **Delete selected**, or **Delete all matching** to remove everything the current filters show (type DELETE to confirm).
- **Settings**:
  - minimum novelty and uniqueness window, candidates per slot, preflight retries;
  - video format and duration range;
  - difficulty mix, allowed themes and objects, whether the 3 original templates are included;
  - output folder and auto-upload;
  - **Clear all history**: removes every video record, plan and queue entry and restarts numbering at #1 (settings are kept).

  **About deleting:** deleted videos stop counting for the duplicate check, and the template statistics are recounted. Videos that are rendering or uploading are skipped. The MP4, JSON and thumbnail on disk are kept unless you tick **Also delete the video files**.

### How uniqueness works

Every concept is compared with all **planned, queued, validating, rendering, rendered and uploaded** videos inside the uniqueness window (30 / 90 / 180 / 365 days or lifetime; 90 by default). Rejected, cancelled and failed videos free their slot. There are four layers:

1. **Exact hash.** A SHA-256 of the engine version, template and every setting. An identical video is never generated twice.
2. **Structural fingerprint.** A hash of the concept: objective, mechanics, object type, environment, obstacles, difficulty, progression and object count. A re-seeded or re-coloured copy of the same concept is refused inside the window.
3. **Novelty score (0–100).** A weighted feature similarity to every video in the window:
   - template 20%, main mechanic 13%, other mechanics 12%, objective 10%, environment 10%, obstacles 8%;
   - object 6%, object family 5%, progression 5%, difficulty 4%, theme 4%, count 3%.
   - Recent videos count fully. Older ones count progressively less: one third after 5 days, a quarter after a week.
   - The minimum is **75** by default. When no candidate reaches it, the slot is reported as a **shortfall** with the best score found. The minimum is never lowered silently.
4. **Behaviour comparison.** After the preflight run, the event mix, pacing and object-count curve are compared with earlier videos of the same template. A video that behaves the same as an earlier one is regenerated.

The planner tries up to 40 candidates per slot. It chooses templates by weight, favourites and how long ago each was used, avoids repeating mechanics, environments and themes from neighbouring days, and keeps the best candidate.

### Preflight and rendering

Approved videos go into the persistent render queue (`data/render-queue.json`). The queue renders one video at a time, and only while it is started.

1. **Preflight.** The whole simulation runs headless first. It checks that:
   - the physics stay valid;
   - something happens within 5 s;
   - the objective resolves after at least 25% of the video and before the ending hold;
   - objects keep moving and stay under the template's object limit;
   - each physics step is fast enough to render;
   - a Ball Race is really won by crossing the line (not "led at the buzzer"), and every Chain Reaction stage is completed by the physics, not by the safety fallback.

   The preflight then plans the presentation exactly as the renderer will and computes an **entertainment score** (0–100) with a breakdown: hook, pacing, variety, competition, progression, finish, readability, technical — each with a one-line reason, visible in **History**. Dimensions that do not apply (competition for a non-competitive template) are left out, not scored zero. Hard failures (unresolved objective, nothing happening in the first 6 s of the action, a 12 s dead stretch, competitors too small to follow on a phone, a close-finish message without a measured close finish) always reject; softer concerns (no lead change, a quiet stretch over 6 s, small competitors, a busy camera, a close-finish leader out of frame, the same headline three times, an over-long headline) are listed as warnings. A concept below **Generation settings → Minimum entertainment score** (default 55; 0 turns it off) is regenerated, and the reason names its weakest dimensions. The score is a heuristic of watchability, not a prediction of views or retention.

   If a check fails, a new concept is generated for the same slot. This is bounded by **Preflight retries**; after that the video is marked **failed**, with the reasons. The minimum is never lowered to let a concept through.

2. **Render.** The video goes to `<output folder>/<planning date>/<template>_<date>_<NNN>.mp4`.
3. **Sidecar files.** Next to it go `…​.json` (title, hook, description, hashtags, seed, all settings, fingerprints, novelty, result, and a `presentation` block — profile, final length, hook length, event count, obstacle types, lead changes, close finish and its gap, slow-motion time, winner, plan version — plus the `entertainment` score with its breakdown and warnings) and `…​.jpg`, a thumbnail of the tightest moment of the race, taken well before the result so it never reveals the winner. The title lives only in this JSON: no title text is drawn into generated videos (only the short opening hook).

**New concepts are cinematic.** The planner gives every new V2 concept a presentation profile (mostly Cinematic, some High energy and Satisfying) with small seeded variations — camera style, leaderboard, racer size, intro and celebration length — so the channel does not look the same every day. These are cosmetic: they never make a duplicate concept count as new (the structural fingerprint ignores them). Records made before profiles existed keep the classic presentation when re-rendered.

**Competitions open with a short countdown.** In every template with two or more competitors (races, Plinko, Obstacle Tournament, arenas…), the first seconds (3 s classic, 1.5–2.2 s cinematic) are an animated intro (switch it off with **Text overlays → Pick-one countdown**; skipped for videos shorter than 20 s). It is kept short and drawn over the visible arena, because viewers decide whether to swipe away within the first seconds. The hook and a row of competitor chips sit in a compact strip at the top, with a spotlight hopping between the chips under **PICK YOUR WINNER**. In races the camera starts close on the start gate and eases out, with a bobbing name tag over every racer. A colour-coded 3 → 1 countdown beeps in the middle with a shockwave on each number, above "Comment your pick!". The arena stays frozen until **GO!**, and the competition then uses the rest of the video.

**Races keep viewers to the finish.** New Ball Race concepts use the **gauntlet** course: a seeded sequence of sections (ramps, peg fields, spinners, a split path with a booster lane and a bumper lane, bumper fields, a bottleneck, sliding gates, wind, a rotating drum, a hammer, a slow zone) ending in a two-ramp boost run-in. Start slots are drawn per seed, so no colour owns the best slot. Ball Race shows a **LIVE** tracker at the bottom of the frame: one lane per racer, a ball at its progress, the leader glowing and a chequered finish line; it fades away at 85 % so the finish line is never covered. Viewers can see how close the race is and how far is left. Lead changes are called out ("Teal takes the lead!"). At 80 % of a linear course a **FINAL STRETCH!** banner names the leader, with its own cue, and the winner crosses the line in slow motion. The start is framed with the racers below the top HUD, so they are visible from the first frame.

**Template variety (V2.2).** Chain Reaction escalates — 1, then 2, 4 and 8 starter balls, larger parts and a piñata of up to 96 pieces — with headlines from what really happened ("12 DOMINOES DOWN!"). Escape Race rings can have their own challenge (fast, three exits, a breathing gap, reversing), the exit counts down, and a racer bouncing off the edge of the open exit gets "SO CLOSE!". Portal Maze can have one-way portals and two exits, judges the leader along the route, and flashes both ends of a portal jump. Obstacle Tournament has three formats: points, knockout (up to 6 players: 6 → 4 → 2 → 1) and points rounds followed by a head-to-head final.

**Videos end with the winner.** By default a video stops shortly after the winner or result — the **Winner celebration** length (1.5–3.5 s; 3 s in the classic profile) — instead of running to the full duration. With the option off, the video is exactly the requested duration. The simulation still paces itself to the chosen duration, so a 40 s setting typically gives a 30–37 s video. Switch it off with **Video export → End the video 3 s after the winner / result**.

**Power Quest Arena (2–3 minutes).** A physics RPG competition, built new to the "Power Quest Arena" spec: no earlier version existed in this project, so there was nothing to carry over. Four characters (2–4 possible) race down a procedural branching course through three zones:

- the **Beginner zone** has plus and minus skills;
- the **Advanced zone** has percentages and × multipliers;
- the **Legendary zone** has legendary and sometimes mythical skills, with combos and curses.

Every fork drops the field onto a rotating paddle. Which of the 2–3 lanes a ball falls into is decided by the physics, and each lane holds one skill orb from the **110-skill library** (33 common, 26 rare, 22 epic, 20 legendary, 9 mythical, in 11 elements; each has a fixed vector icon, name, rarity colour and operation). A collection shows a card in the ball's colour, adds the icon to that ball's inventory and plays a rarity sound. Legendary and mythical pickups also get a headline.

**The cast.** Every ball is a character with a face, a costume drawn on the ball, a country flag on its name tag and its own lines:

| Ball   | Name   | Country | Personality                                                    | Costume                                    |
| ------ | ------ | ------- | -------------------------------------------------------------- | ------------------------------------------ |
| Red    | Rex    | USA     | overconfident, sarcastic, celebrates too early, hates losing   | baseball cap with a star, cocky grin       |
| Blue   | Carlos | Mexico  | friendly, street-smart, always making a deal, loves tacos      | sombrero, moustache (and a taco)           |
| Green  | Robin  | Germany | intelligent, logical, brutally honest, easily frustrated       | alpine hat with a feather, round glasses   |
| Yellow | Joye   | Italy   | charming, flirty, cheerfully confused, accidentally successful | slick hair, aviator sunglasses, gold chain |

4 balls is the default, so the whole cast races; with 3, Joye sits out.

**Dialogue.** Characters talk in speech bubbles over their ball, one line at a time (about 2–3.6 s each, longer lines longer). The race never waits for them. A bubble whose speaker is off screen is pinned to the screen edge with a small portrait. The face changes with the line.

- **Book conversations.** Each of the 10 books has a short conversation for each reader. Theft, Doom and Swap have exact attacker → victim exchanges. When no exchange is written for a pair, the reader's own line plays, followed by the real victim's reaction.
- **Valhalla blocks.** When a shield stops an attack, the shield holder reacts and the intended victim says nothing (with one special exchange when Rex attacks a shielded Joye).
- **Swap with nobody ahead** becomes a speed boost and has its own lines.
- **Books with no effect,** such as Theft with nothing to steal, get no dialogue.
- **Only racing characters speak.**
- **Race chatter:** one line for the start, legendary, mythical and curse pickups, Free Fall, themes, falling behind, pulling ahead, bumping, and finishing first. It stays rare: 6–9 lines, at least 3.5 s apart, and only when nobody else is talking.
- **Priorities:** the finish line beats a successful attack or a shield block, which beats a book activation, which beats position talk, which beats other chatter. A higher priority cuts in; anything else waits at most 1.5 s and is dropped if it is outdated by then.
- **Repeats:** a conversation used recently is not repeated; a variation is used instead, or nothing.
- **When the calculation starts,** all talk stops except the finish line.
- **Where it lives:** all lines are in `power-quest/dialogue-data.ts`. Selection and playback are in `power-quest/dialogue.ts`.

**Pre-race scene.** Under **Pre-race scene** pick Office, Waiting room or Starting line, optionally a sign (e.g. `VEX OFFICE`), and type a script, one line each:

```
Note: Monday, 9:00 AM
Robin: Good morning. You are all late.
Rex: Champions arrive when they want.
Carlos: Did someone bring breakfast tacos?
```

A line starts with a name (Rex, Carlos, Robin, Joye) or a colour (Red, Blue, Green, Yellow). Like a filmed conversation, only the character who is talking is on screen: they step into the shot, the line types out in their speech bubble with a typewriter keystroke per letter, and the framing switches sides when someone else talks (no name tags). The location is painted in detail and shown with depth of field, a vignette, a slow camera push-in, drifting light and, at the stadium, camera flashes. A line starting with `Note:` (or with no name) types onto a pinned message note. Lines for a character who is not racing are skipped. The scene plays before the pick-one countdown: up to 20 lines and 60 s. Its time comes out of the video length (a 125 s video stays 125 s), but the race always keeps at least 4 forks with about 12 s of course each, so lines that do not fit are left out. A **150 s video fits a full 20-line script**; at 125 s about 11 lines fit. When a long scene leaves less course, the race uses fewer forks (skills), down to 4. Auto Studio gives Power Quest concepts with a script at least 150 s. Typing sounds only ever play in the scene. With an empty script there is no scene.

**Magic books, Free Fall and themes.** 3–5 different books lie on fork lanes (never the last fork). Each book can be taken once: the first ball to reach it reads it and it disappears, so a ball following on the same lane gets nothing. Twins clones the ball for the next fork, Theft steals a rival's last skill, Wings flies to the next fork, Doom makes the leader heavy, Valhalla shields against the next attack, Fortune steers into the rarest lane, Haste speeds up, Time slows the rivals, Swap trades places with the ball ahead, Chaos knocks the rivals off course. Books never enter the calculation. A Free Fall orb (most courses) switches the track off for 3 s; 1–2 theme orbs change the world (Lava, Ocean, Forest, Candy, Ice, Desert, Galaxy). The first ball into the arena gets a +100 First Finish bonus, applied last (never the MVP). Each seed also draws a course style (classic, machine, zigzag, pinball, gauntlet).

**Mystery Power** (on by default) hides the running power until the end. When a ball approaches a fork with a legendary or mythical lane that would combine with, or conflict with, a skill it already holds, a **POSSIBLE COMBO** or **CONFLICT WARNING** card appears, for example "Flame Spirit + Phoenix Rebirth = ×4 instead of ×2". It is only shown while that ball can still take the lane. Harmony Charm blocks conflicts.

**Timing.** The default 125 s splits into:

- about 90 s of course, paced by a gentle assist that only acts when a ball is well off schedule. A ball ahead of schedule gets a speed limit that never goes below a steady roll (300 px/s), so balls never crawl or stop; time saved on the course (e.g. after a long Free Fall) goes to a slightly slower calculation. A ball that has really stopped is nudged free after 1.3 s;
- about 30 s of **final power calculation**: each competitor in turn, its skills applied in the order collected (0.8–1 s each, 1.5–2 s for legendary, mythical, combo or conflict steps), the running total, then the leaderboard updated with an animated insertion (**NEW LEADER** only when the lead really changes; ties are shown as ties);
- 5 s of **champion and MVP**.

**MVP.** The MVP skill is found by recalculating the champion's power without each skill (order kept, combos and conflicts re-evaluated). The largest positive difference wins; ties go to the rarer skill, then the earlier one. If no skill added power, no MVP is shown. A common skill can be MVP, for example Harmony Charm blocking a ×0.6 curse.

**Lengths and layouts.** Presets are 120, 125, 150 and 180 s, plus a custom length; longer episodes get more forks (7 skills ≈ 150 s, 8 ≈ 180 s). Portrait puts the inventory at the top and preview cards at the bottom. Landscape uses a left inventory panel and a right panel with the next fork's skills; the calculation and celebration screens have their own layout for each orientation.

**Preflight rejects** a Power Quest concept when:

- a ball needed the arrival fallback;
- a ball collected fewer than 3 or more than 11 skills (books can move or add one);
- the course had books but no ball read one;
- every ball collected exactly the same skills;
- the reveals would get shorter than the minimum.

**Races last about a minute, tournaments about 1½–2 minutes.** The generator's duration range is a preference, but a template's own minimum wins: Ball Race gets 66–72 s (typically a 52–61 s video after the result and celebration), Portal Maze and Escape Race 62–70 s (≈ 46–64 s videos), the other competitions 45–62 s requested — those arena templates still resolve early (26–52 s videos), see TASKS.md. Obstacle Tournament has 2 or 3 rounds of at least 30 s each, and its length is worked out from its rounds. Each round opens with an animated **ROUND n / FINAL ROUND** card with its own sound, and between rounds a result card shows the round winner, the points they got and the standings, with growing bars and an **OUT** stamp for eliminated players. Before each round the tournament does a quick test run; if that game would finish too early, it is paced longer.

**Sound.** Bounces are soft kalimba / marimba notes that walk up a pentatonic scale. The export mix is stereo (bounces spread left/right, cues centred), with a gentle treble roll-off, a small room reverb and a soft bus compressor before the limiter, so busy scenes get fuller rather than louder (about −18 LUFS). The countdown ticks, GO and the round cards have their own cues. The Studio preview uses the same panning, reverb and compression. 4. **Upload.** If **auto-upload** is on and Drive is connected, the video is uploaded. Uploads stay private, and a failed upload never deletes the local file.

Closing the app or a crash mid-render is safe. On the next start, interrupted videos go back to the front of the queue, and partial files are removed.

### Data files (`data/`)

| File                       | Contents                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| `generation-history.json`  | every concept / video with status, settings, fingerprints, novelty, preflight, output, upload and log |
| `generation-plans.json`    | plans, their records and shortfalls                                                                   |
| `generation-config.json`   | the generation settings and template preferences                                                      |
| `render-queue.json`        | queue order and the paused flag                                                                       |
| `template-statistics.json` | per-template counters                                                                                 |

All five are written atomically: a temp file plus fsync, then a rename, with the previous version kept as `.bak` and used if the main file is ever unreadable. A lock file keeps the app and the command line from writing at the same moment. OAuth tokens are never stored in these files.

### Command line

```powershell
npm run generate -- --count 3 --render                      # 3 unique videos for today, rendered now
npm run generate -- --days 30 --per-day 2 --plan-only       # 30-day draft plan (approve it in Auto Studio)
npm run generate -- --today --per-day 3                     # plan + queue today's videos
npm run generate -- --days 7 --template ball-race --render  # a week of Ball Race, rendered
npm run generate -- --render-plan <planId>                  # approve a plan and render it
npm run generate -- --resume                                # render whatever is in the queue
```

| Option                         | Meaning                                |
| ------------------------------ | -------------------------------------- |
| `--count <n>`                  | plan _n_ videos for one day            |
| `--days <d>` / `--per-day <n>` | plan _d_ days × _n_ videos             |
| `--today`                      | plan today only                        |
| `--start YYYY-MM-DD`           | first day (default today)              |
| `--plan-only`                  | create a draft plan, nothing is queued |
| `--render`                     | render the queue afterwards            |
| `--render-plan <id>`           | approve a plan and render it           |
| `--resume`                     | render the persistent queue            |
| `--template <id>`              | one template only                      |
| `--min-novelty <0–100>`        | minimum novelty for this run           |
| `--mode adaptive`              | adaptive plan (first day only)         |
| `--seed <n>`                   | reproducible plan                      |

`npm run capacity` plans five years (1,825 days, one a day) with a lifetime uniqueness window and the normal novelty minimum, without writing anything, and reports how many structurally different concepts it found (`--days`, `--novelty`, `--seed` to change it).

Ctrl+C cancels the current video and stops; `--resume` continues later. The command line and the app share the same data files, so you can use both.

---

## 7b. Smart Power Grid — episodic Power Quest stories

**Smart Power Grid** tab (top bar). Every video is the next episode of a running Power Quest story with the same four characters (Rex, Carlos, Robin, Joye). The manual **Power Quest** template in the Studio is unchanged.

### Story mode on / off (V3.6)

The **Story mode** switch is at the top of the *Create* tab. It is **off** by default.

**Off: pure race videos.** One button, **Make race video**, does everything:

| Part | Length |
| --- | --- |
| Hook: a close-up of the race's best moment | 3 s |
| "Pick your winner!" countdown | 1.5 s |
| Race with all four balls, powers and books | about 40 s |
| Final power calculation | 5–8 s |
| The winner is celebrated, then the video ends | 2 s |

- Nobody talks: no dialogue, no break room, no laughing, no end card. Quiet background music plays from start to end.
- The race plays at real speed. The camera goes in on books, legendary powers, new leaders and the first finish, and looks at the leader when nothing else happens.
- 10 races are simulated and the most exciting one with the right length is rendered (`raceScore` in `server/smart/raceService.ts`).
- **Nothing is remembered.** Episodes, statistics, character memory and an unfinished episode are not touched. Only a list of finished videos is kept in `data/smart/races.json`, for the page, for Drive uploads and so the hook differs from the last 12.
- Videos are saved in `output/power-quest-races/`. They are never deleted automatically and are uploaded to Drive only when you press the button.
- Preview without touching real data: `npx tsx scripts/race-preview.ts <scratchDir>`.

**On:** the episodes with story, dialogue, memory and history, as described below.

**Making an episode** (Story mode on; one button per step; nothing runs on a schedule, there is no live preview):

1. **Generate Episode Script**. _Smart_ lets the engine choose the story from the race history. The priority is: the pending cliffhanger, then milestones, birthdays and scheduled events, rivalries and streaks, recent results, personal events, and comedy. It writes 3–5 lines for a 10–15 s opening that ends on a hook question. You can also pick a story type, or choose _Manual_ and write the lines yourself.
2. **Edit** the script. You can change a line's text, speaker, emotion, movement and sound, reorder lines, add or remove them, regenerate a single line (↻), regenerate all, edit the hook, or switch mode. Then click **Approve script**.
3. **Simulate race**. The race runs once and its result is frozen. That includes the physical finish order, the final power ranking (which decides the winner), skills, combos and the MVP. The opening plays before the race, so changing it now requires **Regenerate race…** (asks for confirmation, uses a new seed).
4. **Ending**, written from the result:
   - a victory line;
   - an emotional reaction that ties back to the opening story;
   - a **Next Episode** cliffhanger built from the updated statistics and checked against them (a claim like "3 in a row" is only made when it is true);
   - three title suggestions that don't give away the winner, a description and hashtags.

   Everything can be edited, and the cliffhanger can be swapped ("another one"). Editing the ending never re-runs the race. Then click **Approve ending** and **Render episode**.

5. The render runs in the background (progress, elapsed time, ETA, Cancel). The finished file is checked (H.264 + AAC, expected length) and only then written to the history, once. A failed or cancelled render writes nothing; **Retry** renders the exact same episode.
6. The **Completed** panel has a player, download, Open folder, Copy title, Copy description, Upload to Google Drive (on request only, never automatic) and Generate Next Episode.

**Video**:

- the opening story, with a character on screen from the first frame and a hook card at the end;
- the pick-one countdown;
- a race of about 50 s, with the usual in-race dialogue;
- a ~10–12 s calculation in which all four characters calculate at once. It uses the same formulas and per-character order as Power Quest. A character with fewer skills holds its score, and the leader can change before the official ranking appears;
- victory (2.6 s), reaction (2.8 s) and cliffhanger (3 s).

Total length is about 80–90 s. The title is never drawn in the video.

**Output and retention**: videos go to `<output>/smart-power-grid/power-quest-smart-000001-YYYY-MM-DD-HHMMSS.mp4`. The newest 5 are kept (configurable). After a new video is validated, only the oldest Smart video file is deleted. History, other templates' videos, files in progress and Drive copies are never touched. The ending editor warns before a video that has not been uploaded to Drive is due for deletion.

**Data**: `data/smart/universe.json` holds the character profiles, every episode's record, cliffhangers, dialogue usage and the settings. `data/smart/draft.json` holds the episode in progress. Both are written atomically, with a `.bak` copy. Deleting a video never deletes its history.

**Characters**: the profiles are editable on the page. Edit names, birthdays (MM-DD), traits, family, friends, pets, food, rivals and accessories. A relative or pet marked off is never mentioned. _Signature lines_ (on by default) adds short nods to famous catchphrases: Joye's "How you doin'?", American film lines for Rex, German thinkers and composers for Robin, and Mexican TV comedy for Carlos ("¡No contaban con mi astucia!"). Untick it per character to turn these off.

**Anti-repetition**:

- the same exact line does not return within 20 episodes, and an opening sentence shape not within 5;
- the same personal event does not return within 18 episodes, and the same cliffhanger question not within 10;
- near-duplicate lines are rejected, and rarely used lines are preferred;
- when a pool runs dry, it first borrows from a related pool, then relaxes one rule at a time.

These windows and the story weights are in _Smart settings_. Everything is offline: no paid AI.

### Character memory and relationships (Character Universe)

The **Character Universe** card on the Smart Power Grid page gives Rex, Carlos, Robin and Joye a lasting memory. Race statistics stay in the episode history; memories are a separate layer on top of them.

- **Memories**: personal, emotional, relationship, competition and continuity memories. Each has a title, the phrase a character uses to recall it, importance, emotion, related characters, status (active, unresolved, resolved, archived, disabled), and how often and when it was last used. The timeline can be searched and filtered by character, category and status. You can add, edit, mark important, archive, disable or restore memories, and choose one for the next episode (**next**). Disabled memories are never used in automatic stories. Nothing is ever deleted.
- **Automatic memories**: after an episode's race, the ending step shows _what this episode adds_. That covers new memories (first victory, milestone, streak, comeback, power record, photo finish, promises, help and encouragement, manual events), promise and arc updates, and relationship changes. You can untick or retitle any of them. They are saved only when the video renders and validates, in the same write as the episode history. A failed or cancelled render saves nothing, and a retry never duplicates them.
- **Promises** ("I promised Abuela Rosa a trophy"): pending → in progress → fulfilled, broken or cancelled. A promise is kept only by a real race result that meets its condition (win, top three, finish ahead of someone, N lifetime wins, or by hand). The race is never changed for it.
- **Story arcs** start from what really happened: promises, losing runs, a rival's title defence, close races to a milestone, helping hands. Each has stages and an outcome. At most 3 are active at once (configurable); extra arcs wait as _planned_. You can pause, resume, resolve or cancel them, or add a custom arc.
- **Relationships**: six pairs, each with internal friendship, rivalry, respect, trust and teasing scores that change a little after each episode. The scores steer who answers whom and are shown only as plain sentences ("Rex and Joye are close friends, with a strong rivalry"). They never appear in a video.
- **Running jokes**: Rex's pet, Carlos's lucky charm, Robin's calculations and Joye's sunglasses. Each has several variations and a cooldown, and you can edit them or add your own.
- **Callbacks**: memories come back in openings, reactions and cliffhangers after their category's cooldown (funny 20, family 25, emotional 15, joke 10, achievement 12 episodes).
- **Personal events**: write a line ("Today is Abuela Rosa's birthday") and choose what it becomes: a one-time story, a permanent memory, a new promise, a new arc or a running joke. It can be scheduled for an episode number or a date.
- **Audience notes**: comments you add by hand (nothing is fetched). Notes that name characters make their stories a little more likely.
- **Continuity checks**: before a script or ending is approved, it is checked for switched-off relatives or pets, family members the profile doesn't have, false "first win" or "N in a row" claims, promises that aren't open, and disabled memories.
- **Birthdays** are blank by default. Set one in the character editor to enable birthday stories.
- **Data**: the memory lives in `data/smart/universe.json` (schema version 2). Upgrading from version 1 first copies the file to `universe.backup-v1.json`. The **Data** tab exports the whole universe as JSON. Import (refused while an episode is in progress) copies the current file to `universe.before-import-<time>.json` first. Deleting old videos never touches memories, promises or arcs.

---

### Smart Power Grid V2 (physics fix, arena, ending, story)

- **Physics fix (also in manual Power Quest).** Balls no longer stop on a downslope and then roll uphill. Cause: the pacing assist lowers gravity for a ball that is ahead, so it crawls. The anti-stuck rule only measured downward progress, so it treated the crawling ball as stuck. It then pushed the ball _up and toward the middle_, which on a slope sends it uphill. The rule now reads the ball's real support surface: on a slope it pushes along the downhill tangent, and only a ball wedged in a corner or on a flat gets the old hop. Uphill movement from collisions, bumpers or books is unchanged.
- **Physics check (dev):** `npx tsx scripts/physics-check.ts [races=100] [firstSeed=1] [--details]` runs races headless with a probe. The probe records every reversal from downhill to uphill on a slope and its cause (ball collision, obstacle, book, corner, anti-stuck rule, unexplained), plus out-of-bounds and penetration. It exits with an error on any unexplained or anti-stuck reversal. A debug overlay (`debugPhysics`) draws outlines, velocity, gravity, normals and contacts. It is off in every render.
- **Opening:** shorter lines appear in 0.2–0.5 s. The listener stays on screen and reacts. Characters are larger, with a _POWER QUEST • EP 00N_ badge. Generic openers are rejected, and no phrase repeats within an episode.
- **Race:** a phone-sized board with the live power as the big number (leader in gold) and the **track** position as a separate tag. Some real race events become two-character exchanges: overtakes, legendary or negative skills, the first finish, big gaps. They play one line at a time, within the existing dialogue budget, and never affect the race.
- **Final Power Showdown (arena):** a fixed 2×2 grid (Rex top-left, Carlos top-right, Robin bottom-left, Joye bottom-right). Each fighter shows a big power number from the scoring engine, a rank badge, the current skill and its real ± change, and a progress bar. COMBO / CONFLICT / LEGENDARY effects, a _NEW POWER LEADER_ banner and the top-two gap ("8 POWER APART!") are shown too.
- **Ending:** a large winner with a victory line that matches the history: first, second, streaks, after a drought, close win, beating a rival, record, kept promise. Reactions are side by side on one stage, with a close-up for single or long lines. A short cliffhanger (≤ 12 words) runs under _WHAT HAPPENS NEXT?_, followed by a pulsing **FOLLOW — for the next race!** button (no episode number, so it reads the same in episode 3 or 300).
- **Exposure balancing:** stories about characters who had little attention in the last 10 episodes get a mild weight boost (0.7–1.6×). The race is never touched.
- **Preview (dev):** `npx tsx scripts/smart-preview.ts <scratchDir> [--episodes=N] [--seed=S] [--video] [--res=720]` plays N episodes in an isolated new folder (its own store and output; never `data/` or Drive) and saves frames, plus an MP4 with `--video`, of the last one.
- **Page layout:** tabs for *Create episode* (workflow, with season standings and the open cliffhanger beside it), *Episodes*, *Characters & memory* and *Settings*. Open it directly at `http://localhost:5180/#smart`.
- **Reset episodes** (Episodes tab): *Reset everything*, or *Keep up to an episode* (e.g. keep 1–12 and remove 13–14). It previews what goes and asks you to type a confirmation. Stats, cliffhangers, dialogue history and character memories return to how they were after the kept episode, and the next video becomes episode N + 1. Before anything changes, a backup goes to `data/smart/reset-backup-<time>/`: the universe, the draft, and the removed episodes' videos (moved, not deleted). Videos on Google Drive are not touched; profiles, settings and anything added by hand stay. Each commit saves `data/smart/snapshots/before-<episode>.json`, which makes the reset exact. Episodes made before snapshots existed are reset approximately (relationship scores and joke counts stay).

### The short format: whoever loses does it (V3.5)

With **both story switches off**, an episode is a video of about 20 seconds with one rule:

1. **Opening (4 s):** "ONE OF THEM HAS TO … WHO WILL IT BE?" Both rivals already suffer, and each says one line.
2. **Race (about 6 s):** only those two race, with nothing to collect and nothing to add up. The first one home wins. They trade one joke, and whoever is behind on the last stretch complains once more. The finish is in slow motion.
3. **Payoff (7 s):** the loser does it on stage: sings, dances, washes 300 dishes… The thing they were fighting about comes alive and has the last word.
4. **End card (3 s):** "SEND THIS TO …" and FOLLOW.

- **The bets** are in `src/smart/library/losers.ts`: 20 of them, each with a label, two opening lines, two race lines, the panic of whoever is behind on the last stretch, and the performance. Every line must fit whichever character says it.
- **Choice of the race:** 30 complete races are simulated and the most exciting one is used (`src/smart/engine/drama.ts`): a close finish, lead changes, a late overtake, no dragging. It never looks at who wins.
- **Power, skills, books and the final calculation** belong to the long format. Switch on **Story in the middle** (or at the start) to get them back. Settings saved earlier keep their value, so check the switches on the *Create episode* panel.
- **Preview one bet:** `npx tsx scripts/smart-preview.ts <scratchDir> --bet=duet --video --races=10` (`--bet` takes any key of `LOSERS`).
- All sounds are synthesized. The sung line is "Happy Birthday", whose tune is in the public domain.

### Where the story is told, opening title, sound effects (V3.3)

Three switches on the **Create episode** panel (the default for new episodes) and on the script page (this episode only):

| Option | Default | What it does |
| --- | --- | --- |
| **Story at the start** | off | The conversation before the countdown. Off: the race starts right after the hook clip. |
| **Story in the middle** | off | A bit after a third of the course the track disappears and everybody falls. A moving black hole swallows them, they talk for 8 s in the break room with a countdown, and the hole throws them back. Adds 11 s. It waits until the current conversation is over. |
| **Quick pace** | on | Quiet stretches of the race play faster (up to 2×), the rules and the last winner show after GO, the live power stays on the board until 70 % of the course, and the final calculation is shorter. The race and its result do not change. |
| **Opening title** | on | Text over the first 2 seconds of the video, one row per sentence. Editable; default "4 Players. Random Powers. Only ONE Can Win!". |

- **The race does not change.** It is frozen during the break, so positions, skills, power and the winner are the same as without it.
- **What is said in the break room:** if the start story is off and the episode has a bet, the bet is made here (about three out of four voiced episodes). Otherwise they react to the race so far: whoever was just robbed meets the thief, the leader boasts, the last one has an excuse. Sometimes a dog or cat from the profiles comes to cheer. The lines are written after the simulation, because only then the standings are known. You can edit them on the ending page; they must fit the 8 seconds.
- **Both off:** nobody mentions the story on the track or in the ending.
- The story switches are frozen with the race (use **Regenerate race** to change them). The title can change until the render starts.
- **Sound effects:** `laugh` and `big laugh` (a crowd, after a punchline), `dog` and `cat` (when a pet is mentioned). They are set automatically and can be changed per line. On the track the crowd laughs at a comeback, at most every 9 seconds. All of them are synthesized in `src/engine/audio/sfx.ts`, so there is no copyright.
- **New lines** go into the `break.hole`, `break.lead`, `break.last`, `pet.say` and `pet.reply` sections of `src/smart/voices/<character>.ts`.
- **Preview:** `npx tsx scripts/smart-preview.ts <scratchDir> --story=start|middle|both|none`.

### Smart Power Grid V3 (hook, camera, moving board, music)

These apply to new renders only. Episodes already published (1 and 2) are not changed or re-rendered.

- **Hook director:** every video opens with a **3-second clip of a fun race moment**: a close-up that follows one character, lit by a spotlight from the top. Nothing is written on it except what the characters say (no board, banners, names or power numbers), then a white flash into the episode. It picks a free fall, a book (theft, curse, swap, blast, flight), a pile-up, an overtake, a legendary skill or the first finish, and prefers a moment with a line of dialogue in it. The final calculation is never used, so the clip does not give away the result.

  **No repeats:** each moment has a type, for example `free-fall`, `book-theft`, `book-wings`, `overtake`, `skill-legendary` or `first-finish`. Every episode saves the type it used, and the next **12 episodes** skip that type. If every moment in a race was used recently, the type used longest ago is picked. After 12 episodes a type can come back. Episodes 1–2 have no hook, so they don't count. The list is saved when the race is simulated, so the render picks the same clip.
- **Camera director (race only):**
  - a character saying a line gets a close-up, and when the other one replies the camera pans to them;
  - a speaker far ahead or far behind gets a tighter close-up;
  - big moments (a flight, a free fall, a book read, a legendary skill, the first finish) get a close-up and can cut into a line;
  - each shot is held at least 1.2 s, and the camera goes back to the wide shot in between and before the arena.

  The board, banners and arena are never zoomed. It changes only the drawing, never the race.
- **Moving calculation board:** the arena cards stand in power order (rows on 9:16, columns on 16:9). A card **slides to its new place** whenever the ranking changes, with a ▲ / ▼ arrow. Each card lists **every step applied so far** (skill, name, real ± change), so the whole calculation stays on screen.
- **Background music:** a soft loop plays under the opening conversation and the ending, but not during the race or the arena. It is composed in code (pad chords, bass, plucked arpeggio), so it is original and has no copyright. It is mixed apart from everything else and **ducked to 30 % whenever a line, keystroke or effect sounds**, and it never changes how loud the effects are.
- **Story thread:** the opening, the race and the ending are one story. The focus character opens, another one offers a **bet** (*“Win today and tacos are on me. All week!”*), names the penalty, and the focus accepts. During the race the two talk about that same bet, and after the result one of them pays. There are 20 bets (`src/smart/library/bets.ts`); a bet is not used again within the dialogue cooldown (20 episodes). Promises, birthdays, running jokes and hand-made events keep their own openings. If you edit the offer or the penalty line, the bet is dropped from the race and the ending too. ↻ on the offer, the penalty or the deal swaps the whole bet; on the question it only changes the wording.
- **Character voices:** every character has their own file with about 320 lines: `src/smart/voices/rex.ts`, `carlos.ts`, `robin.ts` and `joye.ts`. It is plain text, one line per row under a `# section` heading; start a row with `[angry]` (or another emotion) to set the face. The topics are food, money, love, family, training, luck, fame and excuses. About a third of these episodes use a bet; the others are an **argument on one topic**: the focus opens, another one answers on that topic, the focus doubles down, then somebody interrupts with nonsense and gets roasted, or the two roast each other. The race lines and the ending stay on the same topic. A new character's lines are one new file listed in `voices/index.ts`; the character also needs a look and a profile. Normal Power Quest keeps its own lines.
- **No dead air:** replies follow at once, and the ending scenes share their time by the length of their lines.
- **Preview** also saves the hook frames and a few close-ups (`00-hook-*`, `07-zoom-*`) and prints the chosen hook and the close-ups.
- **Fresh start (2026-12-22):** the first episode's data was cleared. The previous `universe.json`, draft and video are kept in `data/smart/reset-backup-2026-12-22T09-43-34-624Z/`. Profiles and settings were kept.

## 8. Google Drive setup (optional)

The app uploads with **your own** Google Cloud OAuth client, so you need to create one once. This takes about 5 minutes.

### 8.1 Create a Google Cloud project

1. Go to https://console.cloud.google.com/ and sign in.
2. Use the project picker at the top and choose **New project**. Name it, for example, "Physics Studio", then **Create**.

### 8.2 Enable the Google Drive API

1. Open **APIs & Services → Library**.
2. Search for **Google Drive API**, open it and click **Enable**.

### 8.3 Configure the OAuth consent screen

1. Open **APIs & Services → OAuth consent screen**. In the newer console this is **Google Auth Platform → Branding / Audience**.
2. User type: **External**. Fill in the app name and your e-mail address.
3. Scopes: add `https://www.googleapis.com/auth/drive.file`. This is the only scope the app asks for.
4. **Audience / Test users**: add your own Google account.
   - While the app is in _Testing_ status, only test users can sign in.
   - In Testing status, Google expires refresh tokens after 7 days. If that happens, just connect again. You do not need to publish the app.

### 8.4 Create the OAuth client

1. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Application type: **Desktop app**. Give it a name and click **Create**.
3. Copy the **Client ID** and **Client secret** into `.env`:

```ini
GOOGLE_CLIENT_ID=1234567890-abc...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-...
```

4. Restart the app (`npm run dev` or `npm start`).

You do not have to register a redirect URI. Desktop-app clients allow loopback redirects, and the app uses `http://localhost:5180/api/drive/oauth/callback`. If you change `PORT`, the redirect changes with it.

**Reusing an existing Web-application client** (for example one another local project already uses): set `GOOGLE_REDIRECT_URI` in `.env` to a redirect URI that is already registered on that client, such as `http://localhost:3000/api/accounts/drive/callback`. Nothing has to change in Google Cloud Console. When that URI is on another port, Physics Studio listens on it only while you click **Connect Google Drive**, and closes it after Google answers or after 10 minutes. That port must be free at that moment, so stop the other project's dev server first. The app tells you if the port is busy.

### 8.5 Connect and upload

1. In the app, click **Upload to Google Drive** (or open the Drive dialog), then **Connect Google Drive**.
2. Sign in and allow access.
   - Google may show "Google hasn't verified this app". That is expected for your own testing project. Choose **Continue**.
3. Choose or create a **destination folder**. The app remembers it.
   - Because of the minimal `drive.file` scope, the folder list only shows folders this app created.
   - Create the destination folder from within the app.
4. Upload a rendered video, or tick **Automatically upload to Google Drive after rendering** at the bottom of the Video export section.

### How your credentials are protected

- The client secret and tokens stay in the **local Node server**. They are never sent to the browser.
- The refresh token is encrypted with **Windows DPAPI** (bound to your Windows user account) and stored at `%APPDATA%\PhysicsStudio\google-token.dat`. On other OSes it is AES-GCM encrypted with a local key file.
- **Disconnect** in the Drive dialog revokes the token with Google and deletes the local file.

### Upload behaviour

- Uploads are **resumable**, in 8 MiB chunks, with a progress bar.
  - Network errors and Google 429/5xx responses are retried with backoff.
  - An interrupted upload continues from where it stopped.
- **Duplicate prevention**: uploading the same file again to the same folder is skipped and shows the existing Drive link. If that Drive file was deleted, the file is uploaded again.
- Uploads can be cancelled.
- If your Drive storage is full, you get a clear "not enough storage" message, and the upload is not started.
- Uploaded files are **private**: no sharing permissions are added.
- The local video is **never deleted**, whether the upload succeeds or fails.

---

## 9. Configuration reference (`.env`)

| Variable               | Default          | Purpose                                                                                                                                  |
| ---------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                 | `5180`           | Local port for the app.                                                                                                                  |
| `GOOGLE_CLIENT_ID`     | —                | OAuth Desktop client ID (Drive upload).                                                                                                  |
| `GOOGLE_CLIENT_SECRET` | —                | OAuth Desktop client secret.                                                                                                             |
| `GOOGLE_REDIRECT_URI`  | (app callback)   | Optional. A redirect URI already registered on the OAuth client, for example `http://localhost:3000/api/accounts/drive/callback` (§8.4). |
| `FFMPEG_PATH`          | —                | Explicit path to `ffmpeg.exe`.                                                                                                           |
| `FFPROBE_PATH`         | —                | Explicit path to `ffprobe.exe`.                                                                                                          |
| `OUTPUT_DIR`           | `.\output`       | Default output folder; can also be changed in the app.                                                                                   |
| `RENDER_THREADS`       | cores − 1, max 6 | Number of render worker threads (1 = single-threaded).                                                                                   |

Where data is stored:

| What                                                       | Where                      |
| ---------------------------------------------------------- | -------------------------- |
| Template settings                                          | Browser localStorage       |
| Server settings (output folder, Drive folder, auto-upload) | `data\config.json`         |
| Upload history (duplicate prevention)                      | `data\uploads.json`        |
| Imported music and watermark images                        | `data\assets\`             |
| Encrypted Google token                                     | `%APPDATA%\PhysicsStudio\` |

---

## 10. Troubleshooting

**"Port 5180 is already in use"**
Another copy of Physics Studio (or another program) is running. Close it, or set another `PORT` in `.env`. To find the process:

```powershell
netstat -ano | findstr :5180
```

**"FFmpeg not found" banner**
Run `npm install` again so the bundled FFmpeg is downloaded, or install FFmpeg (`winget install Gyan.FFmpeg`) and click **Check again**. You can also set `FFMPEG_PATH` / `FFPROBE_PATH` in `.env`.

**`npm install` fails on `@napi-rs/canvas`**
Use 64-bit Node 20.19+ or 22+. Delete `node_modules` and run `npm install` again. Corporate proxies can block the prebuilt binary download; set `npm config set proxy …` if needed.

**Preview is black or does not animate**
Use a current Chrome or Edge. Hardware acceleration should be enabled (Settings → System).

**No sound in the preview**
Browsers only start audio after a click. Press Play, or click anywhere in the page once.

**Render is slow**
Lower the resolution (720p or 1080p), use 30 fps, reduce trails and glow, or lower the maximum ball count. Make sure `RENDER_THREADS` is not set to 1.

**"Google Drive is not configured"**
`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are missing in `.env`, or the server was not restarted after you added them.

**`redirect_uri_mismatch` during sign-in**
The OAuth client is a **Web application** client and does not list the redirect URI in use. Either set `GOOGLE_REDIRECT_URI` to one it already lists (§8.4), or add `http://localhost:5180/api/drive/oauth/callback` under **Authorized redirect URIs** in Google Cloud Console. A **Desktop app** client needs neither.

**"access_denied" / "app not verified" / "has not completed the Google verification process"**
Add your Google account as a **test user** on the consent screen (§8.3).

**Drive asks you to reconnect (`invalid_grant`)**
The refresh token expired or was revoked. This happens after 7 days while the consent screen is in Testing status, or after a password change. Click **Connect Google Drive** again.

**"Not enough Google Drive storage"**
Free space in Drive or buy more storage. Your local video is kept either way.

**Upload interrupted**
Click **Upload to Drive** again. The upload continues from the last confirmed chunk, as long as Google's upload session (valid about a week) still exists; otherwise it starts over.

**Folder I created in Drive's website is not listed**
This is expected with the `drive.file` scope. Create the destination folder from within the app.

---

## 11. Project structure

```
src/                 React UI + shared engine (also imported by the server)
  engine/            V1 circle physics, rigid-body engine (rigid/), renderer + HUD, audio,
                     mechanics library, procedural objects, environments, themes
  simulations/       21 templates (simulation.ts + definition.ts each) and the registry
                     (smart-power-grid/: the episode presentation on top of Power Quest)
  smart/             Smart Power Grid story engine: profiles, dialogue library, stats, story, ending
  templates/         template catalog (metadata, settings fields, randomize / describe / validate)
  views/             Dashboard, Template Library, Auto Studio, Calendar, History, Settings
  settings/          defaults + settings schema
  store/             Zustand stores
  workers/           preview Web Worker (OffscreenCanvas)
  components/, hooks/, export/ (client API)
server/              local Express server (127.0.0.1 only)
  rendering/         offline renderer, worker pool, job manager
  ffmpeg/            FFmpeg detection and process helpers
  google-drive/      OAuth, encrypted token store, Drive client, uploads
  generation/        planner, fingerprints / novelty, preflight, JSON store, render queue, API
  smart/             Smart Power Grid: universe / draft store, episode workflow, simulation worker, API
  config/            config file and paths
scripts/render-cli.ts    command-line renderer
scripts/generate-cli.ts  command-line Auto Studio
tests/               Vitest suite (physics, templates, video, audio, Drive mock, server)
```

See `PLAN.md` for architecture decisions and `TASKS.md` for implementation status.

## 12. Testing notes

`npm test` runs 354 tests and takes about 7 minutes. They include:

- every one of the 21 templates: valid random parameters, determinism, a full run and rendering in all three aspect ratios;
- a preflight sweep: 6 planner-generated concepts per template must pass the quality checks (set `SWEEP=20` for a deeper sweep);
- a short 720p MP4 per template, checked with ffprobe;
- generation: unique plans of 90, 270 and 365 videos, novelty and fingerprints, the history store (locking, crash recovery) and the queue;
- real MP4 renders checked with ffprobe (codec, frame count, duration, audio sync, every resolution and aspect ratio);
- determinism;
- cancellation;
- a full server run against a **local mock** of Google's OAuth and Drive APIs.

A real Google sign-in and upload cannot be automated without real credentials. Do one manual upload after setting up §8 to confirm your Google configuration.
