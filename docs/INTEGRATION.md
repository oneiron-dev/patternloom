# Using Patternloom in other apps

Build this checkout with `bun install` and `bun run build`. In a separate app,
run `bun add /absolute/path/to/patternloom` to use the local build. Choose the
smallest entry point that does the job.

| Import | Use it for |
| --- | --- |
| `patternloom` | Parse notation, compose patterns and query exact cycle spans |
| `patternloom/events` | Schedule game events, send JSON to native code or drive an existing synth |
| `patternloom/project` | Exchange editable studio projects and convert tracks to pitches or drum hits |
| `patternloom/audio` | Play a project, trigger individual voices or render WAV with Web Audio |

## Games and phone apps

A pattern can describe game actions as easily as notes. At 120 BPM with four
beats per cycle, `"jump ~ land ~"` fires at 0 and 1 second. Use your game or
audio clock to schedule the next batch.

```ts
import { createTransport } from "patternloom/events";

export function makeLevel(startSeconds: number) {
  const cues = createTransport("jump ~ land ~", { bpm: 120 });
  return (nowSeconds: number) =>
    cues.advanceTo(Math.max(0, nowSeconds - startSeconds + 0.1))
      .map(({ time, duration, value }) => ({
        at: startSeconds + time, duration, action: value,
      }));
}
```

Call `makeLevel` **once**, then call its returned function on each frame.
Queue the results for their `at` times. The 100 ms lookahead lets the host
schedule between frames. For immediate dispatch, remove the lookahead.
`advanceTo` takes **elapsed seconds since the start**, increasing monotonically,
and returns only new onsets. Each interval includes its start and excludes its
end. A sustained note fires once, even across many frames.

For React Native, use a JavaScript runtime with BigInt and a bundler that
resolves the package's ESM exports. Pass batches to your native audio, haptics
or game scheduler. Use the same clock for polling and playback. Pause that
clock when the app backgrounds, or clear pending cues and create a new
transport on resume. Recreate the transport to seek, optionally setting
`begin` to a cycle position. The host owns timers, audio sessions and
interruptions. A native app without JavaScript can instead bundle the JSON
output of the CLI or a pre-rendered WAV.

The [phone game example](../examples/phone.ts) takes a host clock, a queue
for game actions, an optional haptic callback and a way to cancel queued
work. Call `resume()` on play, `frame()` each tick and `pause()` before
backgrounding. For the installed package, import from `patternloom/events`
as shown above.

## Event data and agents

For a fixed window, `renderEvents` accepts either notation or a compiled pattern.
Use `parseResult` for agent input so corrections can refer to the exact issue.

```ts
import { MiniParseError, parseResult } from "patternloom";
import { renderEvents } from "patternloom/events";

export function preview(input: string) {
  const result = parseResult(input);
  if (!result.ok) return { ok: false, issues: result.issues };
  try {
    const events = renderEvents(result.value, { begin: 0, end: 1, bpm: 120 });
    return { ok: true, issues: result.warnings, events };
  } catch (error) {
    if (error instanceof MiniParseError) return { ok: false, issues: error.issues };
    throw error;
  }
}
```

`preview("jump ~ land ~")` returns

```json
{
  "ok": true,
  "issues": [],
  "events": [
    {"begin":"0/1","end":"1/4","time":0,"duration":0.5,"value":"jump"},
    {"begin":"1/2","end":"3/4","time":1,"duration":0.5,"value":"land"}
  ]
}
```

- The default query starts at cycle 0 and spans one cycle at 120 BPM, four beats per cycle. Set `beatsPerCycle` to change the meter. Use `Frac(1, 3)` from `patternloom` for exact fractional bounds.
- `begin` and `end` on an event are exact absolute cycle positions. `duration` is the full length in seconds, even if the note extends past the window. `time` counts seconds from the window start for `renderEvents` and from the transport's fixed start for `advanceTo`.
- Raw notation yields strings, numbers or `{ name, index }`. Use `note("a4")` for a MIDI control map or `s("bd")` for a sound map. Keep custom values JSON-compatible when crossing a bridge. Continuous signals need `.segment(n)` to produce onsets.
- Patterned arguments can become invalid in later cycles. `MiniParseError.issues` carries musical diagnostics. Invalid timing options can raise `RangeError`. Query at most 4,096 cycles at once.

### CLI

With the installed `patternloom` binary on your path, run

```sh
patternloom lint --strict 'bd [~ hh]'
printf '%s' 'jump ~ land ~' | patternloom events --bpm 120 --begin 0 --end 1
```

From the checkout, use `bun run bin/patternloom.ts` in place of `patternloom`.
Both commands read one quoted pattern or raw text from stdin. Pass generated
text through stdin to avoid shell interpretation. The events command accepts
`--beats-per-cycle` and exact bounds such as `--begin 1/3 --end 2/3`.
`--strict` rejects empty groups. Use `--help` for options.

