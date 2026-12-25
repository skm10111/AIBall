# Tasks

# V3.6 — Story mode switch, pure races (2026-12-25)

- [x] `settings.storyMode` (default off); off = pure race, on = episodes as before
- [x] Pure race: 3 s hook, four balls, about 40 s, calculation 5–8 s, celebration 2 s; no dialogue, no laughs (`spec.pure`)
- [x] Camera: big moments, new leaders, and the leader in quiet stretches (`leader` shot)
- [x] `server/smart/raceService.ts`: one button, own list and folder; never writes to the universe or the draft
- [x] Tests: `tests/smart-race.test.ts`; preview: `scripts/race-preview.ts`

Legend: [ ] todo · [~] in progress · [x] done and verified · [!] done but not verifiable here (see note)

Last full check (2026-12-16): `tsc -b` clean · `eslint .` clean · `vite build` OK · `vitest run` 83/83 passed (8 files).

## Phase 1 — Foundation

- [x] Project setup (Vite 6, React 19, TS 5.8, Tailwind 4, ESLint 9, Vitest 3)
- [x] Dark layout: top bar, template sidebar, compact 9:16 preview (with fullscreen), collapsible settings sidebar, bottom render/upload panel. Checked by driving the running app in headless Chrome (CDP).
- [x] Shared simulation interface + base class (`src/types/simulation.ts`, `src/engine/core/ballSimulation.ts`)
- [x] Physics engine: fixed 240 Hz step, adaptive substeps, spatial hash, impulse collisions, object pool (`tests/physics.test.ts`)
- [x] Shared Canvas2D renderer (balls, trails, glow, particles, overlays, watermark), used by both the preview worker and the export

## Phase 2 — Simulations

- [x] Ball Multiplier: multiplies on wall/object hits, cooldown, max-ball cap
- [x] Ball Escape: rotating rings with gaps, escape counter, ring disappear burst, no tunnelling
- [x] Crush & Double: press cycle, one duplicate per ball per cycle, anti-stuck, no slicing
- [x] Settings schema with all template-specific settings, live updates, restart-required markers, reset to defaults (`tests/simulations.test.ts`, `tests/persistence.test.ts`)

## Phase 3 — Video

- [x] Synthesized sounds, live Web Audio playback, offline mixer with limiter (no clipping) (`tests/audio.test.ts`)
- [x] FFmpeg detection (env → PATH → bundled) and install instructions
- [x] Deterministic offline renderer (server, Skia, parallel workers) → MP4 H.264 + AAC
- [x] Progress / ETA / cancellation over SSE
- [x] Output folder + `template_YYYY-MM-DD_NNN.mp4` file names
- [x] Checked with ffprobe: codec/profile, every resolution and aspect ratio, exact frame count, duration, AAC 48 kHz stereo, audio sync within one frame, parallel output identical to single-thread (`tests/render.test.ts`)
- [x] Rendering from the UI end-to-end (4 s 1080p60 render, download link)

## Phase 4 — Google Drive

- [!] OAuth (PKCE, loopback, `drive.file` scope), token refresh, `invalid_grant` handling. Checked only against a local mock of Google's token endpoint; no real Google account was available.
- [x] Token storage with Windows DPAPI (real DPAPI round-trip tested)
- [!] Folder create/select, remembered. Tested against the mock Drive API.
- [!] Resumable upload, retry/backoff, session restart, cancel, duplicate prevention, quota error. Tested against the mock Drive API (`tests/drive.test.ts`).
- [!] Auto-upload after render. Tested end-to-end through the real server process against the mock Drive API (`tests/server.test.ts`).

## Phase 5 — Testing & docs

- [x] Tests: physics, templates, determinism, video, audio sync, Drive (mock), persistence, cancellation, performance, server integration
- [x] README

### Not verified here

- A real Google sign-in and upload to a real Google Drive account. The code follows the Google OAuth 2.0 (installed app) and Drive v3 resumable-upload docs, and the mock reproduces those protocols. Run one real upload after configuring credentials (see README → Google Drive setup).

---

# V2 — Automated unique video generation

Baseline (2026-12-17, before V2): tsc clean · eslint clean · build OK · tests 83/83.
Scheduler / Windows Task Scheduler / timed rendering: **not built by decision** (button and CLI driven; see PLAN V2.2).

## Phase 1 — Analysis

- [x] Repository analysis, V2 plan (PLAN.md V2), checklist, baseline

