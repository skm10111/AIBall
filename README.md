# Physics Studio

A local desktop-browser app for making short, satisfying physics videos (Shorts / Reels / TikTok style). It has **21 templates** and an **Auto Studio** that plans, checks and renders a stream of videos that never repeat.

| Category         | Templates                                                              |
| ---------------- | ---------------------------------------------------------------------- |
| Multiplication   | Ball Multiplier, Crush & Double, Cut & Multiply, Pinball Multiplier    |
| Races            | Ball Race, Portal Maze                                                 |
| Escape           | Ball Escape, Escape Race                                               |
| Merge & evolve   | Drop & Merge                                                           |
| Competition      | Colour Takeover, Plinko Competition, Magnet Arena, Obstacle Tournament, Power Quest Arena |
| Destruction      | Break the Walls, Tower Collapse                                        |
| Forces & gravity | Gravity Switch, Black Hole Collector                                   |
| Survival         | Ball Survival                                                          |
| Transformation   | Shape Evolution                                                        |
| Chain reactions  | Chain Reaction                                                         |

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

**Power Quest Arena (2–3 minutes).** A physics RPG competition, built new to the "Power Quest Arena" spec: no earlier version existed in this project, so there was nothing to carry over. Three balls (Red, Blue, Green by default; 2–4 possible) race down a procedural branching course through three zones:
- the **Beginner zone** has plus and minus skills;
- the **Advanced zone** has percentages and × multipliers;
- the **Legendary zone** has legendary and sometimes mythical skills, with combos and curses.

Every fork drops the field onto a rotating paddle. Which of the 2–3 lanes a ball falls into is decided by the physics, and each lane holds one skill orb from the **50-skill library** (15 common, 12 rare, 10 epic, 9 legendary, 4 mythical; each has a fixed vector icon, name, rarity colour and operation). A collection shows a card in the ball's colour, adds the icon to that ball's inventory and plays a rarity sound. Legendary and mythical pickups also get a headline.

**Mystery Power** (on by default) hides the running power until the end. When a ball approaches a fork with a legendary or mythical lane that would combine with, or conflict with, a skill it already holds, a **POSSIBLE COMBO** or **CONFLICT WARNING** card appears, for example "Flame Spirit + Phoenix Rebirth = ×4 instead of ×2". It is only shown while that ball can still take the lane. Harmony Charm blocks conflicts.

**Timing.** The default 125 s splits into:
- about 90 s of course, paced by a gentle assist that only acts when a ball is well off schedule;
- about 30 s of **final power calculation**: each competitor in turn, its skills applied in the order collected (0.8–1 s each, 1.5–2 s for legendary, mythical, combo or conflict steps), the running total, then the leaderboard updated with an animated insertion (**NEW LEADER** only when the lead really changes; ties are shown as ties);
- 5 s of **champion and MVP**.

**MVP.** The MVP skill is found by recalculating the champion's power without each skill (order kept, combos and conflicts re-evaluated). The largest positive difference wins; ties go to the rarer skill, then the earlier one. If no skill added power, no MVP is shown. A common skill can be MVP, for example Harmony Charm blocking a ×0.6 curse.

**Lengths and layouts.** Presets are 120, 125, 150 and 180 s, plus a custom length; longer episodes get more forks (7 skills ≈ 150 s, 8 ≈ 180 s). Portrait puts the inventory at the top and preview cards at the bottom. Landscape uses a left inventory panel and a right panel with the next fork's skills; the calculation and celebration screens have their own layout for each orientation.

**Preflight rejects** a Power Quest concept when:
- a ball needed the arrival fallback;
- a ball collected fewer than 4 or more than 9 skills;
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
