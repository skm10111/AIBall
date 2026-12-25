# Physics Studio — Implementation Plan

## 1. Findings

- Project directory was empty (greenfield).
- Machine: Windows 10, Node 22.2.0, npm 9.6. **FFmpeg not installed** on PATH.
- Node 22.2 is below Vite 7's minimum (22.12), so the project pins **Vite 6** / Vitest 3.
- Reference site (physimaker.com/en/templates): pages are JS app shells; the index only states that
  templates are real physics sims with editable texts/colors/sounds/length exported as 9:16 1080p60 MP4
  without watermark. Behaviour below is our own design based on the project brief.

## 2. Architecture decision

### Rendering / export: Node + FFmpeg (chosen) vs browser WebCodecs

| Criterion                    | Browser WebCodecs                                         | Node + FFmpeg (chosen)                         |
| ---------------------------- | --------------------------------------------------------- | ---------------------------------------------- |
| H.264 + AAC MP4              | H.264 OK; AAC `AudioEncoder` support varies by OS/browser | libx264 + native AAC, always available         |
| Pixel format / compatibility | depends on hardware encoder                               | explicit `yuv420p`, `+faststart`, High profile |
| Large videos (4K, 120 s)     | muxer must buffer or use FS Access API; tab memory limits | streamed to disk, constant memory              |
| Robustness                   | tab must stay open/visible; GPU resets                    | headless, independent of the browser           |
| Testability                  | needs real browser                                        | tests produce real MP4s, verified with ffprobe |

Pipeline (server side, fully deterministic, offline, frame by frame):

1. Server builds the same simulation class the preview uses (shared TypeScript in `src/engine`, `src/simulations`).
2. For each output frame `i` (0..N-1, N = round(duration·fps)): advance physics to time `(i)/fps`
   using a **fixed 1/240 s timestep** (240 is divisible by 30 and 60 → the physics is identical for any fps
   and for the live preview), draw it with the shared Canvas2D renderer on a `@napi-rs/canvas` surface
   (Skia, prebuilt Windows binaries, no build tools), and write raw RGBA into FFmpeg's stdin
   (backpressure-aware; nothing is kept in memory).
3. Sound events emitted by the simulation (with exact simulation timestamps) are mixed offline into a
   48 kHz stereo WAV with the same synthesized sounds, throttling and a limiter.
4. Mux pass: `-c:v copy` + AAC encode of SFX (+ optional looping background music, `amix`), `-t` exact
   duration, `+faststart`. Temp files are removed; cancelling kills FFmpeg and deletes partial output.

FFmpeg discovery order: `FFMPEG_PATH` env → `ffmpeg` on PATH → `ffmpeg-static` npm binary (downloaded on
`npm install`). Same for ffprobe (`ffprobe-static`). If none works, the UI shows Windows install steps.

### Preview

- Runs the identical simulation + renderer inside a **Web Worker** with `OffscreenCanvas`
  (`transferControlToOffscreen`), so physics/rendering never touch React. The worker posts
  only stats (≈4 Hz) and sound events back; the main thread plays them with Web Audio
  (same synthesized buffers, throttled, through a compressor).
- Accumulator loop with fixed dt and a max-steps-per-frame guard (no spiral of death).
- Preview canvas is a compact side-panel size (per user request) with a fullscreen button.

### Physics engine (custom, no Matter.js)

Matter.js is a general polygon engine; our scenes are circles vs. circles/arcs/boxes, where a custom
engine is faster, deterministic and lets us guarantee no tunnelling:

- Balls in a structure-of-arrays-like pool (objects reused via free list).
- Uniform spatial hash grid for ball–ball (O(n)), impulse + positional correction.
- Shapes: circular container, rectangular container, static circle (multiplier object),
  **thick arc with gap** (rotating ring = capsule along an arc; caps handled by closest-point),
  kinematic axis-aligned box (press). Moving walls add their surface velocity to the impulse.
- **Adaptive substeps**: per step, `n = ceil(maxDisplacement / (0.4·minFeatureSize))`, capped,
  so no ball can move more than a fraction of its radius / wall half-thickness per substep → no tunnelling.