## Phase 2 — Foundation

- [x] Rigid-body engine (circle / polygon / arc, friction, rotation, sensors)
- [x] Object library (16 kinds, procedural drawing)
- [x] Theme system (17 themes)
- [x] Environment generators
- [x] Mechanics library + compatibility
- [x] Template catalog / registry, settings back-compat (V1 settings still load)
- [x] RigidSimulation base (competitors, HUD, completion, metrics, slow motion)
- [x] Audio: new event sounds, materials, balancing

## Phase 3 — Priority templates

- [x] Ball Race · [x] Escape Race · [x] Cut & Multiply · [x] Drop & Merge · [x] Plinko Competition · [x] Break the Walls · [x] Colour Takeover

## Phase 4 — Intelligent generation

- [x] Randomizer (descriptor per template) · [x] fingerprints (exact / structural) · [x] novelty scoring · [x] behaviour comparison
- [x] Preflight quality validation · [x] history store (atomic, locked, recoverable)

## Phase 5 — Automation

- [x] Plans (preplanned / adaptive) · [x] persistent render queue · [x] Generate now / today / tomorrow / 7 days · [x] metadata sidecar + thumbnail · [!] Drive upload from queue · [x] CLI `npm run generate`

Note: the queue hands rendered videos to the existing V1 Drive upload, which is tested against a local mock of Google's APIs. A real Google upload needs your credentials, so check it once by hand.

## Phase 6 — Remaining templates

- [x] Chain Reaction · [x] Gravity Switch · [x] Black Hole Collector · [x] Ball Survival · [x] Portal Maze · [x] Shape Evolution · [x] Tower Collapse · [x] Magnet Arena · [x] Pinball Multiplier · [x] Obstacle Tournament

## Phase 7 — UI and verification

- [x] Dashboard · [x] Template Library · [x] Auto Studio · [x] Calendar · [x] Video History · [x] Generation settings
- [x] Tests (templates, generation 90/270/365, store, queue, MP4 samples) · [x] README

Final check (2026-12-18): tsc clean · eslint clean · build OK · tests 354/354 (22 files).

---

# V2.1 — Audience retention, entertainment and cinematic video upgrade

Baseline (2026-12-18, before V2.1): tsc clean · eslint clean · build OK · tests 354/354 (22 files).

## Phase 1 — Analysis and architecture

- [x] Retention causes found in code (slow start, small racers, static view, early finish, physics slow motion, particles on the physics RNG)
- [x] Six separated concerns (PLAN.md V2.1): physics · events · presentation · timeline · audio · quality

## Phase 2 — Shared presentation core

- [x] Pre-pass recorder (60 Hz) → director → `PresentationPlan`, shared by renderer workers, preview and preflight
- [x] TimeMap: slow motion as presentation time (physics dt unchanged), bounded extra time
- [x] Profiles (classic / cinematic / energy / satisfying / minimal / custom) + template capabilities for all 20 templates
- [x] Entertainment events from real state: lead change (hysteresis), overtake, comeback, boost, setback, shortcut, eliminated, final stretch, winner
- [x] Effects on a separate random stream (`fxRng`); `ENGINE_VERSION` 2.1.0

## Phase 3 — Ball Race

- [x] Gauntlet course (11 section types + boost run-in), seeded order, start slots drawn per seed
- [x] Same-step crossings ordered by sub-step fraction, then index (tie rule)
- [x] Pacing: ≈ 52–61 s videos (duration range 66–72 s, no buzzer finishes in 30 seeds); classic profile keeps the original pacing; intro length never changes the outcome
- [x] Portal Maze / Escape Race paced for 62–70 s requested (≈ 46–64 s videos); Escape Race rings unlock in stages
- [ ] **Not done:** the eight arena competitions (Colour Takeover, Magnet Arena, Ball Survival, Pinball, Tower Collapse, Gravity Switch, Black Hole, Shape Evolution) got 45–62 s duration ranges, but their own objective pacing still resolves early — measured videos are 26–52 s. Each needs its pacing retuned and re-verified individually.

## Phase 4 — Cinematic presentation

