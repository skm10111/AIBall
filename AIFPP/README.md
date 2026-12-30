# AIFPP

First-person videos of a ride on a vintage bike, made with code. Every video is a new ride: place, time of day, weather, road, traffic and ending change.

## Make videos

You need Google Chrome, Node, and the packages of `AIBall/` (its ffmpeg is used).

```
npm install
npm start          # then open http://localhost:5210
```

Choose what you want, or leave everything on "Surprise me", and press **Create video**. It draws 1,700 to 3,600 pictures, which takes about 15 to 40 minutes, depending on how long the ride is. Videos are saved in `output/`. Nothing starts by itself.

Without the page:

```
npm run create
npm run create -- --ending race --place alps --time sunset --weather rain --song 05-run-on-the-expressway.mp3
npm run create -- --title no   # without the opening title
npm run create -- --funny cyclist   # with this funny moment for certain
npm run create -- --ending herd --outcome avoid   # the rider gets through (or: crash)
npm run check      # builds hundreds of rides without drawing them and looks for mistakes
npm run surprise   # measures for every last accident how early the viewer can see it coming
npm run traffic    # shows who the rider meets on the road in 150 videos, and how often
npm run rider      # shows what the rider does in 100 videos: looks, brakes, leans, and how long nothing
npm run funny      # do the funny moments take turns, and how often does a video have one?
npm run roads      # shows which roads 100 videos have, and finds bends and slopes nobody could ride
npm run clean      # lists temporary files; with "-- --yes" it deletes them, never the videos
npm run speed      # how long one picture takes and where the time goes; "-- --keep" keeps a "before" to compare with
```

## How a video goes

1. **Opening title.** On by default, and it can be switched off.
2. **The start.** Always the same: the engine starts, and after 1 second the bike pulls away (`GO` in `src/story.js`).
3. **The ride.** The main part: open road, scenery, other traffic, slow looks at the land. One to three ordinary moments happen in it, such as overtaking a van, a tunnel or a special road. The special roads are a fork (chance decides which arm is ours), an overbridge, an avenue of old trees, a long bridge over a valley (on the coast: over a bay), two hairpins on a mountainside (up or down by chance), and an interchange: over the highway, round the loop and onto it. The interchange and the hairpins are always the first moment, and at most one of these big roads is in a video (the avenue does not count). `often` in `MOMENTS` sets how frequent they are. Now and then the rider also looks at the fuel or into the mirror and nothing happens, so that these looks do not announce an accident (`HABIT` in `src/story.js`). The left hand greets bikers back, and on a quiet stretch it sometimes lets go and stretches (`STRETCH`). In rain, snow, wind or sand the visor of the helmet slowly gets dirty, until the left hand wipes it clean, once or twice in a ride (`dirt` in `src/story.js`). All of this only happens on a straight piece of road without braking (`ride.habits`).
   **Funny moments** (`FUNNY` in `src/places.js`), at most one in a video, in the place of an ordinary one. Each has its own chance in percent. They take turns: none comes back before all the others were shown, and every round has a new order. So far: a cyclist who overtakes at 80 km/h and cannot be caught, a cow in an open car that looks at us, a sofa on wheels with somebody who reads the newspaper, a row of ducks that stops and stares, a driving bathtub whose soap bubbles fly into our face, a scarecrow that waves at the second look, a tiny three-wheeler under a mountain of hay whose front wheel leaves the road, a goat that stands on a small truck and eats its cabbages, somebody who jogs beside us at 80 km/h and offers water, and sheep at a bus stop who see that we are not the bus.
4. **Dangerous moments on the way.** Not in every video: 35% have none, 40% one, 20% two, 5% three (`INCIDENT_CHANCE`). The rider gets through each one. They fit the place, road, weather and time of day, and none comes twice in one video. There are always long stretches of plain riding before, between and after them (`QUIET` in `src/planner.js`).
5. **The last accident.** Chance picks one that fits the place. A second draw decides how it ends: 95 of 100 riders crash, 5 get through (`AVOIDED`).

There is no fixed length: a video is as long as its ride, mostly 60 to 110 seconds. The seconds of plain riding are chosen by chance, so nobody can tell when something will happen.

The numbers and lists are in `src/places.js`.

## Opening title

Every video starts with `hook/title.mp4`: 3.8 seconds with 19 incidents and the question "Can you guess how it ends?", also spoken by a deep, intense voice. On the page, **Opening title** switches it on or off, and **Watch the title** plays it.

`npm run hook` makes it again (about 2 minutes), for example after a change of the bike or the places. The incidents are listed in `hook/shots.json`: a ride and the second where the incident begins. `npm run hook -- --title` only builds the title from the pictures of the last time, and `--only train,deer` draws only those incidents again. The voice is `hook/voice-1.wav` and `voice-2.wav`; `hook/SOURCES.md` tells how to change it.

## Computer load

The program checks the computer first and chooses how hard to work. You can change it on the page ("Computer load") or with `--power cool`, `normal` or `full`.

