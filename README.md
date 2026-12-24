# LIBRACE

![LIBRACE, an open-road arcade racing game for Mac](docs/banner.jpg)

**An open-road arcade racing game for Mac, in the spirit of the late-90s classics.** Drive 13 lifelike places, from a snowbound alpine pass to a city in the rain, against rivals who choose their own lines. It is written in JavaScript with [three.js](https://threejs.org), WebGL and [Electron](https://www.electronjs.org), with no game engine, and every car, road and song in it is original.

[Features](#features) · [Play](#play) · [Controls](#controls) · [How it works](#how-it-works) · [Contributing](CONTRIBUTING.md) · [Credits](CREDITS.md) · [Licence](#licence)

<img src="docs/clip.webp" width="100%" alt="Racing on the salt flats, over the city bridge at night, round a bend in the snow and over a jump in the redwoods">

## Features

### Racing

- **A career** of 11 chapters and 61 events: races, knockouts, duels, time trials, style runs, hunts, speed gates and points cups.
- **Rivals who drive.** They follow a racing line, brake for corners, cover your passes, use your slipstream and make mistakes.
- **Five original cars,** each with its own handling, upgrades and paint.
- **Rewind.** Hold a key to undo a mistake, three times a race.
- **A ghost of your best run** that repeats all of it: slides, nitro, braking, jumps and crashes.
- **Replays filmed like television,** with trackside cameras, slow motion and a photo mode.

### The world

- **13 places, each also driven in reverse:** coast, alpine pass, wet city, desert, redwood forest, salt flats, viaducts, sea cliffs and a stadium circuit, most in several kinds of light and weather.
- **Light that behaves.** Wet roads mirror what is around them, shadows come from each car's real shape, and headlights, brake lights and street lamps light the road.
- **Land shaped by nature.** Simulated rivers carve the mountains, snow lies only where it could settle, and the grass leans as you pass.
- **People.** Crowds at the start and finish, umbrellas in the rain, and a downtown with shops, street trees and trains overhead.
- **A driver's seat** with working dials, a live map and a wiper that clears the rain.
- **Sound made as you play:** the engines, tyres and music are all synthesised live.

| ![Kestrel Pass in snow](docs/snow.jpg) | ![The Corniche in the afternoon](docs/corniche.jpg) |
|---|---|
| ![Harbor Loop at the blue hour](docs/city.jpg) | ![Redstone Mesa](docs/mesa.jpg) |
| ![Timberline](docs/timber.jpg) | ![The grid at Meridian Ring](docs/ring.jpg) |
| ![The garage and main menu](docs/home.jpg) | ![The city at night from the driver's seat](docs/seat.jpg) |

## Play

You need a Mac and [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/itsmesherry/librace.git
cd librace
npm install
npm start
```

`npm run install-app` builds a standalone app and puts it in your Applications folder. The game is tuned to hold 60 frames a second, full screen, on an M1 MacBook Air, and lowers its own resolution a little when a scene gets heavy.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Accelerate, brake | ↑ ↓ or W S | RT, LT |
| Steer | ← → or A D | Left stick |
| Nitro | Shift | X |
| Handbrake | Space | A |
| Change camera | C | Y |
| Look back | B | B |
| Rewind | Hold Z | Hold D-pad left |
| Horn | H | LS |
| Back on the road | R | View |
| Manual gears, then down and up | T, then Q E | LB RB |
| Music | M | |
| Pause | Esc | Menu |

Traffic can be one-way, two-way or off, and there is optional help with braking.

## How it works

There is no bundler and no build step: the game is plain JavaScript modules that Electron loads as they are.

- **The physics know nothing about graphics,** so the tests can race simulated drivers from the command line.
- **The art is code.** Python scripts model the cars, buildings and cliffs in Blender. A small C program makes the mountains by raining on them until rivers have cut their valleys.
- **The smoke is a film** of a real fluid simulation, relit live by the sun, street lamps and headlights.
- **The garage is lit by path tracing** in Blender, then baked, while the car in it is lit live.
- **The music and engines** are Web Audio, played note by note.

[CONTRIBUTING.md](CONTRIBUTING.md) has a map of the code and explains how to change the art.

## Contributing

Bug reports, playtesting notes and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), or bring a question or an idea to [Discussions](https://github.com/itsmesherry/librace/discussions).

## Licence

- **Code: [GPL-3.0](LICENSE).** Everything that isn't listed below, so the roads, the music and the Blender scripts too. Use it, change it and share it. If you pass on a copy, its source has to come with it, under the same licence.
- **Art: [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).** The finished cars, scenery, textures and pictures in `models/` and `docs/`, and the app icon. Share and adapt them for anything non-commercial, and credit itsmesherry with a link to this page.
- **Photo scans and skies: CC0,** from [Poly Haven](https://polyhaven.com), so do what you like with the originals. [CREDITS.md](CREDITS.md) lists them.

The name LIBRACE and its logo aren't part of either licence. If you publish your own version, please give it another name.