- [x] Director camera: group / leader, final-stretch lean, close-finish framing, winner focus, leader always in frame
- [x] Close-finish detection on evidence (measured crossing or progress + pace), 3-way, no false photo finish
- [x] Announcements: priorities, spacing, variety rule (≥ 10 s, ≤ 3 per kind); top-3 / leader board with gliding ranks
- [x] Bigger glossy racers (visual scale), speed trails, leader ring/crown, pulsing finish line, letterbox + SLOW-MO tag
- [x] Ending: celebration 1.5–3.5 s, engagement line, loop fade; LIVE tracker steps aside at 85 %
- [x] Audio director: sounds on the video timeline, heartbeat, whoosh, victory sting

## Phase 5 — Quality and Auto Studio

- [x] Entertainment score (8 dimensions, reasons, hard vs soft) in the preflight report + History panel
- [x] Minimum entertainment score (Generation settings, default 55) with bounded regeneration
- [x] Planner: profile + seeded variations for new concepts; legacy templates classic; fingerprints unaffected by cosmetics
- [x] Sidecar `presentation` + `entertainment` blocks; thumbnail at the plan's pre-result moment (no winner reveal)

## Phase 6 — Studio UI and compatibility

- [x] Settings sections: Video profile, Opening, Camera, Slow motion, Entertainment, Ending
- [x] Old settings / history records without `cinema` → classic; persisted Studio settings merge the new block
- [x] CLI `--profile`, plan summary printed after a render

## Phase 7 — Verification

- [x] New tests: `tests/presentation.test.ts` (time map, close/decisive finish, determinism, outcome independence, fps independence, announcements from events, durations, compatibility, score)
- [x] Real renders + ffprobe (see the final report)

Final check (2026-12-18, V2.1): tsc clean · eslint clean · build OK · tests 374/374 (23 files; Vitest reported 2–3 "Timeout calling onTaskUpdate" runner errors, not test failures).

# V2.2 — Second review: mobile-first quality (2026-12-18)

## Shared presentation (P1, P2)

- [x] Closer camera framing in cinematic / energy / satisfying; competitors drawn 1.2–1.3× (drawing only)
- [x] Announcements on a dark, colour-bordered plate; hook card visible on frame 0; larger pick strip
- [x] Glow capped at 0.55 outside the classic profile
- [x] Lead-change and comeback headlines vary their wording; counter milestones fire once; no "comeback" in the opening 8 s

## Templates

- [x] Ball Race (P3): gauntlet section entries are moments; signature sections get one headline each
- [x] Escape Race (P4): `ringChallenges` (fast, 3 exits, breathing gap, reversing), ring tags, "SO CLOSE!"
      near-escapes off the open exit, first-through-ring headlines, exit countdown, rings unlock evenly; ≥ 3 rings, ≥ 4 racers
- [x] Portal Maze (P5): route-based continuous progress (cinematic), `exits` 1–2, `oneWayPortals`, portal shock rings
      at source and destination, bigger pulsing EXIT with arrow, wider corridors (≤ 9 columns), bigger racers
- [x] Tournament (P6): `format` points / knockout (up to 6 players, n → … → 2 → 1) / points + head-to-head final;
      round slams and in-round lead changes and headlines become moments; format-specific hooks and intro lines
- [x] Chain Reaction (P7): `escalate` — volleys 1 → 2 → 4 → 8, any volley ball completes a cup, parts ~22 % larger,
      fuller trays, a piñata of up to 96 pieces, payoff headlines from real counts; ≥ 4 stages, ≥ 2 non-ramp stage kinds

## Preflight (P8) and capacity (P9)

- [x] Stats: apparent racer size, camera motion, close-finish framing, repeated headlines; checks in the score
- [x] `npm run capacity`: 1,825 days, lifetime window, novelty 75 → 1,825 distinct structures, 0 shortfalls

## After the sample render review

- [x] Ball Race: buzzer finishes rejected in preflight; final-stretch field push; gauntlet length scaled by ball speed (buzzer finishes 7/40 → 3/40 seeds)
- [x] Chain Reaction: tower finale gets a wrecking ball and a booster strip (14/16 topple without the fallback); fallback-completed stages rejected in preflight
- [x] Escape Race: square rings 3 and wider apart, hexagons 3–4, so polygons do not cross

Checks (2026-12-18, final code): `tsc -b` clean, `eslint .` clean, `npm run build` OK, `vitest run` 374/374 tests in 23 files
(plus two known "Timeout calling onTaskUpdate" runner messages, not test failures).

## Not done / limitations

