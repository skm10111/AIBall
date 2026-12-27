# AIFPP

First-person videos of a ride on a vintage bike, made with code. Every video is a new ride: place, time of day, weather, road, traffic and ending change.

## Make videos

You need Google Chrome, Node, and the packages of `AIBall/` (its ffmpeg is used).

```
npm install
npm start          # then open http://localhost:5210
```

Choose what you want, or leave everything on "Surprise me", and press **Create video**. It draws about 1,500 pictures, which takes several minutes. Videos are saved in `output/`. Nothing starts by itself.

Without the page:

```
npm run create
npm run create -- --ending race --place alps --time sunset --weather rain --song 05-run-on-the-expressway.mp3
npm run create -- --title no   # without the opening title
npm run check      # builds hundreds of rides without drawing them and looks for mistakes
```

## Opening title

Every video starts with `hook/title.mp4`: 3.8 seconds with 19 incidents and the question "Can you guess how it ends?", also spoken by a deep, intense voice. On the page, **Opening title** switches it on or off, and **Watch the title** plays it.

`npm run hook` makes it again (about 2 minutes), for example after a change of the bike or the places. The incidents are listed in `hook/shots.json`: a ride and the second where the incident begins. `npm run hook -- --title` only builds the title from the pictures of the last time, and `--only train,deer` draws only those incidents again. The voice is `hook/voice-1.wav` and `voice-2.wav`; `hook/SOURCES.md` tells how to change it.

## Computer load

The program checks the computer first and chooses how hard to work. You can change it on the page ("Computer load") or with `--power cool`, `normal` or `full`.

- The graphics chip makes the video file when it can (Intel or NVIDIA). Otherwise the processor does it, with two threads.
- With [Core Temp](https://www.alcpu.com/CoreTemp/) open, the real temperature is watched. In the cool mode, drawing stops at 84 °C and goes on at 72 °C.
- Without Core Temp only the load is limited, because Windows does not show the temperature to normal programs.

## Music

Press **Add a song** on the page, or put an mp3 into `music/`. The included songs are CC0 (see `music/SOURCES.md`). For your own songs, check that you may use them.

## What does not repeat

On the page, every finished video has three buttons. **Play** shows it. **Make again** draws the same ride with the newest version of the program; the new video replaces the old one when it is finished (from the terminal: `npm run create -- --again ride-2026-12-26-09-57-27`). **Delete** removes the file and its line for good, and the planner forgets that ride.

Finished videos are listed in `data/history.json`. Only finished videos count, and songs do not count.

- An ending comes back only after 7 or 8 other videos (chosen by chance), and then in another place and with another time of day or weather. Endings that were not shown for a long time have a better chance. The number is `ENDING_GAP` in `src/planner.js`.
- A place does not come back within 3 videos.
- The same ending in the same place is avoided while other places are left for it.

- Many endings have several versions (`twists` in `src/places.js`), for example: the first car misses you but a van stands on the shoulder, or you survive. They take turns. About 3 of 10 rides end well.

- Most rides also have a false alarm (`scare` in `src/places.js`): it looks like the start of a bad ending, and then nothing happens. The rider looks at the fuel for a long time, a deer crosses, small stones fall, a truck comes close, the tunnel lamps go out and come back. The bad ending with the same start may still come later in the ride.

- The middle events are chosen by chance, in any order. One that was not shown for a long time has a better chance, and every ride gets at least one of the wild ones (`wild` in `src/places.js`): full speed lying on the tank, the speed display, between two trucks, the racing bike, the classic race cars, the jump.

If you choose an ending or a place yourself, your choice wins.

## Files

| File | What it holds |
| --- | --- |
| `src/places.js` | The lists: 9 places, 15 endings, 21 middle events, and what fits together |
| `src/story.js` | Turns a plan into a ride: speed, lane, head, every vehicle, the road, the sound moments. Also finds mistakes in a ride |
| `src/planner.js` | Chooses the next plan with the history |
| `src/land.js`, `world.js`, `props.js` | Ground, road, tunnel, sky, and what stands beside the road |
| `src/look.js`, `weather.js` | Colours and light; rain and snow |
| `src/traffic.js`, `bike.js` | Cars, van, truck, deer, rocks; the bike and hands |
| `src/special.js` | Classic race cars, racing bike, train |
| `src/offroad.js` | Earth track and jump, railway, speed display |
| `src/particles.js` | Dust, tyre smoke, spray, sparks, clods, leaves. Worked out from the second alone |
| `src/grade.js` | Colour grade: a mood for each place, time and weather, and four film styles |
| `src/shadows.js` | Soft shadows: sharp near the thing, softer farther away |
| `src/surface.js` | Real scans (asphalt, soil, rock, concrete, leather, metal) and sky photos. All are CC0 (see `textures/SOURCES.md`) |
| `src/main.js` | Camera, light, motion blur |
| `scripts/create.mjs` | One video from plan to file |
| `scripts/sound.mjs` | Engine, wind, weather, events, hit and music |
| `scripts/render.mjs` | Draws the pictures in Chrome |
| `scripts/make-hook.mjs`, `hook-page.html` | The opening title: incidents, cuts, letters, voice and sound |
| `scripts/computer.mjs` | Checks the computer and keeps it cool |
| `scripts/server.mjs`, `public/index.html` | The page with the buttons, on this computer only |

To add an ending: a line in `ENDINGS` in `places.js`, its scene under the same name in `endings` in `story.js`, then `npm run check`.

In `story.js`, use only `rnd()` for chance, and never inside `sort()`: the sound is made in Node and the pictures in Chrome, and both must get the same ride.
