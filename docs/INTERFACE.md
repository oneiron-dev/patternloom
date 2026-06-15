# patternloom — Library Interface (proposed API)

This document specifies the **public API an implementer builds to**. It is the
contract between the parser (`parse`) and any consumer (a scheduler, a sound
engine, a visualizer, a test harness). It is **engine-agnostic**: nothing here
emits audio, MIDI, or schedules wall-clock time. The library's job ends at one
thing — *given a time window, return the events that occur in it, in order*.

The design follows the Tidal/Strudel time model exactly as described in the
public documentation (see [`SOURCES.md`](SOURCES.md)): a *pattern is a pure
function of time*. There is no stored event list; you query a span and get
events back. The same query always yields the same result, and you may query
any interval at any granularity without changing the output. That purity is the
whole point — it is what lets a scheduler chop time into arbitrary chunks.

The surface notation this API parses and exposes is specified in
[`NOTATION-SPEC.md`](NOTATION-SPEC.md); the concrete string grammar the parser
accepts is in [`GRAMMAR.md`](GRAMMAR.md). This document is the *programmatic*
contract that sits on top of both.

> **Status:** spec-only. These signatures are the target the parser and runtime
> are written *against*; no implementation exists yet.
>
> **Division of labor with `NOTATION-SPEC.md`.** The notation spec is a faithful
> *description* of the documented notation, and it deliberately leaves the points
> the upstream docs leave open as **open** (see its
> [Ambiguities](NOTATION-SPEC.md#ambiguities--open-questions) section). This
> document is where those open points are **resolved into one binding
> implementer decision** — because a library has to pick. Where this file makes
> such a call (the sample-point of continuous signals, the rotation sign of the
> Euclidean offset, the polymeter default step count, how boolean patterns and
> numeric strings are coerced, how colliding control maps merge), it is flagged
> inline as **"resolving a NOTATION-SPEC-open point"** so the two documents are
> not read as contradicting each other: the notation spec records *what the docs
> say*, this spec records *what patternloom does*. Target dialect for every such
> call is the **Strudel** JS dialect (the one patternloom most resembles).

---

## 1. Time model

### 1.1 The cycle is the unit of time

Time is measured in **cycles**, not seconds. The cycle is the fundamental metric
unit and the anchor for every operation in the library. Integer boundaries
`0, 1, 2, …` mark whole cycles; `queryArc(0, 1)` is exactly one cycle.

A bare top-level sequence occupies **exactly one cycle**, regardless of how many
steps it has. `"a b c"` spreads `a`, `b`, `c` across one cycle (each `1/3`);
adding a fourth step `"a b c d"` does **not** lengthen the cycle — it shrinks
each slot to `1/4`. Subdivision is positional and automatic: you never write
durations, you add/remove steps and the slot sizes recompute.

The cycle is **unitless** as far as this library is concerned. One cycle maps to
wall-clock time only via a tempo (CPS — cycles per second) that a *scheduler*
owns, outside this library. patternloom deals purely in cycles.

### 1.2 Time is exact: rationals, never floats

Every time value — span endpoints, event extents, subdivision boundaries — is a
**rational number** (a ratio of two integers), never an IEEE-754 float.

This is non-negotiable, for one reason: **exactness**. A third is *exactly*
`1/3`, and three of them sum to *exactly* `1`. Musical subdivision is relentlessly
fractional — triplets, quintuplets, polyrhythms, nested groups that multiply
denominators (`[a [b [c d]]]` lands events at `1/3 · 1/2 · …`). Floating point
would accumulate rounding error across that arithmetic, so the boundary between
two adjacent slots would drift, events would land a hair early or late, and the
half-open interval test (`§4`) that decides which events fall in a window would
become unreliable. Rationals make every subdivision and every combination
provably precise.

```ts
/**
 * Exact rational time. Stored as numerator / denominator of integers,
 * always normalized (kept in lowest terms, denominator > 0).
 *
 * Implementers MAY use a BigInt-backed fraction to avoid integer overflow
 * when denominators multiply through deep nesting.
 *
 * NOTE: a Fraction is a VALUE object — never compare two Fractions with `===`
 * (that compares object identity). Use `equals()` / `compare()` (or the
 * `lt`/`lte`/`gt`/`gte` helpers) for all value comparisons.
 */
export interface Fraction {
  readonly n: bigint; // numerator
  readonly d: bigint; // denominator, > 0, gcd(n, d) === 1

  add(other: Fraction): Fraction;
  sub(other: Fraction): Fraction;
  mul(other: Fraction): Fraction;
  div(other: Fraction): Fraction;

  /** Negative if this < other, 0 if equal, positive if this > other. */
  compare(other: Fraction): number;
  equals(other: Fraction): boolean;
  lt(other: Fraction): boolean;
  lte(other: Fraction): boolean;
  gt(other: Fraction): boolean;
  gte(other: Fraction): boolean;

  /** Largest integer <= this (used to find the cycle a time falls in). */
  floor(): bigint;
  /** Fractional part within its cycle: this - floor(this), in [0, 1). */
  cyclePos(): Fraction;

  /** Lossy — for display / handing to a real-time clock only, never for math. */
  toNumber(): number;
  toString(): string; // e.g. "3/4", "1/1"
}

/** Convenience constructor. `Frac(3, 4)` === 3/4; `Frac(2)` === 2/1. */
export function Frac(n: bigint | number, d?: bigint | number): Fraction;
```

A consumer that passes plain numbers (e.g. `queryArc(0, 1)`) is coerced to
`Fraction`. Coercion is only safe for values that are exactly representable;
the library should coerce small integers and simple decimals and otherwise
require an explicit `Fraction`.

---

## 2. Core types

### 2.1 TimeSpan (an arc)

A `TimeSpan` is a window in cyclic time: a `begin` and an `end`, both rational.
It is used for two distinct things — the **query window** you hand to a pattern,
and the **extent** of an event that comes back. (Tidal calls it an *arc* because
time is cyclic; "span" and "arc" are the same object here.)

```ts
export interface TimeSpan {
  readonly begin: Fraction;
  readonly end: Fraction;
}

export function span(begin: Fraction, end: Fraction): TimeSpan;

/** Overlap of two spans, or null if they don't intersect. Half-open (§4). */
export function sect(a: TimeSpan, b: TimeSpan): TimeSpan | null;
```

A span has **duration** `end - begin`. Boundaries are **half-open**, `[begin, end)`
(see `§4`): adjacent spans `0→1/2` and `1/2→3/4` do not overlap and share no
point.

### 2.2 Hap / Event (value + whole + part)

The unit a query returns is a **Hap** (Strudel's name; Tidal calls it an
*Event*). It bundles a `value` with **two** spans:

- **`whole`** — the event's full logical extent: where it *truly* begins and
  ends. This is the event's identity in time. For a sustained or sliced note,
  the whole stays intact even when you only query part of it.
- **`part`** — the portion of the `whole` that actually intersects the current
  query window. `part` always equals `whole` or fits *inside* it
  (`whole.begin <= part.begin` and `part.end <= whole.end`).

```ts
export interface Hap<T> {
  /** Full logical extent. Absent for continuous/analog haps (§5). */
  readonly whole?: TimeSpan;
  /** The actually-queried slice. Always present. */
  readonly part: TimeSpan;
  readonly value: T;
}
```

**Why both?** When a query window catches only a slice of an event (because the
scheduler chopped time mid-note), `whole` tells you the note's real start and
length while `part` tells you which fragment you're looking at right now. This is
what lets a scheduler decide *when to trigger* (from `whole.begin`) independently
of *how it sliced the timeline* (`part`).

**Onset.** A hap has an **onset** — it is the *trigger point*, the true start of
the event — exactly when its `whole` is present and its whole-begin equals its
part-begin. Because both are `Fraction` value objects, this is a **value**
comparison (`equals`), never `===`:

```
hasOnset(hap)  ⇔  hap.whole !== undefined  &&  hap.whole.begin.equals(hap.part.begin)
```

If the whole-begin equals the part-begin, the query caught the event's genuine
beginning, so a sound engine should fire it. If the whole-begin is earlier than
the part-begin, the hap is a *leftover fragment* of an event that started earlier
(the query window opened in the middle of it); it has **no onset** and must
**not** retrigger the sound. This single equality is how the engine triggers each
note once at its start rather than once per overlapping query slice.

```ts
export function hasOnset<T>(hap: Hap<T>): boolean;
/** Symmetric end test: whole present && whole.end.equals(part.end). */
export function hasOffset<T>(hap: Hap<T>): boolean;
```

### 2.3 Pattern (a pure function of time)

The central type. A `Pattern<T>` **is** a function from a query `TimeSpan` to the
list of haps active within it.

```ts
/**
 * A pattern is a pure function of cyclic time.
 *
 * Given a query window (in cycles, with rational endpoints), it returns every
 * hap that intersects that window. It stores nothing; querying is the pattern.
 *
 * Invariants:
 *  - PURE: same span in => same haps out (referentially transparent).
 *  - GRANULARITY-FREE: querying [a, c) yields the same haps (by whole/value)
 *    as querying [a, b) ++ [b, c) for any a <= b <= c. A scheduler may slice
 *    the timeline however it likes without changing musical output.
 *  - Each returned hap's `part` is clipped to (intersected with) the query span.
 *  - For DISCRETE haps, `part ⊆ whole`. For CONTINUOUS haps, `whole` is absent (§5).
 */
export type Pattern<T> = (span: TimeSpan) => Hap<T>[];
```

A richer runtime will wrap this raw function in an object that carries the
chainable combinator methods of `§6`. The *contract*, however, is the function:
anything that satisfies the signature and invariants above is a valid pattern.

```ts
/**
 * The fluent wrapper. `.query` is the underlying pure function.
 *
 * `PatternOf<T>` and `Pattern<T>` describe the SAME object from two angles:
 * `Pattern<T>` is the bare query-function contract (§2.3); `PatternOf<T>` is
 * that function wrapped with the combinator methods of §6/§6.3. Every
 * combinator returns a `PatternOf<T>`, and a `PatternOf<T>` is queryable as a
 * `Pattern<T>` via `.query`. Free-function forms (e.g. `fast(2, pat)`) accept
 * and return either; the methods are sugar over the free functions.
 */
export interface PatternOf<T> {
  query(span: TimeSpan): Hap<T>[];
  // ... all combinators from §6 hang off this interface ...
}

/** Convenience: query an integer-bounded range of whole cycles. */
export function queryArc<T>(
  pat: Pattern<T> | PatternOf<T>,
  begin: Fraction | number,
  end: Fraction | number,
): Hap<T>[];
```

The empty pattern and a single repeating value are the two primitives every
other pattern is built from:

```ts
export const silence: Pattern<never>;        // returns [] for any span
export function pure<T>(value: T): Pattern<T>; // one whole-cycle hap per cycle
export function steady<T>(value: T): Pattern<T>; // continuous: value at every point (§5)
```

---

## 3. The entry point

```ts
/**
 * Parse a mini-notation string into a Pattern.
 *
 * The surface notation is specified in NOTATION-SPEC.md and the concrete string
 * grammar in GRAMMAR.md. The parser emits NEUTRAL TOKENS: a bare word like "bd"
 * or a number like "60" is returned as its literal value (a string or number).
 * The parser does NOT decide whether "bd" is a sample name or "60" is a MIDI
 * note — that interpretation belongs to the wrapping control-pattern builder
 * (s()/note()/n(), §6.2). This keeps the notation grammar independent of musical
 * meaning, exactly as the source docs describe.
 *
 * Handles: sequences, rests (~, and the alternate `-` rest where accepted),
 * subdivision groups [ ], arbitrary nesting, dot grouping, elongation (_ and @n),
 * replication (! and !n), speed (*n) and slow (/n), alternation <…>,
 * parallel/stack [a, b], polymeter {…} and {…}%n, Euclidean rhythms
 * name(k,n[,rot]), random choice |, and degrade ? / ?p.
 */
export function parse(notation: string): Pattern<MiniValue>;

/** A neutral token the parser emits; the caller assigns musical meaning. */
export type MiniValue =
  | string                              // bare word / note-name / sample name
  | number                              // numeric literal
  | { name: string; index: number };   // name:index sample form (e.g. bd:3)
```

`parse` throws a `ParseError` (with a 0-based source offset and message) on
malformed input rather than producing a partial pattern.

> **Resolving a NOTATION-SPEC-open point — polymeter default step count.** For a
> bare polymeter group with no `%n` (`{a b, c d e}`), the two source dialects
> disagree on the default steps-per-cycle: Tidal uses **the length of the
> first/left layer**, while Strudel's `polymeter()` constructor prose implies the
> **LCM** of all layer lengths. The notation spec records this as open;
> `parse` binds it to the **Strudel-targeted reading: the first/left layer's
> length sets the shared step rate** (each subsequent layer steps at that same
> rate and loops at its own length). A nested group counts as **one** step for
> this count. `{…}%n` overrides it explicitly. This is a single decision the
> parser makes; downstream lowering must not re-derive a different default.

### 3.1 Patternable arguments and the `parse` round-trip

Almost every combinator argument may itself be a pattern — `fast("<2 3>")`,
`pan("<.5 1 .5 0>")`, `struct("x ~ x ~")`. This is encoded as `Patternable<T>`:

```ts
/**
 * An argument that is EITHER a plain value, an already-built pattern, OR a
 * mini-notation string that is fed through `parse()` and reinterpreted as a
 * pattern of `T`.
 *
 * The string case is the subtle one. When a `Patternable<number>` receives a
 * string, it is parsed by `parse()` (yielding `Pattern<MiniValue>`) and then
 * its tokens are coerced to `T`:
 *   - `Patternable<number>` string  -> each token coerced to a number
 *     (numeric literals, including decimals like ".5"); a non-numeric token is
 *     a runtime error.
 *   - `Patternable<boolean>` string -> a BOOLEAN pattern (see §6.0 "Boolean
 *     patterns") — `x`/`t`/`true`/`1` are true, `~`/`f`/`false`/`0` are false.
 *   - `Patternable<string>` string  -> each token kept as its bare word.
 *
 * In other words a `Patternable<T>` STRING is never an "arbitrary string"; it is
 * always `parse()`d and then its per-token values constrained to `T`. The value
 * constraint is enforced at coercion time, not by the TypeScript type.
 */
export type Patternable<T> = T | string | Pattern<T> | PatternOf<T>;
```

---

## 4. Query / render contract

This is the section a sound engine reads. It pins down exactly what
`Pattern<T>(span)` must return so a scheduler can consume it deterministically.

### 4.1 Half-open intervals

All spans are **half-open**: `[begin, end)`. A point `t` is inside `[b, e)` iff
`b <= t < e`. Consequences:

- Adjacent slots never overlap and never share a point: a sequence step on
  `[0, 1/4)` and the next on `[1/4, 1/2)` are disjoint.
- An event sitting exactly on the query's `end` boundary is **excluded** (it
  belongs to the next window).
- A zero-width query `[t, t)` returns no discrete haps. (To *sample* a continuous
  signal at an instant, segment it first — `§5`.)

> **Resolving a NOTATION-SPEC-open point — interval inclusivity.** The upstream
> docs only *imply* half-open intervals (adjacent example spans don't overlap)
> and never state it; the notation spec flags this as open. patternloom binds it
> here: **`[begin, end)`, everywhere.** All comparisons are exact `Fraction`
> comparisons (`§1.2`).

### 4.2 What a query returns

Given a query span `Q`, `pattern(Q)` returns every hap whose `whole` (or, for
continuous haps, whose conceptual extent) intersects `Q`, with each hap's `part`
**clipped to the intersection** `sect(whole, Q)`. A hap whose intersection with
`Q` is empty is not returned.

Polyphony is just a list with multiple co-occurring haps: stacked layers
(`[a, b, c]`, chords, `superimpose`) return several haps sharing overlapping
time. The list order *as returned* is not musically meaningful on its own (see
ordering below).

### 4.3 Ordering

The returned array MUST be **ordered by start time** so a renderer can consume it
as a stream:

1. **Primary key:** `part.begin` ascending (rational comparison, exact).
2. **Tie-break (same `part.begin`):** `part.end` ascending (shorter event first).
3. **Final tie-break (still equal):** stable — preserve the order produced by the
   pattern's structure (left-to-right / layer order). Simultaneous events
   (a chord) keep a deterministic, reproducible order across identical queries.

Ordering is by `part.begin` (the slice you're looking at), not `whole.begin`, so
a streamed window is monotonic even when it contains tails of earlier events.
All ordering comparisons use `Fraction.compare` (exact), never `toNumber()`.

### 4.4 How an engine consumes it (informative, no audio code)

A scheduler ticks at its own interval and, each tick, does:

```ts
const haps = queryArc(pattern, now, now.add(lookahead)); // 1. query the window
const onsets = haps.filter(hasOnset);                    // 2. keep true starts only
for (const h of onsets) {                                // 3. ordered by start time
  // schedule `h.value` to fire when `h.whole!.begin` arrives in real time;
  // its duration is `h.whole!.end - h.whole!.begin`.
}
```

Because the pattern is pure and granularity-free (`§2.3`), the choice of
`lookahead` and tick rate is entirely the engine's; it never changes which notes
sound or when. Filtering to `hasOnset` is what prevents a sustained or
window-straddling note from retriggering on every tick. The mapping from
`whole.begin` to a wall-clock deadline (tempo, latency, look-ahead constants) is
the engine's concern and deliberately outside this library.

---

## 5. Discrete vs continuous (signals)

Patterns carry a **nature**:

- **Discrete** haps have a `whole` (sequence steps, notes, samples).
- **Continuous / analog** haps have **no `whole`** — the pattern has a value at
  *every* point in time (sine, saw, noise). A continuous hap is, definitionally,
  "a hap without a whole." It is read by *sampling*: querying a span yields the
  signal's value over that span.

Built-in continuous signals (range `0..1` unless noted), all `Pattern<number>`:

```ts
export const saw: Pattern<number>;     // ramp 0 → 1 each cycle
export const isaw: Pattern<number>;    // ramp 1 → 0
export const sine: Pattern<number>;
export const cosine: Pattern<number>;
export const tri: Pattern<number>;     // triangle
export const square: Pattern<number>;
export const rand: Pattern<number>;    // continuous uniform random
export const perlin: Pattern<number>;  // smooth Perlin noise

// Bipolar -1..1 variants:
export const saw2: Pattern<number>;
export const sine2: Pattern<number>;
export const cosine2: Pattern<number>;
export const tri2: Pattern<number>;
export const square2: Pattern<number>;
export const rand2: Pattern<number>;

export function irand(n: number): Pattern<number>;     // random ints 0..n-1
export const brand: Pattern<number>;                   // 0 or 1
export function brandBy(p: number): Pattern<number>;   // 1 with probability p
```

The bridge from continuous to discrete is `segment` (`§6.1`), which samples a
signal into `n` discrete haps per cycle (giving each a `whole`), and `range`
(`§6.3`), which rescales the `0..1` output.

> **Resolving a NOTATION-SPEC-open point — sample point.** The source docs
> disagree on *where* within a slice a continuous signal is read: the academic
> source says "midpoint of the range," the Strudel user docs say only "sampled
> at discrete points." The notation spec records this as **open**; this document
> makes the binding call so renders are reproducible: **sample at the midpoint of
> each slice** (and of the query span for un-segmented continuous queries).
> Implementers must keep this consistent everywhere (`segment`, `range`-driven
> reads, raw continuous queries).

Randomness is **pseudo-random and deterministic with respect to cycle position**:
the same pattern queried at the same cycle position yields the same values, so
renders are reproducible. There is no documented user-facing seed/reseed API in
the source notation, so patternloom does not expose one beyond what `rand`/`irand`
provide; any global seed is an implementation choice, not part of this contract.

---

## 6. Combinator surface

Every combinator is **pure** (returns a new pattern; mutates nothing) and
available both as a fluent method (`pat.fast(2)`) and as a free function
(`fast(2, pat)`). Almost every numeric/string argument may itself be a
**pattern** ("patternable", `§3.1`) — e.g. `fast("<2 3>")` changes speed per
cycle. Higher-order combinators (`every`, `off`, `jux`, `superimpose`, `chunk`,
`sometimes`, `echoWith`) take a **function** `(p: Pattern<T>) => Pattern<T>`, not
a control pattern — pass an arrow like `x => x.rev()`.

Two families: **value/structure transformers** (work on any `Pattern<T>`) and
**control-pattern builders** (tag bare values into named parameters, `§6.2`).

```ts
/** A pattern-to-pattern transform, as taken by higher-order combinators. */
export type PatFn<T> = (p: PatternOf<T>) => PatternOf<T>;
```

(`Patternable<T>` is defined in `§3.1`.)

### 6.0 Boolean patterns (for `struct` / `mask`)

`struct` and `mask` take a **boolean pattern**. In mini-notation a boolean
pattern is written with the same sequence/grouping syntax as any other, but its
tokens are read as truth values:

| true tokens | false tokens |
|---|---|
| `x`, `t`, `true`, `1` | `~`, `f`, `false`, `0` |

So `struct("x ~ x ~")`, `struct("1 0 1 0")`, and `mask("<1 [0 1]>")` are all
boolean patterns. Note that `~` is the rest token (`§NOTATION-SPEC 4`) doubling
as boolean false, and bare `1`/`0` are read as booleans **in a boolean-pattern
context only** — the same `1`/`0` are ordinary numbers under a numeric builder
like `n(...)`. The truth value is assigned at coercion time by the consuming
combinator (`Patternable<boolean>`, `§3.1`), not by `parse`, which still emits
neutral tokens.

> **Resolving a NOTATION-SPEC-open point — boolean token set.** The upstream
> docs show only `x`/`~` and `1`/`0` in examples and never enumerate a boolean
> lexical category. patternloom binds the table above (the `x`/`1` ⇒ true,
> `~`/`0` ⇒ false set, plus `t`/`true`/`f`/`false` for readability) as the
> recognized boolean surface.

### 6.1 Time & structure transformers

```ts
export interface PatternOf<T> {
  // --- speed / time ---
  fast(factor: Patternable<number>): PatternOf<T>;   // = mini-notation *n ; alias: density
  slow(factor: Patternable<number>): PatternOf<T>;   // = mini-notation /n ; alias: sparsity
  rev(): PatternOf<T>;                                // reverse each cycle
  iter(n: Patternable<number>): PatternOf<T>;         // rotate start subdivision +1 per cycle
  iterBack(n: Patternable<number>): PatternOf<T>;     // ...the other direction
  palindrome(): PatternOf<T>;                         // forward/reverse alternate == every(2, rev)
  ply(n: Patternable<number>): PatternOf<T>;          // retrigger each event n times in place
  segment(n: Patternable<number>): PatternOf<T>;      // sample a signal into n discrete haps/cycle
  struct(binary: Patternable<boolean>): PatternOf<T>; // impose onsets from a boolean pattern (§6.0)
  mask(binary: Patternable<boolean>): PatternOf<T>;   // gate existing events by a boolean pattern (no new onsets)
  euclid(pulses: Patternable<number>,
         steps: Patternable<number>): PatternOf<T>;   // §7
  euclidRot(pulses: Patternable<number>,
            steps: Patternable<number>,
            rotation: Patternable<number>): PatternOf<T>;
  euclidLegato(pulses: Patternable<number>,
               steps: Patternable<number>,
               rotation?: Patternable<number>): PatternOf<T>; // hold each pulse to the next

  // --- conditional / periodic ---
  every(n: Patternable<number>, fn: PatFn<T>): PatternOf<T>;   // apply fn on 1st cycle of each n-group
  firstOf(n: number, fn: PatFn<T>): PatternOf<T>;
  lastOf(n: number, fn: PatFn<T>): PatternOf<T>;
  when(test: Patternable<boolean>, fn: PatFn<T>): PatternOf<T>;
  chunk(n: number, fn: PatFn<T>): PatternOf<T>;                // apply fn to a rotating 1/n slice
  chunkBack(n: number, fn: PatFn<T>): PatternOf<T>;

  // --- accumulation / layering ---
  off(time: Patternable<number>, fn: PatFn<T>): PatternOf<T>;  // delayed transformed copy + original
  superimpose(...fns: PatFn<T>[]): PatternOf<T>;               // original + fn(original) stacked
  layer(...fns: PatFn<T>[]): PatternOf<T>;                     // like superimpose, but DROP original
  jux(fn: PatFn<T>): PatternOf<T>;                             // original left, fn(original) right
  juxBy(width: Patternable<number>, fn: PatFn<T>): PatternOf<T>; // stereo width 0..1
  echo(times: number, time: Patternable<number>,
       feedback: Patternable<number>): PatternOf<T>;           // decaying repeats
  echoWith(times: number, time: Patternable<number>,
           fn: (p: PatternOf<T>, n: number) => PatternOf<T>): PatternOf<T>;
  stack(...others: (Pattern<T> | PatternOf<T>)[]): PatternOf<T>; // play simultaneously (= mini-notation `,`)

  // --- probabilistic (per EVENT unless noted) ---
  degrade(): PatternOf<T>;                                     // drop ~50% (= ? operator)
  degradeBy(amount: Patternable<number>): PatternOf<T>;        // drop with prob `amount` (= ?p)
  undegrade(): PatternOf<T>;                                   // complement of degrade()
  undegradeBy(amount: Patternable<number>): PatternOf<T>;      // INVERTED: 0=remove all, 1=keep all
  sometimes(fn: PatFn<T>): PatternOf<T>;                       // apply fn ~50% per event
  sometimesBy(p: Patternable<number>, fn: PatFn<T>): PatternOf<T>;
  often(fn: PatFn<T>): PatternOf<T>;          // = sometimesBy(0.75)
  rarely(fn: PatFn<T>): PatternOf<T>;         // = sometimesBy(0.25)
  almostAlways(fn: PatFn<T>): PatternOf<T>;   // = sometimesBy(0.9)
  almostNever(fn: PatFn<T>): PatternOf<T>;    // = sometimesBy(0.1)
  always(fn: PatFn<T>): PatternOf<T>;         // = sometimesBy(1)
  never(fn: PatFn<T>): PatternOf<T>;          // = sometimesBy(0)
  someCycles(fn: PatFn<T>): PatternOf<T>;     // roll ONCE PER CYCLE, ~50%
  someCyclesBy(p: Patternable<number>, fn: PatFn<T>): PatternOf<T>;
}
```

> **Probability convention (load-bearing).** For `degradeBy` / `?p`, the number
> is the **probability of REMOVAL**: `degradeBy(0.2)` drops ~20%. `undegradeBy`
> is the exact complement on the *same* random stream and its direction is
> **inverted** (`0` = remove all, `1` = keep all) — pairing `degradeBy(p)` with
> `undegradeBy(p)` splits a pattern into two non-overlapping halves.
> `sometimes`-family functions *apply a transform* (they do not remove);
> `someCycles*` roll once per cycle (whole-cycle on/off) instead of per event.

### 6.2 Control-pattern builders

These take a value pattern (often a parsed mini-notation string) and tag each
bare value as a **named control parameter**, producing a `ControlPattern`
(`§8`). They are how a neutral token from `parse` acquires musical meaning. Each
exists as a **free constructor** that builds a control pattern from a
`Patternable`, and as a **chainable method** on `PatternOf<T>` that tags the
pattern it is called on (the two forms are equivalent: `gain("0.5", pat)` ===
`pat.gain("0.5")`).

```ts
// Free constructor forms (each also exists as a PatternOf<T> method):
// Pitch / index
export function note(p: Patternable<string | number>): ControlPattern; // names or MIDI numbers
export function n(p: Patternable<number>): ControlPattern;              // scale-degree OR sample-variant index (context-dependent)

// Source
export function sound(p: Patternable<string>): ControlPattern;         // sample name or synth waveform
export const s: typeof sound;                                          // alias

// Mix / FX (all patternable, all merge as control params)
export function gain(p: Patternable<number>): ControlPattern;          // volume (exp curve)
export function pan(p: Patternable<number>): ControlPattern;           // 0=L .. 1=R
export function speed(p: Patternable<number>): ControlPattern;         // sample rate; negative = reverse
export function room(p: Patternable<number>): ControlPattern;          // reverb wet 0..1
```

`scale` is a **method** (it quantizes an existing `n()`/value pattern; it does
not construct a pattern from a name), so it is typed on the pattern interface,
not as a free constructor. Its argument is patternable so the scale can modulate
over time:

```ts
export interface PatternOf<T> {
  // tag-as-control methods (chainable equivalents of the free constructors above)
  note(): ControlPattern;                                  // tag this value pattern as pitch
  n(): ControlPattern;
  sound(p?: Patternable<string>): ControlPattern;
  s(p?: Patternable<string>): ControlPattern;
  gain(p: Patternable<number>): ControlPattern;
  pan(p: Patternable<number>): ControlPattern;
  speed(p: Patternable<number>): ControlPattern;
  room(p: Patternable<number>): ControlPattern;

  /** Quantize this n()/value pattern onto "root:type" (e.g. "C:major"). */
  scale(name: Patternable<string>): ControlPattern;
}
```

`note()` converts note names to MIDI numbers internally so arithmetic works:
`note("c3 e3 g3").add(7)` transposes a fifth. `n()` is overloaded — a
scale-degree index when combined with `.scale(...)`, a 0-based sample-variant
index when combined with `.s(...)`/a sample bank — disambiguated solely by
surrounding context, exactly as the source docs specify.

> **Resolving a NOTATION-SPEC-open point — `n()` overload precedence.** The
> docs disambiguate `n()` "only by surrounding context" and never state what
> happens when *both* `.scale(...)` and `.s(...)`/`.bank(...)` are present on the
> same chain. patternloom binds it: **`.scale(...)` wins** — once a scale is
> attached, `n()` values are scale-degree indices, and a co-present `s()`/`bank()`
> selects the *source/synth* while the scale supplies the pitch. (Sample-variant
> indexing applies only when no scale is in the chain.)

### 6.3 Value-pattern arithmetic and random choice

Elementwise numeric operators; the right-hand side may be a pattern, so the
offset/factor can vary over time. On `note`/`n` control patterns these operate
on the underlying numeric value (after name→MIDI conversion).

```ts
export interface PatternOf<T> {
  add(x: Patternable<number>): PatternOf<T>;
  sub(x: Patternable<number>): PatternOf<T>;
  mul(x: Patternable<number>): PatternOf<T>;
  div(x: Patternable<number>): PatternOf<T>;

  /** Rescale a 0..1 (unipolar) signal onto [min, max]. */
  range(min: Patternable<number>, max: Patternable<number>): PatternOf<number>;
  /** Exponential curve (good for frequency). */
  rangex(min: Patternable<number>, max: Patternable<number>): PatternOf<number>;
  /** For bipolar -1..1 signals (e.g. sine2). */
  range2(min: Patternable<number>, max: Patternable<number>): PatternOf<number>;
}
```

**Random choice — the function form of the `|` operator.** The mini-notation
`|` operator (`§NOTATION-SPEC 12`) picks one alternative per cycle at random; its
function-form cousins are exposed so a caller can build the same choice
programmatically without a string:

```ts
/** Continuous/per-event uniform random pick from the given patterns/values. */
export function choose<T>(...options: Patternable<T>[]): Pattern<T>;
/**
 * Per-CYCLE uniform random pick — the function form the `|` mini-notation
 * operator lowers to (Strudel `chooseCycles`, Tidal `randcat`).
 */
export function chooseCycles<T>(...options: Patternable<T>[]): Pattern<T>;
/** Weighted random pick: each option carries a relative weight (need not sum to 1). */
export function wchoose<T>(...weighted: [Patternable<T>, number][]): Pattern<T>;
/** Per-cycle weighted pick (Strudel `wchooseCycles`, Tidal `wrandcat`). */
export function wchooseCycles<T>(...weighted: [Patternable<T>, number][]): Pattern<T>;
```

`parse("a | b | c")` is therefore equivalent to
`chooseCycles(parse("a"), parse("b"), parse("c"))`. The weighted forms have no
mini-notation operator — they exist only as functions. Randomness is
deterministic w.r.t. cycle position (`§5`), so these are reproducible.

---

## 7. Euclidean rhythms

`name(k, n)` and `name(k, n, rotation)` in the mini-notation, and the
`euclid` / `euclidRot` combinators, all generate **Euclidean rhythms**: `k`
onsets distributed *as evenly as possible* across `n` steps, the remaining
`n − k` steps being rests. `bd(3,8)` is the Cuban *tresillo*
`x . . x . . x .`, equivalent to `"bd ~ ~ bd ~ ~ bd ~"`.

This is the standard **Bjorklund algorithm** — the repeated-subtraction
visualization of the Euclidean algorithm, written `E(k, n)`, attributed to
Godfried Toussaint, *"The Euclidean Algorithm Generates Traditional Musical
Rhythms."* (One source's "GCD of two numbers" phrasing is imprecise; the
operative behavior is even onset distribution via Bjorklund.)

The implementer **may use the MIT-licensed `euclidean-rhythms` npm package** to
compute the onset/rest boolean array, rather than re-deriving Bjorklund:

> https://www.npmjs.com/package/euclidean-rhythms

That package returns the `E(k, n)` boolean pattern; patternloom then maps each
`true` to an onset carrying the value to the left of the parentheses, and applies
the half-open subdivision of `§4` to place the onsets in cycle-fractional time.
`k`, `n`, and `rotation` are all patternable (`§3.1`), so a Euclidean rhythm can
change shape per cycle. (At vendor time, verify the package's MIT license text;
the algorithm itself is public mathematics, not a Strudel/Tidal implementation.)

> **Resolving a NOTATION-SPEC-open point — rotation sign.** The 3-arg form
> rotates the onset pattern by `rotation` steps, but the two source dialects
> describe the sign differently (Tidal: "move left by o"; Strudel: only
> "starting position"), and the upstream box example is **authoritative for Tidal
> only** — Strudel's sign is *not verified* against it in the docs. The notation
> spec correctly leaves this open. patternloom, targeting the Strudel dialect, binds
> a concrete convention so renders are reproducible: a **positive offset rotates
> the pattern earlier (left)**, matching the Tidal box example
> `(3,8) = x~~x~~x~` → `(3,8,2) = ~x~~x~x~`. This is patternloom's *chosen* binding,
> not a claim that both dialects agree — an implementer wanting bit-exact Strudel
> parity should A/B this single sign against a reference render and may flip it in
> one place if Strudel diverges. `euclidLegato` is identical but holds each pulse
> until the next onset (no gaps).

---

## 8. Control patterns

A **control pattern** is a pattern whose hap value is a **map of named
parameters** rather than a bare scalar.

```ts
export type ControlMap = Record<string, unknown>;
export type ControlPattern = Pattern<ControlMap>;
```

Each builder in `§6.2` produces a pattern of *partial* maps: `s("bd")` yields
haps with value `{ s: "bd" }`, `gain(0.5)` yields `{ gain: 0.5 }`. Chaining
**merges** the maps of co-occurring haps into one combined parameter set:

```ts
// s("bd sd").gain(0.5).pan(0.2)
//   => each onset's value is { s: "...", gain: 0.5, pan: 0.2 }
```

**Merge rules:**

1. **Different keys combine.** Each control function sets an independent field;
   chaining `note(...).s(...).gain(...)` builds one map with all three.
2. **Same key: later overrides earlier.** Calling `.gain(...)` twice replaces the
   value; it does not stack two gains.
3. **Each field is its own sub-pattern with its own length.** When two control
   patterns of different structure combine, their fields are merged per
   *co-occurring* hap; differing lengths produce polymetric cross-rhythms (a
   2-step param against an 8-step param drifts against it). The *structure*
   (which onsets exist, their `whole`/`part`) and the *values* are reconciled by
   the pattern **alignment** rule below.
4. Combining patterns of **different** control types (e.g. a pitch pattern and a
   drum pattern) is done with `stack(...)` / the mini-notation comma, which keeps
   them as separate simultaneous layers rather than merging their maps.

**Alignment (which side supplies structure).** When two patterns of differing
structure merge per-hap, one side supplies the onset/`whole` skeleton and the
other contributes values sampled at those onsets. This follows the
applicative-combination rules the upstream model calls `appLeft`/`appRight`/
`appBoth`.

> **Resolving a NOTATION-SPEC-open point — collision precedence.** The notation
> docs **do not formalize** cross-pattern key-collision precedence or which side
> wins structure (the notation spec defers this to "alignment rules the docs do
> not formalize"). patternloom binds a concrete default for the chained-method
> surface (`.gain(...)`, `.pan(...)`, etc.): **the receiver (left) pattern
> supplies the onset/`whole` structure** (`appLeft`), and the argument is sampled
> at each of the receiver's onsets; on a key collision the **later call wins**
> (rule 2). Explicit `appRight`/`appBoth` variants MAY be exposed for callers who
> need the argument's structure to drive instead, but the chained default is
> left-structural. This is patternloom's chosen alignment, made explicit precisely
> because the source docs leave it unstated.

A control pattern is queried exactly like any other pattern (`§4`); a renderer
reads each onset hap's `value` map to know what to play and how.

---

## 9. Summary of the contract

- A `Pattern<T>` **is** `(span: TimeSpan) => Hap<T>[]` — pure, granularity-free.
  `PatternOf<T>` is the same object wrapped with the `§6` combinator methods.
- Time is **cycles**, expressed as exact **`Fraction`s**; compare by value
  (`equals`/`compare`), never `===`.
- A `Hap` carries `value`, an optional `whole` (logical extent), and a `part`
  (queried slice). **Onset ⇔ `whole.begin.equals(part.begin)`.**
- A query returns haps **ordered by `part.begin`**, with `part` clipped to the
  window, under **half-open `[begin, end)`** semantics.
- `parse(notation)` is the entry point and emits **neutral tokens**; control
  builders assign musical meaning and merge into `ControlMap` values.
  `Patternable<T>` strings are always `parse()`d, then per-token coerced to `T`
  (numbers, booleans via the `§6.0` table, or bare words).
- The `|` operator's function form is `chooseCycles`; `choose`/`wchoose`/
  `wchooseCycles` round out random selection.
- Euclidean rhythms are **Bjorklund / `E(k,n)`**, optionally via the MIT
  `euclidean-rhythms` package.
- The points the upstream docs leave open — continuous sample point, Euclidean
  rotation sign, polymeter default step count, interval inclusivity, boolean
  token set, `n()` overload precedence, and control-map alignment — are recorded
  as **open** in `NOTATION-SPEC.md` and **bound to one decision here** (each
  flagged "resolving a NOTATION-SPEC-open point"), so the two documents never
  contradict: the notation spec says what the docs say, this spec says what
  patternloom does.
- The library renders no sound; it answers exactly one question, exactly:
  *which events occur in this window, and in what order?*
```
