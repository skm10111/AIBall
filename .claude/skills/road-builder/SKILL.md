---
name: road-builder
description: Builds new kinds of roads for the AIFPP bike videos after real-world examples, up to 5 in each run - forks where the biker goes one way or the other, overbridges, loop ramps that circle round and join the highway, roundabouts, hairpins, long bridges, merging lanes. First finds out which roads are missing. Use when the user wants new, more or different roads, junctions, bridges, ramps or road development, or says that the road always looks the same or only goes straight on.
argument-hint: "[road or idea | review]"
---

# Road builder

Give the ride in `AIFPP/` new roads that exist in the real world. Each run looks at what is there, finds what is missing, and adds **up to 5 new roads**. Running this skill is the user's permission to add them; do not ask again.

`$ARGUMENTS` may name a road ("roundabout"), or be empty: then choose yourself. With the word `review`, or when the user only asks a question, do parts 1 and 2, give the report with the suggested roads, and change nothing.

Other road users belong to `/road-life`, hits to `/surprise-check`.

## What a good road is

- **It is real.** One can name a real road like it, and its sizes are right: width, bend, slope, speed, signs, barriers.
- **The biker rides it.** A bridge that we cross or ride under counts, a bridge far away is scenery.
- **It is a small story.** A sign comes first, the biker slows down and uses the indicator, looks where the road goes, leans, and speeds up again.
- **One sees where one was.** From the ramp one sees the highway below; after the fork one sees the other road go away.
- **It has versions.** Left or right, length, radius, signs and what stands there change by chance.
- **It is calm.** The peaceful ride is the main thing. At most one big road (loop, roundabout, fork) in a video, and quiet stretches stay.

Rules of the user that stay: generic country, no city streets, traffic drives on the right, invented names on signs, no logos or real brands, one vintage bike, no standing still for long. A new road is never a sign that an accident follows. Never make a copy of the project, also not for tests; throwaway files go to the scratchpad.

## Part 1: what is there now

Run in `AIFPP/`, all at the same time in one tool call:

- `npm run roads`: which roads 100 videos show, how often, how much the road turns, and roads that nobody could ride.
- `npm run traffic -- --try`: does every moment work in every place?
- `npm run check`, and `git status` to keep the user's own unsaved work.

Then read the code of the road: `PLACES` and `MOMENTS` in `src/places.js`, "the road" in `src/story.js`, `src/land.js`, `src/world.js`, and `hazards.js`, `offroad.js`, `props.js` where they are touched.

When this skill was made there were: two-lane road, highway with two carriageways, tunnel, a side road that others come out of, earth track, broken bridge and railway crossing (both only in accidents). Most videos showed one kind of road, turning by 28 degrees in all.

Built since then: **fork**, **interchange** (overbridge, loop, merging lane, highway), **under an overbridge**, **avenue**, **hairpins** (two, up or down), **long bridge over a valley** (coast: over a bay). Do not build them again; take the next ones from the table.

## Part 2: choose what is missing

Compare the list with the table. Take what is missing and gives the largest change to the view first. Roads that the user named come before everything else: **the fork, and the overbridge with the loop onto the highway**.

| Road | Real example of the kind | What the biker does | Needs | Where |
| --- | --- | --- | --- | --- |
| Fork (Y) | Country road splits at an island with a sign | Takes the left or the right one by chance, the other goes away | A | two-lane places |
| Overbridge, loop, highway | Cloverleaf: over the highway, 270 degrees to the right and down, then the merging lane | Slows to 45, circles, looks back, speeds up and joins | C | desert |
| Roundabout | Country roundabout with a green middle | Gives way, rides half or three quarters round | C | countryside |
| Hairpins | Stelvio, Trollstigen | Two or more turns of 180 degrees, sees the road below | C | alps, himalaya, snow-mountain |
| Spiral bridge | Mountain road that winds over itself | A full circle, over its own road | C | himalaya, alps |
| Under an overbridge | Highway bridge across our road | Shadow and changed sound for a moment | A | highways, desert |
| Highway exit | Lane splits off, long ramp | Indicator, slower, leaves the others | A | highways |
| Merging lane | Ramp beside the highway | Looks into the mirror, joins between cars | A | highways |
| Long bridge, viaduct | Pillars across a valley | Wind, railing, deep view | A | alps, coast, himalaya |
| Causeway | Road through the sea or a lake | Water on both sides | A | coast |
| Half tunnel, gallery | Road under a cut rock or an avalanche roof | Light and shadow between pillars | A | himalaya, snow-mountain, coast |
| Avenue | Old trees close over the road | Spots of sun | A | countryside, forest |
| Crest road | Road on a ridge | Land falls on both sides | A | himalaya, desert |
| Narrow old bridge | Stone arch, one lane | Slows down, somebody waits | A | countryside, forest |
| Road surface | Gravel, concrete plates, cobbles | Shaking, other sound | A | everywhere |
| T-junction | Country road ends at another | Stops shortly, turns 90 degrees | B | countryside, desert |