- Templates not named in the review (the 8 arena templates) only got the shared presentation changes.
- Chain Reaction videos are 26–42 s: stages are not padded to fill time.
- Tournament transitions (intro 2.6 s, result card 2.8 s) are unchanged: they are shared with the duration formula of existing concepts.
- No "final escape tunnel" in Escape Race (ring challenges and the exit countdown were done instead).
- Tournament: the round / standings line at the top is still small on a phone, and Plinko rounds use small balls.
- Ball Race: at a photo finish the racer name tags can stack at the edge of the frame.

# V2.3 — Power Quest Arena (2–3 minute physics RPG) (2026-12-18)

Built new: the spec's "existing" Power Quest Arena (8–12 min version, skill registry, rules) did not exist in
this project; the user chose to build it to the revised spec.

## Template

- [x] 50-skill registry (15 common / 12 rare / 10 epic / 9 legendary / 4 mythical), vector icons, rarity colours, operations (+ − × %)
- [x] Combo and conflict rules on legendary / mythical skills; Harmony Charm wards conflicts; order-dependent
- [x] Procedural branching course: beginner / advanced / legendary zones, forks with a rotating paddle and 2–3 lane chutes (one skill per fork), boost-pad ramps, peg fields, bumpers, bonus orbs
- [x] Red, Blue, Green by default (2–4), 5–8 skills per competitor (target 6), Mystery Power default on
- [x] Collection cards (competitor colour, icon, name, operation), inventory panel, rarity sounds; legendary / mythical headlines
- [x] Potential Combo / Conflict Warning previews, only while the ball holds the partner and has not passed that fork
- [x] Final calculation ceremony: per competitor header, skills in collection order (simple 0.8–1 s, important 1.5–2 s), running total, combo / conflict / ward rows, final power, animated leaderboard insertion; NEW LEADER only on a real change; ties shared
- [x] Champion screen: ball, name, final power, ranking, MVP skill with applied effect, combo, immediate vs final-score contribution, engagement line
- [x] MVP analyser: recalculation without each skill, ties by rarity then order, no MVP when nothing is positive
- [x] Timing: default 125 s (≈ 2 s opening, 85 s course, 33 s calculation, 5 s celebration); presets 120 / 125 / 150 / 180 s and custom; longer = more skills
- [x] Portrait (1080×1920) and landscape (1920×1080) layouts; landscape shows the next fork's skills
- [x] Preflight: arrival fallback, 4–9 skills each, identical collections for all, reveal time below the minimum, late result
- [x] Tests: registry, math, combos / conflicts / ward, previews, MVP (incl. a common MVP), episodes in both aspects, determinism, length

## Not done / limitations

- Lane choice comes from physics, so balls sometimes share routes; ties happen (shown as ties) and identical collections for everyone are rejected.
- A pacing assist (gravity scale / drag outside a ±220 px band) keeps the course on time; it is not visible as such but does change ball speeds.
- Skill icons are vector glyphs per element (10 glyphs) with rarity rings and an operation tag; skills of the same element share a glyph and are told apart by name.
- Audio uses the existing synthesized sound set (rarity-specific choices and pitches), not new sound design; it was not listened to.

## Check (2026-12-18)

- Samples: `output/power-quest_2026-12-18_024`–`028` (3 portrait, 2 landscape; 4 × 124.95 s, 1 × 179.95 s; 60 fps, H.264 + AAC 48 kHz). All passed preflight with 0 forced arrivals.
- tsc -b clean · eslint clean · build OK · vitest 388/389 in the full run (it ran alongside the renders). The one failure was the 3000-ball real-time performance test (12.5 s); run on its own it passes 4/4.
- Known: in portrait, the NEW LEADER banner briefly covers 1–2 ceremony rows on the calculation card.

# V2.4 — Power Quest characters and pre-race scene (2026-12-21)

