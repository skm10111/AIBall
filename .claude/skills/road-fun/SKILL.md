---
name: road-fun
description: Adds funny moments to the AIFPP bike videos, with ideas from the internet - a cyclist who overtakes at 80 km/h, odd vehicles, animals, silly signs. Each one has its own chance in percent, none repeats before all were shown, and every round has a new order. Use when the user wants something funny, a joke, humour, viral or crazy things on the road, or wants to change how often funny things appear.
argument-hint: "[an idea | name of a funny moment | review | empty]"
---

# Road fun

Put funny things on the road in `AIFPP/`. The ride stays calm and real, and then something happens that makes the viewer smile. Running this skill is the user's permission to add them; do not ask again.

`$ARGUMENTS` may be an idea in the user's own words, the name of one in `FUNNY` ("cyclist") to improve it, or empty: then find new ones yourself. With the word `review`, or when the user only asks a question, do part 1, give the report with ideas, and change nothing.

Normal traffic belongs to `/road-life`, hits to `/surprise-check`, roads to `/road-builder`.

## What is funny here

- **One clear joke.** The viewer understands it in 2 seconds, without sound and without text to read.
- **It is wrong in one point only.** An ordinary person on a city bicycle, but at 80 km/h. Everything else is real: light, size, road, how it moves.
- **It has steps.** First a small sign (a bell), then we see it, then it gets worse, then an end. The cyclist: bell, mirror, he is beside us, the meter shows 80, he pedals faster, we give full speed, he is gone.
- **The rider reacts** as a person would: looks twice, checks the meter, tries, gives up, shakes the head. That is half of the joke.
- **Nobody is hurt and nobody is laughed at.** No joke about a body, sex, age, religion, country or poverty. The other one is often the winner, we are the loser.
- **It is short:** 6 to 18 s, and the road is calm before and after it.

Rules of the user that stay: generic country, no city streets, traffic on the right, invented names, no logos or real brands, no film or cartoon figures, no real people. People and dogs are never hit. No blood. One vintage bike. A joke is never the beginning of an accident and must not look like one of the hits.

## How they are chosen

This is built and works by itself; do not build a second one:

- `FUNNY` in `src/places.js` has one line for each: `name`, `chance`, `from`, and where it fits (`roads`, `at`, `land`, `times`, `weathers`, `notWith`, as in `MOMENTS`).
- **Chance.** `chance: 40` means: when it is the turn of this one, 40 of 100 videos show it. Usual: 40; very loud or strange ones 20 to 25. The user may ask for another number.
- **No repeat.** All of them make one round. None comes back before every other one was shown. `jokeRound` reads this from the finished videos in `data/history.json`.
- **New order.** Every round has another order than the one before.
- At most one in a video, in the place of an ordinary moment, so videos do not get longer.
- A new one joins the round that is running.
- One that fits only rare places or weather holds up the whole round. **Each must fit at least 4 of the 9 places**, and by day.
- To see one for certain: `npm run create -- --funny NAME`. That is for the user; do not make whole videos yourself.

## Part 1: what is there now

Run in `AIFPP/`, all at the same time in one tool call:

- `npm run funny`: how often each one comes, whether the rules hold, and what the user's own videos have shown in this round.
- `npm run traffic -- --try` and `npm run check`; keep the output to compare with the end.
- `git status`, to keep the user's own unsaved work.

## Part 2: find ideas

