<a href="https://oneiron-dev.github.io/patternloom/"><img width="100%" src="docs/media/masthead.webp" alt="Patternloom — a swallow flies out of a harp over a river at sunrise"></a>

**Patternloom** turns a line of text into a rhythm. Play it in the browser,
schedule it in a game, or hand the same events to a phone app.

**[Play the studio](https://oneiron-dev.github.io/patternloom/)** ·
[Use it in an app](docs/INTEGRATION.md) ·
[Notation guide](docs/NOTATION-SPEC.md) ·
[API](docs/INTERFACE.md) ·
[Project schema](project/v1.schema.json)

## Hear it first

Open [Patternloom Studio](https://oneiron-dev.github.io/patternloom/) and press
**Play**. Try **Variation** to reshape the rhythm, then undo it. Select the
title to switch presets or start a blank pattern.

<a href="https://oneiron-dev.github.io/patternloom/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/studio-night.webp">
    <img width="100%" src="docs/media/studio-noon.webp" alt="Patternloom Studio playing River glass with four editable tracks, a piano roll, a mixer and five effects dials">
  </picture>
</a>

- Mix up to six tracks using Keys, Bells, Harp, Glass, Pad, Bass, Reed, Pulse and a six-piece drum kit.
- Drag the dials to change tone, drive, chorus, delay and reverb. Use the dots on a track to pan, duplicate or remove it.
- Export a stereo WAV with the current effects or save the original dial settings in an editable JSON project. Try [River glass](examples/river-glass.json).

Everything plays locally with Web Audio. The studio remembers the last valid
project in browser storage when available.

## The same notes at four hours

Pick a painting to open Studio at that hour. While it plays, drag the sky slider
from dawn to night. Listen for the echo on the harp at dusk. The notes, tempo
and instruments stay the same.

<p align="center">
  <a href="https://oneiron-dev.github.io/patternloom/#dawn"><img width="23%" src="examples/studio/assets/river-dawn.webp" alt="Dawn, pink mist over the river"></a>
  <a href="https://oneiron-dev.github.io/patternloom/#noon"><img width="23%" src="examples/studio/assets/river-noon.webp" alt="Noon, swallows in a clear blue sky"></a>
  <a href="https://oneiron-dev.github.io/patternloom/#dusk"><img width="23%" src="examples/studio/assets/river-dusk.webp" alt="Dusk, the bridge in sunset light"></a>
  <a href="https://oneiron-dev.github.io/patternloom/#night"><img width="23%" src="examples/studio/assets/river-night.webp" alt="Night, moonlight on the water"></a>
</p>

At [dawn](https://oneiron-dev.github.io/patternloom/#dawn), a gentle chorus
widens the harp. By [noon](https://oneiron-dev.github.io/patternloom/#noon)
you can pick out the pluck of each string. [Dusk](https://oneiron-dev.github.io/patternloom/#dusk)
brings warmer echoes. At [night](https://oneiron-dev.github.io/patternloom/#night),
the high notes soften and the reverb lingers.

Tap the hour name to add birdsong, running water, crickets or wind chimes
as the day passes. The same menu lets you unlink the mix from
the sky, or choose **Follow local time**. Studio starts on your local clock
unless your device requests dark mode, which opens Night.

## One cycle in four beats

`bd [hh hh] ~ sd` gives the kick and snare one beat each. Two hats share the
second beat, and the third beat is silent. At 120 BPM that whole cycle lasts
two seconds.

![A two-second cycle with a kick at 0, hats at 0.5 and 0.75, a one-beat rest, and a snare at 1.5 seconds](docs/media/one-cycle.svg)

```ts
import { parse, queryArc, hasOnset } from "patternloom";

const pattern = parse("bd [hh hh] ~ sd");
const hits = queryArc(pattern, 0, 1).filter(hasOnset);
console.log(hits.map(h => h.value)); // ["bd", "hh", "hh", "sd"]
```

Every event keeps its full span in `whole` and the part inside your query in
`part`. Adjacent windows share no endpoints. Filtering for onsets lets a
scheduler poll as often as needed without playing a held note twice.

## Run from source

The library is implemented in TypeScript with exact rational time, deterministic
queries and zero runtime dependencies. The core works without a browser, an
audio device or a wall clock. Use Bun to install the development tools and
build the ESM package.

```sh
git clone https://github.com/oneiron-dev/patternloom.git
cd patternloom
bun install
bun run build
bun run studio
```

Open [localhost:4173](http://localhost:4173). For a self-contained offline copy,
run `bun run studio:build` and open `build/studio/index.html`.

To install in another project, run `bun pm pack` here, then run
`bun add /path/to/patternloom-0.1.0.tgz` in that project. The package includes
type declarations and a JSON command-line interface.

## Choose an integration

- Use `patternloom` to parse notation, report syntax issues and compose patterns.
- Use `patternloom/events` to convert onsets to seconds or poll for events from a game or phone clock.
- Use `patternloom/project` to read and write projects, generate variations and turn tracks into pitches or drum events.
- Use `patternloom/audio` to play a project, render a WAV or connect one synth to a Web Audio graph.

### A two-second game loop

Call `advanceTo` with elapsed seconds. The first update triggers a jump.
One second later, a single landing event can play a splash and tap the
player’s phone.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/pond.webp">
  <img src="docs/media/pond.svg" width="100%" alt="A frog jumps at zero with a pluck and lands one second later with a splash and a haptic tap.">
</picture>

```ts
import { createTransport } from "patternloom/events";

const cues = createTransport("jump ~ land ~", { bpm: 120 });
cues.advanceTo(0.016); // jump
cues.advanceTo(0.032); // no new events
cues.advanceTo(1.016); // land
```

The [phone example](examples/phone.ts) shows how to schedule ahead, pause on
backgrounding and resume at the same point. It works with a host clock and
callbacks for game actions and haptics.

### Agents and other languages

Use the CLI to check notation or render timed JSON. For editable songs,
give the agent the [project schema](project/v1.schema.json) and validate
its output with `parseProject`.

```sh
printf '%s' 'bd [hh hh] ~ sd' | node dist/patternloom.mjs events --bpm 120
node dist/patternloom.mjs lint --strict 'bd [hh hh]'
```

The [integration guide](docs/INTEGRATION.md) covers JSON shapes, error handling,
timing, native app handoff and playing one-shot sounds.

## Verify and contribute

```sh
bun test
bun run typecheck
bun run lint
bun run smoke
```

All 25 reference fixtures pass. The smoke check builds and installs a local
tarball, exercises the CLI and checks consumers with and without browser types. See the
[grammar](docs/GRAMMAR.md), [design](docs/DESIGN.md) and
[implementation log](docs/IMPL-LOG.md) for the test decisions.

Patternloom is a clean-room implementation of a Tidal/Strudel-style
mini-notation. The [notation sources](docs/SOURCES.md) are public documentation.
The parser, BigInt fractions and Bjorklund implementation are local code.

[MIT](LICENSE) © 2026 Oleksii Kyrylchuk. The studio uses original watercolor
backgrounds and [OFL-licensed font subsets](examples/studio/assets/fonts/).