- Speed clamp as a final safety net.
- Seeded PRNG (mulberry32); no `Math.random` in simulation code → reproducible from settings + seed.

### Simulation interface

`Simulation` (src/types/simulation.ts): `reset(seed)`, `step(dt)`, `updateParams()`, `time`, `balls`,
`stats()`, `drainEvents()`, `drawScene(ctx)`. `BallSimulation` base class implements shared ball logic,
colors, multiplication helper (with global cap + per-step spawn budget), particles, trails, sound events.
Each template only adds its geometry and trigger rules.

### Settings

- One declarative field schema per section (`src/settings`) drives the right sidebar; each field has
  `restart: boolean` → UI shows a ↻ badge and restarts the preview automatically.
- Zustand store with `persist` (localStorage): last template, per-template settings, export settings.
- Server-side `data/config.json`: output folder, Drive folder, auto-upload.
- Google tokens: encrypted with **Windows DPAPI** (via PowerShell `ProtectedData`, current-user scope)
  in `%APPDATA%\PhysicsStudio\google-token.bin`; AES-256-GCM key-file fallback on non-Windows.
  Client secret only in `.env` read by the server. Frontend never sees tokens.

### Google Drive

- OAuth 2.0 "Desktop app" client, loopback redirect `http://localhost:<port>/api/drive/oauth/callback`,
  PKCE + state, scope **`drive.file`** (minimum: only files/folders created by this app).
- Destination folder: create a folder by name, or pick from folders this app created; remembered.
- Upload: Drive v3 resumable upload, 8 MiB chunks, resume via `Content-Range: bytes */size` after network
  errors, exponential backoff for 429/5xx, token refresh on 401, clear message for `storageQuotaExceeded`,
  AbortController cancellation, duplicate prevention (registry keyed by file path+size+mtime), local file
  never deleted. Files are never shared publicly.

## 3. Technical risks & mitigations

| Risk                                                   | Mitigation                                                                                                                                                            |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exponential multiplication freezes app                 | hard max ball count + per-step spawn budget + cooldown; tests                                                                                                         |
| Tunnelling through rings at high speed                 | adaptive substeps bound displacement; closest-point arc collision; speed clamp; test with extreme speeds                                                              |
| Balls stuck in the press                               | press is a solid kinematic box, min gap above floor ≥ 2.2·r, penetration push-out along shortest axis + side ejection, per-cycle id prevents duplicate multiplication |
| Audio clipping with many collisions                    | event throttling (max voices per window) + soft limiter offline / DynamicsCompressor live                                                                             |
| Audio desync                                           | sound events carry simulation time; video timestamps are frame-exact; audio track trimmed to exact duration; test measures onset in decoded MP4                       |
| Huge raw frame bandwidth (4K = 33 MB/frame)            | streamed with backpressure, single reused canvas                                                                                                                      |
| FFmpeg missing on Windows                              | ffmpeg-static fallback + install instructions                                                                                                                         |
| Determinism drift                                      | single fixed dt (1/240), seeded PRNG, no wall-clock in sim; determinism test hashes state                                                                             |
| Real Google Drive cannot be tested without credentials | protocol tested against a local mock Drive server with injected failures; real account check documented as a manual step                                              |

## 4. Phases

See TASKS.md for the checklist and status.

---

# V2 — Automated unique video generation

## V2.1 Findings (repository analysis, 2026-12-17)

Baseline before V2: `tsc -b` clean, `eslint .` clean, `vite build` OK, `vitest run` 83/83.

Reusable as-is:

- Fixed 240 Hz deterministic stepping, seeded `Rng`, `Simulation` interface (`step`, `advanceToStep`, `drainSoundEvents`, `stats`, `drawWorld`).
- Shared Canvas2D frame renderer (preview worker and Skia export), glow helpers, particle system.
- Offline renderer: parallel worker pool, FFmpeg encode/mux, cancellation, progress over SSE.
- Audio synthesis, deterministic throttle, offline mixer with limiter.
- Drive OAuth/upload manager, atomic config writes.

