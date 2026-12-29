---
name: rider-bike
description: Improves how the rider behaves and how the bike looks in the AIFPP bike videos - head, hands, arms, legs, throttle, brake and clutch, sitting position, leaning, and the bike itself with tank, meter, mirrors, handlebar, paint, chrome, gloves and jacket. Use when the user wants the driver or rider to act more human or natural, wants new things the rider does, or wants the bike, hands or clothes to look better or more real.
argument-hint: "[rider | bike | a part such as sleeves | review]"
---

# Rider and bike

Make the rider in `AIFPP/` feel like a person, and the vintage bike look real. Both are in the picture in every second of every video, so a small improvement here counts more than a new scene. Running this skill is the user's permission to change them; do not ask again.

`$ARGUMENTS` may be `rider`, `bike`, one part or idea ("sleeves", "wave to bikers"), or empty: then do both. With the word `review`, or when the user only asks a question, do part 1, give the report with ideas, and change nothing.

Other road users belong to `/road-life`, hits to `/surprise-check`.

## What good looks like

**The rider**
- **Has a reason.** Looks into the mirror before going around somebody, rolls off the throttle before a bend, flexes a hand after a long straight.
- **Moves the whole way.** Head first, then hands, then the bike. A movement starts softly, ends softly, and is never exactly the same twice.
- **Is calm.** Small and rare. The peaceful ride is the main thing; a rider who fidgets all the time is worse than one who sits still.
- **Is safe.** One hand always stays on the bar. No hand leaves it in a bend, while braking, or in the last seconds before a danger. The eyes are away from the road for 4.5 s at most.

**The bike**
- **Is recognised at once** as an old, loved, well-kept motorcycle: metal, paint, leather, with small signs of use.
- **Reacts.** Needle, levers, throttle, cables, springs and reflections follow what happens.
- **Holds up close.** The looks at the fuel and into the mirror enlarge it 3 to 7 times.
- **Stays behind the road.** Nothing new may hide the road or catch the eye more than the view does.

Rules of the user that stay: one vintage bike, always the same one, no logos or real brands. No blood or injuries. Engine and wind are louder than everything else. Sounds must be CC0 or public domain. A different kind of bike or a new main colour only when the user asks for it.

## Part 1: what is there now

Run in `AIFPP/`:

1. **Measure.** `npm run rider` (seconds): what the rider does in 100 videos, how long nothing happens, and movements that are too fast or too long.
2. **Look.** One at a time, because each starts Chrome:
   - `npm run rider -- --pictures --show ride --close` and the same without `--close`
   - `--show start`, `land`, `brake`, `lean`, `fast`, `fuel` or `mirror` for the parts that you may change
   - `--place`, `--time`, `--weather` and `--seed` choose another ride. The same words always give the same ride.
3. Copy the sheets of what you will change to the scratchpad: the next drawing has the same name.
4. **Read the code** before you call something bad: `src/bike.js` (model and `handle`), `pose`, `aim` and "the bike" in `src/main.js`, `head` and `cruise` in `src/story.js`.

Judge each part in the pictures: shape, material, size, light, movement. Name the three that look most like a computer made them.

Seen when this skill was made; check whether it is still so:

| Part | Weakness |
| --- | --- |
| Jacket sleeve | Even folds, like a stack of rings. Real folds are uneven and gather at the elbow and wrist |
| Knees | Smooth balls without seams or folds |
| Braking | One hardly sees the fingers and the lever move, and both hands do the same |
| Throttle | The right hand never turns it |
| Hands | Never leave the bar, also not to greet back |
| Tank | Large and empty: no knee pads, seam or fine wear |
| Meter | Distance and fuel are always the same |
| Start | No key, clutch or gear; the hands only lie there |

## Part 2: choose

- Empty arguments: 3 changes in one run, at least one for the rider and at least one for the bike. `rider` or `bike`: 2 or 3 of that kind.
- First what is wrong in every video, then what is missing, last what is only nice.
- Say in one line for each what you will make, then go on.

Ideas, not a list to finish:

