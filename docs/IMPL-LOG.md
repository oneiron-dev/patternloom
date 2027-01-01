# Implementation log

The parser and runtime follow the supplied design and fixtures. Implementation and independent checks used only the local specs, with no reference implementations.

* **0 · Setup** — Bun, strict TypeScript, Biome and ESM declaration build. The unmodified 15 golden and 10 ambiguity cases were wired first. Expected initial failure confirmed independently, as the public module did not yet exist.
* **1 · Time** — Exact normalized BigInt fractions, spans, clipping and onset rules. All 11 tests and independent checks of negative times, splits and large decimals passed.
* **2 · Parsing** — Handwritten scanner, recursive descent, UTF-16 diagnostics, preorder IDs and recovery. The verifier caught spans around empty branches and missing opener metadata in incomplete Euclidean expressions. Both fixes passed follow-up tests and 80,000 parser probes. Accept numeric sample banks such as `808:4` per the grammar examples, and signed rotation per the design.
* **3 · Lowering** — Weighted IR, local affine time, independent polymeter and deterministic choices. Included the postfix renderer here because it composes directly into step compilation. Nested rate cancellation, partial queries and sample descriptor isolation are covered. The verbal half-rest example in §6.10 conflicts with §§6.3 and 6.15, so `~ _ bd` starts the drum at 2/3. Patterned speeds resample per target cycle, which can change a sustained whole at a factor boundary. The Bjorklund implementation preserves the final singleton remainder for the required 10010010 orientation.
* **4 · Runtime** — Callable patterns share fluent methods with free functions. Verified transforms, structure, controls, signals and probabilistic layering with independent split-window probes. Mixed stacks sample continuous voices at the requested point, and coincident voices retain their random stream after clipping. Palindrome reverses even cycles and echoWith numbers copies from one per DESIGN. Fractional scale degrees round down.
* **5 · Public API** — Exported the parser, structured diagnostics, signals, primitive types and combinators. API verification covered 12,000 generated inputs. Runtime-only checks (e.g. changing Euclidean arguments) may still raise MiniParseError on a future query.
* **6 · Acceptance** — The original 15 golden and 10 ambiguity cases pass unchanged. Full integration reached 170 passing tests, including seeded syntax generation, negative cycles, exact clipping and slice invariance. The fixture decisions are listed below.
* **7 · Packaging and documentation** — ESM imports, NodeNext declarations, mobile consumers without DOM types, strict TypeScript, Biome and a packed CLI all pass. The README includes runnable examples and a live demo. The final suite has 176 tests, including all 25 original fixtures.

The requested app and audio features live in optional entry points and an
example Studio. The parser itself remains independent of audio, the DOM and
the host clock. A native JavaScriptCore host and touch emulation covered the
mobile paths. Physical phones and Hermes were not tested. The same two
cycles of River glass produced identical pitch and timing schedules in all
four sky mixes. Separate tests covered stereo renders, optional sounds,
master mute and the public demo.

## Ambiguity fixtures

| Case | Verified behavior |
| --- | --- |
| amb01 | Positive Euclidean rotation shifts onsets left. |
| amb02 | The first layer sets the bare polymeter rate. |
| amb03 | Signals sample slice midpoints. |
| amb04 | Bare bang repeats the whole preceding group. |
| amb05 | Leading bang and underscore report errors. |
| amb06 | A dash before a digit is a sign, otherwise a rest. |
| amb07 | Nested choice rolls once per absolute cycle. |
| amb08 | Scale resolves the degree even with a sound source. |
| amb09 | Weights are positive integers. |
| amb10 | Fixed event streams survive split queries and probability edits. |