| Exit | Stream | JSON |
| --- | --- | --- |
| 0 | stdout | `{ ok: true, issues }`, plus `events` for the events command |
| 1 | stdout | `{ ok: false, issues }` for invalid notation or rendering failures |
| 2 | stderr | `{ ok: false, error }` for command usage errors |

Return the issue's `code`, `message`, `position` and `expected` items to the
authoring agent. Offsets count UTF-16 code units from zero. Lines and columns
start at one. Warnings can accompany successful parses.

## Editable projects

```ts
import { parseProject, presets, score, stringifyProject, variation } from "patternloom/project";

const saved = stringifyProject(presets[0]);
const song = parseProject(saved);
const alternate = variation(song);
const hits = score(alternate.tracks[0], 0);
```

Persist the JSON string. Its envelope is `{ version: 1, song }`. Catch import
errors and keep the previous song when a file is invalid.

Use the [v1 authoring schema](../project/v1.schema.json) for generated
projects. The package exports it as `patternloom/project/v1.schema.json`.
The schema disallows unknown fields so an agent can catch typos. The
reader ignores extra fields on import. Always pass the JSON through
`parseProject` to check the notation, pitch and drum names, and first
cycle. The [River glass file](../examples/river-glass.json) is a complete
example.

| Field | Accepted data |
| --- | --- |
| `song` | Nonblank `name`, `bpm` from 40 to 220, `tracks` with 1–6 entries, `fx` |
| Track | `voice`, `pattern` up to 512 characters, `gain` and `pan` from 0 to 1, booleans `muted` and `solo` |
| Pitched voices | Keys, Bells, Harp, Glass, Pad, Bass, Reed, Pulse. Use note names or MIDI pitches 0–127 |
| Drums | `bd`, `sd`, `hh`, `oh`, `cp`, `rim` |
| `fx` | `tone`, `drive`, `chorus`, `delay`, `reverb`, `volume`, each from 0 to 1 |

`score(track, cycle)` returns that cycle's onsets with absolute `begin` and
`length` in cycles, plus `hz` for pitches or `drum` for percussion. Multiply
cycle values by `240 / song.bpm` to get seconds. A project uses four beats per
cycle. Each track can play up to 64 hits per cycle, each up to four cycles
long. Check for errors as later cycles play. Apply mute, solo, gain and pan
in the host mixer when using these steps.

## Browser playback and effects

On a mobile browser, including iOS, call `play` directly inside a tap handler.
Use the Web Audio entry point only where the corresponding browser APIs exist.

```ts
import { Engine, renderWav } from "patternloom/audio";
import { presets, variation } from "patternloom/project";

const engine = new Engine();
let song = presets[0];
engine.onError = (message) => console.error(message);

export const onPlay = () => engine.play(song).catch(console.error);
export const onStop = () => engine.stop();
export function onVariation() {
  song = variation(song);
  engine.update(song);
}
export const exportFourCycles = () => renderWav(song, 4);
```

Call `engine.stop()` on teardown. `engine.position()` reports cycles for a
playhead. `renderWav` uses an offline audio context and returns a stereo PCM WAV
`Blob` at 44.1 kHz, 16 bits per sample. The export ends on the cycle boundary.

For a custom sound on every cycle, pass a `CycleSound` callback to
`engine.play(song, sound)`, `engine.update(song, sound)` and
`renderWav(song, cycles, sound)`. It receives
`(ctx, out, start, seconds, cycle)`. Connect finite sound sources to `out`
to use the shared effects and master volume. Schedule them at `start` on
the audio clock. The cycle lasts `seconds` and `cycle` starts at zero.
Use the same function object on updates to preserve the bus. Omit it to
fade out the extra sounds. If you use solo or mute, decide when your
app should omit the callback.

Studio uses this hook for optional ambient sounds. Its sky also applies
hour-specific curves to the five effect dials. WAV export includes the
current mix. Project JSON keeps the original values, so other hosts can
choose their own sound.

To play one sound in an existing game audio graph, reuse its running context.

```ts
import { createEffects, synths } from "patternloom/audio";
import { presets } from "patternloom/project";

export function makePickupSound(ctx: AudioContext) {
  const { fx, bpm } = presets[0];
  const bus = createEffects(ctx, ctx.destination, fx, bpm);
  return {
    play: () => synths.Bells({
      ctx, out: bus.input, start: ctx.currentTime, length: 0.2, hz: 880,
    }),
    dispose: () => bus.dispose(),
  };
}
```

Create the bus once per scene. Call `dispose()` on scene exit. Voice start
times use the context clock in seconds. Pass `drum: "rim"` and `hz: 0` for a
`synths.Drums` hit.
