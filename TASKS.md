# Tasks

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