"Needs": **A** fits the road of today. **B** needs a road that can turn away. **C** also needs a road that can cross or come near itself. See part 3.

- **How many.** Up to 5. Fewer good ones are better than 5 half-finished ones. A big one (B or C) counts as 2, and the run that builds the new foundation makes that, one C road, and 1 to 3 of kind A.
- They must differ from each other: not three bridges.
- **Look up a real example** of each chosen road with a web search: lane width, radius, slope, speed, markings, signs, railings. Never write anything about the user or the project into a search. Take sizes and the look only; do not download photos or copy real names. Without a web search use the sizes below.
- Say in one line for each: the real example, and what the viewer will see. Then go on.

Usual sizes: lane 3.5 m; loop ramp radius 45 to 60 m at 40 to 50 km/h; slope of a ramp up to 7%, mountain road up to 12%; room under a bridge 5 m; roundabout 30 to 45 m across at 25 to 35 km/h; hairpin radius 10 to 15 m at 20 to 28 km/h; merging lane 150 to 250 m; sign 100 to 200 m before the junction.

## Part 3: build

### The road of today, and its limit

The normal road is one line: `ride.roadX(s)` sideways and `ride.roadY(s)` up at `s` metres, and the world place is always `(roadX(s) + x, roadY(s) + y, -s)`. So it can only go forward. **A loop, a roundabout, a hairpin or a turn of 90 degrees is not possible with it.** Do not fake it with a turning camera or a cut: the ground, traffic, mirrors and shadows would show it.

**A: fits today.** Change `roadX` and `roadY` through the list in "the road" (as `ride.bend` and `ride.straights` do), and draw the rest along the road with `strip` or `ribbon`. For a fork, our road bends one way and the other road is a second ribbon that leaves the other way, both flat on `land` and with an island, joined markings and a sign. The biker never changes to the other line; chance decides which side ours takes.

**The foundation for B and C exists** in `src/ways.js`, and is drawn in `src/junctions.js`. Use it; do not build a second one:

- `makeLine` makes a line from its bends, `road` adds `near`. `ride.where(s, x)` is the place and heading on our way; `ride.spot(line, s, x)` the same for an actor with `line` (`main`, `road`, `branch`, `over`).
- Up to `ride.join` (from `ramp` or `pins`) the ride has its own turning line. From there on the old formula holds, so everything that comes later needs no change. **A road that turns must therefore come first in the ride** (`first` in `MOMENTS`). `buildPins` is the example for bends of 180 degrees: it is built backwards from `join`, and `ride.spot('pass', ...)` puts other vehicles on our own turning line. One in the middle of a ride, such as a roundabout, needs a longer line of the same kind, or the ride must go on along it to the end: then hazards, tunnel, off-road parts and incidents must use `where` too.
- `ride.shape` makes dams and cuttings, `ride.close` tells whether a spot is taken, `ride.gaps` where no rail or post can stand, `ride.fine` where the ground needs small pieces, `ride.decks` lists the bridges.
- `ride.push` is the sideways force; the lean comes from it.
- `big: true` allows only one such road in a video. `often` makes a moment more frequent.

The rules by which it was made, for changes to it:

1. `ride.where(s, x = 0)` in `src/story.js` gives `{ x, y, z, heading }`: a real path, where the direction is added up from the bends. Turn, slope and speed belong together: slow down before the bend with the speed list, not after it.
2. **A ride without such a road stays exactly as it was**: there `where` returns `roadX(s) + x`, `roadY(s)`, `-s` and the old heading. Prove it: write the numbers of 100 rides to the scratchpad before and after, no difference.
3. Replace every place that calculates with `-s`: search for `roadX` in `src/` and `scripts/`. That is camera, lean, look and vehicles in `main.js`; `makeStrip`, posts, signs, grass, tunnel in `world.js`; `land.js`, `offroad.js`, `hazards.js`, `props.js`, `particles.js`; the free view in `story.js`; and `check-rider.mjs`. Also what reads the world z as metres (`-wp.z` in the tunnel light, holes in `withHoles`).
4. The lean of the bike comes from the bend and the speed, not from the sideways place.
5. **Ground.** A wide strip along the road folds over itself in a tight bend. Near the junction make the strip narrower than the radius, and draw the ground there as one grid in world places, whose height comes from the nearest road, smoothly. A road above another has its own underside, sides, pillars and railing; the ground follows the lower one.
6. **Things that stand there** (trees, grass, posts, houses) must keep away from every part of the road, not only from the metre they belong to. Use one function for "is this free?".
7. **From the small road to the highway.** `ride.wide` is one answer for the whole ride. Use a question with metres, `ride.wideAt(s)`, for road, land, traffic, markings and lamps, and check everything that reads `wide`.
8. Traffic on the crossing highway drives along its own line, and can be seen from the bridge.

