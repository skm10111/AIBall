---
name: surprise-check
description: Finds the weak hit scenes (last accidents) of the AIFPP bike videos, where the viewer sees the hit coming or cannot understand it, and changes them into real surprises. Use when the user asks whether hits, crashes, endings or accidents are predictable, surprising or too obvious, and after adding or changing an ending or incident in AIFPP.
argument-hint: "[ending name, or empty for all] [review = only report, change nothing]"
---

# Surprise check

Judge every hit scene in `AIFPP/` as a first-time viewer, and as a regular viewer who has seen 20 of these videos. Then fix the weak ones and prove that they became better. Running this skill is the user's permission to change the scenes; do not ask again.

`$ARGUMENTS` may name one ending (keys of `ENDINGS` in `AIFPP/src/places.js`). Empty means all. With the word `review`, or when the user only asks a question about the scenes, do part 1 and the report, and change nothing.

## What a good hit is

- The danger is clear about 0.25 to 1.5 s before it goes wrong: long enough to understand it, too short to expect it.
- Before that the viewer is calm, or looks at something else, or fears the wrong thing.
- After the hit the viewer understands what happened. "Where did that come from?" is good, "what was that?" is not.
- A tense mood (fog, dark tunnel) is fine if it does not tell what will happen.
- The same sign must not always end in a crash, or regular viewers learn it.

Rules of the user that stay: the peaceful ride comes first; no blood, fire or crash detail; people and dogs are never hit; the hit cuts to black at once.

## Part 1: find the weak scenes

Run in `AIFPP/`. Steps 1 and 2 are independent: run them at the same time, in one tool call.

1. **Measure.** `npm run surprise -- -v` (about 20 s), or `npm run surprise -- --ending NAME -v`.
   It lists each version with the seconds from the first clear sign to the moment it goes wrong:
   under 0.25 TOO SUDDEN, to 1.5 SURPRISE, to 2.5 BORDERLINE, above PREDICTABLE.
2. **Learned signs.** `npm run surprise -- --series` (about 10 s). It shows how often a sign, such as a look at the fuel, is followed by the last accident. Above about 60% a regular viewer can learn it. Leave out the sounds of the accident itself (`skid-long`, `splash`, `thump`, `horn-front` in the last second): they are part of the hit, not a warning.
3. **Look.** `npm run surprise -- --ending NAME --twist VERSION --pictures` draws the last 5 s as one sheet (up to a minute each) and prints its path. Read the picture. One at a time, because each starts Chrome and loads the graphics chip.
   - One ending: always draw it.
   - All endings: draw every PREDICTABLE and TOO SUDDEN one. BORDERLINE ones only when the scene code gives a reason for doubt; say which were not looked at.
   - Copy the sheet of a scene that you will change to the scratchpad first: the next drawing has the same name.
4. **Read the scene** in `src/story.js` (`endings`) or `src/incidents.js` before you call it bad. The script estimates how far one can see and does not know intentions.
5. **Judge.** For each scene that you looked at, answer:
   - What does the viewer expect 3 s before? 1 s before?
   - Which sign comes first, and is it needed?
   - Is there a false lead, and does it work?
   - Is the danger recognisable in the 0.8 and 0.4 s pictures?

## Where the script can be wrong

- `train`: the race against the train is the story, so the train is meant to be seen. Ask whether the way it ends is a surprise.
- `dog`, `herd`, `between-trucks`: a visible danger can still surprise by how it ends.
- `boxes`, `logs`: the loaded truck is in view long before. The script does not count it; judge it in the pictures.
- Second-danger versions (`second`, `few`): the first danger is a trick, so only the last 1.1 s are measured.
- It cannot hear. Say that loudness and feeling need the user's ears.

## Part 2: make them surprising

Fix a scene only when part 1 showed a real weakness in the pictures or the code, not because of the number alone. Leave good scenes as they are. Run `git status` and `git diff` first, so that the user's own unsaved changes are kept.

Order: learned signs first (they help many scenes at once), then TOO SUDDEN, then PREDICTABLE, then BORDERLINE.

Choose the smallest change that works:

- **Hide it:** behind a truck, a bend or a hill, in the dark, or while the eyes are elsewhere.
- **Later:** the danger begins to move, fall or appear later. Remove or delay a sound or a sign that comes too early.
- **False lead:** the viewer watches one thing, and the hit comes from another.
- **Learned sign:** let the same sign pass harmlessly in calm riding (`cruise` in `src/story.js`) or in other events. Do not simply remove it from the hits. Keep it rare enough that the ride stays peaceful.
- **Too sudden:** 0.2 to 0.4 s more to see it, or a clearer shape, light or sound.

Rules for the change:

- Change the crash version (`crash` true, or its twist). The version in which the rider gets through keeps working as before.
- It must be possible: vehicles drive like real ones, nothing appears out of nowhere, and it fits the place and weather.
- Not the same trick everywhere. Two scenes with the same surprise make both weaker, and more looks at the fuel before a crash make the learned sign worse.
- Chance only with `rnd()`, `rr` and `pick`, never inside `sort()`. More draws in shared code change the rest of older rides under "Make again"; use a separate `random(plan.seed ^ ...)` there, as `mood` does.
- Never change the limits or the lists in `check-surprise.mjs` to get a better verdict. Correct it only when it measures wrongly, and tell the user.

## Part 3: prove it

1. After each scene, at the same time: `npm run check` and `npm run surprise -- --ending NAME -v`.
2. Draw the sheet again and compare it with the one from before. The hit must be a surprise **and** still be understood.
3. Not better? Try another way, at most 3 times. Then put that scene back by undoing only your own edits, and say so.
4. At the end, at the same time: `npm run check`, `npm run surprise` and `npm run surprise -- --series`. A scene that was good before must not be worse now.

Do not render whole videos, delete videos or commit. If endings or their rules changed, update `AIFPP/README.md`.

## Report

Plain, short English. First one sentence with the overall answer and the numbers. Then:

| Scene | Before | What gave it away | What I changed | Now |
| --- | --- | --- | --- | --- |

Verdicts: **Great surprise**, **Okay**, **Predictable**, **Too sudden**. List the ones that need work first; name the good ones in one line. Then the learned signs, before and after in percent. Say what was left as it is and why, what did not work, and which verdicts rest on numbers only. End with which scene the user should watch first, and that nothing is committed.

In `review` mode the last two columns become one: the suggested fix.
