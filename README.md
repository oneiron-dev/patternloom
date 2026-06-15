# patternloom

A clean-room, MIT-licensed parser for a Tidal/Strudel-style music **mini-notation**.

> **Status: spec + design complete — parser not yet implemented.**
> The notation/grammar/interface spec, the implementation design
> ([`docs/DESIGN.md`](docs/DESIGN.md)), and the test fixtures
> ([`tests/fixtures/`](tests/fixtures/)) are in place. Implementation is the next
> step: build to `docs/INTERFACE.md` + `docs/DESIGN.md`, TDD against the fixtures.

## What this is

`patternloom` turns a compact textual rhythm/pattern language — sequences, rests,
subdivisions, alternation, polymeter, euclidean rhythms, and the usual chain of
pattern combinators — into a queryable **`Pattern`**: a pure function of time
that, given a time window, returns the ordered events occurring in it. That
output is what a sound engine consumes. The library itself is engine-agnostic:
no audio code.

It exists to be (a) a reusable MIT side tool and (b) the on-device music
authoring layer for an app, so it must be license-clean to ship in a closed
application.

## Provenance

Notation spec derived from public documentation (sources in
[`docs/SOURCES.md`](docs/SOURCES.md)); no Strudel/Tidal source code was read or
copied. The textual notation (syntax) is the spec target; no library's
implementation was consulted. Euclidean rhythms are specified as the standard
Bjorklund algorithm, implementable via the MIT-licensed `euclidean-rhythms` npm
package.

## Documentation

- [`docs/NOTATION-SPEC.md`](docs/NOTATION-SPEC.md) — the full surface notation: syntax, meaning, examples.
- [`docs/GRAMMAR.md`](docs/GRAMMAR.md) — EBNF/PEG grammar for the mini-notation string (the parser target).
- [`docs/INTERFACE.md`](docs/INTERFACE.md) — proposed library API (types, `parse`, combinators, query/render contract).
- [`docs/DESIGN.md`](docs/DESIGN.md) — implementation design (parser strategy, time model, AST, lowering, locked decisions), authored by ChatGPT Pro **from the clean-room spec above** — not from Strudel/Tidal source.
- [`tests/fixtures/golden-tests.json`](tests/fixtures/golden-tests.json) — 15 golden tests (notation → expected Haps over cycles).
- [`tests/fixtures/ambiguity-fixtures.json`](tests/fixtures/ambiguity-fixtures.json) — 10 fixtures pinning the resolved notation ambiguities.
- [`docs/SOURCES.md`](docs/SOURCES.md) — provenance: every source URL and what was taken from it.

## License

MIT © 2026 Oleksii Kyrylchuk — see [`LICENSE`](LICENSE).