If the foundation does not work after 3 honest tries, undo only your own edits of it, build roads of kind A instead, and say so clearly.

### Every new road

- A line in `MOMENTS` in `src/places.js` (with `roads`, `at`, `land`, `times`, `weathers`, `notWith`) and a function of the same name in `events` in `src/story.js` that returns its length in seconds. `notWith` for accidents that need a straight road or change the same ground, such as `side-road`, `train`, `crossing`, `dark-tunnel`, `bridge`.
- Put it into `ride.ways` as `{ name, from, to }` in metres, for the part that looks special. Create the list with the other fields of `ride` if it is not there yet. `npm run roads` then counts it and tests its slope.
- The model goes into its own file, `src/junctions.js`, not into the long `world.js`.
- **No other moment, accident, vehicle or stone may lie in it by accident.** Overtaking, oncoming cars and hands off the bar keep out of it: add a rule to `problemsOf`.
- The biker: speed, the indicator with `blink(from, to)` as in other moments, a look along the bend with `head`. The hands stay on the bars.
- Surfaces from `src/surface.js` (asphalt, concrete, rock, soil). Dark edges, joints, stains and worn paint make it real. Markings must meet; no two surfaces at the same height, or they flicker.
- Sound: other echo under a bridge, wind on a bridge, joints that go "tock". Use the existing cues in `scripts/sound.mjs` first. New sounds only CC0 or public domain, with a line in `sounds/source/SOURCES.md`.
- Chance only with `rnd()`, `rr` and `pick`, never inside `sort()`. In shared code take a separate `random(plan.seed ^ ...)` with a new number, so that "Make again" keeps older rides.
- Drawing is free of chance over time: every picture is worked out from the second alone.
- Time per picture may grow by 15% at most in the part with the new road, and not at all in rides without it. Repeated parts (posts, pillars) as `InstancedMesh`.

Build one road completely, prove it, then begin the next.

## Part 4: prove it

1. After each road, at the same time: `npm run traffic -- --try --event NAME -v`, `npm run roads` and `npm run check`.
2. **From above** (seconds, no Chrome): `npm run roads -- --map --event NAME --place PLACE`. Read the picture. Does it look like the real road on a map? "Impossible" must be empty.
3. **From the bike**, one at a time because each starts Chrome: `npm run traffic -- --pictures --spread --event NAME --place PLACE --time day`. Then the same with `--seed 5`, and once at night or in bad weather if it can happen there.
4. Look for: holes in the ground, trees or posts on the road, grass through asphalt, floating or buried pillars, markings that end, flicker, the bike beside its lane, vehicles that drive through something, the mirror and the shadow.
5. A turn must also **feel** right: draw 24 close steps of the sharpest part into the scratchpad and check that camera and lean move evenly.
6. Not good? Try again, at most 3 times. Then take that road out by undoing only your own edits, and say so.
7. At the end, at the same time: `npm run check`, `npm run roads`, `npm run rider`, `npm run traffic -- --try`, `npm run surprise` and `npm run surprise -- --series`. More kinds of road than before, and no hit became more predictable.

Never change the limits in `check-roads.mjs` to get a better result. Correct it only when it measures wrongly, and tell the user.

No whole videos, no deleted videos, no commit, no `npm run hook`. Update `README.md` when files or rules changed.

## Report

Plain, short English. First one sentence: which roads the biker can ride now that were not there before. Then:

| New road | Real example | What the viewer sees | Where | How often |
| --- | --- | --- | --- | --- |

"How often" comes from `npm run roads`. Then the numbers before and after (kinds of road, how much the road turns, ms per picture), what did not work, and what was not looked at in pictures. Say that pictures do not show how smooth a turn feels, and that sounds need the user's ears. End with links to the picture sheet and the map of the best one, which roads are still missing for the next run, and that nothing is committed.