Limitations found:

- `PhysicsWorld` is circle-only, no rotation, no friction, no polygons. Stacking (towers, dominoes), polygon objects (stars, crystals, cut slices) and rolling balls need a rigid-body engine.
- Templates are a hard-coded union with a `switch` factory and per-template blocks in `defaults.ts` / `schema.ts`.
- Overlays only know title/subtitle/counter; there is no scoreboard, winner banner or safe-margin layout.
- No generation history, fingerprints, novelty, queue, plans or metadata.

## V2.2 Decisions

- **Two engines, one per generation.** The three V1 templates keep `PhysicsWorld` unchanged, so every saved V1 setting reproduces bit-identically.
  - All 17 new templates share one new rigid-body engine (`src/engine/rigid/`).
  - It handles circles, convex polygons and rotating arcs, with rotation, friction and restitution.
  - Contacts use a sequential-impulse solver with split-impulse position correction, a spatial-grid broadphase, adaptive substeps against tunnelling, and sensors.
  - It is not a per-template engine.
- **Template catalog.** `src/templates/catalog.ts` holds, per template:
  - id, name, category, description;
  - defaults, settings fields, objects/environments/mechanics/objectives;
  - randomize rules, describe (structural descriptor), validate, limits.
    The simulation classes are created through `src/simulations/registry.ts`. Adding a template means writing its definition and class and adding one line to each registry.
- **Shared building blocks.** These live in `src/engine/`:
  - `objects/`: procedural object library and drawing.
  - `environments/`: arenas, rings, tracks, maze, plinko, platforms.
  - `mechanics/`: mechanic registry plus a compatibility matrix and reusable mechanic helpers.
  - `themes/`: 17 themes.
  - `core/rigidSimulation.ts`: base class with competitors, HUD, completion, slow motion, metrics and sound.
- **Slow motion** is done inside the simulation: the physics time scale drops while the video clock keeps running at 240 Hz. Audio therefore stays in sync, and it stays deterministic.
- **Tournament** composes the other competitive simulations as rounds instead of duplicating them.
- **No scheduler.** This is the user's decision: the app runs locally.
  - Everything is started by a button or the CLI: Generate now, Generate today/tomorrow/next 7 days, Render queue.
  - The persistent queue is resumed with a button (or `--resume`) after a restart.
  - Windows Task Scheduler integration and timed rendering are intentionally not built.
- **Storage.** JSON files in `data/`, each written atomically (temp file + rename) under a lock file, so the server and CLI can't corrupt each other:
  - `generation-history.json`, `generation-plans.json`, `generation-config.json`, `render-queue.json`, `template-statistics.json`.
- **Duplicate detection:**
  1. SHA-256 over canonical JSON of the resolved settings, seed, export and ENGINE_VERSION.
  2. A structural fingerprint over template, objective, mechanics, object family, arena, obstacle structure, difficulty progression and count bucket. Seed, colours and theme are excluded.
  3. A weighted feature similarity with recency decay gives a novelty score from 0 to 100. A minimum is enforced; it is never silently lowered.
  4. The preflight behaviour summary (event rates, count curve, completion) is compared with cosine similarity.
- **Preflight.** Before any MP4 work, the full deterministic simulation runs headless in a worker thread. It records movement, events, stuck objects, non-finite values, overlaps, completion, activity and cost. Rejected concepts are regenerated with bounded retries.
- **Output.** Generated videos go to `output/<planning date>/<template>_<date>_<NNN>.mp4`, plus a `.json` metadata sidecar and a `.jpg` thumbnail. The thumbnail is rendered separately at the most eventful moment (just before the objective resolves, as found by the preflight). Manual Studio renders keep the V1 naming in the output root.
- **Novelty weights and recency (as built).**
  - Weights: template 0.20, primary mechanic 0.13, secondary mechanics (Jaccard) 0.12, objective 0.10, environment 0.10, obstacles (Jaccard) 0.08, object 0.06, object family 0.05, progression 0.05, difficulty 0.04, theme 0.04, count bucket 0.03.
  - Recency weight is `1` for an age of 1 day or less, else `1 / (1 + (age − 1) / 2)`. The score is `100 · (1 − max(similarity · weight))`.
  - This allows a template to return after about 5 days if its set-up differs. Exact and structural repeats stay blocked for the whole window.
  - Tuned empirically: 90 days × 3/day plans pass at novelty 75 with zero shortfalls.
