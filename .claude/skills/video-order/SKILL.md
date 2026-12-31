---
name: video-order
description: Decides which AIFPP bike videos are made first, instead of leaving it to chance - writes the list of the next videos (kind, intro, place, time of day, weather, last accident) from the audience numbers and from what was shown before. Use when the user asks what to make or post next, wants an order, plan, queue or schedule of videos, gives new views, likes or stay numbers, or says that videos should not be random.
argument-hint: "[new audience numbers, a wish for the order, a number of videos, or review]"
---

# Video order

Decide what the next videos of `AIFPP/` are. "Create video" then takes the first line of the list when the user chose nothing. Running this skill is the user's permission to write a new list; do not ask again.

`$ARGUMENTS` may be new audience numbers ("the goat one got 800 views, 45%"), a wish ("two night videos first"), a number of videos, or empty. With the word `review`, or when the user only asks a question, do part 1, say what you would change, and change nothing.

New intros belong to `/video-intro`. This skill makes no videos and starts nothing by itself.

## How it works

This is built (`scripts/order.mjs`); do not build a second one:

- The list is `data/order.json`. One line: `kind`, `intro`, `ending`, `place`, `time`, `weather`. What is left out is chosen by chance.
- **Kinds** (`KINDS`): `test` (short and bright, about 50 to 65 s: no accident on the way, no joke, no menu, always a hit), `funny` (with the funny moment whose turn it is), `bright`, `night`, `rough` (rain, storm, snow), `road` (interchange or hairpins, about 90 s, once in 8). The others have about 50 to 85 s.
- **The first 4 videos with an intro are a test.** They are alike in length and light and differ in the intro, so that their numbers tell something about it. After them the kinds take turns (`TURN`).
- Inside a kind, first comes the intro that was not shown for the longest time, then what the audience liked (place, time, weather, intro) and what looks different from the video before. A number counts as much as its views, so 40 views decide nothing.
- From video 5 on, about every second video ends with the game menu (`menu` in `data/history.json`). To judge it, compare at least 4 with and 4 without.
- The old rules stay: endings, places and jokes do not come back too early.
- Only a finished video takes its line away. A choice on the page or in the command always wins, and leaves the list as it is. An empty list fills itself.
- **What the numbers mean** (`GOAL`, YouTube, percent who stayed, 4 videos with 500 views together): 46 or more: the intros work. 41 to 45: make 4 more. Below 41: another kind of beginning. The videos before the intros had about 39.

## Part 1: what is there now

Run in `AIFPP/`, at the same time in one tool call: `npm run order`, `npm run intro`, `git status`. Read `data/audience.json` and the last lines of `data/history.json`.

## Part 2: new numbers

When the user gives numbers:

1. Find the video in `data/history.json`: by the place, light, intro or date that the user names. Two could be meant? Then ask which one.
2. Add a new entry to `numbers` of that video in `data/audience.json`, with today's date in `noted`. **Never overwrite or delete an older one, never guess.** Not told is `null`. A new video needs its own block; copy the facts from the history, with `opening` ("intro: truck-tv").
3. YouTube tells how many **stayed**, Instagram how many **skipped**. Do not mix them. The order uses YouTube; name the Instagram numbers beside it.

## Part 3: the order

1. `npm run order -- --new` (`--count 12` for another number, 10 is usual). The same videos and numbers always give the same list.
2. Read it as a viewer of the channel who sees them one after the other. Two alike in a row? Too much of one light?
3. A wish of the user comes first: change lines in `data/order.json` by hand, only with names from `src/places.js`.
4. Keep the test together. Do not put a long, dark or wet video between the 4 test videos, unless the user wants it.
5. `npm run order` again: every line must be possible, and nothing may come back too early. Repair what it names.

Change `TURN`, `FIRST` or `GOAL` in `scripts/order.mjs` only when the numbers of at least 8 videos or the user give a reason, and tell the user. Never change `GOAL` to make a result look better.

Chance again: `npm run order -- --off`, and back with `--on`. Only when the user wants it.

No videos, no deleted videos, no commit, no scheduler. Update `README.md` when rules changed.

## Report

Plain, short English. First one sentence: which video comes first, and why. Then:

| | Kind | Beginning | Place and light | Why now |
| --- | --- | --- | --- | --- |

Then: what the numbers say so far, and honestly how sure that is (few views, and place, light, length and intro change at the same time). Which numbers the user should note, and after how many videos one can judge. End with how to start: press "Create video" without choosing anything, or `npm run create`. Say that nothing is committed.
