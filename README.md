# COASTBREAKER

[![test](https://github.com/itsmesherry/coastbreaker/actions/workflows/test.yml/badge.svg)](https://github.com/itsmesherry/coastbreaker/actions/workflows/test.yml)

An open-road arcade racer for the Mac, in the spirit of the late-90s classics. Every car, road, driver and song in it is original.

![The grid at Meridian Ring](docs/ring.jpg)

| | |
|---|---|
| ![Kestrel Pass in snow](docs/snow.jpg) | ![The Corniche](docs/corniche.jpg) |
| ![Harbor Loop at the blue hour](docs/city.jpg) | ![Redstone Mesa](docs/mesa.jpg) |
| ![Timberline](docs/timber.jpg) | ![Main menu](docs/home.jpg) |

## What's in it

- **13 places, each also driven in reverse:** coast, alpine pass, wet city, desert, redwood forest, salt flats, viaducts, sea cliffs and a stadium circuit, most in several kinds of light and weather.
- **A career of 11 chapters and 61 events:** races, knockouts, duels, time trials, style runs, hunts, speed gates and points cups.
- **Rivals who drive:** they pick a racing line, brake for corners, cover a pass, use your slipstream and make mistakes. A leader far ahead eases off slightly until the last stretch, and nobody gets extra speed to catch you beyond one percent.
- **Five cars,** each with upgrades and paint. Drive from behind, from the bonnet, or from the driver's seat, with working dials and a wiper that clears the rain off the glass.
- **Rewind:** hold a key and the last seconds run backwards, so one mistake does not end a race. Three each time, never in a time trial.
- **A ghost of your best run** that repeats all of it: slides, nitro, braking, jumps and crashes.
- **Replays filmed like television:** long lenses at the trackside, a camera by the front wheel, slow motion for jumps, slides and the finish. Pause anywhere for photo mode.
- **Land that looks lived in:** mountains and desert mesas carved by simulated rivers, snow only on the ledges where it could lie, forest only where it could grow, sand and salt that blow across the road, and real blades of grass at the roadside that lean as you pass.
- **Places with people in them:** crowds at the start and finish, families behind the rail, umbrellas when it rains, and a downtown with parked cars, street trees, shops you can read the names of and trains overhead, where a suspension bridge crosses a river that mirrors the skyline.
- **Light that behaves:** wet roads and flooded salt mirror what is around them, every car's shadow is worked out live from its own shape, and headlights, brake lights and street lamps light the road.

## Play

You need a Mac and [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/itsmesherry/coastbreaker.git
cd coastbreaker
npm install
npm start
```

`npm run build` makes a standalone app in `dist/`, and `npm run install-app` also puts it in Applications. It is tuned to hold 60 frames a second full screen on an M1 MacBook Air, and lowers its own resolution a little if a scene gets heavy.

| | Keyboard | Gamepad |
|---|---|---|
| Accelerate, brake | ↑ ↓ or W S | RT, LT |
| Steer | ← → or A D | Left stick |
| Nitro | Shift | X |
| Handbrake | Space | A |
| Camera | C | Y |
| Look back | B | B |
| Horn | H | LS |
| Rewind (three a race) | Z, held | D-pad left, held |
| Back on the road | R | View |
| Manual gears, then down and up | T, then Q E | LB RB |
| Music | M | |
| Pause | Esc | Menu |

Traffic can be one-way, two-way or off. Automatic braking help exists, and is off unless you turn it on.

## How it works

Plain JavaScript modules, [three.js](https://threejs.org) and [Electron](https://www.electronjs.org). There is no bundler and no game engine.

| File | Job |
|---|---|
| `src/sim.js` | Roads and driving physics, with no graphics, so tests can run it |
| `src/rivals.js` | Racing line and rival drivers |
| `src/career.js` | Events, prizes, medals, upgrades |
| `src/ghost.js` | Recording and replaying your best run |
| `src/world.js`, `src/circuit.js` | Scenery, light and weather |
| `src/grass.js`, `src/people.js` | The blades of grass by the road, planted by the graphics card; the people who came to watch |
| `src/cars.js`, `src/post.js` | Car paint, glass and interiors; motion blur, bloom and grading |
| `src/audio.js` | Engines, tyres and music, all synthesised live |
| `src/menu.js`, `src/hud.js` | Menus and race display |
| `src/replay.js`, `src/rewind.js` | The race on tape, and the director who films it; running the last seconds backwards |
| `src/garage.js`, `src/shade.js`, `src/smoke.js` | The underground garage; shadows and light under the cars; tyre smoke |
| `src/game.js` | Ties it together, frame by frame |

`npm test` checks the physics, career, ghost, replays and rivals by simulating races, and needs no install.

### The art

The cars, buildings and cliffs are Python scripts in `blender/`, baked with Blender 5 into `models/`. The mountains are carved by `blender/ranges.c`, which rains on them until rivers have cut their valleys, and the onlookers are sculpted from formulas by `blender/people.c`. The results are committed, so you only need Blender or a C compiler to change them. The opening lines of each file say how to run it.

## History

The first 28 commits were imported from saved versions of the game, dated when each was saved. The baked art was added at the end of that import, so those older commits show how the code grew but will not run by themselves.

## Credits

Photo scans and skies are CC0 from [Poly Haven](https://polyhaven.com). The full list is in [CREDITS.md](CREDITS.md).