- **Pacing.** The preflight rejects videos whose objective resolves in the first 25% of the duration. Templates pace themselves to the video length instead, using catch-up, comeback, gate-opening and round-spreading rules. Colour Takeover, for example, throttles a team that runs ahead of the expected takeover curve.
- **Queue vs. Studio renders.** Only one render runs at a time. The queue does not start while a Studio render runs, and a Studio render is refused while the queue runs.
- **Cross-process safety.**
  - Records being rendered carry the owner's process id. On start-up, records owned by a dead process go back to the front of the queue.
  - The lock file breaks stale locks: a dead process id, or a lock older than 60 s.

## V2.3 Risks

| Risk                                         | Mitigation                                                                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Rigid solver instability (stacks, dominoes)  | 240 Hz base step, 8 iterations, split impulse, tests for stack stability and determinism                                |
| Too few structural combinations for 365 days | Descriptor has 8–9 structural dimensions per template; 365-day uniqueness test                                          |
| Preflight cost for long plans                | Plans validate structure immediately; the full preflight runs per render job in a worker                                |
| Templates that resolve too early or stall    | Preflight pacing and activity checks; a sweep test runs generated concepts of every template through the real preflight |
| Novelty threshold unreachable                | Report the shortfall to the user; never lower the threshold silently                                                    |

# V2.1 — Audience retention, entertainment and cinematic presentation

## Findings (2026-12-18)

- The last race video lost 86% of viewers early. Causes found in the code: a slow 3 s countdown before
  anything moves, small racers on a full-height static view, generic HUD, a finish that often looked
  decided, slow motion that changed the physics step, and a race that could end ~30 s into a 60 s video.
- Slow motion scaled the physics time step (`timeScale`), so turning it on changed outcomes and made
  frames depend on presentation. Particle bursts consumed the physics random stream, so the particles
  toggle could change a winner.

## Architecture: six separated concerns

| Concern                | Where                                                         | Rule                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Physics and outcome    | `src/simulations/*`, `src/engine/core`                        | fixed 240 Hz step; never touched by presentation                                                                                                                       |
| Event detection        | `RigidSimulation.updateRanking/entEvent` → `EntEvent`         | from the simulation's real state only (lead changes with hysteresis, overtakes, comebacks, boosts, setbacks, final stretch, winner)                                    |
| Cinematic presentation | `src/engine/presentation/director.ts`                         | pure function of a pre-pass recording + `CinemaSettings` → `PresentationPlan` (camera keys, slow-motion windows, announcements, close finish, thumbnail moment, stats) |
| Playback timeline      | `timeMap.ts`, `Presenter`                                     | video time ↔ simulation step; slow motion is a window in this map, never a different dt                                                                                |
| Audio                  | `presentation/audio.ts`                                       | simulation sounds moved onto the video timeline; heartbeat, whoosh and victory cues added from the plan                                                                |
| Quality validation     | `presentation/score.ts`, `server/generation/preflightCore.ts` | explainable entertainment score, hard failures vs soft concerns                                                                                                        |

One plan is computed once (pre-pass recording at 60 Hz) and handed to every render worker (`RenderRequest.plan`),
the preview worker and the preflight. Workers render any frame independently: frame → video time → step,
camera and overlays all derive from the plan, so worker order cannot change anything.

## Decisions

- **Profiles** (`profiles.ts`): classic, cinematic, energy, satisfying, minimal, custom. A settings object
  without a `cinema` block resolves to **classic** — historical concepts and history re-renders replay as
  before. New V2 defaults and new Auto Studio concepts use cinematic (with seeded variations); legacy
  templates stay classic. Pacing changes that alter outcomes (Ball Race final-stretch brake, Portal Maze
  pace, Escape Race exit timing) only apply to non-classic profiles.
