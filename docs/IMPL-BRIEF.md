# patternloom — implementation brief

The detailed brief for implementing `patternloom`. The `/goal` prompt points here; read this
+ `DESIGN.md` + `INTERFACE.md` before writing code.

## Source of truth (read in order)
- `docs/DESIGN.md` — implementation design; **follow its locked decisions exactly**.
- `docs/INTERFACE.md` — the public API to implement to (types, `parse`/`parseResult`/`lint`, query contract).
- `docs/GRAMMAR.md` — the mini-notation grammar (parser target).
- `docs/NOTATION-SPEC.md` — semantics + examples for every feature.
- `tests/fixtures/golden-tests.json` (15) + `tests/fixtures/ambiguity-fixtures.json` (10)
  — these ARE the acceptance tests. The 10 ambiguity fixtures encode the resolved notation decisions.

## Non-negotiables
1. **Clean-room.** Implement ONLY from the docs above. Never fetch, clone, read, or paste
   Strudel's or TidalCycles' source. If tempted to "check how Strudel does X," use the spec
   instead. Provenance must stay clean (ships in a closed app).
2. **Follow DESIGN.md locked decisions:** hand-written scanner + recursive-descent parser
   (NOT Peggy); inline BigInt rational `Fraction` (NO fraction.js); inline Bjorklund euclid
   (NO euclidean-rhythms dep) → **zero required runtime dependencies**. Tree-shakeable
   (`sideEffects: false`), ESM, runs in Node AND a React-Native JS runtime (no Node-only APIs in `src/`).
3. **Use `bun`** for install/test/run/build (not npm/pnpm/yarn). Tests via `bun test`.
4. **Commits:** describe the change only — NO AI attribution, no co-author trailers. Commit per stage.
5. **Tests are the rubric.** A stage isn't done until its tests pass AND the full suite still
   passes (no regressions). Self-verify by running the suite — never by assertion.
6. **Don't build what you'll tear down.** No features beyond the INTERFACE surface.

## Done-definition (all must hold)
- [ ] 25/25 fixtures pass (`bun test` green).
- [ ] Full INTERFACE.md surface implemented (parse, parseResult, lint, Pattern/Hap/TimeSpan,
      all combinators, query contract, MiniParseError + structured issues).
- [ ] `bunx tsc --noEmit` clean (strict); lint clean.
- [ ] `dependencies` in package.json is empty (zero runtime deps).
- [ ] `bun run build` produces a working ESM bundle; smoke import works.
- [ ] README: install + minimal usage example + how to run tests; status → "implemented".

## How to work (long-horizon, self-managing)
Decompose into the stages below; drive each to green one at a time. For EACH stage:
1. **Builder pass** — a focused sub-session/subagent implements just that stage to its spec
   sections, writing tests first (load fixtures; add unit tests).
2. **Verifier pass** — a SEPARATE subagent adversarially checks the stage against DESIGN.md +
   fixtures (matches locked decisions? edge cases? regressions?), runs `bun test` + `tsc`,
   reports pass/fail with specifics. Don't accept a stage on the builder's say-so — the
   verifier + a green suite is the gate.
3. On green: commit (`patternloom: <stage>`). On red: iterate to green, then commit.

If you can't spawn subagents, do builder+verifier as separate passes yourself — but keep the
wall: verify by running tests, not by trusting the code you just wrote. Keep a short
`docs/IMPL-LOG.md` (stage status + decisions) so a resumed session knows where it is. Persist
across the whole horizon; report complete only when the done-definition holds.

## Stages (each cites DESIGN sections)
0. **Setup** — package.json (name `patternloom`, MIT, type:module, sideEffects:false, exports,
   scripts test/typecheck/build), tsconfig (strict), `src/` layout, and a harness that LOADS
   both fixture JSONs and runs them (suite goes red first — expected).
1. **Rational time core** (§3) — BigInt Fraction, Cycle, TimeSpan (half-open), Hap
   {value, whole, part}, onset rule (whole.begin==part.begin), continuous signals (no whole;
   midpoint sampling). Unit-test arithmetic + equality.
2. **Scanner + AST + recursive-descent parser** (§4–§5, GRAMMAR.md) — tokenization, `-`
   rest-vs-negative disambiguation, dot grouping, bracket matching, empty groups, full surface
   → AST. Test parse trees vs grammar + examples.
3. **Lowering to query model** (§6.1–§6.11) — Pattern primitives, affine local lowering,
   sequences/weighted steps, subgroup `[ ]`, stack `,`, dot grouping, alternation `< >`,
   random choice `|`, polymeter `{ }%n`, rests, atoms.
4. **Postfix ops + combinators** (§6.12+) — fast `*` / slow `/` / replicate `!` / weight `@` &
   `_` / euclid `(k,n[,rot])` via inline Bjorklund / struct, plus the function combinator
   surface (fast/slow/rev/every/sometimes/sometimesBy/degradeBy/jux/off/ply/range/scale/
   note/n/s/gain/pan/…) per INTERFACE.md.
5. **Public API + error model** (INTERFACE.md) — `parse()` (throws MiniParseError),
   `parseResult()` + `lint()` returning structured `{issues:[{message, position, expected}]}`
   for LLM-authored runtime input. The query/render contract a sound engine consumes.
6. **Green every fixture** — all 25. For the 10 ambiguity fixtures, confirm behavior matches
   DESIGN's resolution; if a fixture contradicts DESIGN, **DESIGN wins** — fix the impl and
   note the discrepancy in IMPL-LOG.md.
7. **Polish** — strict tsc clean, lint clean, build, README usage + status flip, final commit.

## Reporting (at the end)
- 25/25 fixture status (call out each ambiguity fixture + which DESIGN decision it validates).
- Any spec/DESIGN ambiguity or contradiction + how you resolved it.
- Confirm: zero runtime deps, clean-room held (no Strudel/Tidal source touched), tsc+lint+build green.

## Out of scope (do NOT)
- No audio engine, no react-native-audio-api integration, no emotion→params mapping (later work).
- No Strudel/Tidal source. No runtime deps. patternloom is the engine-agnostic Pattern library only.