| Rider | Bike |
| --- | --- |
| Lifts the left hand to bikers who greet | Uneven sleeve folds, stitches, a zip at the cuff |
| Rolls the throttle on and off with the speed | Rubber knee pads and a seam on the tank |
| Right fingers brake, left fingers pull the clutch at gear changes | Real distance, and fuel that differs from ride to ride |
| Flexes the left hand after a long straight | Fine scratches, dust or dried mud after an earth road |
| Wipes the tank or meter in rain | Drops on tank, meter and mirrors in rain, snow on the gloves |
| Sits up or leans down with the wind | Needle that trembles, cables that swing on bad roads |
| Looks through the bend before leaning into it | Meter that glows softly at night |
| Pats the tank after a close call | Leather that is worn on the palm and knuckles |

## Part 3: build

**Rider**
- Behaviour is decided in `src/story.js` and drawn in `src/main.js`. Make a curve or a list there (such as `ride.hand`), give it to `bike.handle`, and keep the drawing free of chance: every picture is worked out from the second alone, because pictures can be drawn in any order.
- Head: `head`, fast to check something, slow for a view. Never set the camera directly.
- Put everything new that the rider does into `ride.habits` as `{ name, from, to }`. `npm run rider` then counts it, and `--pictures --habit "NAME"` draws it. Create the list with the other fields of `ride` if it is not there yet.
- Chance only with `rnd()`, `rr` and `pick`, never inside `sort()`. In `cruise` and other shared code take a separate `random(plan.seed ^ ...)` with a new number, as `habit` and `luck` do, so that "Make again" keeps older rides.
- A new habit also happens in calm riding and mostly without a danger after it, so that it does not become a sign of an accident.
- If a hand leaves the bar: it hangs on `wristJoint`, and hand and sleeve are separate solids. Move the arm as one from the shoulder, keep the grip and lever where they are, and look at the elbow for holes.

**Bike**
- Units are metres, and the eye is at 0,0,0. What turns with the bars hangs on `H`, the rest on `B`.
- Use what is there: `solid` with `capsule`, `box`, `smin` and `smax` for soft shapes, `tube` for bars and cables, `canvas` for drawn faces, `withScan` for leather and metal.
- Do not call `rnd()` or `rr()` from `kit.js` more often than now in `bike.js`: traffic is built after it with the same numbers and would change. Take a separate fixed row of numbers.
- Materials decide more than detail: roughness, small unevenness and dark edges (`ao`) before new parts.
- The model is built once for each video, but it is drawn 1,700 to 3,600 times. The time in the line "ms per picture" may grow by 10% at most.

Improving: change one thing at a time and keep what works.

## Part 4: prove it

1. After each change, draw the same sheets with the same words as before, close and whole, and put them beside the old ones. Better at first sight? No holes, no part inside another, nothing that flickers from picture to picture, the road still free?
2. A movement: draw it with `--habit` or `--show`. Can one see in eight pictures what the rider does, without being told?
3. Then one sheet at night and one in rain, for everything that changed its material or light.
4. Not good? Try again, at most 3 times. Then take it out by undoing only your own edits, and say so.
5. At the end, at the same time: `npm run check`, `npm run rider`, `npm run surprise` and `npm run surprise -- --series`. More different things than before, no movement too fast or too long, and no hit became more predictable.

Never change the limits in `check-rider.mjs` to get a better result. Correct it only when it measures wrongly, and tell the user.

Run `git status` before the first change and keep the user's own unsaved work. No whole videos, no deleted videos, no commit. Do not run `npm run hook` yourself: it replaces the opening title. When the bike changed, say that the title still shows the old one and how to make it again. Update `README.md` when files or rules changed.

## Report

Plain, short English. First one sentence: what is better now. Then:

| Part | Before | Now | When one sees it |
| --- | --- | --- | --- |

For new habits, "when one sees it" is the share of videos from `npm run rider`. Then the numbers before and after (different things in one video, longest time with nothing, ms per picture), what did not work, and what was not looked at in pictures. Say that eight pictures show the poses but not how smooth a movement feels, and that sounds need the user's ears. End with links to the sheet before and after of the best change, two ideas for the next run, and that nothing is committed.