- **Capabilities** (`capabilities.ts`): each template declares race / score / survival / objective and
  whether it has linear progress, close finishes, camera, leaderboard and milestones. The director uses
  them, so all 20 templates get suitable treatment without per-template code.
- **Close finish**: decided on evidence — the runner-up's measured crossing time (≤ 0.7 s × sensitivity),
  or, if it never crossed, both a small progress gap and a small estimated time gap; non-linear templates
  only count measured crossings. Three-way when the third is within 1.0 s. Slow motion ramps in before
  the crossing, bounded by `slowMaxSeconds` (1–4 s extra). Decisive finishes get only a short gentle
  slow-down and no suspense claims.
- **Same-step crossings**: Ball Race collects all crossings of a step, orders them by the sub-step crossing
  fraction, then by competitor index (documented tie rule).
- **Camera**: group or leader weighting of the top three, final-stretch lean towards the line, close-finish
  framing of the leaders and the line, winner focus after the result; exponential smoothing; hard rule that
  the leader (or the close-finish leaders) stays in frame (push, then zoom out).
- **Announcements**: only from events or recorded state; priorities, global spacing (`announceGap`), and a
  variety rule (same kind ≥ 10 s apart, ≤ 3 per video). "PHOTO FINISH!" only for detected close finishes.
- **Ball Race gauntlet**: a course stacked from 11 seeded section types (ramps, pegs, spinners, split path,
  bumpers, bottleneck, gates, wind, drum, hammer, slow zone) plus a two-ramp boost run-in. Start slots are
  drawn per seed from a separate stream (no colour owns the best slot).
- **Determinism**: effects use `fxRng` (seed-derived, separate from physics); presentation choices use
  seed-derived picks; nothing uses `Math.random` in the simulation/presentation path.
- **Entertainment score**: hook, pacing, variety, competition, progression, finish, readability,
  technical — each 0–100 with a one-line reason; dimensions that do not apply are skipped, not zeroed.
  Hard failures (unresolved, no moment in the first 6 s, a 12 s dead stretch) reject; concerns are
  reported. Auto Studio regenerates concepts below `minEntertainmentScore` (default 55) within the existing
  bounded retries — the minimum is never lowered silently.

## Risks

- The score is a heuristic of watchability, not a prediction of retention or views.
- The pre-pass doubles simulation work per render/preflight (≈ 1 s for a one-minute race).
- `ENGINE_VERSION` 2.1.0: particle randomness moved off the physics stream, so videos with particles on
  differ from 2.0.0 renders of the same seed even under the classic profile.

## V2.2 Second review — mobile-first quality (2026-12-18)

Findings from the second video review: competitors too small on a phone, faint announcements, a weak
first frame, glow hiding objects, Chain Reaction with a single small ball in mostly empty stages, Escape
Race with long waits behind sealed rings, Portal Maze leaders judged by height on screen, Tournament with
one format and no in-round moments.

Decisions:

- **Presentation, not physics, makes things bigger.** Cinematic profiles zoom closer (cinematic 1.45,
  final stretch 1.55, close finish 1.9; energy 1.5 / 1.6 / 2.0) and draw competitors 1.28–1.3× their
  physical size. Physical radii only change where the template's geometry is derived from them
  (Chain Reaction parts, maze cell counts), and those layouts were re-checked by preflight sweeps.
- **Readability.** Announcements sit on a dark plate with a coloured border; the hook card is fully
  visible on frame 0 (≥ 84 px text on a dark card); the pick strip title is 86 px; glow is capped at 0.55
  outside the classic profile.
- **New behaviour behind new parameters.** `escalate` (Chain Reaction), `ringChallenges` (Escape Race),
  `oneWayPortals` / `exits` (Portal Maze) and `format` (Tournament) are absent in older concepts, so those
  replay as before; new concepts get them from `randomize()`.
