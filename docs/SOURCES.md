# Sources & Provenance

This document is the provenance / audit trail for the `patternloom` notation
specification (`docs/NOTATION-SPEC.md`, `docs/GRAMMAR.md`, `docs/INTERFACE.md`).
It records every source consulted while writing the spec and, for each source,
exactly **what was taken** from it.

## Clean-room statement

The `patternloom` specification was derived **solely from public documentation,
academic papers, and blog/tutorial posts that describe the NOTATION** — its
syntax, its semantics, and the textual examples those documents present to their
readers. **No Strudel or TidalCycles SOURCE CODE was read, fetched, cloned,
quoted, or paraphrased** at any point: no `.js` / `.mjs` / `.ts` / `.hs` files,
no GitHub/Codeberg repository source, and no code embedded inside a
documentation page or PDF. Where a documentation page or paper embedded source
code (for example, the Haskell type definitions and function bodies in the
McLean FARM 2014 paper, or JavaScript snippets on Strudel doc pages), that code
was **ignored** — only the surrounding prose describing the *behavior* and the
plain textual notation *examples* were used.

This is a deliberate legal posture. The **notation** — a syntax (what the
characters mean) plus its semantics and example strings — is not copyrightable;
a library's particular **implementation** of that notation is. `patternloom`
stays strictly on the documentation side of that line: it captures *what the
notation means*, never *how any library implements it*. Any type signatures
that appear in the spec (e.g. "a Pattern is a function from a time arc to a list
of events") are reproduced as **conceptual contracts stated in prose**, not as
copied implementation code.

The two upstream projects are credited as the originators of the notation this
spec describes: **TidalCycles** (Alex McLean and contributors) and **Strudel**
(the Strudel project). `patternloom` is an independent, MIT-licensed, clean-room
reimplementation of a *compatible notation*, not a port. Where the two dialects
disagree, the spec follows **Strudel** (the dialect `patternloom` most resembles)
and flags any point that is unverified in that dialect rather than silently
adopting the Tidal behavior — see the **Provenance & clean-room notes** section
below.

---

## Sources used

URLs are de-duplicated across the entire research corpus and grouped by origin.
A single page is listed once; its "What was taken" column aggregates every use
across all research slices.

### Strudel documentation (`strudel.cc` / `strudel.patternclub.org`)

| Source | What was taken |
| --- | --- |
| [`strudel.cc/learn/mini-notation/`](https://strudel.cc/learn/mini-notation/) | Core sequence/cycle semantics: a top-level sequence is "squashed into one cycle," adding steps keeps total duration constant while each note shortens; rest `~` ("represents a rest, will create silence between other events") and the secondary `-` rest mention (mentioned but not clearly delimited — recorded as a documented-but-under-specified alternate rest, not promoted to a settled feature); square-bracket subdivision ("their duration becomes the length of one event in the outer sequence") and nesting; step kinds (note names with octaves like `e5`/`b4`, accidental `f#4`, numbers, `name:index` samples). Timing operators: `*` speed-up (incl. decimal `*2.75` and patterned factor `*<2 3>`), `/` slow-down, `!` replicate (`c!2`), `@` weight (default 1), `_` elongation. Structure: `<...>` alternation (`= [..]/n`, add elements freely, `*n` for multiple per cycle), comma `,` stacking/polyphony for chords, Euclid `(beats,segments,offset)` param meanings + verbose equivalent, `|` random choice ("chosen at random," per-cycle framing equated to `chooseCycles`). Probabilistic in-string operators `?` (default 50%) and `?p` (the number is P(remove)); equivalences `[hh?]*8 = degrade()`, `[hh?0.2]*8 = degradeBy(0.2)`. Full operator table; noted that this page does **not** document `{}` / `%n` polymeter. Time-model corroboration: equal division of the cycle with explicit fraction spans, `*n` / `/n` duration scaling, `~` as a counted slot, `,` parallel. |
| [`strudel.cc/workshop/first-notes/`](https://strudel.cc/workshop/first-notes/) | Reinforcing prose on cycle-as-time-unit and even subdivision ("adding more notes ... it gets faster," `<a b c> = [a b c]/3`, "4 cycles (=8s)" used to confirm cycle ≠ second); rest usage in brackets (`[~ <sd cp>]*2`, `[~ hh]*4`); replicate `c!2`; elongate `c@3 eb`; "no `@` is like `@1`"; star-vs-bang distinction. |
| [`strudel.cc/learn/time-modifiers/`](https://strudel.cc/learn/time-modifiers/) | Signatures/semantics/examples for `fast`(=`*`), `slow`(=`/`), `rev`, `iter`/`iterBack`, `palindrome`, `ply`, `segment`/`seg`, `range`, `euclid`/`euclidRot`/`euclidLegato`; that argument factors can themselves be patterns (patternable); surrounding time transforms for context. |
| [`strudel.cc/learn/random-modifiers/`](https://strudel.cc/learn/random-modifiers/) | Canonical definitions for `degradeBy`/`degrade`/`undegradeBy`/`undegrade` (incl. the inverted 0/1 probability direction for `undegradeBy`); the full **sometimes-family** and its fixed-probability aliases (`sometimes`=50%, `often`=0.75, `rarely`=0.25, `almostAlways`=0.9, `almostNever`=0.1, `always`=1, `never`=0, `sometimesBy`=arbitrary p); `someCycles`/`someCyclesBy` (per-cycle vs per-event); the weighted/unweighted choice functions `choose`/`chooseCycles`/`wchoose`/`wchooseCycles` (the function-form cousins behind the `|` operator); the in-string `?`/`?p` equivalences; confirmation the page makes no mention of seed/determinism. |
| [`strudel.cc/learn/factories/`](https://strudel.cc/learn/factories/) | `polymeter()`/`polymeterSteps()` prose mapping mini-notation `{a b c, x y}` and `{x y z}%2` to the constructors; the equivalence `polymeter("c eb g","c2 g2").note() == note("{c eb g, c2 g2}%6")`; the "patterns repeated until they fit the cycle (LCM)" default-behavior phrasing (recorded as the *constructor* wording, which differs from the bare-`{...}` mini-notation default — see polymeter note below). Also supports `stack`/value-vs-control combination. |
| [`strudel.cc/learn/stepwise/`](https://strudel.cc/learn/stepwise/) | Confirmation that `{}` "encode polymeter: patterns that share a step rate but have different lengths," that `%n` sets steps per cycle, and that steps are counted at the top level (`[b c]` counts as one step). |
| [`strudel.cc/learn/conditional-modifiers/`](https://strudel.cc/learn/conditional-modifiers/) | `chunk`/`chunkBack`/`fastChunk`(n,fn), `struct`(binaryPattern), `mask`(binaryPattern), `firstOf`/`lastOf`(n,fn), `when`(binaryPattern,fn). Confirmed `struct` imposes onsets vs `mask` only gates existing events; lambda `fn` arg shape `pattern=>pattern`. **Source for the boolean/binary-pattern surface** used by `struct`/`mask`: the example strings show hits/rests written as `x`/`1` (true/hit) and `~`/`0` (false/rest) — e.g. `struct("x ~ x ~ ~ x ~ x ...")`, `mask("<1 [0 1]>")`. (The docs use `x`/`~` and `1`/`0` in examples; whether the boolean-literal aliases `t`/`f`/`true`/`false` are accepted is not shown on this page and is recorded as undocumented, not assumed.) |
| [`strudel.cc/learn/accumulation/`](https://strudel.cc/learn/accumulation/) | `superimpose` (keeps original), `layer` (drops original), `off`(time,fn), `echo`(times,time,feedback), `echoWith`(times,time,fn(p,n)), and `stut` (deprecated, last two args reversed vs `echo`). Exact arg orders and the echo-vs-stut difference. |
| [`strudel.cc/functions/value-modifiers/`](https://strudel.cc/functions/value-modifiers/) | The value-pattern vs control-pattern distinction; `add`/`sub`/`mul`/`div` operator semantics (elementwise, patternable addend, note→MIDI conversion); `range`/`rangex`/`range2` rescaling of 0..1 signals; broader operator family list; param functions tag bare values into labeled control objects. |
| [`strudel.cc/learn/tonal/`](https://strudel.cc/learn/tonal/) | `scale("root:type")` syntax and quantization of `n()` indices to pitches; `n()` as zero-based scale-degree index (negatives wrap, octave defaults to 3); `note()` accepting names or numbers; `scaleTranspose`; decoupling of structure from pitch. |
| [`strudel.cc/learn/sounds/`](https://strudel.cc/learn/sounds/) | `s()`/`sound()` as the source-selecting control-pattern constructor (sample vs synth waveform, default triangle); how `s()` runs in parallel with `note`/`freq` and how differing pattern lengths produce polymetric rotation; how control patterns combine by setting independent fields. |
| [`strudel.cc/learn/samples/`](https://strudel.cc/learn/samples/) | `n()` as 0-based sample-variant index (wraps past count) with `s()`/`bank()`; mini-notation `name:index` colon syntax (`bd:3`); `speed` (negative = reverse) and `gain` examples on samples. |
| [`strudel.cc/learn/effects/`](https://strudel.cc/learn/effects/) | Control/effect functions: `gain`, `velocity`, `pan`, `jux`, `juxBy`, `speed`, `room`/`roomsize`; `jux`=right-channel split, `juxBy` width 0..1, `room` wet 0..1. Control patterns: hap value is a map of named params; chaining merges maps per hap; params accept mini-notation strings; later same-key call overrides earlier (no stacking). |
| [`strudel.cc/learn/signals/`](https://strudel.cc/learn/signals/) | Continuous-signal definition (infinite steps, "sampled at discrete points" — the exact sample point is *not* named here; see continuous-sampling note below); `saw`/`isaw`/`sine`/`cosine`/`tri`/`square`/`rand`/`perlin` default range 0..1; bipolar -1..1 `*2` variants; `irand(n)`, `brand`, `brandBy(p)`; `segment(n)`, `range(min,max)`, `slow(n)` as the analog→discrete bridge; concrete examples (`sine.segment(16).range(0,15)`, `perlin.range(500,8000)`). |
| [`strudel.cc/technical-manual/patterns/`](https://strudel.cc/technical-manual/patterns/) | Pattern as a pure function over time; `queryArc(begin,end)` in cycles; cycle = 1 second default/tempo; rational fractions vs floating point; the canonical `sequence("c3",["e3","g3"])` example with events `[0/1->1/2|c3],[1/2->3/4|e3],[3/4->1/1|g3]`; "the query function IS the pattern"; sequence divides args equally over one cycle. (Prose model only — JavaScript snippets on the page ignored.) |
| [`strudel.cc/technical-manual/internals/`](https://strudel.cc/technical-manual/internals/) | Hap = value + whole + part; TimeSpan begin/end as Fractions; onset definition (`whole.begin === part.begin`); `onsetsOnly`/`discreteOnly`; continuous haps = haps without a whole; `splitQueries` (queries split at cycle boundaries so haps stay within a cycle); `queryArc` as a pure function over any interval; scheduler uses `whole.begin` to trigger. **All taken from the page's PROSE** (the embedded code was ignored) — see the internals-vocabulary note below for why this is the closest the spec comes to one implementation's terminology. |
| [`strudel.patternclub.org/workshop/functions/`](https://strudel.patternclub.org/workshop/functions/) | Tutorial-form confirmation of `fast`/`iter`/`jux`/`rev` signatures; the arrow-function (`x=>x...`) idiom required because higher-order functions (`jux`, `every`, `lastOf`, `sometimes`) take functions, not control patterns; the curried `fast(p, pattern)` form. |

### TidalCycles documentation (`tidalcycles.org` / `club.tidalcycles.org`)

| Source | What was taken |
| --- | --- |
| [`tidalcycles.org/docs/reference/mini_notation/`](https://tidalcycles.org/docs/reference/mini_notation/) | Reference-style definitions and example strings: "Picture every element of your cycle as a step"; even division (`bd bd bd bd`); rest "Create a rest" (`~ hh`); square brackets "Create a pattern grouping" (`[bd hh] bd bd`); arbitrary nesting ("infinite layers of subdivisions," `[bd [hh [cp sn:2] hh]] bd bd bd`); sample-folder + colon-index semantics (`arpy:1 arpy:2 arpy:3`, `808:4`, `cp:1238129038123`); dot `.` grouping shorthand (`bd sd . hh hh hh == [bd sd] [hh hh hh]`); `_` elongation ("Elongate ... extend the duration of an event for x steps," `bd _ _ hh*4`); `*` within slot; `/` slow (`cp/2` every other cycle); `!` replicate + bare `!`; `@` weight; `<...>` alternation (`bd <sd hh cp>`); comma stacking `== stack` (`[bd sd, hh hh hh]`); curly-brace polymeter (`{bd sd stab, cp arpy cr arpy}`, `{bd hh 808:4}%8`); Euclid `(3,8)` + 3-arg rotated `(3,8,2)` with box-notation `x~~x~~x~` vs `~x~~x~x~` and "moving left" offset wording — **this box example is the authoritative rotation-sign disambiguator for Tidal only** (Strudel's offset is described as a "starting position" with no stated sign, so the spec leaves the sign open and verifies against Strudel before committing); Toussaint attribution + tresillo/cinquillo/West-African names; in-string `?` ("randomly remove events, probability 1/2") with `?0.8` example; `\|` random choice ("equal probability," `[bd*4\|hh*12\|cp*2]`). Treated the "GCD of two numbers" phrasing as imprecise. |
| [`tidalcycles.org/docs/reference/randomness/`](https://tidalcycles.org/docs/reference/randomness/) | The sometimes-family likelihood table (always 100 / almostAlways 90 / often 75 / sometimes 50 / rarely 25 / almostNever 10 / never 0); `sometimesBy` and `someCyclesBy` with the 0.93 examples; `someCycles` per-cycle semantics ("distort all events in a cycle or none"); the pseudo-random oscillator model (`rand`: pseudo-random 0..1; `irand n`) characterizing how randomness/determinism is described; `choose`/`cycleChoose`/`wchoose` weighted-choice semantics and the "continuous random needs structure" caveat; cross-dialect naming (Tidal `cycleChoose`/`randcat`/`wrandcat` vs Strudel `chooseCycles`/`wchooseCycles`; lowercase `somecycles`/`somecyclesBy` aliases). |
| [`tidalcycles.org/docs/reference/alteration/`](https://tidalcycles.org/docs/reference/alteration/) | Confirmation that `degradeBy`/`unDegradeBy` (capital-D Tidal spelling) live in the Alteration reference: `degradeBy` = probability of removal 0..1; `unDegradeBy` = percentage to keep (inverse); `degrade` = `degradeBy 0.5`; example `degradeBy 0.9 $ sound "feel*8"`. |
| [`tidalcycles.org/docs/innards/what_is_a_pattern/`](https://tidalcycles.org/docs/innards/what_is_a_pattern/) | Rational time as a ratio of two integers (one-third exact); Arc/timespan and cyclic-time rationale; Part vs Whole (part fits inside whole; intersection of query arc and event arc); `Event = (Part, value)`, one value type per pattern; `State = arc + ControlMap` (specious present); `Query = State -> [Event]` (polyphony); Nature = Analog vs Digital; combining a continuous sine with discrete notes. (Prose model only — embedded type definitions ignored.) |
| [`club.tidalcycles.org/t/week-1-lesson-4-mini-notation-part-2/416`](https://club.tidalcycles.org/t/week-1-lesson-4-mini-notation-part-2/416) | Community tutorial (prose): a bare space-separated `!` repeats the previous step as a new equal sibling (`a ! ! == a a a == a!3`). |

### Academic papers

| Source | What was taken |
| --- | --- |
| [Toussaint, "The Euclidean Algorithm Generates Traditional Musical Rhythms" (extended)](https://cgm.cs.mcgill.ca/~godfried/publications/banff-extended.pdf) | Algorithm naming/attribution used to **define** (not implement) the Euclidean rhythm: **Bjorklund's algorithm** (from spallation-neutron-source pulse spacing) as a visualization of the repeated-subtraction form of the **Euclidean algorithm**; the `E(k,n)` notation (k onsets distributed as evenly as possible over n pulses); `E(3,8) = [x..x..x.]` = tresillo / Habanera; interval-vector compact form `E(3,8)=(332)`, `E(4,16)=(4444)`. Attributed to Godfried Toussaint (~2004/05). |
| [McLean, "Making Programming Languages to Dance to: Live Coding with Tidal" (FARM 2014)](https://slab.org/tmp/p63.pdf) | **Prose only — all Haskell code listings deliberately ignored.** Time is rational (avoid float rounding); timeline as an infinite spiral, cycles as natural numbers subdividable by rationals; "sam" = first beat of each cycle / metric anchor; an Event associates a value with two arcs (first = onset/offset, second = active portion); a Pattern is a function from an Arc to a list of events; polyphony (overlapping arcs, multiple values); patterns are notionally infinite and queryable at any point; discrete events have active arcs while continuous structures are **sampled at the midpoint of a range** (the one source that names the sample point — Strudel's docs do not; see continuous-sampling note below); `~` rest and `silence`; square brackets concatenate over time, commas stack, `*` increases density, `{}` polymeter stretches subpatterns to equal step length; cycles' physical duration is set externally by a scheduler with phase/frequency lock across networked coders. |

### Other (community tutorial prose)

| Source | What was taken |
| --- | --- |
| [`github.com/nikolasgioannou/strudel-tutorial` — `notes/03-mini-notation.md`](https://github.com/nikolasgioannou/strudel-tutorial/blob/main/notes/03-mini-notation.md) | A community tutorial's **prose notes** (a Markdown explainer, **not** library source code): `*` operates inside one slot vs `!` across slots (`c*3` vs `c!3`); the elongation equivalence `c _ _ eb == c@3 eb`. |

---

## Provenance & clean-room notes

These are conscious provenance / clean-room observations recorded so an
implementer (or auditor) can reproduce the line we drew. None of them is a
violation; they document *where* particular material came from and *which*
points the spec deliberately leaves open rather than copying a single
implementation's behavior.

- **Verbatim example strings are notation, not code.** The spec reproduces a
  number of example *strings* verbatim from the upstream documentation pages —
  e.g. `cp:1238129038123`, `{bd sd stab, cp arpy cr arpy}`, `[bd*4|hh*12|cp*2]`,
  and the Euclid box `(3,8,2) = ~x~~x~x~`. These are **documented notation
  examples** (the strings a reader types), not library source code, and they are
  squarely within the clean-room posture: notation/syntax is not copyrightable.
  They are recorded here as a conscious provenance note because of their volume
  and because each originates from a specific upstream doc page (cited in the
  table above) rather than from independent invention.

- **Internals vocabulary is taken from prose, not identifiers in code.** The
  time-model terms the API leans on — `Hap` = value + whole + part, the
  `whole.begin === part.begin` onset test, `splitQueries`, and the
  `onsetsOnly` / `discreteOnly` filters — were taken from the **prose** of the
  Strudel technical-manual pages (`/technical-manual/patterns/` and
  `/internals/`) and the McLean paper, with all embedded code ignored. This is
  the closest the spec comes to mirroring one implementation's *vocabulary*: the
  concepts are model contracts described in documentation, but the names match
  Strudel's documented terms. The implementation behind those names is **not**
  reproduced and is free to differ; only the documented query contract is
  adopted.

- **Continuous-signal sample point is left OPEN.** The McLean paper states the
  final representation samples **the midpoint** of a range; Strudel's
  user-facing docs only say continuous values "can be sampled at discrete
  points" without naming begin / midpoint / end. Because the two documentation
  sources do not agree on a single user-visible rule, the spec records this as
  an open ambiguity (midpoint is the documented Tidal/McLean answer; Strudel is
  unspecified) rather than asserting a resolved value. `segment(n)`'s per-step
  sample point is unspecified in prose for the same reason.

- **Euclid rotation sign is left OPEN (resolved for Tidal only).** Tidal's box
  example `(3,8,2) = ~x~~x~x~` authoritatively fixes the rotation direction
  **for the Tidal dialect**. Strudel describes the third argument only as a
  "starting position" with no stated sign, so for the Strudel-leaning dialect
  `patternloom` targets, the sign is treated as **unverified**: the spec flags it
  for confirmation against Strudel before a hard left-vs-right rotation is
  committed, rather than importing Tidal's direction by default.

- **Polymeter no-`%n` default is left OPEN.** The documentation surfaces give
  two different defaults for a bare `{...}` with no `%n`: the Tidal reference
  says the step count comes from the **length of the first/left pattern**, while
  Strudel's `polymeter()` *constructor* prose describes patterns "repeated until
  they fit the cycle (LCM of lengths)." The spec records both and does not pick
  one, since the two doc surfaces describe the default differently.

- **Half-open interval / boundary convention is implied, not stated.** Adjacent
  documented example spans never overlap (e.g. `0->1/2` then `1/2->3/4`),
  implying a half-open `[begin, end)` convention, but no source states it
  verbatim. Recorded as implied.

- **Determinism / seeding.** Randomness is documented as pseudo-random and
  derived from a deterministic oscillator tied to cycle position (Tidal's
  `rand`); no source documents a user-facing seed API, and the per-`?`-token
  offset that makes independent decisions is described only in PR/changelog
  discussion — recorded as implementation-defined, with the documented
  guarantee captured as "per-event probability with independent-feeling,
  cycle-position-reproducible decisions."

---

## Tooling note

Euclidean rhythms in this spec are defined as the standard **Bjorklund
algorithm** (a visualization of the Euclidean algorithm; see Toussaint above),
denoted `E(k,n)`. The spec defines *what* the rhythm is — `k` onsets spaced as
evenly as possible across `n` steps, with an optional rotation offset — not how
to compute it. For an implementation, the suggested off-the-shelf Bjorklund
routine is the MIT-licensed npm package **`euclidean-rhythms`**:

- <https://www.npmjs.com/package/euclidean-rhythms>

Its MIT license is compatible with shipping `patternloom` inside a closed
application. Using a generic, independently-licensed Bjorklund implementation
also keeps the Euclidean feature on the clean-room side of the line: the
algorithm is public mathematics, not a Strudel/Tidal implementation. **This
package is a suggestion, not a dependency of the spec** — an implementer should
verify its current license text at vendor/integration time rather than relying
on this note, and is free to substitute any independently-licensed Bjorklund
routine (or write one directly from Toussaint's published description).

---

## Verification date

All sources above were verified current and reachable as of **June 2026**.