- [x] Cast: Rex (Germany), Carlos (Mexico), Robin (USA), Joye (Italy) with names, colours, personalities and countries
- [x] Vector faces and costumes on the balls (race, inventory, leaderboard, calculation card, champion), moods, talking mouth, blinking
- [x] Country flags on the name tags (Germany, Mexico, USA, Italy)
- [x] 4 balls by default; Joye sits out of 3-ball races
- [x] Per-character dialogue for 23 race situations (start, pickups, curses, every book, Free Fall, themes, behind / ahead / bunched, first finish); 6–9 lines per video, ≥ 3.5 s apart
- [x] Pre-race scene: Office / Waiting room / Starting line, optional sign, script of up to 8 lines (≤ 20 s) — only the speaker on screen (steps in, shot switches sides per speaker), bubble typed out with a keystroke per letter, `Note:` lines on a pinned message note; painted locations with depth of field, vignette, push-in and ambient light (no name tags or cards, after review)
- [x] Scene time comes out of the race (video keeps its length); typing sounds only in the scene
- [x] Multiline text fields in the settings panel
- [x] Books are single use: the first ball takes the book and it disappears
- [x] Late catch-up: from 4 s before the course should end, balls still on it get gradually more gravity (24/24 seeds pass preflight)
- [x] Typing sound rebuilt (click + key thock + metallic ring, one per letter, louder): the first version was measured at about −34 dB mean in the scene and was hard to hear
- [x] Docs: README cast, dialogue, scene, books / Free Fall / themes (from the 2026-12-19 commit)
- [x] Tests: cast and default count, dialogue rules, scene parsing, scene before the countdown, typing sounds only in the scene, length kept

## Not done / limitations

- The auto planner does not write scene scripts: a scene appears only when a script is typed in.
- At the race ball size (radius 20) costumes are small; they are large in the scene, panels and champion screen.
- Some seeds end up to ~8 s short of the requested length (balls reach the arena early and the reveal only stretches so far); this happened before the cast too, with 3 or 4 balls.
- The scene is played by the countdown wrapper: with the countdown switched off, no scene plays, but the race is still shortened by its length.
- Lines are written in English with a few Spanish / Italian / German words; personalities are played for fun, not mockery.

# V2.5 — Power Quest book dialogue system (2026-12-21)