- **Headlines come from real events only.** Simulations write a `milestone` event with a `say:` label
  ("12 DOMINOES DOWN!", "SO CLOSE!", "RED BREAKS RING 2!", "PICK A LANE!") when the thing happens; the
  director spaces them like every other announcement (importance ≥ 7 needs less clearance).
- **Preflight measures what the viewer sees:** apparent competitor radius at 1080 px (hard fail below
  9 px, warning below 14), camera travel per second, whether every close-finish leader is in frame at the
  crossing, repeated headlines, over-long headlines, and close-finish messages without a measured close
  finish (hard fail). Non-competitive templates get none of the race checks.
- **Capacity is measured, not computed:** `npm run capacity` plans 1,825 days with a lifetime
  uniqueness window and the unchanged novelty minimum, and reports distinct structural fingerprints.

- **After rendering the sample batch** three more faults were fixed. A Ball Race "won" by leading at the
  buzzer (nobody crossed) is now rejected by preflight, and is rarer: the field gets a gentle push in the final
  stretch and gauntlet length scales with ball speed (×0.74–1). A Chain Reaction tower finale could fail to
  fall and end on the fallback "complete": an escalated tower gets a heavier wrecking ball and a booster strip,
  and any concept whose stage completes only by the fallback is rejected. Escape Race square rings no
  longer overlap: squares use 3 rings with wider spacing, hexagons 3–4.

Risks: the planning capacity is measured before physics; some concepts are replaced at preflight (the
queue regenerates them within its retry budget). Close finishes are frequent in Escape Race (exits open
wide late); they are measured crossings, not invented, but the frequency may need tuning.

## V2.3 Power Quest Arena (2026-12-18)

The spec asked to preserve an existing Power Quest Arena (50-skill registry, rarities, compatibility,
branching course) and to revise its duration from 8–12 minutes to 2–3. None of that existed in this
project, so the user chose to build it new as template 21, directly to the revised spec.

Decisions:

- **One template, own presentation.** `src/simulations/power-quest/` holds the skill registry and power math
  (`skills.ts`, pure and shared by the simulation, ceremony, MVP, preflight and tests), the vector icons
  (`icons.ts`; no emoji fonts offline) and the simulation. The template draws its panels, ceremony and
  celebration itself in screen space (its camera never zooms), so the renderer and director are unchanged;
  capabilities: score kind, no shared camera, no shared leaderboard.
- **Physics decides routes.** Every fork funnels the field onto a rotating paddle above 2–3 lane chutes;
  balls arriving at different moments are flung into different lanes. Each chute's orb covers the chute, so
  a ball collects exactly one skill per fork. Lane skills are distinct across the course; legendary lanes'
  combo partners (and some conflict partners) are placed in earlier lanes so combos are genuinely possible.
- **Event-driven timing.** The course is built against an estimated-time map (ramps, forks, pegs, bumpers),
  forks spaced from ~8 s to ~7 s before the arena, zones at 27 % / 61 % of the course time. A pacing assist
  (gravity scale / drag outside a ±220 px band) keeps the field on the map; the ceremony starts when the last
  ball arrives and scales its reveal times (simple 0.8–1 s, important 1.5–2 s) to end so that the
  celebration fills the requested length. Default 125 s ≈ 2 s opening + 85 s course + 33 s calculation + 5 s.
- **Authoritative results.** Power = skills applied in collection order from the start power (whole numbers,
  never negative). Combos and conflicts depend on what is already held; Harmony Charm wards conflicts. The
  champion is the highest final power (ties shared); the MVP is the largest positive "final − final
  without this skill" (order kept, rules re-evaluated), ties by rarity then order; none if nothing is positive.
- **Honest previews.** A POSSIBLE COMBO / CONFLICT WARNING card is shown only for a ball that holds the
  partner and has not yet passed that fork; collection never shows the effect while Mystery Power is on.
- **Course-position leads are not announced.** The gameplay ranking is the calculation order; NEW LEADER is
  emitted only when an inserted competitor really changes the top of the leaderboard.

Risks: identical routes (and so identical skills) are possible, more in landscape's narrower course — the
preflight rejects concepts where every ball collected the same skills, and ties are shown as ties. The
pacing assist is visible only as balls being a little faster or slower; it never moves a ball, except the
arrival fallback, which the preflight rejects.

