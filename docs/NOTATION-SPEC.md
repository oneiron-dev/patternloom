# patternloom Notation Specification

This document specifies the **documented surface notation** of a Tidal/Strudel-style music mini-notation: the textual rhythm/pattern language a user types as a string, plus the chainable combinator surface that wraps it. The **cycle** is the fundamental unit of time — a pattern is a pure function from a time window (measured in cycles) to the events occurring in it; nothing here is measured in seconds (seconds are a tempo-dependent rendering set by a downstream scheduler). This spec is **clean-room**: it is derived entirely from public documentation (prose, reference pages, tutorials, and one academic paper) describing *what the notation means*, never from any library's source code. Every feature cites its documentation source; the full provenance is in [`SOURCES.md`](SOURCES.md).

**Where this fits.** This is the *meaning* layer. The companion [`INTERFACE.md`](INTERFACE.md) is the *contract* layer — the public API (types, `parse`, combinators, the query/render contract) an implementer builds to, and the place where the few genuinely under-determined notation choices (Euclidean rotation sign, continuous sample point, polymeter default) are resolved **once** into binding decisions. Where this spec says a point is "open," cross-check `INTERFACE.md` for the chosen convention; the two are designed to agree on *which* points the notation leaves ambiguous, with `INTERFACE.md` owning the resolution. [`SOURCES.md`](SOURCES.md) records provenance for both.

---

## Table of contents

