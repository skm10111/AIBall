---
name: tidy-up
description: Cleans the AIFPP bike video project - deletes temporary files, test pictures (stills) and old Chrome profiles, removes unused code and simplifies messy code, and makes the drawing of each picture faster without changing how the videos look. Use when the user wants to clean up, free disk space, remove temp files or stills, refactor or improve the code, or says that making a video or picture takes too long.
argument-hint: "[clean | code | speed | review]"
---

# Tidy up

Keep `AIFPP/` small, simple and fast. The videos must look and sound the same afterwards. Running this skill is the user's permission to delete what `npm run clean` lists and to change the code; do not ask again.

`$ARGUMENTS` may be `clean`, `code` or `speed`: then do only that part. Empty: all three, in this order. With the word `review`, or when the user only asks a question, measure and report, and delete and change nothing.

Only `AIFPP/`. The sibling `AIBall/` is finished and holds private keys and upload data: do not clean or change it.

## Rules

- **Never delete** finished videos (`output/ride-*.mp4`), `data/`, `hook/`, `sounds/`, `textures/` or anything that `clean` calls unknown. Name them in the report and let the user decide.
- **Never make a second copy of the project** or a new project folder, also not for a comparison. The user does not want that. "Before" is a set of pictures, and git has the old code.
- **Same look.** No lower picture size, fewer samples, weaker shadows, shorter blur, less grass or lower JPEG quality only to be faster. Such an idea goes into the report as a choice for the user, with the milliseconds it would save.
- **Same rides.** "Make again" must give the same ride. So never change the number or order of `rnd()`, `rr` and `pick` calls, in the story or in the models.
- **The pause is wanted.** After each picture the program rests to keep the computer cool (`keepCool`). It is not waste. The user can choose `--power normal` or `full`.
- No commit, no push, no whole videos, no `npm run hook`.

## Part 1: clean

Run in `AIFPP/`:

1. `npm run clean` only lists. Read the list. Something there that is not a picture, a log, a half-made video or a Chrome profile? Then look at it first.
2. `npm run clean -- --yes` deletes it. It refuses while pictures are being drawn. It keeps picture sheets of the last 24 hours, because the last report may link to them; add `--all` only when the user wants every still gone.
3. Never delete by hand with patterns, and never work around a refusal.

## Part 2: code

1. `git status` and `git diff --stat` first. Unsaved work of the user stays. If there is much of it, say that a commit before the clean-up would be wise, and go on carefully.
2. `npm run clean -- --unused` lists code, textures and sounds that nothing seems to use. Search for each name before you remove it: names can be put together while the program runs. Unused sounds and textures are only reported.
3. Look for real trouble, not for taste: the same code in two places, a function that does three jobs, numbers without a name that are used twice, comments that are no longer true, options that nobody can reach.
4. Choose at most 5 changes in one run, the most useful first. Say each in one line, then go on.
5. How:
   - Keep the style: short functions, plain names, comments that say why. Fewer lines is good only when it is also easier to read.
   - Do not split a file only because it is long, and do not add layers, classes or packages.
   - One change at a time. Move code or change it, not both in one step.
   - Drawing stays free of chance: every picture is worked out from the second `t` alone.

## Part 3: speed

1. Keep a "before" **before the first change to the code**, also when only part 2 is done:
   `npm run speed -- --scene rain --keep`, then the same with `day` and `night`. One after the other, about 30 to 60 s each: two at once would share the graphics chip and measure wrongly.
2. The table shows where the time goes. Work on the largest part that has waste in it, not on small ones: moving everything takes 1 to 3 ms, so better JavaScript there gains nothing.
3. Find things that are drawn or worked out but never seen. Measured when this skill was made; check whether it is still so:

| Part | Share | Where waste may be |
| --- | --- | --- |
| World | 31-49% | Things behind the camera or far in the fog, grass groups that are out of view, layers with nothing in them |
| Bike and rider | 19-25% | About 170 separate parts, each drawn again for its shadow. Small parts with one material can become one mesh or an `InstancedMesh`. Small parts that need no shadow |
| Mirrors and shadows | 12-18% | The whole world a second time for two small mirrors, also when no mirror is in the picture; shadows of things that cannot be seen |
| Blur, glow, colour, visor | 9-12% | Steps for an effect that is off at this moment: no glare, no drops, nothing moves |
| JPEG and sending | 9-12% | Leave it: less would cost quality |
| Loading, 12-40 s | once | Textures that a place does not use, shapes that this ride never shows, Chrome loading things it does not need |

   Known since the second run: every `renderer.render()` into the large picture costs about 28 ms only to smooth its edges, so never one more than needed. Tried and slower or no gain: a mask that leaves out the world behind the bike, no blur behind the bike, switching our own headlight off by day. For small gains, draw both ways inside the same picture and compare; two separate runs differ too much.

4. After each change: `npm run speed -- --scene NAME`, with a scene in which the change matters. It compares with "before".
   - **Look** must say "the same". "Nearly the same": open the difference sheet; keep it only if one cannot see it in the pictures. "DIFFERENT": repair it or take it out.
   - **Time**: a warm computer can be 10 to 20% slower with the same code. Look at the part that you changed; the other parts show how warm it is. Count a gain only when that part is faster in two runs.
   - No clear gain and not simpler either? Take it out.
5. Not good after 3 tries: undo only your own edits, and say so.

## Part 4: prove it

1. `npm run speed` for `rain`, `day` and `night`, one after the other. All must look the same.
2. Then at the same time: `npm run check`, `npm run rider`, `npm run surprise` and `npm run surprise -- --series`. Run them before the first change too, and compare: the output must not change.
3. When `scripts/sound.mjs` changed: build the sound of one plan with `makeSound` before and after, outside the project. The files must be equal.
4. `npm run clean -- --yes` again, so that the test pictures go too. Update `README.md` when files, commands or rules changed.

Never change the scenes, the count or the limits in `speed.mjs` or the check scripts to get a better result.

## Report

Plain, short English. First one sentence: how much space is free now, and how much faster one picture is. Then:

| What | Before | Now |
| --- | --- | --- |

Rows: temporary files in MB, ms for one picture (rain, day, night), seconds until the scene is ready, lines of code. Work out what the gain means for a video of 2,500 pictures, and say that the cooling pause comes on top and stays.

Then: what was removed or made simpler, in one line each; what was tried and taken out again; what is only the user's to decide (videos that are not in the list, unknown files, faster settings that change the look). End with what the next run could do, and that nothing is committed.