- The graphics chip makes the video file when it can (Intel or NVIDIA). Otherwise the processor does it, with two threads.
- With [Core Temp](https://www.alcpu.com/CoreTemp/) open, the real temperature is watched. In the cool mode, drawing stops at 84 °C and goes on at 72 °C.
- Without Core Temp only the load is limited, because Windows does not show the temperature to normal programs.

## Music

Press **Add a song** on the page, or put an mp3 into `music/`. The 20 included songs are CC0 (see `music/SOURCES.md`). For your own songs, check that you may use them.

## What does not repeat

On the page, every finished video has three buttons. **Play** shows it. **Make again** draws the same ride with the newest version of the program; the new video replaces the old one when it is finished (from the terminal: `npm run create -- --again ride-2026-12-26-09-57-27`). **Delete** removes the file and its line for good, and the planner forgets that ride.

Finished videos are listed in `data/history.json`. Only finished videos count, and songs do not count.

- An ending comes back only after 12 or 20 other videos (chosen by chance), and then in another place and with another time of day or weather. Endings that were not shown for a long time have a better chance. The number is `ENDING_GAP` in `src/planner.js`.
- A place does not come back within 3 videos.
- The same ending in the same place is avoided while other places are left for it.

- Some endings have several versions (`twists` in `src/places.js`). They take turns.
- Dangerous moments and other middle events are chosen by chance. One that was not shown for a long time has a better chance. Two of the same kind never follow each other, and the last accident is never one that the rider already met on the way.

If you choose an ending or a place yourself, your choice wins.

## Files

| File | What it holds |
| --- | --- |
| `src/places.js` | The lists: places, last accidents, dangerous moments, other middle events, and what fits together |
| `src/story.js` | Turns a plan into a ride: speed, lane, head, every vehicle, the road, the sound moments. Also finds mistakes in a ride |
| `src/incidents.js` | The scenes of 36 accidents. Each can be the last one, or a dangerous moment on the way |
| `src/hazards.js`, `things.js` | What lies on the road: water, oil, ice, holes, a broken bridge, fog and sand; and people, animals, boxes, logs, trees |
| `src/planner.js` | Chooses the next plan with the history |
| `src/ways.js` | Roads that turn away from ours: the way over the bridge and round the loop, the two hairpins, the other arm of a fork, the road on an overbridge. Also the ground beside them, and which spots they need (`ride.where`, `spot`, `shape`, `close`) |
| `src/junctions.js` | Draws those roads: bridges, ramp, hairpins with their walls, signs, rails, and the avenue of old trees. The valley under the long bridge is in `src/land.js` |
| `src/land.js`, `world.js`, `props.js` | Ground, road, tunnel, sky, and what stands beside the road |
| `src/look.js`, `weather.js` | Colours and light; rain and snow |
| `src/traffic.js`, `bike.js` | Cars, van, truck, deer, rocks; the bike, its meter, and the rider's hands, sleeves and legs. Distance and fuel on the meter come from the ride (`ride.odometer`, `ride.fuel`) |
| `src/special.js` | Classic race cars, racing bike, train |
| `src/funny.js` | The models of the funny moments: the cyclist, the open car with the cow, the sofa, the ducks, the bathtub, the scarecrow, the hay three-wheeler, the truck with the goat, the runner, the bus stop with sheep; `trail` for small things that fly behind a vehicle |
| `src/travellers.js` | A biker who can greet, a tractor, a hay trailer |
| `src/offroad.js` | Earth track and jump, railway, speed display |
| `src/particles.js` | Dust, tyre smoke, spray, sparks, clods, leaves. Worked out from the second alone |
| `src/water.js` | Drops and dust on the visor; beads of rain on tank and meter (`ride.visor`, `ride.wet`) |
| `src/grade.js` | Colour grade: a mood for each place, time and weather, and four film styles |
| `src/shadows.js` | Soft shadows: sharp near the thing, softer farther away |
| `src/surface.js` | Real scans (asphalt, soil, rock, concrete, leather, metal) and sky photos. All are CC0 (see `textures/SOURCES.md`) |
| `src/main.js` | Camera, light, motion blur |
| `scripts/create.mjs` | One video from plan to file |
| `scripts/check-surprise.mjs` | Are the hits a surprise? Also used by the Claude skill `/surprise-check` |
| `scripts/check-traffic.mjs` | Who the rider meets, and does it work everywhere? Used by the Claude skill `/road-life` |
| `scripts/check-rider.mjs` | What the rider does, and close pictures of the bike and hands. Used by the Claude skill `/rider-bike` |
| `scripts/check-funny.mjs` | The funny moments: chance, turns and order. Used by the Claude skill `/road-fun` |
| `scripts/check-roads.mjs` | Which roads the videos show, and a map of one from above. Used by the Claude skill `/road-builder` |
| `scripts/clean.mjs`, `speed.mjs` | Delete temporary files, find unused code; measure and compare the drawing. Used by the Claude skill `/tidy-up` |
| `scripts/sheet.mjs` | One sheet with eight pictures of a ride, for these checks |
| `scripts/sound.mjs` | Engine, wind, weather, events, hit and music. `ORDER` sets how loud wind and music are against the engine, `ROOM` leaves space for the melody |
| `scripts/render.mjs` | Draws the pictures in Chrome |
| `scripts/make-hook.mjs`, `hook-page.html` | The opening title: incidents, cuts, letters, voice and sound |
| `scripts/computer.mjs` | Checks the computer and keeps it cool |
| `scripts/server.mjs`, `public/index.html` | The page with the buttons, on this computer only |

To add an ending: a line in `ENDINGS` in `places.js`, its scene under the same name in `endings` in `story.js` (or a line in `NEW` and a scene in `incidents.js`, which can then also happen on the way), then `npm run check`.

In `story.js`, use only `rnd()` for chance, and never inside `sort()`: the sound is made in Node and the pictures in Chrome, and both must get the same ride.