1. [Mental model: the cycle, queries, and events](#1-mental-model-the-cycle-queries-and-events)
2. [Sequences & steps](#2-sequences--steps)
3. [Step kinds (tokens)](#3-step-kinds-tokens)
4. [Rests / silence (`~`)](#4-rests--silence-)
5. [Subdivision & grouping with `[ ]`](#5-subdivision--grouping-with--)
6. [The cycle as the unit of time](#6-the-cycle-as-the-unit-of-time)
7. [Timing & repeat operators (`* / ! @ _`)](#7-timing--repeat-operators----_)
8. [Alternation `<a b c>`](#8-alternation-a-b-c)
9. [Polymeter `{a b c}%n`](#9-polymeter-a-b-cn)
10. [Parallel / stacking (comma)](#10-parallel--stacking-comma)
11. [Euclidean rhythms `(k,n)` and `(k,n,rot)`](#11-euclidean-rhythms-kn-and-knrot)
12. [Random choice (`|`) and degrade (`?`)](#12-random-choice--and-degrade-)
13. [Dot (`.`) grouping shorthand](#13-dot--grouping-shorthand)
14. [The chainable combinator / function surface](#14-the-chainable-combinator--function-surface)
15. [Value patterns vs control patterns](#15-value-patterns-vs-control-patterns)
16. [Ambiguities & open questions](#ambiguities--open-questions)

---

## 1. Mental model: the cycle, queries, and events

Before the surface syntax, the underlying semantic model — because every notation construct ultimately maps onto it.

**A pattern is a pure function of time.** It is not a stored list of events. You hand it a time window (a *query arc*, expressed in cycles) and it returns the events active within that window. Because the function is pure, the same window always yields the same events, and the window may be sliced at any granularity or offset without changing the result.

**Time is rational, not floating-point.** Time values are ratios of integers (`0/1`, `1/2`, `3/4`, `1/3`, …). This guarantees exactness for triplets, compound meters, and polyrhythms — three thirds sum to exactly one whole, with no accumulated drift.

**An event ("hap") = value + whole + part.** Each returned event bundles a **value** with two time arcs:

- **whole** — the event's full logical extent (its true begin/end).
- **part** — the portion of the whole actually intersecting the current query (the whole clipped to the query window).

The part fits inside the whole; often `whole == part`. A query returns a **list** of events, which is how polyphony works: many events can be active simultaneously, each with its own arcs.

**Onset.** An event "has an onset" when `whole.begin == part.begin` — i.e. the query caught the event's true start, not a carried-over fragment. A scheduler triggers a sound once at its onset rather than re-firing for every overlapping query slice.

**Discrete vs continuous (analog).** Discrete patterns emit events with a definite `whole` (notes, samples, sequence steps). Continuous/analog patterns (signals like `sine`, `saw`, `rand`) have a value at *every* point in time and therefore have **no** `whole`; they are sampled by reading their value over the query window. The two natures live in one datatype so they can be combined (e.g. multiply a discrete note pattern's cutoff by a continuous sine).

> **Source.** Strudel technical manual ([patterns](https://strudel.cc/technical-manual/patterns/), [internals](https://strudel.cc/technical-manual/internals/)); TidalCycles innards ([what is a pattern](https://tidalcycles.org/docs/innards/what_is_a_pattern/)); Alex McLean, *Making Programming Languages to Dance to* (FARM 2014), [slab.org/tmp/p63.pdf](https://slab.org/tmp/p63.pdf). Prose and conceptual contracts only — no implementation code consulted.

---

## 2. Sequences & steps

### Sequence (whitespace-separated steps)

**Syntax**

```
step1 step2 step3 ...
```

Steps are separated by one or more spaces. The whole string is the mini-notation pattern.

**Meaning** — A sequence is an ordered list of **steps** read left-to-right in time. Each whitespace-separated token is one step. The number of steps determines how the enclosing time span is divided: the steps share that span equally (see §6). At the top level, the span is exactly one cycle.

**Example**

```
c e g b
```

A sequence of four steps (four notes), played in order, each occupying a quarter of the cycle.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/) ("Picture every element of your cycle as a step").

### Even subdivision by step count

**Syntax** — (implicit) Adding steps to a sequence divides the enclosing span into that many equal slots.

**Meaning** — Within any sequence (top-level cycle *or* a bracket group), the available time is divided **evenly** among the steps: N steps → each step gets 1/N of that span. You never write durations; you add/remove steps and the slot sizes recompute. Each step's `whole` is `[i/N, (i+1)/N)`.

**Example**

```
bd bd bd bd
```

Four steps, each a quarter-cycle: `bd:[0,1/4)`, `bd:[1/4,1/2)`, `bd:[1/2,3/4)`, `bd:[3/4,1)`.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [strudel.cc/workshop/first-notes](https://strudel.cc/workshop/first-notes/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/).

---

## 3. Step kinds (tokens)

A step is a single token. The mini-notation grammar yields **neutral tokens**; whether a bare token is interpreted as a sample name, a note name, or a numeric index is decided by the **wrapping function** (`s()`/`sound()` vs `note()` vs `n()`), not by the notation itself (see §15). The recognized token shapes are:

### Word / sample (folder) name

**Syntax** — a bare identifier, e.g. `bd`, `hh`, `cp`, `sd`, `arpy`, `superpiano`, `bass`.

**Meaning** — Names a sound. In sample-based use this is the name of a sample *folder* (the "name" of the sound).

**Example**

```
bd hh sd hh
```

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/) ("you are in fact entering the name of the folder").

### Number

**Syntax** — a numeric literal, e.g. `60`, `36`, `0`, `2` (and decimal values like `1.5`, and negative values like `-2`).

**Meaning** — A number is a valid step and occupies a slot like any other. In note context it is a MIDI-style note number (`60` = middle C); in `n()`/index contexts it selects an index/value; negative values are meaningful (e.g. a negative `n()` index wraps downward). Numbers subdivide exactly like words. Note that a number used as a **step** is distinct from a number used as an operator **argument** (e.g. the `2.75` in `bd*2.75`); the same numeric lexeme appears in both roles, distinguished by position.

**Example**

```
<36 34 41 39>
```

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [strudel.cc/workshop/first-notes](https://strudel.cc/workshop/first-notes/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/).

### Note name

**Syntax** — a pitch letter `a`–`g`, an optional accidental (e.g. `#` for sharp), and an optional octave number, e.g. `c`, `e`, `g`, `c4`, `e5`, `b4`, `f#4`, `g3`.

**Meaning** — A named pitch. Without an octave, a default octave is assumed. Note names only mean pitches in a pitch context (`note()`); a bare letter could otherwise be a sample name.

**Example**

```
e5 [b4 c5] d5 c5 b4
```

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/).

### Sample with index (`name:index`)

**Syntax** — `name:index`, e.g. `bd:3`, `arpy:1`, `sn:2`, `808:4`.

**Meaning** — A sound name, a colon, and an integer index. The name selects the folder/sound; the index selects a specific file/variant within that folder. The whole `name:index` token is a single step.

**Example**

```
arpy:1 arpy:2 arpy:3
```

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/) (colon selects "a specific file in the selected folder").

---

## 4. Rests / silence (`~`)

**Syntax** — `~`, a tilde used as a step.

**Meaning** — A **rest**: it occupies a step's slot with silence. It counts as a full step for subdivision (it takes up its slice of time) but produces no sounding event. This is how gaps are expressed without collapsing the cycle's subdivision. It is distinct from `_` (the underscore *elongates* the previous event rather than silencing — see §7). The empty pattern that produces no events at all is conceptually called *silence*.

**Example**

```
~ hh
```

Two equal half-cycle steps: a rest, then a hi-hat. The rest still "uses up" its 1/2 of the cycle.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/) ("'~' represents a rest, and will create silence between other events"); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/) ("Create a rest"); McLean FARM 2014.

> **Note.** Strudel's mini-notation page mentions `-` may *also* act as a rest in some places, but the canonical/primary rest symbol is `~`; the contexts where `-` is accepted are not clearly delimited. A `-` is also the leading character of a negative number step (`-2`), so a lexer must disambiguate `-`-as-rest from `-`-as-sign — see [Ambiguities](#ambiguities--open-questions).

---

## 5. Subdivision & grouping with `[ ]`

### Grouping / subdivision

**Syntax**

```
[ step step ... ]
```

A bracketed sub-sequence placed where a single step would go.

**Meaning** — Square brackets group several steps into **one step** of the enclosing sequence. The group occupies a single slot of the outer sequence, and its contents subdivide *that slot* evenly among themselves. A group is a step whose internal time is recursively subdivided.

**Example**

```
e5 [b4 c5] d5 c5 b4
```

Five outer slots. `[b4 c5]` is one slot; inside it, `b4` and `c5` each take half: with the slot at `[1/5,2/5)`, `b4:[1/5,3/10)` and `c5:[3/10,2/5)`.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/) ("their duration becomes the length of one event in the outer sequence"); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/) ("Create a pattern grouping").

### Arbitrary nesting

**Syntax** — `[ ... [ ... [ ... ] ... ] ... ]`. Bracket groups may contain bracket groups to any depth.

**Meaning** — Brackets nest arbitrarily; each level subdivides its parent's slot recursively. Each inner group is one step of its immediate parent. Tidal describes "infinite layers of subdivisions," limited only by "time and human perception." There is no stated maximum depth.

**Example**

```
[bd [hh [cp sn:2] hh]] bd bd bd
```

Three levels of nesting inside the first of four top-level slots.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/).

---

## 6. The cycle as the unit of time

**Syntax** — (implicit) The entire top-level sequence occupies exactly one cycle. No explicit operator.

**Meaning** — The **cycle** is the base unit of time. A top-level sequence is spread evenly across exactly **one** cycle, regardless of how many steps it has. Adding steps does **not** lengthen the pattern — "the overall duration of time does not change, and instead each note length decreases." Integer query boundaries `0, 1, 2, …` mark whole cycles; `queryArc(0,1)` is exactly one cycle, `queryArc(0,2)` two cycles.

Cycles map to wall-clock seconds only via the current tempo (1 cycle defaults to 1 second, but this is purely a tempo/scheduler choice). The notation itself is **unitless** — pure cycles.

**Example**

```
c e g b
```

One cycle of 4 equal notes (each 1/4 cycle). Adding a step —

```
c d e f g a b
```

— gives one cycle of 7 notes (each ~1/7 cycle); the total stays one cycle, each note shorter.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [strudel.cc/workshop/first-notes](https://strudel.cc/workshop/first-notes/); [strudel.cc/technical-manual/patterns](https://strudel.cc/technical-manual/patterns/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); McLean FARM 2014 (the timeline as an infinite spiral; each cycle a natural number subdividable by rationals; the first beat of a cycle is the "sam").

> **Note.** Beginner docs conflate "cycle" and "second" at the default tempo. The cycle is the true intrinsic unit; the second is a tempo-dependent rendering. The exact default tempo/CPS is not stated on the notation pages.

---

## 7. Timing & repeat operators (`* / ! @ _`)

These operators reshape how time is apportioned among steps. The two most easily confused are `*` (subdivide *within* a slot) and `!` (add *sibling* slots) — see the dedicated subsection.

### Speed up (`*`)

**Syntax** — `step*n` (in Strudel `n` may be a decimal, e.g. `bd*2.75`, and may itself be a pattern).

**Meaning** — Subdivides the step's **own slot** into `n` faster repeats. It does **not** add siblings or change the sequence's step count. Equivalent to applying `fast(n)` to that step.

**Example**

```
bd*2 sd
```

Equivalent to `[bd bd] sd` — two slots; the first holds two fast `bd`, the second one `sd`.

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/) (`bd*4` == `fast(4)`).

### Patterned speed-up factor (`*` with a pattern)

**Syntax** — `step*` followed by an alternating sequence or bracket pattern, e.g. `bd*<2 3>`.

**Meaning** — The `*` factor can itself be a pattern; with an alternating sequence the multiplier changes per cycle.

**Example**

```
bd*<2 3>
```

Cycle 1: `bd bd`; cycle 2: `bd bd bd`; alternating.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [strudel.cc/learn/time-modifiers](https://strudel.cc/learn/time-modifiers/). *Strudel-flavored: the Tidal reference shows no patterned argument to `*` or `/`.*

### Slow down (`/`)

**Syntax** — `step/n` (in Strudel `n` may be a decimal).

**Meaning** — Stretches the step across `n` cycles; it plays once every `n` cycles. Equivalent to `slow(n)`.

**Example**

```
bd cp/2
```

`bd` every cycle; `cp` sounds every other cycle.

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/) (`cp/2` every other cycle); [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/) (`bd/2` == `slow 2`).

### Replicate (`!n`)

**Syntax** — `step!n`.

**Meaning** — Adds `n` independent, equal-length **sibling** steps, each its own slot, expanding the sequence's step count. Distinct from `*`, which multiplies *within* one step.

**Example**

```
bd!3 sd
```

Equivalent to `bd bd bd sd` — four equal steps.

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); [strudel.cc/workshop/first-notes](https://strudel.cc/workshop/first-notes/) (`c!2` == `c c`).

### Bare replicate (`!`)

**Syntax** — `step ! !` — one bare, space-separated `!` per extra copy.

**Meaning** — A bare `!` repeats the previous step as a new equal sibling. `a ! !` == `a!3` == `a a a`.

**Example**

```
a ! !
```

Three `a` events.

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); [club.tidalcycles.org — Week 1, Lesson 4](https://club.tidalcycles.org/t/week-1-lesson-4-mini-notation-part-2/416). *Not shown on Strudel pages, which only show the attached `c!2` form.*

### Elongate / weight (`@n`)

**Syntax** — `step@n`. The default (no `@`) is weight 1.

**Meaning** — Gives the step a **weight** of `n` units; it occupies proportionally more of the slot than weight-1 siblings (steps become proportional to their weights, not equal). `a@3 b` gives `a` three units and `b` one. `a@3` is equivalent to `a _ _` (the step followed by two elongation underscores).

**Example**

```
a@2 b
```

`a:[0,2/3)`, `b:[2/3,1)` — `a` is twice as long as `b`.

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); [strudel.cc/workshop/first-notes](https://strudel.cc/workshop/first-notes/); [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/) ("no `@` is like `@1`").

### Elongation step (`_`)

**Syntax** — `step _ _` — one bare, space-separated underscore per extra unit.

**Meaning** — A bare `_` is a hold/tie that **extends the previous event** into that slot; each `_` adds one step's worth of duration. `c _ _ eb` == `c@3 eb`. It is the numeric twin of `@n`. Distinct from `~` (silence): `_` stretches the prior event, `~` produces a gap. An underscore may follow a rest in a sequence (`bd _ _ ~ sd _`).

**Example**

```
bd _ _ hh*4
```

`bd` is held across three step-slots (itself plus two underscores) before the hi-hats.

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/) ("Elongate ... extend the duration of an event for x steps"); [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/) (example only).

### `*` vs `!` — the key distinction

**Syntax** — `step*n` (stays in one slot) vs `step!n` (becomes `n` slots).

**Meaning** — `*n` subdivides **one slot** into `n` faster hits; the sequence's step count and total length are unchanged. `!n` adds `n` **sibling steps**, lengthening the step count. Both forms produce the same number of events for a single bare step in isolation, but compose differently inside a sequence.

**Example**

```
bd*3 sd     -- 2 slots: [bd bd bd] then sd
bd!3 sd     -- 4 slots: bd  bd  bd  sd
```

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); [strudel.cc/workshop/first-notes](https://strudel.cc/workshop/first-notes/). Both canonical sources state this directly.

### Which operator arguments may be patterned

The docs are uneven about which postfix arguments accept a *pattern* (e.g. `<2 3>`) rather than a literal number. To give a parser one consistent rule, patternloom separates **what the documentation shows** from **what the API admits**:

| Operator | Literal arg | Decimal arg | Patterned arg (e.g. `<2 3>`) |
|---|---|---|---|
| `*n` (speed up) | yes | yes (Strudel: `*2.75`) | **documented** (Strudel: `bd*<2 3>`) |
| `/n` (slow down) | yes | yes (Strudel: `/2.75`) | not documented on canonical pages |
| `!n` (replicate) | yes (integer) | — | not documented |
| `@n` (weight) | yes | unstated (integer implied) | not documented |
| `(k,n[,rot])` (euclid) | yes (integers) | — | function-form `euclid` accepts patterned `k`/`n` |

Only patterned `*` is shown directly in the notation docs. The function-form combinators in [§14](#14-the-chainable-combinator--function-surface) (`fast`, `slow`, `euclid`, …) are uniformly **patternable**, which is the model [`INTERFACE.md` §6](INTERFACE.md) encodes via `Patternable<number>`. A uniform implementation may therefore accept a patterned argument anywhere a number is allowed (for grammar regularity), but only patterned `*` is *guaranteed* by the upstream notation docs — the rest are an implementation extension. This split is restated in the [Ambiguities](#ambiguities--open-questions).

---

## 8. Alternation `<a b c>`

**Syntax**

```
<a b c>
```

Also combinable: `<a b c d>*n` (play `n` of the rotating elements per cycle), `<a b c>/n`.

**Meaning** — Angle brackets pick exactly **one** element per cycle, advancing to the next element each successive cycle and wrapping around. Functionally equivalent to dividing a square-bracket sequence by its element count: `<a b c d>` == `[a b c d]/4`. The angle-bracket form lets you add/remove elements without changing a trailing divisor. The whole group still occupies **one step** in its parent context. This is **deterministic** rotation (contrast `|`, §12, which is stochastic).

**Example**

```
note("<e5 b4 d5 c5>")
```

Cycle 1 → `e5`, cycle 2 → `b4`, cycle 3 → `d5`, cycle 4 → `c5`, then repeats. In a sequence, `bd <sd hh cp>` plays `bd sd`, then `bd hh`, then `bd cp` on successive cycles.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/).

---

## 9. Polymeter `{a b c}%n`

### Single-layer polymeter

**Syntax**

```
{a b c}%n
```

Also bare `{a b c}` (steps-per-cycle inferred).

**Meaning** — Curly braces denote **polymeter**: every element shares one uniform pulse/step duration, but the group's length is independent of the cycle. Unlike `[ ]` (which squashes its contents to fit one slot), `{ }` keeps each element at the same step duration. `%n` explicitly sets how many steps are emitted **per cycle**. If the list has more than `n` elements, it **loops**: it takes `n` steps this cycle, then continues where it left off next cycle, rotating its content across cycles. Without `%n`, the steps-per-cycle defaults to the **length of the (first/left) pattern** — i.e. the number of top-level steps in the first layer (a nested group counts as one step). This is the default patternloom adopts; the documented cross-dialect wrinkle is recorded in the [Ambiguities](#ambiguities--open-questions).

**Example**

```
note("{c d e f g f e d}%2")
```

Emits 2 notes per cycle: `c d`, then `e f`, then `g f`, then `e d`, then wraps.

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); [strudel.cc/learn/factories](https://strudel.cc/learn/factories/); [strudel.cc/learn/stepwise](https://strudel.cc/learn/stepwise/). *Note: Strudel's primary `/learn/mini-notation/` page does not document `{}`/`%n` at all — the feature lives on `/learn/factories/` and `/learn/stepwise/`.*

### Multi-layer polymeter `{a b, c d e}`

**Syntax**

```
{a b, c d e}
```

Optionally `{a b, c d e}%n`.

**Meaning** — A comma inside curly braces stacks **multiple polymetric layers** that share the same step rate (pulse) but have **different lengths**. Each layer loops at its own length, so the layers drift/phase against each other, realigning only at the least common multiple (LCM) of their lengths. Without `%n` the shared step count is taken from the first/left layer; with `%n` all layers are aligned to `n` steps per cycle.

**Example**

```
s("{bd sd stab, cp arpy cr arpy}")
```

Left layer = 3 steps, right = 4; at the left layer's 3-step rate the 4-step right layer wraps, so `cr` lands on different parts of the 3-beat pattern; the two realign every 12 steps (LCM of 3 and 4).

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); [strudel.cc/learn/factories](https://strudel.cc/learn/factories/).

> **Contrast with comma-in-`[ ]` (§10).** Comma in `[ ]` = same cycle period, different event **rates** (polyrhythm). Comma in `{ }` = same step rate, different bar **lengths** (polymeter).

---

## 10. Parallel / stacking (comma)

**Syntax**

```
[a, b, c]
```

Comma-separated layers inside square brackets. Strudel also allows a bare top-level `a, b, c`. The function form is `stack(...)`.

**Meaning** — A comma separates parallel **layers** that all play **simultaneously** (superposition / polyphony / chords). All comma-separated parts are stretched to occupy the **same** time span (the slot of the enclosing group; one cycle at top level); they do **not** divide time between each other. Each layer keeps its own internal subdivision, so layers with different event counts produce cross-rhythm (polyrhythm) within a shared period. This is the notation-level expression of the model's core polyphony: a query returns a list of co-occurring events. The vertical/listing order of stacked layers is **not meaningful** — they are purely simultaneous, with no precedence.

**Example**

```
[g3,b3,e4]          -- a three-note chord, all at once over [0,1)
[bd sd, hh hh hh]   -- "bd sd" (2 events) against "hh hh hh" (3 events) over one cycle
```

The second example equals `stack [ "bd sd", "hh hh hh" ]`.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); McLean FARM 2014 (stacking order not meaningful).

---

## 11. Euclidean rhythms `(k,n)` and `(k,n,rot)`

### Euclidean rhythm (2-arg)

**Syntax**

```
name(k, n)
```

`k` = number of onsets (hits/beats); `n` = number of steps/segments. E.g. `bd(3,8)`.

**Meaning** — Distributes `k` onsets **as evenly as possible** across `n` steps, filling the remaining `n − k` steps with rests. The value to the left of the parentheses is placed on each onset. The onset/rest pattern is computed by **Bjorklund's algorithm**, which Toussaint frames as a visualization of the repeated-subtraction form of the **Euclidean algorithm** (hence "Euclidean rhythm," denoted `E(k,n)`). Equivalent to the rest-expanded verbose sequence and to the function-form `euclid(k, n)`.

**Example**

```
bd(3,8)
```

Produces the box pattern `x . . x . . x .` (the Cuban *tresillo* / Habanera, `E(3,8)`), equivalent to `bd ~ ~ bd ~ ~ bd ~`.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); Godfried Toussaint, *The Euclidean Algorithm Generates Traditional Musical Rhythms* ([banff-extended.pdf](https://cgm.cs.mcgill.ca/~godfried/publications/banff-extended.pdf)).

> **Note.** A Tidal phrasing referring to the "greatest common divisor of two numbers" is imprecise — the operative behavior is "`k` onsets spaced as evenly as possible over `n` steps" (Bjorklund). GCD relates only to the underlying Euclidean algorithm, not to the count of onsets.

> **Note (left operand / base pattern).** Every documented example places a single atom or word to the left of the parentheses (`bd(3,8)`, `c3(3,8)`). The docs do **not** show — and therefore do not define — whether the operand on each onset may itself be a sub-pattern or stack (e.g. `[bd cp](3,8)`). Treat the left operand as a single step whose value is placed on each onset; richer left operands are an [open question](#ambiguities--open-questions).

### Euclidean rhythm (3-arg, rotated)

**Syntax**

```
name(k, n, rot)
```

`rot` = rotation/offset in steps. E.g. `bd(3,8,2)`.

**Meaning** — As the 2-arg form, but the resulting onset pattern is **rotated** by `rot` steps, changing which step the rhythm begins on without changing the number of onsets or the evenness.

**Example**

```
bd(3,8)    ->  x ~ ~ x ~ ~ x ~
bd(3,8,2)  ->  ~ x ~ ~ x ~ x ~
```

(The Tidal box-notation example `(3,8,2) -> ~ x ~ ~ x ~ x ~` is the authoritative disambiguator for rotation direction.)

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/).

> **Note (rotation sign).** The rotation direction/sign wording differs between docs (Tidal: "moving the pattern left by the number of steps"; Strudel: sets the "starting position"). The notation docs do **not** make the two dialects' sign convention explicit, and Strudel's sign is unverified from prose alone. The only authoritative disambiguator in the documentation is Tidal's box example `(3,8,2) → ~x~~x~x~` (above), which shows a **positive offset rotating the pattern earlier / left**. Because the notation docs leave this genuinely under-determined, the *binding* engineering decision is recorded once in [`INTERFACE.md` §7](INTERFACE.md), which adopts that left-rotation convention for patternloom; this spec documents the underlying ambiguity (see [Ambiguities](#ambiguities--open-questions)). The two documents agree: the notation is ambiguous, and the box example is the chosen tie-breaker.

---

## 12. Random choice (`|`) and degrade (`?`)

These two stochastic operators are easy to conflate but are **distinct**: `|` *chooses one of several alternatives*; `?` *drops an event with some probability*.

### Random choice (`|`)

**Syntax**

```
[a | b | c]
```

Pipe-separated alternatives, inside a group or at top level (`a | b | c`).

**Meaning** — `|` separates alternatives from which exactly **one** is chosen **at random**, with equal probability, independently each cycle. Unlike `<...>` (deterministic rotation), `|` is **stochastic** — the choice is re-rolled every cycle. The chosen alternative occupies the whole slot of the group for that cycle. At the top level it selects one alternative for the whole cycle; the function-form equivalent is `chooseCycles`/`randcat` (per-cycle uniform choice — see [§14.2](#142-conditional--accumulation--probabilistic-combinators)). The basic `|` operator is **unweighted**; weighted per-cycle selection requires the `wchooseCycles` function form.

**Example**

```
[bd*4 | hh*12 | cp*2]
```

Each cycle plays one of the three sub-patterns, each with 1/3 probability.

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/) ("Choose between multiple events with an equal probability").

### In-string degrade (`?`, default 50%)

**Syntax** — `<event>?`, appended directly after an event or group, e.g. `hh?`, `[g3,b3,e4]*8?`.

**Meaning** — Gives the preceding event a **50% chance of being removed** (silenced). It is the in-notation shorthand for `degradeBy(0.5)` / `degrade()`. The dice are rolled **per event occurrence** (each step/repetition decided independently), so a different subset plays each cycle.

**Example**

```
[hh?]*8
```

An 8-step hi-hat where each hit has a 50% chance of dropping out (== `degrade()`).

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [strudel.cc/learn/random-modifiers](https://strudel.cc/learn/random-modifiers/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/) ("Randomly remove events ... with a probability of 1/2").

### In-string degrade with explicit probability (`?p`)

**Syntax** — `<event>?<decimal 0..1>`, e.g. `hh?0.2`, `hh?0.8`. The decimal is a probability in `[0, 1]`; the documented examples always write a leading zero (`0.2`, `0.8`), but a bare-decimal form (`.2`) is a reasonable lexical extension a parser may accept — see [Ambiguities](#ambiguities--open-questions).

**Meaning** — Gives the preceding event the specified probability of being **removed**. The number is `P(remove)` — `?0.1` = 10% chance of removal. In-notation shorthand for `degradeBy(p)`.

**Example**

```
[hh?0.2]*8
```

Each of 8 hats has a 20% chance of being dropped (== `degradeBy(0.2)`).

> **Source.** [strudel.cc/learn/mini-notation](https://strudel.cc/learn/mini-notation/); [strudel.cc/learn/random-modifiers](https://strudel.cc/learn/random-modifiers/); [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/); [tidalcycles.org/docs/reference/randomness](https://tidalcycles.org/docs/reference/randomness/).

> **Important.** The number after `?` is the **removal** probability, not a keep probability — despite one ambiguous Tidal `?0.8` example. Canonical definitions are unambiguous (`?0.1` → 10% chance of being removed; `?0.2` == `degradeBy(0.2)`).

### Randomness / determinism model

All randomness is **pseudo-random** and derived from a deterministic oscillator (`rand`: pseudo-random float `0.0..1.0`; `irand n`: pseudo-random integers `0..n-1`). `degrade`/`sometimes`/`someCycles`/`?` all sample this stream, which is why complementary calls (`degradeBy` vs `undegradeBy`) can be made exact on the same stream. Because the stream is a deterministic function of cycle position, the same pattern at the same cycle position yields the same result (reproducible across replays); distinct `?`/random tokens are offset so they decide independently.

> **Source.** [tidalcycles.org/docs/reference/randomness](https://tidalcycles.org/docs/reference/randomness/); [strudel.cc/learn/random-modifiers](https://strudel.cc/learn/random-modifiers/).

> **Note.** No user-facing **seed** API is documented in the notation references. The per-`?`-token offset that makes `c4? e4? g4?` decide independently is described only in changelog/PR discussion as an internal offset — for a clean-room parser, the documented guarantee is only: per-event probability with independent-feeling decisions; the exact offset scheme is implementation-defined.

---

## 13. Dot (`.`) grouping shorthand

**Syntax**

```
a b . c d e
```

Periods (surrounded by spaces) split a sequence into groups without brackets.

**Meaning** — The dot is shorthand for bracket grouping: each `.`-delimited segment becomes its own group at that level, and those groups divide the time evenly. `bd sd . hh hh hh` is equivalent to `[bd sd] [hh hh hh]` — two equal halves, the first subdivided into 2, the second into 3. It can be combined with brackets and nesting.

**Example**

```
bd sd . hh hh hh    ==    [bd sd] [hh hh hh]
```

> **Source.** [tidalcycles.org/docs/reference/mini_notation](https://tidalcycles.org/docs/reference/mini_notation/). *Documented on the TidalCycles reference page; not surfaced on the Strudel mini-notation page, so possibly Tidal-specific (see [Ambiguities](#ambiguities--open-questions)).*

---

## 14. The chainable combinator / function surface

Beyond the mini-notation **string**, patterns are transformed by a chainable **function surface**. Conventions that apply throughout:

- **Chained vs curried forms.** Docs use `pat.fn(arg)` (method) and `fn(arg, pat)` (curried) interchangeably; equivalence is shown by example.
- **Patternable arguments.** Nearly every numeric/string argument can itself be a pattern (a mini-notation string), so the argument varies over time on its own time grid.
- **Higher-order combinators take a function.** `every`, `jux`, `off`, `chunk`, `sometimes`, `superimpose`, `layer`, `echoWith` take a **function** argument (commonly an arrow `x => x.transform()`), not a control pattern.

### 14.1 Time / structure transforms

| Function | Syntax | Meaning |
|---|---|---|
| **fast** (alias `density`) | `.fast(factor)` | Speeds up by `factor`, repeating it `factor` times per cycle. Equivalent to mini-notation `*`. Factor may be a pattern. |
| **slow** (alias `sparsity`) | `.slow(factor)` | Stretches across `factor` cycles. Equivalent to mini-notation `/`. Inverse of `fast`. |
| **rev** | `rev()` (or bare `rev` as an arg) | Reverses every cycle in time; each cycle plays back-to-front independently. |
| **iter** / **iterBack** | `.iter(n)` / `.iterBack(n)` | Divides into `n` parts; each successive cycle rotates the starting subdivision forward (back for `iterBack`) by one, wrapping after the last. Spreads one rotation over `n` cycles. |
| **palindrome** | `palindrome()` | Forward on even cycles, reversed on odd; equivalent to `every(2, rev)`. |
| **ply** | `.ply(n)` | Repeats each individual event `n` times *within that event's own timespan* (distinct from `fast`, which repeats the whole pattern). `n` may be patterned. |
| **segment** (alias `seg`; Tidal `discretize`) | `.segment(n)` | Samples a continuous signal `n` times per cycle, turning it into `n` discrete events. |
| **range** (also `rangex`, `range2`) | `.range(min, max)` | Rescales a unipolar `0..1` signal onto `[min, max]`. `rangex` uses an exponential curve (good for frequency); `range2` expects bipolar `-1..1` input. |
| **struct** | `.struct(binaryPattern)` | Imposes a rhythmic structure (`x`/`1` = hit, `~`/`0` = rest) onto the target's values: values are sampled where the boolean is true, silenced where false. Separates *what* from *when*. |
| **mask** | `.mask(binaryPattern)` | Gates an existing pattern by a boolean: events where the mask is `0`/`~` are removed; where `1`/`x` pass through. Unlike `struct`, imposes no new onsets. |
| **euclid** / **euclidRot** / **euclidLegato** | `.euclid(k, n)` / `.euclidRot(k, n, rot)` / `.euclidLegato(...)` | Function form of the mini-notation `(k,n[,rot])` sugar. `euclidLegato` holds each pulse until the next (no gaps). `k`/`n` may be patterned. |
| **chunk** / **chunkBack** / **fastChunk** | `.chunk(n, fn)` | Splits into `n` parts; one part per cycle, applies `fn` to only that rotating part, cycling through all parts over `n` cycles. |

**Examples**

```
s("bd hh sd hh").fast(2)                 -- == [bd hh sd hh]*2
note("c d e g").rev()                     -- and as an arg: jux(rev)
s("bd ~ sd cp").ply("<1 2 3>")            -- each hit retriggered 1, then 2, then 3 times
note(saw.range(40,52).segment(24))        -- saw sampled into 24 discrete notes/cycle
note("c,eb,g").struct("x ~ x ~ ~ x ~ x")  -- chord onsets imposed by a boolean
note("c [eb,g] d [eb,g]").mask("<1 [0 1]>")
note("c3").euclid(3,8)                     -- tresillo x~~x~~x~
```

> **Source.** [strudel.cc/learn/time-modifiers](https://strudel.cc/learn/time-modifiers/); [strudel.cc/learn/conditional-modifiers](https://strudel.cc/learn/conditional-modifiers/); [strudel.cc/functions/value-modifiers](https://strudel.cc/functions/value-modifiers/); [strudel.patternclub.org/workshop/functions](https://strudel.patternclub.org/workshop/functions/).

#### Boolean (binary) patterns

`struct`, `mask`, and `when` take a **boolean pattern** — an ordinary mini-notation sequence whose tokens are interpreted as `true`/`false` rather than as sounds. It is the same notation as everywhere else (sequences, `[ ]`, `< >`, `*`, `~` rests, etc.); only the **token vocabulary** is specialized:

- **True** is written `x`, `t`, `true`, or the digit `1`.
- **False** is written `f`, `false`, or the digit `0`. (A `~` rest also reads as "no hit / false" in this position, since it produces no event.)

The documented examples use the `x`/`~` style (`struct("x ~ x ~ ...")`) and the `1`/`0` style (`mask("<1 [0 1]>")`) interchangeably; both denote the same boolean sequence. Because these are just patterns, all the structural operators apply: `struct("x(3,8)")` imposes a Euclidean boolean structure, `mask("<1 0>")` alternates whole-cycle gating, and `struct("[x x] ~")` subdivides.

This is the one place the wrapping function asks the parser for a **boolean** reading of a token rather than a neutral one. A parser may keep emitting neutral tokens and let `struct`/`mask`/`when` coerce `x`/`t`/`true`/`1` → true and `f`/`false`/`0`/`~` → false, which keeps the core grammar uniform (see [§15](#15-value-patterns-vs-control-patterns) and the [Ambiguities](#ambiguities--open-questions) on the boolean lexical category).

**Example**

```
note("c,eb,g").struct("x ~ x ~ ~ x ~ x")   -- x = hit, ~ = rest
note("c [eb,g] d [eb,g]").mask("<1 [0 1]>") -- 1 = keep, 0 = silence
```

> **Source.** [strudel.cc/learn/conditional-modifiers](https://strudel.cc/learn/conditional-modifiers/) (`struct`/`mask`/`when` examples using both `x`/`~` and `1`/`0`).

### 14.2 Conditional / accumulation / probabilistic combinators

| Function | Syntax | Meaning |
|---|---|---|
| **every** | `.every(n, fn)` | Applies `fn` once every `n` cycles (on the first cycle of each `n`-cycle group); other cycles unchanged. `palindrome == every(2, rev)`. |
| **firstOf** / **lastOf** | `.firstOf(n, fn)` / `.lastOf(n, fn)` | Apply `fn` on the first (resp. last) cycle of every `n`-cycle group — the explicit-targeting cousins of `every`. |
| **when** | `.when(binaryPattern, fn)` | Applies `fn` only during spans where the boolean pattern is true (an arbitrary schedule, more flexible than `every`). |
| **off** | `.off(time, fn)` | Superimposes a copy shifted later by `time` (a cycle fraction) and transformed by `fn`, keeping the original. A delayed, transformed echo. |
| **superimpose** | `.superimpose(fn, ...)` | Layers transformed copies on top of the unchanged original (stack of original + `fn(original)`). Like `off` with no delay. |
| **layer** | `.layer(fn, ...)` | Like `superimpose`, but the **original is dropped** — result is the stack of only the transformed copies. |
| **jux** | `.jux(fn)` | Splits to stereo: original in the left channel, `fn(original)` hard-panned right. Classic: `jux(rev)`. |
| **juxBy** | `.juxBy(amount, fn)` | Like `jux` with adjustable stereo width: `0` = centered (mono), `1` = hard L/R. `amount` may be patterned. |
| **echo** (legacy **stut**) | `.echo(times, time, feedback)` | Superimposes `times` copies, each offset by `time` cycles and velocity-scaled by `feedback` per step (decaying echo). `stut(times, feedback, time)` is the deprecated equivalent with the last two args swapped. |
| **echoWith** (alias `stutWith`) | `.echoWith(times, time, fn)` | Like `echo` but applies `fn(p, n)` to each copy, with the 0-based iteration index `n` available (progressive transforms). |
| **sometimes** / **sometimesBy** | `.sometimes(fn)` / `.sometimesBy(p, fn)` | Per-**event** random application of `fn` at probability `p` (default 0.5). Shorthands: `often` (0.75), `rarely` (0.25), `almostAlways` (0.9), `almostNever` (0.1), `always` (1), `never` (0). `p` may be patterned. |
| **someCycles** / **someCyclesBy** | `.someCycles(fn)` / `.someCyclesBy(p, fn)` | Like `sometimes` but rolled **once per cycle** — applies `fn` to a whole cycle or none of it. |
| **degrade** / **degradeBy** | `.degrade()` / `.degradeBy(amount)` | Randomly removes events (`amount` = `P(remove)`; `0` = remove none, `1` = remove all). Function form behind in-string `?`/`?p`. |
| **undegrade** / **undegradeBy** | `.undegrade()` / `.undegradeBy(amount)` | Inverse of `degrade`: keeps exactly what `degrade` would drop and vice versa. Probability direction is **inverted** (`0` = remove all, `1` = remove none). Exact complement only on a shared random stream. |
| **choose** / **chooseCycles** | `choose(a, b, …)` / `chooseCycles(a, b, …)` | Function-form random selection underlying `\|`. `choose` picks uniformly at random (continuously / per sampled point); `chooseCycles` (Tidal alias `randcat`) picks one element **per cycle** — the behavior the `\|` operator maps to (`chooseCycles("bd","hh","sd")` == `"bd \| hh \| sd"`). |
| **wchoose** / **wchooseCycles** | `wchoose([v, w], …)` / `wchooseCycles(…)` | Weighted random choice: each option carries a relative-probability weight (weights need not sum to 1). `wchooseCycles` (Tidal `wrandcat`) is the per-cycle weighted variant. There is **no** weighted form of the in-string `\|` operator — weighting requires these function forms. |

**Examples**

```
n("0 <[1 2] 3> ~ 4").sound("tone").every(4, rev)
"c3 eb3 g3".off(1/8, x => x.add(7)).note()
s("bd lt [~ ht] mt").jux(rev)
s("bd sd").echo(3, 1/6, .8)                 -- == s("bd sd").stut(3, .8, 1/6)
s("hh*8").sometimesBy(.4, x => x.speed("0.5"))
s("hh*8").degradeBy(0.2)                     -- drops ~20% each cycle
```

> **Source.** [strudel.cc/learn/conditional-modifiers](https://strudel.cc/learn/conditional-modifiers/); [strudel.cc/learn/accumulation](https://strudel.cc/learn/accumulation/); [strudel.cc/learn/effects](https://strudel.cc/learn/effects/); [strudel.cc/learn/random-modifiers](https://strudel.cc/learn/random-modifiers/); [tidalcycles.org/docs/reference/randomness](https://tidalcycles.org/docs/reference/randomness/); [tidalcycles.org/docs/reference/alteration](https://tidalcycles.org/docs/reference/alteration/).

> **Cross-system spelling.** Strudel `undegradeBy`/`undegrade` (lowercase d) vs Tidal `unDegradeBy`/`unDegrade` (capital D); Strudel `chooseCycles`/`wchooseCycles` vs Tidal `cycleChoose` and `randcat`/`wrandcat`; Tidal lowercase alias `somecycles`/`somecyclesBy`.

### 14.3 Value-pattern arithmetic

| Function | Syntax | Meaning |
|---|---|---|
| **add** | `.add(value \| pattern)` | Adds elementwise to a numeric pattern. On `note()`/`n()` patterns, note names are converted to MIDI first, so `add(7)` transposes a perfect fifth. Addend may be patterned. |
| **sub** | `.sub(value \| pattern)` | Subtracts elementwise; transposes downward on note/n patterns. |
| **mul** | `.mul(factor \| pattern)` | Multiplies each value (e.g. scale a ratio pattern up into a frequency range). |
| **div** | `.div(factor \| pattern)` | Divides each value (inverse of `mul`). |

These belong to a broader operator family (`set`, `keep`, `keepif`, `mod`, `pow`, bitwise `band`/`bor`/`bxor`, shifts, comparisons).

**Examples**

```
n("0 2 4".add("<0 3 4 0>")).scale("C:major")
note("c3 e3 g3".add("<0 5 7 0>"))
"<1 1.5 [1.66, <2 2.33>]>*4".mul(150).freq()
```

> **Source.** [strudel.cc/functions/value-modifiers](https://strudel.cc/functions/value-modifiers/).

### 14.4 Control-pattern constructors & params

| Function | Syntax | Meaning |
|---|---|---|
| **note** | `note("...")` or `pat.note()` | Tags each value as a **note** (pitch). Accepts note names (`c4`, `eb3`, `a#5`) or numeric MIDI/semitone values; names → MIDI internally so `add`/`sub` work. |
| **n** | `n("...")` or `pat.n()` | Context-overloaded: with `.scale()`, values are zero-based **scale-degree** indices (0 = root; negatives wrap downward); with `s()`/a sample bank, values select the **sample-variant** index (0-based, wraps past the count). |
| **sound** / **s** | `s("name ...")` or `.s("name")` | Selects the audio **source**: a sample name (`bd`, `hh`) or a synth waveform (`sawtooth`, `square`, `triangle`, `sine`; default `triangle`). |
| **gain** | `.gain(amount \| pattern)` | Per-event volume (exponential curve); patternable for accents. |
| **pan** | `.pan(pos \| pattern)` | Stereo position `0` (left) .. `1` (right); `0.5` = center. |
| **speed** | `.speed(rate \| pattern)` | Sample playback rate (also affects sample pitch); negative = reverse. |
| **room** (also `roomsize`/`rsize`) | `.room(wet \| pattern)` | Reverb wet/send level `0..1`; `roomsize` sets the reverb space `0..10`. |
| **scale** | `.scale("root:type")` | Quantizes `n()`/value indices onto pitches of the named scale (e.g. `"C:major"`, `"A4:minor"`). Root octave defaults to 3. May be patterned. |
| **stack** | `stack(a, b, ...)` or `a.stack(b)` | Plays patterns simultaneously (function form of mini-notation `,`); required to combine patterns of differing control types. |

**Examples**

```
note("a3 c#4 e4 a4").s("sawtooth")
n("0 2 4 6 4 2").scale("C:major")
s("hh*8").bank("RolandTR909").n("0 1 2 3")    -- n() as sample-variant index
s("hh*8").gain(".4!2 1 .4!2 1 .4 1")
s("[bd hh]*2").pan("<.5 1 .5 0>")
s("bd sd").room("<0 .2 .4 .8 1>")
stack( note("c2 eb2(3,8)").s("sawtooth").cutoff(800), s("bd(5,8), hh*8") )
```

> **Source.** [strudel.cc/learn/tonal](https://strudel.cc/learn/tonal/); [strudel.cc/learn/sounds](https://strudel.cc/learn/sounds/); [strudel.cc/learn/samples](https://strudel.cc/learn/samples/); [strudel.cc/learn/effects](https://strudel.cc/learn/effects/); [strudel.cc/learn/factories](https://strudel.cc/learn/factories/).

### 14.5 Continuous signals

Built-in continuous (analog) signals over one cycle, default range `0..1`: `sine`, `cosine`, `saw`, `isaw`, `tri`, `square` (waveforms); `rand` (uniform random), `perlin` (smooth noise). The `2`-suffixed variants (`sine2`, `saw2`, …) are bipolar `-1..1`. `irand(n)` = random integers `0..n-1`; `brand` = binary random `0`/`1`; `brandBy(p)` = binary random with `P(1) = p`. Being continuous, they have no discrete onsets until **sampled** via `segment(n)` (and optionally `range`/`slow`).

**Example**

```
n(sine.segment(16).range(0,15)).scale("C:minor")   -- sine swept across 16 sampled degrees/cycle
s("[bd sd]*2,hh*8").cutoff(sine.range(500,4000))    -- continuous LFO drives a discrete pattern's cutoff
```

> **Source.** [strudel.cc/learn/signals](https://strudel.cc/learn/signals/); [strudel.cc/technical-manual/internals](https://strudel.cc/technical-manual/internals/).

---

## 15. Value patterns vs control patterns

This distinction is **load-bearing** for a parser: the mini-notation grammar should emit **neutral** values and leave their interpretation to the caller.

**Value pattern** — a pattern whose events carry **bare scalars** (a number, a note name, a word). A value pattern is musically meaningless on its own: `"0 1 2 3"` is just numbers; `"c e g"` is just tokens. Arithmetic operators (`add`, `sub`, `mul`, `div`, `range`) and structure transforms (`fast`, `rev`, `struct`, …) operate on value patterns.

**Control pattern** — a pattern whose event **value is a map of named control parameters** (`{ note: …, s: …, gain: … }`) rather than a bare scalar. A param function (`note()`, `s()`/`sound()`, `n()`, `gain()`, `pan()`, …) **tags** a value pattern into a control pattern by labelling its values. This is the moment a bare token acquires meaning:

- `s("bd")` → interpret the token as a **sample/source name**.
- `note("c")` → interpret it as a **pitch**.
- `n("0")` with `.scale()` → a **scale-degree index**; `n("0")` with `s()`/`bank()` → a **sample-variant index**.

The same bare token `"c"` is a pitch under `note()` but a sample name under `s()`. **The mini-notation does not decide this — the wrapping function does.**

**How control patterns combine.** Chaining param functions sets **independent fields** on the same events: `note(...).s(...).gain(...)` merges per co-occurring event into one combined parameter map. Each field is its **own** sub-pattern that may have a **different length**, so length mismatches produce polymetric cross-rhythms. A later call to the **same** param **overrides** the earlier one (it does not stack two of them). `stack()` (the function form of `,`) plays whole patterns simultaneously and is required when combining patterns of differing control types.

**Example**

```
-- value pattern -> control pattern, fields merged per event:
s("bd sd").gain(0.5).lpf(1000)
  -- each onset carries { s: ..., gain: 0.5, lpf: 1000 }

-- a param on its own time grid (one lpf value per cycle), merged in:
s("bd sd [~ bd] sd").lpf("<4000 2000 1000 500>")

-- same token, two interpretations decided by the wrapping function:
note("c e g")   -- c,e,g are pitches
s("c e g")      -- c,e,g are (would be) sample names
```

> **Source.** [strudel.cc/functions/value-modifiers](https://strudel.cc/functions/value-modifiers/); [strudel.cc/learn/effects](https://strudel.cc/learn/effects/); [strudel.cc/learn/sounds](https://strudel.cc/learn/sounds/); [strudel.cc/learn/tonal](https://strudel.cc/learn/tonal/); McLean FARM 2014.

---

## Ambiguities & open questions

Collected for the parser/engine designer. Each item is something the public docs left unclear or contradictory; resolving them requires a design decision (and, where dialects diverge, choosing a target dialect — patternloom most resembles the **Strudel** JS dialect).

### Lexing / whitespace

- **Whitespace runs.** Whether multiple consecutive spaces equal a single delimiter is never stated; examples only ever show single spaces. Natural reading: runs of whitespace act as one separator. **Tabs/newlines as separators are not discussed.**
- **Word character set.** The allowed characters for a bare word (whether digits, `#`, `.`, etc. may appear mid-word) are not exhaustively specified.
- **Alternate rest `-`.** Strudel mentions `-` may also act as a rest "in some places," but the canonical symbol is `~`; the contexts where `-` is accepted are not delimited. Because `-` also begins a negative number, this collides with sign lexing (see *`-` sign vs rest vs negative number* under Operators).

### Time / interval semantics

- **Interval inclusivity.** Half-open `[begin, end)` is *implied* by non-overlapping adjacent example spans (e.g. `0→1/2` and `1/2→3/4`) but is **never stated explicitly**. Adopt and document a convention.
- **Continuous sample point — resolved in `INTERFACE.md`.** The exact point at which a continuous signal is sampled is left open by the *notation* docs: McLean's paper says "the midpoint of a range"; Strudel's user docs only say "sampled at discrete points" without naming begin/mid/end. `segment(n)`'s per-step sample point is likewise unspecified in prose. The binding engineering decision — **sample at the midpoint of each slice** — is recorded once in [`INTERFACE.md` §5](INTERFACE.md), following the academic source; this spec documents that the notation itself does not pin it.
- **Default tempo / CPS.** The notation pages never state the default cycles-per-second, only that 1 cycle ≈ 1 second "by default." (Out of notation scope, but needed for any rendering.)
- **`sam` terminology.** "sam" (first beat of a cycle) appears only in the McLean paper, not in user docs.

### Subdivision & weighting

- **Inner-slot boundary semantics.** The even-subdivision rule recurses through brackets, but the prose does not restate boundary semantics for inner slots; assume the same `[begin,end)` recursion.
- **`@` weight: integer vs fractional vs negative.** The `a@n == a` + `(n−1)` underscores equivalence implies integers, but a weight is conceptually a ratio. Whether fractional weights are allowed is unstated. A *negative* weight is nonsensical regardless, so a parser should reject `@-n` even though `-` is otherwise a legal number sign. Patterned weights (`@<2 3>`) are likewise undocumented.
- **Nested weight interaction.** Interaction of `@` weights with bracket subdivision (nested weights) is not exhaustively exampled; total-weight normalization (sum of weights = slot length) is implied but never given as a formula.
- **Leading `_`.** A leading underscore with no preceding event is undocumented.

### Operators

- **Patterned/decimal args (consolidated in §7).** Strudel uniquely documents decimal args (`*2.75`, `/2.75`) and a patterned multiplier (`*<2 3>`); the Tidal reference shows neither. Patterned arguments to `/`, `!`, and `@` are **undocumented** on the canonical pages. The [§7 table](#which-operator-arguments-may-be-patterned) is the single source of truth across this spec set: only patterned `*` is documented for the notation; the function-form combinators are uniformly patternable (the `Patternable<number>` model in `INTERFACE.md`). A regular parser may accept a patterned argument anywhere a number is allowed, treating everything beyond `*` as an implementation extension.
- **`-` sign vs rest vs negative number.** `-` may be a rest (per §4 / the *Alternate rest `-`* item above), the sign of a negative number step (`-2`), or the sign of a negative operator argument (`speed("-2")`). The lexer's disambiguation of `-` is not pinned by the docs; a parser must define it (e.g. `-` followed by a digit = negative number; a lone `-` surrounded by whitespace = rest).
- **Bare `!` scope.** Whether a bare `!` after a multi-token group repeats the **whole group** or just the **last token** is unstated.
- **`/`-divided sibling phase.** Which cycle a `/`-divided sibling (e.g. `cp/2`) first sounds on is not formalized.
- **Even spacing of `*` repeats.** The even spacing within a `*`-crammed slot is implied by the `[bd bd]` equivalence but not spelled out.

### Alternation / polymeter

- **Nested `<...>` advance rate.** Whether a `<...>` nested at depth advances on the outer cycle or on its own local step rate is not stated (only top-level examples are given). Same open question for `<...>*n` sub-cycle timing.
- **Polymeter no-`%n` default — cross-dialect contradiction (resolved here).** Tidal documents the default steps-per-cycle as "the length of the first/left pattern"; Strudel's `polymeter()` *constructor* prose implies "LCM of all layer lengths." These **differ** for `{a b, c d e}` without `%n`. **Decision:** for the bare `{...}` mini-notation form, patternloom uses the **first/left pattern's length** (the rule the mini-notation reference and stepwise pages state for the notation form); the LCM phrasing describes the `polymeter()` *function* default and is not applied to the bare-brace notation. §9 reflects this; flagged here because the upstream docs do not speak with one voice.
- **Bare-`{}` step counting.** Consistent with the decision above, a nested group inside `{}` (e.g. `[b c]`) counts as **one** step when inferring the no-`%n` step count (per the stepwise page's "counted at the top level").
- **Strudel page omission.** `{}`/`%n` is absent from Strudel's primary `/learn/mini-notation/` page (it lives on `/learn/factories/` and `/learn/stepwise/`). Treat polymeter as canonical despite the page-level gap.

### Euclidean

- **Rotation sign/direction — cross-dialect disagreement (decision in `INTERFACE.md`).** Tidal: "move left by `o`"; Strudel: sets "starting position" (sign unstated). The notation docs do not make the two agree, and Strudel's sign is unverified from prose. The Tidal box example `(3,8,2) → ~x~~x~x~` is the only authoritative disambiguator and shows a positive offset rotating **left/earlier**. patternloom adopts that convention as its binding decision in [`INTERFACE.md` §7](INTERFACE.md); this spec records the notation-level ambiguity. (The two documents are consistent: ambiguous notation, box example as tie-breaker.)
- **Left operand / base pattern.** Documented examples only ever show a single atom/word to the left of `(...)`. Whether the value placed on each onset may itself be a sub-pattern or stack (`[bd cp](3,8)`) is undefined; treat the left operand as one step until verified.
- **Starting phase.** Whether step 0 is always an onset at offset 0 is implied by examples but not stated as a rule.
- **Index overflow.** Behavior when a `name:index` exceeds the folder's file count is hinted (the absurd `cp:1238129038123` example) but wrapping/modulo is never stated. Whether the index may itself be a pattern is uncovered.

### Randomness / choice

- **No seed API.** No user-facing seed/re-seed control is documented; randomness is "pseudo-random" tied to cycle position. For a deterministic-rendering goal, define the seed contract yourself; the docs guarantee only reproducibility w.r.t. cycle position.
- **Per-`?`-token independence.** The offset that makes `c4? e4? g4?` decide independently is implementation-defined (changelog/PR discussion, not notation docs).
- **`?p` direction.** Settled: the number is `P(remove)`. Flagged only because one Tidal `?0.8` example reads ambiguously.
- **`?p` decimal lexing.** All documented examples write the probability with a leading zero (`?0.2`, `?0.8`). Whether a bare-decimal form (`?.5`) is accepted is unstated; a parser choosing to admit it should do so explicitly.
- **`|` granularity inside subgroups.** Top-level `|` selects one per cycle; the precise per-step behavior of `|` nested inside a faster subgroup is not fully detailed.
- **`undegradeBy` complementarity.** Exact non-overlap with `degradeBy` holds only on a **shared random stream**; the docs assert the property but do not spell out the shared-seed condition.

### Dot grouping

- **Dialect & precedence.** Confirmed on the TidalCycles reference page; **not** confirmed on the Strudel mini-notation page (possibly Tidal-specific). Precedence of `.` relative to other operators, and whether more than two dot-segments associate left/right, is not formalized (only the two-segment example exists).

### Function surface

- **`every` has no dedicated reference section.** Its `every(n, fn)` signature and "first cycle of each group" semantics are reconstructed from consistent examples plus the `palindrome == every(2, rev)` identity and the documented `firstOf`/`lastOf` relatives.
- **`n()` overload.** `n()` is scale-degree index with `.scale()`, sample-variant index with `s()`/`bank()` — disambiguated only by surrounding context. The docs do **not** state a precedence rule for the case where *both* `.scale()` and `.s()`/`.bank()` appear on the same chain; a parser/runtime must pick one (e.g. `.scale()` wins for pitch, with the sample bank still selecting the source) and document it.
- **Boolean (binary) pattern tokens.** `struct`/`mask`/`when` consume a boolean pattern in which `x`/`t`/`true`/`1` read as true and `f`/`false`/`0`/`~` as false (see [§14.1 Boolean patterns](#boolean-binary-patterns)). The core grammar emits these as neutral tokens with no boolean lexical category; the wrapping function performs the coercion. A parser must decide whether to recognize booleans lexically or to coerce neutral tokens at the call site — the latter keeps the grammar uniform.
- **`echo` vs `stut`.** The *only* difference is the order of the last two args (`echo`: `time, feedback`; `stut`: `feedback, time`). `stut` is deprecated.
- **`segment` vs `discretize`.** `segment`/`seg` is Strudel's name; `discretize` is Tidal's conceptual equivalent.
- **Curried arg order.** The curried form (`fast(p, pattern)`) arg order is only implied by examples, not stated normatively.
- **Cross-pattern key-collision precedence.** When two control patterns of differing structure merge, which event's params win and how onsets align follow the applicative/alignment rules (`appLeft`/`appRight`/`appBoth`) — a separate concern the notation docs do not formalize.
