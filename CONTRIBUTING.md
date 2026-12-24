# Contributing to LIBRACE

Thanks for your interest. Bug reports, playtesting notes and pull requests are all welcome. Questions and ideas go in [Discussions](https://github.com/itsmesherry/librace/discussions).

## Report a bug

Open an issue that says:

- what you did, what happened and what you expected,
- the road, the weather and the car you were driving,
- your Mac model and macOS version.

A screenshot helps. For a crash or a glitch that is hard to describe, start the game with `npm start -- --recorder`. It writes a log and pictures to `~/Library/Logs/LIBRACE/`, which you can attach.

## Set it up

You need a Mac and [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm start
npm test
```

`npm test` races simulated drivers to check the physics, career, ghosts, replays and rivals. It takes about half a minute and works without `npm install`.

## Send a change

1. Fork the repo and make a branch. Keep each pull request to one change.
2. Run `npm test`.
3. If your change can be seen, add a picture from before and one from after.
4. Open the pull request and say why the change is worth making.

For anything big, open an issue first, so that you don't spend a weekend on something that won't fit.

Your work stays yours. By sending it, you agree to share it under the [project's licences](README.md#licence), and you let the project's owner, itsmesherry, use it in any version of the game, for any purpose and under other licences too.

## House rules

- **Original work only.** No real car makes, badges or circuits, and no models or sounds taken from other games. Photo scans must be CC0 and listed in [CREDITS.md](CREDITS.md).
- **60 frames a second,** full screen, on an M1 MacBook Air. Say what your change costs.
- **No new dependencies and no build step** without talking about it first.
- **Match the file you are in.** The code is compact. In a line that holds several statements, write comments as `/* this */`, because `//` would switch off the rest of the line. The tests check for that.

## Where things live

| File | Job |
|---|---|
| `src/game.js` | Ties everything together, frame by frame |
| `src/sim.js` | Roads and driving physics, with no graphics |
| `src/rivals.js` | The racing line and the rival drivers |
| `src/career.js` | Events, prizes, medals and upgrades |
| `src/world.js`, `src/circuit.js` | Scenery, light and weather |
| `src/grass.js`, `src/people.js` | Roadside grass, and the people who came to watch |
| `src/cars.js` | Car paint, glass and interiors |
| `src/shade.js`, `src/smoke.js` | Shadows, headlights and tyre smoke |
| `src/post.js` | Motion blur, bloom and colour |
| `src/garage.js` | The underground garage behind the menus |
| `src/ghost.js`, `src/rewind.js` | Your best run on tape, and running the last seconds backwards |
| `src/replay.js` | The race on tape, and the director who films it |
| `src/audio.js` | Engines, tyres and music |
| `src/menu.js`, `src/hud.js` | Menus and the race display |
| `test.js`, `test/` | The simulated races |

## Change the art

The cars, buildings and cliffs are Python scripts in `blender/`, baked with Blender 5 into `models/`. The mountains come from `blender/ranges.c`, and the onlookers from `blender/people.c`. The results are committed, so you only need Blender or a C compiler to change them. The opening lines of each file say how to run it.

## About the older history

The first 28 commits were imported from saved versions of the game, each dated when it was saved. The baked art arrived at the end of that import, so those commits show how the code grew but will not run by themselves.
