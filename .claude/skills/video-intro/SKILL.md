---
name: video-intro
description: Adds new intros to the AIFPP bike videos - the first 3 seconds, in which the bike already rides and the words "Can you guess how it ends?" are a part of the world, such as a television in a truck, a leaflet on the visor or a banner behind a plane. Every run adds up to 3 new ones or improves weak ones. Use when the user wants new, more or better intros, openings, beginnings, hooks or titles, or says that viewers swipe away at the start.
argument-hint: "[an idea, the name of an intro, or review]"
---

# Video intro

Make the first 3 seconds of the videos in `AIFPP/` so strange and clear that people stay. Running this skill is the user's permission to add intros; do not ask again.

`$ARGUMENTS` may be an idea in the user's own words, the name of one in `INTROS` ("plane") to improve it, or empty: then find new ones yourself. With the word `review`, or when the user only asks a question, do part 1, give the report with ideas, and change nothing.

Which video is made first belongs to `/video-order`, jokes on the way to `/road-fun`, hits to `/surprise-check`.

## What a good intro is

- **The bike already rides** in the first picture. No key, no start, no black, no empty road.
- **The first picture is strange by itself.** Somebody who sees only that one, without sound, wants to know more.
- **The words are a thing in the world**, never letters laid over the picture. They always say "Can you guess how it ends?" (`WORDS` in `src/intros.js`).
- **They can be read at once:** large at second 0 or 0.5, for about 2 seconds, at least half as wide as the picture.
- **Then something happens to them:** the door falls, the goat eats them, the hand takes them away. By second 4 they are gone, and the view is free.
- **It is no accident**, and does not look like the beginning of one. A thing that falls towards us does.
- **A voice only where something can speak**, such as a television. Otherwise the sound of the thing itself.

Rules of the user that stay: generic country, no city streets, traffic on the right, invented names, no logos or real brands, no real people, no film or cartoon figures, one vintage bike. People and dogs are never hit. The palm wipes, never the back of the hand. Engine first, then environment, then music.

## How they are chosen

This is built; do not build a second one:

- `INTROS` in `src/places.js` has one line for each: `name`, and where it fits (`roads`, `times`, `weathers`, `at`, `land`).
- `nextIntro` in `src/planner.js` takes the one that was not shown for the longest time. None comes back before all others that fit were shown. A new one is therefore shown soon.
- Every place, time and weather needs at least two. Night, rain and snow have the fewest.
- One for certain: `npm run create -- --intro NAME`. That is for the user; make no whole videos yourself.

## Part 1: what is there now

Run in `AIFPP/`, at the same time in one tool call:

- `npm run intro`: how often each one comes, where it fits, and whether the rules hold.
- `npm run intro -- --try`: does each one work in every place, time and weather?
- `npm run order`: what the audience numbers say about the intros, if there are any.
- `git status`, to keep the user's own unsaved work.

What the audience liked decides more than taste: make more like those that people stayed for. With fewer than 500 views together, a number is no proof; say so.

## Part 2: find ideas

1. The user's own idea comes first. Build it as told. If a part cannot work, change only that part, and tell the user why.
2. Otherwise think first, then two or three web searches: strange things on roads, clever outdoor advertising, first seconds of videos that people do not skip. Never write anything about the user or the project into a search. Take only the idea: no download, no real signs or brands.
3. Choose up to 3 for one run (a user's idea counts as one). They must differ in who shows the words, where, and what happens to them. At least one fits where intros are few.
4. Say in one line for each: what one sees at second 0, and what happens to the words. Then go on.

Built so far, do not build them again: **truck-tv**, **billboard**, **leaflets**, **hungry-goat**, **jacket**, **old-bus**, **plane**, **scarecrow**, **road-lights**, **drones**, **foggy-visor**, **snowy-van**, **mirror**. Check `INTROS` for newer ones.

Ideas, not a list to finish:

| Idea | At second 0 | Then |
| --- | --- | --- |
| Sheep trailer | Sheep look at us, each has a part of the words on its wool | They all turn round |
| Truck at night | Dark; our headlight falls on a truck, and the words shine back | It turns off its lights and is gone |
| Painted road | Huge words on the asphalt come towards us | We ride over them |
| Snow plough | The words are in the wall of snow beside the road | The plough takes them away |
| Hay bales | A row of bales, one letter group on each | The last one rolls away |
| Kite or balloon | It hangs low over the road with the words | The wind takes it |
| Washing line | Shirts with the words between two poles | One flies off |
| Hitchhiker | Somebody holds a cardboard sign | The other side says "Too late" |

## Part 3: build

- A line in `INTROS`, and a function of the same name in `makeIntroScenes` in `src/intros.js`. `truck-tv` is the example for something in front of us, `plane` for something in the air, `leaflets` for something on the visor.
- **Everything ends before second 8** (`RIDING` in `src/story.js`): the ride after it must not change. Something larger that stays behind may stay in the mirror.
- The model goes into `src/intro-models.js`, its name into `buildVehicle` in `src/traffic.js`, its size into `LENGTH` and `HALF` in `src/story.js`. It faces -z; the words look back to +z. `write` draws them; `readable` gives them a little light of their own, so that the sun does not decide.
- **Size.** At distance `d` with zoom `z` the picture is 1.086 × d / z metres wide. A board of 2.3 m at 6.5 m needs zoom 1.8.
- Thin letters are lost on a phone: use `bold` for handwriting.
- Our headlight glares on anything near at night, in rain and in snow: `dim(second)` lowers it.
- Helpers: `near` (exact gap), `first` (first look), `pass` (around a slow vehicle and back), `friend` (a biker greets afterwards). A board at the roadside needs `ride.straights` and `ride.level`.
- Sound: cues in `scripts/sound.mjs`. Existing ones first, then tones. New recordings only CC0 or public domain, with a line in `sounds/source/SOURCES.md`.
- What moves by itself is worked out in `userData.act(t)` from the second alone. Chance only with the `rnd` and `pick` that the scene gets, `dice(i)` in models.
- Old rides must stay the same under "Make again".

Build one completely, prove it, then begin the next.

## Part 4: prove it

1. `npm run intro -- --try --intro NAME`.
2. Draw it, one at a time because each starts Chrome: `npm run intro -- --pictures --intro NAME --place PLACE --time day`. Then in the hardest light in which it can come: night, rain or snow.
3. Look at the sheet as somebody who swipes: is the first picture strange? Can one read all the words in the second one? Is something cut off, covered, floating or too bright? Are the words gone, and is the road free at second 4?
4. Not good? Change one thing and draw again, at most 3 times. Then take it out by undoing only your own edits, and say so.
5. At the end, at the same time: `npm run intro`, `npm run intro -- --try`, `npm run check`, `npm run rider`, `npm run order`.

Never change the limits in the check scripts to get a better result. Correct one only when it measures wrongly, and tell the user.

No whole videos, no deleted videos, no commit, no `npm run hook`, no second copy of the project. Update `README.md`, and the list "Built so far" in this file.

## Report

Plain, short English. First one sentence: what new beginnings there are. Then:

| Intro | At second 0 | What happens to the words | Where it fits |
| --- | --- | --- | --- |

Then: how many there are now, what did not work, and what was not looked at. Say that sounds need the user's ears, and that only viewers can tell whether an intro works. Give the command to see one for certain. End with a link to the best sheet, three ideas for the next run, and that nothing is committed.