1. The user's own idea comes first. Build that joke as told; add only what makes it clearer.
2. Otherwise search the web: funny dashcam moments, strange vehicles, animals on the road, funny road signs, jokes of bikers. Two or three searches are enough. Never write anything about the user or the project into a search.
3. Take only the **idea**. No download of pictures, videos or sounds, and no copying of real signs, brands or people. Keep the link for `from`.
4. Choose 3 for one run (a user's idea counts as one). They must differ in who, where and how: one beside us, one in front, one at the roadside.
5. Say in one line for each: what happens, and why it is funny. Then go on.

Built so far, do not build them again: **cyclist** (80 km/h), **cow-car** (cow in an open car), **sofa** (newspaper, lamp, tea), **ducks** (a row that stares), **bathtub** (rubber duck as the horn, soap bubbles), **scarecrow** (waves at the second look, stiff again in the mirror), **hay** (tiny three-wheeler, front wheel in the air), **goat** (on the cab, eats the cabbages, the driver greets), **runner** (water, watch, later exercises at the road), **bus-stop** (sheep in a row, we are not the bus), **snowman** (wants a lift in the sun, later waves from an open car), **rowboat** (rows on the road, looks at us, leaves us behind), **piano** (pianist on a small truck, the sheets fly away).

Ideas, not a list to finish:

| Idea | The joke |
| --- | --- |
| Sheep in charge | A sheep stands in the road, looks at us, and does not care about the horn |
| Signs that talk | "SLOW", then "SLOWER", then "TOO SLOW" |
| Snail with a number | A sign "RACE TODAY", then a snail with a start number |
| Washing | A car with a clothes line on the roof, and a shirt flies at us |
| Wheel | A single wheel overtakes us; later a car on three wheels stands there |

## Part 3: build

- A line in `FUNNY`, and a function of the same name in `events` in `src/story.js` that returns its length in seconds. `cyclist` is the example.
- Models go into `src/funny.js`. They face -z, their name goes into `buildVehicle` in `src/traffic.js` and their size into `LENGTH` and `HALF` in `src/story.js`. Use `link` and `joint` for arms and legs, and `solid`, `person`, `cow` and the other models that exist. Three versions of colours or clothes.
- Something small in a group (`ducks`) is one model with a function `at(i, t)`; the story, the model and `problemsOf` all use it, so that none is ever touched.
- `trail` lets small things (bubbles, straw) fly behind a vehicle and stay in the air.
- The words `side`, `turn`, `spin`, `hop`, `twist`, `swing` and `y` in a spec already mean something in `place` in `src/main.js`; do not use them for something else, or the model is not drawn.
- A look of more than `yaw` 0.9 to the right shows the end of our sleeve.
- `face`, `cowHead` and `cached` save work for the next person or animal.
- What moves by itself is worked out in `userData.act(t)` from the second alone, never from the picture before.
- **It must be in the picture.** The picture is high and narrow. Beside us means 3 m in front of us (`ahead` gap about 3), with a look of `yaw` 0.65; at a gap of 1 one sees only half of it.
- The rider: `head` and `lookAway` for looks, `at('speed', ...)`, `at('x', ...)`. The meter: `{ yaw: 0, pitch: -0.42, zoom: 3.6 }`. The eyes are away from the road for 4.5 s at most.
- Keep the place free: `ride.busy.push`, `ride.straights.push`, `ride.level.push` over the whole moment.
- Sound helps a joke: a bell, a horn, a moo. Use what exists, or make it from tones in `made` in `scripts/sound.mjs`. New recordings only CC0 or public domain, with a line in `sounds/source/SOURCES.md`.
- Chance only with `rnd()`, `rr` and `pick` inside the new function, never inside `sort()`. Old rides must stay the same under "Make again".
- Do not touch `chance` of the others, unless the user asks.

Build one completely, prove it, then begin the next.

## Part 4: prove it

1. After each one, at the same time: `npm run traffic -- --try --event NAME -v`, `npm run funny` and `npm run check`.
2. Draw it, one at a time because each starts Chrome: `npm run traffic -- --pictures --spread --event NAME --place PLACE --time day`, then another place with `--seed 5`, and sunset, night or bad weather if it can happen there.
3. Look at the sheet as somebody who knows nothing: is the joke clear? Is the funny part large, whole and in the middle? Does it stand on the ground? Is something floating or cut off? Does the rider react?
4. Too dark at night? Then allow only `times: ['day', 'sunset']`.
5. Not funny or not clear? Change one thing and draw again, at most 3 times. Then take it out by undoing only your own edits, and say so.
6. At the end, at the same time: `npm run funny`, `npm run check`, `npm run rider`, `npm run traffic -- --try`, `npm run surprise` and `npm run surprise -- --series`. No rule broken, no hit more predictable, and a joke is not a sign of an accident.

Never change the limits in the check scripts to get a better result. Correct one only when it measures wrongly, and tell the user.

No whole videos, no deleted videos, no commit, no `npm run hook`, no second copy of the project. Update `README.md` when files or rules changed.

## Report

Plain, short English. First one sentence: what funny thing the viewer can see now. Then:

| Funny moment | What happens | Where it comes from | Where it fits | Chance |
| --- | --- | --- | --- | --- |

Then: how many are in the round, how many of 100 videos have one, what did not work, and what was not looked at. Say that the user must judge whether it is funny in motion, and that sounds need the user's ears. Give the command to see it for certain. End with a link to the best sheet, three ideas for the next run, and that nothing is committed.