- [x] Cast updated: Rex → USA (overconfident, sarcastic; cap and cocky grin), Robin → Germany (logical, brutally honest; alpine hat, round glasses, deadpan); Carlos and Joye personalities rewritten
- [x] Central content file `power-quest/dialogue-data.ts`: every supplied conversation for the 10 books word for word (Twins, Theft pairs, Wings, Doom pairs, Valhalla + Rex→Joye block, Fortune, Haste, Time, Swap pairs + boost lines, Chaos), generic reader / victim / shield lines, race chatter rewritten for the new personalities
- [x] Manager `power-quest/dialogue.ts`: selection (exact pair → reader's conversation → reader + real victim / shield holder; only racing characters), one conversation at a time, line timing, priorities with interrupts, short queue with expiry, recent-history repeat prevention, stop at the calculation (finish line kept)
- [x] Simulation: books report an event (book, reader, target, done / blocked / no effect / boost, shield holders) after the effect is applied; no line text in the book or physics code; old per-book lines removed
- [x] One bubble at a time; off-screen speaker pinned to the screen edge with a portrait
- [x] Tests: selection for all 10 books × 4 readers, all attacker/victim pairs, blocked attacks (no victim lines), boost, no-effect, missing characters, repeat prevention, manager queue/interrupt/close, no overlapping lines in real races, every book read checked against its conversation, and the race identical with dialogue switched off

## Fix: balls slowing down / stopping on the track

- [x] Cause 1, the pacing brake: ahead of schedule, gravity dropped to 0.45× with drag up to 1.6, so balls crawled (5–10 s at a time; all four at once after a Free Fall). Now: gravity ≥ 0.55×, no extra drag, and a speed limit that never goes below 300 px/s
- [x] Cause 2, balls resting on a ledge or paddle: the anti-stuck nudge now acts after 1.3 s when the ball is really stopped (< 60 px/s), 2.4 s otherwise
- [x] Time the course no longer uses goes to the calculation: step reveals may now slow to 1.25× (was 1.11×), headers to 1.9× (was 1.5×)
- [x] Measured over 48 seeds: longest crawl 10.4 s → 1.8 s, total crawl time 962 s → 250 s, forced arrivals 5 → 1, worst video shortfall 2.8 s → 1.3 s
- [x] Test: no ball below 90 px/s for 2.5 s outside Doom / Time on 4 seeds, video length kept
- Known: seed 695 (slow zigzag course, whole field behind) still forces one arrival, as it did before (2 then)

## Pre-race scene: up to 20 lines

- [x] Script cap 8 → 20 lines, scene cap 20 → 60 s
- [x] The race keeps room: the scene may take the course down to 4 forks × 12 s; a 150 s video fits a full 20-line script (about 60 s), 125 s fits about 11 lines, the rest is left out
- [x] Fewer forks (skills) when a long scene needs the time (never below 4); without a script the skill target is unchanged
- [x] Auto Studio: a Power Quest concept with a script gets a 150–170 s video
- [x] Settings help text says how many lines fit
- [x] Tests: 20 lines at 150 s, fewer at 125 s, course of ≥ 12 s per fork, unchanged forks without a script
- Measured (24 seeds, full script): 150 s → 1 forced arrival, 125 s → 1; the same seeds with no scene give 1 and 2, so the scene does not make this worse. Late arrivals on slow courses are an older, separate issue (starting the end-of-race boost earlier did not help)
- A short course can still end early on some seeds (worst: 6.3 s short at 125 s with a scene)

## Not done / limitations

- Lines from the supplied conversations that mention another character (e.g. Robin answering Rex's Twins) are only used when that character races; in 3-ball races (no Joye) some readers speak alone.
- A book read while a higher-priority conversation plays waits at most 1.5 s and is then dropped, so in busy moments a book can pass without dialogue.
- The book effects, odds, physics and balancing were not changed for this task. Single-use books and the late catch-up are from the earlier V2.4 request.

# V2.6 — Power Quest: Smart Power Grid and storytelling engine (2026-12-22)

- [x] Separate dashboard (tab "Smart Power Grid"). The manual Power Quest template is unchanged; no live preview.
- [x] History overview:
  - episode count and previous winner;
  - physical finish order next to the power ranking;
  - per-character wins, streaks, podiums, average and best power;
  - highest power, last 5 results, milestones;
  - the pending cliffhanger (editable).
- [x] Smart / Manual story mode, optional story type, Generate Episode Script.
- [x] Script editor:
  - per line: speaker, text, emotion, movement, sound, duration;
  - reorder, add or remove lines, regenerate one line, regenerate all, hook card, switch mode, approve;
  - total length shown against the 10–15 s target.
- [x] Editable persistent profiles for all four characters (family, pets and birthdays are fictional). Relatives and pets can be switched off, and are then never mentioned.
- [x] Persistent race history (`data/smart/universe.json`, atomic writes). Records keep the finish order and the power ranking separately; the power ranking decides the winner. History is never deleted with a video.
- [x] Story engine:
  - priority tiers with configurable weights;
  - 26 categories plus manual; no repeated category;
  - personal events with a cooldown, birthdays from the profiles, scheduled events in the settings.
- [x] Dialogue library:
  - the 160 supplied lines;
  - openers for every category, responses, closers, victory and reaction lines;
  - signature catchphrase nods per character (Joye "How you doin'?", Rex American films, Robin German thinkers and composers, Carlos Mexican TV comedy).
- [x] Variables are resolved from the profiles. A line with a missing variable is never used, and approval rejects leftover `{variables}`.
- [x] Anti-repetition:
  - 20-episode exact-line window, 5-episode opening shape;
  - event and cliffhanger cooldowns, similarity check;
  - weighted selection and graceful relaxation.
- [x] Video:
  - opening on a character from frame one, plus a hook card;
  - race with in-race chatter;
  - four-character simultaneous calculation (temporary leaders, one official reveal);
  - victory, reaction and Next Episode cliffhanger.
- [x] Cliffhangers:
  - built from the updated stats and verified, editable, regenerable;
  - pending → reserved → consumed or cancelled;
  - consumed only after a validated render and commit, never twice.
- [x] Three title suggestions (winner not revealed), a description and hashtags; never published automatically.
- [x] Result frozen after the simulation. Editing the ending never re-runs the race; Regenerate Race needs confirmation.
- [x] Background render with stage, %, elapsed, ETA, cancel and deterministic retry, then validation (ffprobe codecs + length). A failure commits nothing.
- [x] Completed panel: player (no autoplay), details, download, open folder, copy title and description, Drive upload on request with progress, link, error, retry and duplicate prevention, Generate Next Episode.
- [x] Output in `output/smart-power-grid/power-quest-smart-NNNNNN-YYYY-MM-DD-HHMMSS.mp4`; keep 5 (configurable). Only the oldest Smart video file is deleted, with a warning when that video is not on Drive.
- [x] Tests (`tests/smart-power-grid.test.ts`, 19):
  - library, statistics and ties;
  - finish order vs power ranking;
  - empty history and 40-episode runs;
  - birthday, cliffhanger continuation, regenerate one line, verified streak claims;
  - simultaneous calculation = `calculate()`, different skill counts;
  - deterministic race, texts not affecting physics;
  - end-to-end workflow, single commit, failed render;
  - retention of 5 with history surviving a restart;
  - Drive success, failure and retry; manual editing.
- [x] Visual check of a real render (720p30 test in the scratchpad):
  - opening, hook card, race, 2×2 arena, victory, reaction, cliffhanger;
  - fixed: first frame was empty; long cliffhanger text was clipped.

## Not done / limitations

- New forms and accessories gained in stories are recorded on the profile and in the history, but the drawn costume does not change.
- With a pending cliffhanger in almost every episode, personal and comedy stories are rare (by design of the priority). Raise their weights in Smart settings for more.
- Signature lines are short nods to well-known catchphrases, not quotes from scripts.
- A hand-written cliffhanger is not checked against the statistics; the editor says so.
- The aspect is a Smart setting (default 9:16). Only 9:16 was checked visually.
- The full API path was run on a test server with a scratch data and output folder: generate, approve, simulate, approve, a real 1080p60 render, validation, commit, the pending cliffhanger reserved by the next episode. The dashboard UI itself was type-checked and built, but not clicked through in a browser.

# V2.7 — Character memory and relationship engine (2026-12-22)

- [x] Memory types, categories, statuses; promises, arcs, relationships, running jokes, events, audience notes, settings
- [x] Persistence in `universe.json` v2 with v1 backup and migration; export and import with a backup
- [x] Proposals at simulate, review in the ending step, apply only at a validated commit (idempotent)
- [x] Memory-aware story selection, openings, reactions, cliffhangers; relationship-weighted responders
- [x] Continuity validation at script and ending approval
- [x] Character Universe UI: memories, promises, arcs, relationships, jokes, events, audience, data
- [x] Profile editor: fears, habits, emotional behaviour; Forms removed; birthdays blank by default
- [x] Tests: `tests/character-memory.test.ts` (25)

## Not done / limitations

- The UI was type-checked and built but not clicked through in a browser.
- Relationship influence is probabilistic; memory dialogue comes from a finite offline line library.
- Audience notes are entered by hand only.
- Accessories gained in stories are recorded but not drawn.


# V2.8 — Smart Power Grid V2: physics, arena, ending, story (2026-12-22)

- [x] Root cause of stop-then-uphill found; anti-stuck rule fixed (downhill tangent); probe + debug overlay; `scripts/physics-check.ts`
- [x] Opening: fast short lines, listener, larger characters, episode badge, no generic openers, no repeated phrases
- [x] Race: phone-sized board (power vs track position); two-character exchanges on real events (Smart only)
- [x] Arena: fixed 2×2, big exact power, step chip with real delta, combo/conflict/legendary, leader banner, gap bar
- [x] Ending: big winner, history-true victory lines, side-by-side reactions, short cliffhanger with episode number
- [x] Exposure balancing over the last 10 episodes
- [x] Cleared the first episode (backup in `data/smart/reset-backup-2026-12-22T09-43-34-624Z/`)
- [x] Tests: `tests/physics-motion.test.ts` (11), `tests/smart-v2.test.ts` (14)

## Not done / limitations

- 0.5 px seam lip at butt joints of track pieces (from `wall()` length padding) left as is: costs ~5 px/s, 0 reversals in 100 races.
- The UI was type-checked and built but not clicked through in a browser.
- Exchanges and victory lines come from a finite offline line library.

# V3.5 — The short format, from twelve more rounds of simulated viewers (2026-12-25)

- [x] About 20 s: the bet, a two-ball duel, the loser pays on stage, end card; the long format stays behind the story switches
- [x] 20 bets with one rule each (`smart/library/losers.ts`), living guests, crowds, floods, cracked glass, dogs with suitcases
- [x] Duel: bigger balls, camera on the pair and the finish line, bumpers instead of skill gates, slow-motion finish
- [x] The most exciting of 30 races, judged without looking at who wins (`smart/engine/drama.ts`)
- [x] New synthesized sounds: terrible singing, breaking glass, squeaky guest voice, badly played band
- [x] Tests: `tests/smart-sprint.test.ts`, `tests/smart-bet.test.ts`; published episodes untouched
- [ ] Not checked: how it sounds to a person, and how real viewers react (the viewers were simulated)

# V3.4 — Pace and clarity, from two rounds of simulated viewers (2026-12-24)

- [x] Quiet stretches play faster: `TimeMap` accepts speeds above 1, `smart-power-grid/pace.ts` picks the stretches, books / free falls / big pickups / finish / hook stay at normal speed
- [x] One message at a time: no combo box, small pickup chips while somebody talks, cards stay inside a close-up, no headline over the rules or the calculation
- [x] Rules and last winner after GO; live power until 70 % of the course, then secret
- [x] Short calculation (6.5–8.5 s, same steps and numbers); scores, gap and FOLLOW above the app's caption
- [x] Break: 11 s instead of 14, never cuts a conversation, lines about a robbery, bets that make sense without the opening
- [x] Crowd laughs after the last line of an exchange; unclear lines reworded
- [x] After round two: a twin gets its own headline, no headlines about track position, a decided calculation is hurried, the footer counts with the cards, nobody talks over the rules, break-room lines answer each other
- [x] "Quick pace" option per episode and as a default; older episodes keep the old pace
- [x] Tests: `tests/smart-pace.test.ts`, `tests/smart-break.test.ts`; published episodes untouched

# V3.3 — Break room, opening title, sound effects (2026-12-24)

- [x] Story options: at the start (default off), in the middle (default on); per episode and as a default; frozen with the race
- [x] Mid-race break: free fall, moving black hole, 10 s break room with countdown, release (`smart-power-grid/breakRoom.ts`, `Interlude` in `countdownIntro.ts`); the race is frozen, so the result is identical
- [x] Break-room lines from the standings (`smart/engine/breakRoom.ts`), editable on the ending page
- [x] Crowd laughs, dog and cat (`engine/audio/sfx.ts`), set automatically per line
- [x] Opening title, 2 s, on / off, editable (`smart-power-grid/openingTitle.ts`)
- [x] Tests: `tests/smart-break.test.ts`; published episodes untouched

# V3.2 — Character voices (2026-12-23)

- [x] About 320 original lines per character in `src/smart/voices/<character>.ts` (8 topics, roasts, surprises, race events)
- [x] Topic arguments (say → reply → push → surprise / roast) that carry through the race and the ending; bets keep about a third
- [x] Race exchanges and solo lines in the characters' own voices (Smart only)
- [x] Tests in `tests/smart-v3.test.ts`

# V3.1 — Clean hook, story thread, no dead air (2026-12-23)

- [x] Hook clip: spotlit close-up of one character, no text except the dialogue, no power moments (`setHookShot`, `PresentationView.clean`)
- [x] Leader ring follows the zoomed ball (`presentState` through the camera director); speech bubbles are laid out on the screen, never cut off by a close-up
- [x] Story thread: one bet through the opening, the race and the ending (`smart/library/bets.ts`, `smart/engine/thread.ts`)
- [x] Faster line timing for Smart scenes; ending scenes sized by their lines (9.6 s); reaction always has two voices when possible
- [x] Tests in `tests/smart-v3.test.ts`; published episodes untouched

# V3.0 — Hook director, camera director, moving board, music (2026-12-23)

- [x] Hook director (`smart-power-grid/hookDirector.ts`): best race moment (comedy > calculation > achievement, no spoiler) → 3 s "COMING UP…" clip before the video (`plan.hook`, rendered by `FrameSource` from a second copy of the race, with its sounds)
- [x] Camera director (`smart-power-grid/cameraDirector.ts`): close-up on the speaker, pan to the replier, tighter on far ahead / far behind, cut-ins for big moments, 1.2 s minimum hold; panels unzoomed (`drawScreenPanels`)
- [x] Arena: cards in power order, sliding on ranking changes (▲ / ▼), full list of applied steps on every card
- [x] Background music (procedural, original) in the opening and the ending, ducked under every other sound
- [x] Hook memory: each episode stores `hookType`; the next 12 episodes avoid it (oldest-used fallback); list frozen in `draft.race.recentHooks`
- [x] Tests: `tests/smart-v3.test.ts` (16) + hook-history workflow test; published episodes 1–2 untouched

# V2.9 — End card, page layout, episode reset (2026-12-22)

- [x] End card: "WHAT HAPPENS NEXT?" + pulsing FOLLOW button ("for the next race!"); no episode number
- [x] Smart page: header with stepper, tabs, season standings with character art, episode cards, fixed profile editor layout
- [x] Episode reset: everything, or keep 1…N; preview + typed confirmation; backup + moved videos; exact via per-commit snapshots
- [x] Tests: 4 reset tests in `tests/smart-power-grid.test.ts`
