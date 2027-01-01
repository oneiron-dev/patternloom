# Implementation log

The parser and runtime follow the supplied design and fixtures. Implementation and independent checks used only the local specs, with no reference implementations.

* **0 · Setup** — Bun, strict TypeScript, Biome and ESM declaration build. The unmodified 15 golden and 10 ambiguity cases were wired first. Expected initial failure confirmed independently, as the public module did not yet exist.
* **1 · Time** — Exact normalized BigInt fractions, spans, clipping and onset rules. All 11 tests and independent checks of negative times, splits and large decimals passed.
