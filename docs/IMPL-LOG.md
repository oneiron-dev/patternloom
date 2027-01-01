# Implementation log

The parser and runtime follow the supplied design and fixtures. Implementation and independent checks used only the local specs, with no reference implementations.

* **0 · Setup** — Bun, strict TypeScript, Biome and ESM declaration build. The unmodified 15 golden and 10 ambiguity cases were wired first. Expected initial failure confirmed independently, as the public module did not yet exist.
* **1 · Time** — Exact normalized BigInt fractions, spans, clipping and onset rules. All 11 tests and independent checks of negative times, splits and large decimals passed.
* **2 · Parsing** — Handwritten scanner, recursive descent, UTF-16 diagnostics, preorder IDs and recovery. The verifier caught spans around empty branches and missing opener metadata in incomplete Euclidean expressions. Both fixes passed follow-up tests and 80,000 parser probes. Accept numeric sample banks such as `808:4` per the grammar examples, and signed rotation per the design.
* **3 · Lowering** — Weighted IR, local affine time, independent polymeter and deterministic choices. Included the postfix renderer here because it composes directly into step compilation. Nested rate cancellation, partial queries and sample descriptor isolation are covered. The verbal half-rest example in §6.10 conflicts with §§6.3 and 6.15, so `~ _ bd` starts the drum at 2/3. Patterned speeds resample per target cycle, which can change a sustained whole at a factor boundary. The Bjorklund implementation preserves the final singleton remainder for the required 10010010 orientation.
