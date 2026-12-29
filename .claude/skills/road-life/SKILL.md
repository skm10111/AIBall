---
name: road-life
description: Adds new meetings with other road users to the AIFPP bike videos, and improves the existing ones, so that the rider sees different things on the road and beside it - cars, bikes, trucks, buses, tractors that pass, follow, wave, turn off or stand there. Use when the user wants more or better traffic, other cars or bikes, interactions, things to see on the ride, or says that rides look the same or empty.
argument-hint: "[what to add or improve, or empty to choose] [review = only report, change nothing]"
---

# Road life

Make the ride in `AIFPP/` feel alive: the rider meets other people on the road, and not the same ones in every video. Running this skill is the user's permission to add and change these meetings; do not ask again.

`$ARGUMENTS` may name an idea ("a group of bikers"), an existing moment (`overtaken`), or be empty: then choose yourself. With the word `review`, or when the user only asks a question, do part 1, give the report with ideas, and change nothing.

This skill is about harmless meetings. Hits and near accidents belong to `/surprise-check`.

## What a good meeting is

- **It is a small story.** Somebody comes, does something, and goes: the biker comes up in the mirror, rides beside us, nods, and pulls away. Only driving past is background.
- **The rider takes part.** A look, a little room made, a short horn, a changed speed.
- **It is seen in time.** First far away or in the mirror, then near, then gone. At least 2 s in view, except for something that is meant to be a flash.
- **It belongs there.** Tractor in the countryside, camper on the coast, snow plough in the snow, old bus in the Himalaya.
- **It has versions.** Number, colour, vehicle, side and timing change by chance.
- **It is calm.** The peaceful ride is the main thing, so most meetings are gentle and long quiet stretches stay.

Rules of the user that stay: generic country, no city streets, traffic drives on the right, one vintage bike, no logos or real brands, nobody is hit. Engine and wind are louder than everything else. Sounds must be CC0 or public domain.

## Part 1: what is there now

Run in `AIFPP/`, both at the same time in one tool call (seconds each):

- `npm run traffic`: what 150 videos show, how often, and how long the road is empty.
- `npm run traffic -- --try`: builds every moment in every place. WEAK means that many rides have a mistake; the planner then tries again, so that moment is only seen less often. Repair it when you work on it.

Then draw the existing moments that you may improve, one at a time, because each starts Chrome:
`npm run traffic -- --pictures --event NAME --place PLACE --time day`. Read the sheet. Copy it to the scratchpad before you change that moment.

Look for: a kind of vehicle or behaviour that is missing, one that is in most videos, a meeting that is over before one sees it, vehicles that all look alike, places with nothing of their own.

## Part 2: choose

- Empty arguments: 3 changes in one run, at least one new and at least one improved. Few and good is better than many.
- Pick them so that they differ from each other in who, where and what happens: on the road, in the mirror, coming towards us, beside the road.
- Say in one line for each what you will make, then go on.

Ideas, not a list to finish:

| Who | What happens | Where |
| --- | --- | --- |
| Another vintage bike | comes towards us, the rider lifts a hand | everywhere |
| Group of bikers | overtakes one by one, the last one nods | coast, desert, alps |
| Slow tractor with a trailer | we follow it a little, it turns off into a field | countryside |
| Old bus with luggage on the roof | climbs slowly, lets us pass with its indicator | himalaya |
| Camper van | stands at a viewpoint, somebody looks at the sea | coast, alps |
| Snow plough | comes towards us, throws snow aside | snow-mountain |
| Convoy of trucks | several in a row, the wind pushes each time | highways, desert |
| Car with a broken engine | hazard lights at the side, the driver waves | everywhere |
| Car that follows us | stays in the mirror for a while, then turns off | everywhere |
| Train far away | runs along the horizon | open land |
| Cyclist, horse rider | we give much room | countryside, forest |

## Part 3: build

There are two layers. Use the right one:

- **A moment**: a story with its own time. A line in `MOMENTS` in `src/places.js` and a function of the same name in `events` in `src/story.js` that returns its length in seconds. Use `at` for a place, `times`, `weathers`, `land`, `roads` and `notWith` so that it fits. `wild: true` only for loud and fast ones. Never `scare`: that is for false alarms.
- **Background**: `cruise` in `src/story.js`, for people who only come past or stand there. The wide road has its own traffic at the end of `makeRide`.

How to:

- `add(kind, spec)` puts somebody on the road. `ahead` is for vehicles that go our way (gap in metres at each second), `oncoming` for the other direction. Copy the pattern of a moment that is alike.
- A new vehicle: a model in `src/traffic.js` or `src/special.js` that faces -z, its name in `buildVehicle`, and its size in `LENGTH` and `HALF` in `src/story.js`. Use the shared helpers (`wheel`, `shadowUnder`, `mat`, `glass`, `chrome`). Changing the van or truck (roof box, trailer, colour, load) is often enough.
- People: `person` in `src/things.js`. A wave needs an arm that moves in `userData.act`.
- Sound: cues in `scripts/sound.mjs`. Use the existing ones with another `rate`, `gain` and time first. A new sound must be CC0 or public domain, with its line in `sounds/source/SOURCES.md`.
- The rider's look: `head`. Fast to check something, slow for a nice view.
- Chance only with `rnd()`, `rr` and `pick`, never inside `sort()`. In `cruise` and other shared code take a separate `random(plan.seed ^ ...)`, as `mood` and `habit` do, so that "Make again" keeps older rides.
- A look at the fuel or into the mirror must not become a sign of an accident, and a new meeting must not look like the beginning of one of the hits every time.

Improving: keep what works and change one thing at a time, for example seen earlier, longer beside us, a reaction, more versions. Leave the moments that are already good.

## Part 4: prove it

1. After each one, at the same time: `npm run traffic -- --try --event NAME -v` and `npm run check`.
2. Draw its sheet in a place where it fits, by day. Is it easy to recognise, does it point where it drives, does it stand on the ground, is it seen long enough? Then once at night or in bad weather, if it can happen there.
3. Not good? Try again, at most 3 times. Then take it out by undoing only your own edits, and say so.
4. At the end, at the same time: `npm run check`, `npm run traffic`, `npm run traffic -- --try`, `npm run surprise` and `npm run surprise -- --series`. More variety than before, still long quiet stretches, and no hit became more predictable.

Run `git status` before the first change and keep the user's own unsaved work. No whole videos, no deleted videos, no commit. Update the lists in `README.md` when files or rules changed.

## Report

Plain, short English. First one sentence: what the rider can meet now that was not there before. Then:

| Meeting | New or improved | What the viewer sees | Where | How often |
| --- | --- | --- | --- | --- |

"How often" comes from `npm run traffic`. Then the numbers before and after (road users in one video, different kinds, longest empty time), what did not work, and what was not looked at in pictures. Say that sounds need the user's ears. End with a link to the picture sheet of the best new one (a video with one chosen meeting cannot be ordered, chance picks them), two ideas for the next run, and that nothing is committed.