## V2.4 Power Quest characters and pre-race scene (2026-12-21)

Power Quest becomes the main template, so its balls become a cast.

- **Cast** (`power-quest/characters.ts`): Rex (red, Germany, a little rude), Carlos (blue, Mexico, tacos and
  fiestas), Robin (green, USA, loud extrovert), Joye (yellow, Italy, smooth playboy). Faces and costumes are
  vector drawings on top of the physics ball, always upright, with moods (normal, happy, angry, shock, smug) and
  a talking mouth. Flags are drawn in code. 4 balls is now the default (and 4 of 6 randomised concepts).
- **Dialogue**: each character has lines for 23 situations; the simulation picks one when the situation
  happens (dice roll per call, seeded, so it is deterministic). A budget of 6–9 per video, ≥ 3.5 s apart,
  one per character and situation, at most two per situation, none during the calculation.
- **Pre-race scene** (`power-quest/scene.ts`): the template exposes a `prelude` (seconds, draw, sounds); the
  countdown wrapper (`CountdownIntro`) plays it before the pick-one countdown with the race frozen, and shifts
  all race times by prelude + countdown. The race is shortened by the scene length so the video keeps its
  requested length. The script is a template text field (multiline text fields are new in the settings UI).
  New sound type `type` (typewriter click), only emitted by the scene; it is not counted as an action.
- **Scene length (V2.5)**: up to 20 lines / 60 s. `sceneRoom` = time left after the celebration, the calculation for 4 forks and 4 × COURSE_PER_FORK (12 s); `parseScene` stops there. The fork count (`forkCount`) is then the skill target, lowered (to at least 4) while the course would get less than 12 s per fork. `durationFor` asks the planner for ≥ 150 s when a script is set.
- **Kept**: ball radius 20. At 23 the costumes read better, but 2 of 24 seeds got a 12–13 s dead stretch.

## V2.5 Power Quest book dialogue system (2026-12-21)

- **Content** (`power-quest/dialogue-data.ts`): conversations `{id, trigger, book, actor, target, lines[{who, text, dur?}]}` with triggers `book`, `book-swap-boost`, `book-blocked`; plus generic reader lines, victim reactions (Theft, Doom, Swap), shield-holder lines and chatter per situation. Priorities: finish 100 > attack/block 80 > activation 60 > position 40 > chatter 20.
- **Selection** (`bookConversation`): no effect → nothing. Blocked → exact block exchange, else reader + shield holder. Boost → boost lines. Targeted → exact pair, else reader + that victim's reaction (no victim → nothing). Others → the reader's conversation if every speaker races (and, for Time/Chaos, nobody in it was shielded), else the reader alone (+ shield holder). Recently used ids fall back to a variation, then silence.
- **Playback** (`DialogueManager`): lines scheduled on the race clock at submit time (deterministic); a higher priority truncates the current line and drops the rest; equal/lower waits up to 1.5 s (books) or not at all (chatter); `close()` at the calculation clears the queue and cuts everything but finish-line talk. One manager per simulation, so nothing carries into another race.
- **Integration**: `readBook` records shield holders in `blocked()` and calls `sayBook` once, after the effect. Dialogue uses its own seeded RNG and never touches bodies; a test runs a race with dialogue disabled and checks identical paths, books and results.

## V2.6 Smart Power Grid (2026-12-22)

- **Not a new template id.** A new id would affect the Auto Studio planner, preflight sweeps, the sidebar and the template-count tests. Instead:
  - a separate dashboard view, `smart`;
  - `SmartPowerGridSimulation extends PowerQuestSimulation`, chosen by the registry when `params.smart` (a `SmartEpisodeSpec`) is set.

  Manual Power Quest is unchanged. The base class only gained protected hooks (`timelineSeconds`, `calcBudget`, `makePrelude`, `planCeremony`, `scheduleCues`, `drawCeremony`, `drawCelebration`) that return the old values.
- **The opening is frozen with the race.** The prelude length shapes the course timeline, so the script is approved before the simulation and changing it means Regenerate Race. Ending texts are only drawn, never fed to physics (tested: other ending texts give the same fingerprint).
- **Simultaneous calculation** (`smart-power-grid/calc.ts`): slot k applies every character's k-th `calculate()` step. A slot lasts 1.7 s if any of its steps is important, 0.9 s otherwise, scaled to fit 10–15 s. The shared rank reveal comes after the last slot, so the arena scores equal Power Quest's scores by construction.
- **Ending** (8.4 s celebration): victory, then reaction, then cliffhanger. `resolveCinema` now allows up to 10 s (the UI still offers 1–5). The Smart timeline subtracts the slow-motion allowance so the ending is never cut by the export length.
- **Story engine** (`src/smart/engine`):
  - candidates come from the history, the pending cliffhanger, the profiles and the date;
  - they are picked weighted by tier (weight^1.5, split across a tier's candidates), never repeating the previous category;
  - the dialogue picker enforces the repeat, opening-shape, similarity and event windows; relaxation is strict-first across related pools;
  - the cliffhanger is built from the stats after the episode and verified by `verifyCliffhanger`.
- **Persistence**: `data/smart/universe.json` and `draft.json` via `FileLock` + `writeJsonAtomic`.
  - The commit is idempotent by draft id.
  - Cliffhanger lifecycle: pending → reserved (by a draft) → consumed (at commit) or cancelled (superseded). A failure, discard or regenerate releases the reservation back to pending.
- **Render** reuses the single render job (`startRender` gained `filePath` / `onEnd`). Smart files skip auto-upload. Drive uploads use the shared `UploadManager` (new `subscribe`).

## V2.7 Character memory and relationship engine (2026-12-22)

- **Separate layer, same file.** `Universe.memory` (`MemoryState`) sits beside the race history in `universe.json`; `UNIVERSE_VERSION` 2. Migration backs up v1 and clears only the old untouched default birthdays.
- **Pure logic in `src/smart/memory`** (types, defaults, lines, relationships, promises, arcs, select, validate, propose), shared by server and tests; `server/smart/memoryService.ts` handles manual management.
- **Proposals, not writes.** `proposeMemories` runs at simulate and regenerate-ending and is stored on the draft. `applyEpisodeMemory` runs inside the commit's `store.update`, so memory and history change together or not at all. Ids derive from the draft, which makes a retry idempotent.
- **Story selection**: new tiers (promise 85, arc 70, memory 20, relationship 16, joke 12). One main candidate; a forced pick (`memory.next`) wins outright; an optional supporting promise of the same character. Audience notes multiply a candidate's weight by 1.5.
- **Transformations retired**: no new-form or transformation stories; the profile fields remain only for old data.


## V2.8 Smart Power Grid V2 (2026-12-22)

- **Physics root cause, fixed at source.** In `PowerQuestSimulation.beforeStep`, the anti-stuck nudge measured progress only by `y`, and the pacing assist slows leaders (gravityScale < 1). A crawling leader was flagged as stuck and pushed up and toward the middle, which went uphill on slopes. `support(b)` now averages the static contact normals. On a slope the nudge follows the downhill tangent, and rolling along the slope counts as progress. Shared with manual Power Quest.
- **Probe, not a hidden force.** `physicsProbe.ts` classifies reversals; `scripts/physics-check.ts` is the regression gate (100 races: 0 unexplained, 0 anti-stuck reversals).
- **Smart-only presentation** through protected hooks: `raceExchange` / `overtakeTalk` (two-character exchanges), `drawInventory` (race board). Manual Power Quest keeps its defaults.
- **Arena state is pure** (`arenaState`, `shareRanks`, `gapLine` in `calc.ts`) and settles exactly on `calculate()`.
- **Story**: `victorySlots` / `runnerUp` derive the slots from stats before and after; `claimsHold` / `sharesPhrase` filters are never relaxed; `exposure.ts` scales candidate weights. Extra library pools continue their slot's id numbering, so saved usage stays valid.
