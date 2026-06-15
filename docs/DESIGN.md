# minicycle implementation design

Clean-room scope: this design is derived only from the supplied `GRAMMAR.md`, `INTERFACE.md`, `NOTATION-SPEC.md`, and the 10 ambiguity notes in the prompt. It does not reference, reproduce, or rely on Strudel or TidalCycles implementation code. Publicly documented behavior from the supplied specs is treated as the compatibility target; where the specs deliberately bind a minicycle convention, this document treats that convention as normative.

The target package is a TypeScript library that can run in Node and on-device React Native. The core must be deterministic, exact over rational cycle time, small enough for mobile bundles, and easy for an engineer or LLM-assisted workflow to maintain.

## 0. Design summary

Recommendation:

- **Parser:** hand-written scanner plus recursive-descent parser, shaped one-to-one with the supplied PEG grammar.
- **Runtime dependencies in the core:** none.
- **Fractions:** tiny inlined `BigInt` rational implementation matching the `Fraction` interface.
- **Euclidean rhythms:** inline a small Bjorklund implementation rather than depending on an npm package.
- **Error API:** expose a non-throwing `parseResult` / `lint` contract; keep `parse()` as a compatibility wrapper that throws only a typed `MiniParseError`, never a raw stack trace.
- **Lowering:** parse to a source-spanned AST, normalize sequence-level special tokens (`!`, `_`, `!n`, `@n`) to weighted step IR, then compile to pure `Pattern<T>` functions over exact rational `TimeSpan`s.

The generated artifacts accompanying this design are:

- `golden-tests.json` — 15 concrete notation-to-Hap tests over cycles `[0,1)`.
- `ambiguity-fixtures.json` — one fixture for each of the 10 design-critical ambiguity resolutions.

## 1. Parsing strategy and justification

### 1.1 Options considered

| Option | Determinism | Error quality | React Native / bundle size | Dependency cleanliness | LLM maintainability | Decision |
|---|---:|---:|---:|---:|---:|---|
| Hand-written recursive descent + scanner | High. Ordered choices and precedence are explicit. | Highest if we implement domain-specific `expected` sets and recovery. | Best: no runtime parser dependency; only project code ships. | Best: no parser dependency, no generator output to audit. | Good if rules mirror the PEG names and stay small. | **Recommended.** |
| Peggy / PEG generated at build time | High. The supplied grammar is already PEG-shaped. | Good out of the box; can be converted to lint issues. | Good if Peggy is dev-only and generated parser is checked in. | Acceptable: MIT dev dependency; no runtime if pre-generated. | Grammar is concise; generated code is not human-friendly. | Runner-up. |
| Chevrotain | High for LL(k), but grammar has PEG-style ordered choices and scanner lookahead choices. | Good, but requires CST/token infrastructure. | Weak for RN: larger runtime and several runtime subpackages. | Apache-2.0 is permissive but not MIT; heavier dependency graph. | More boilerplate. | Not recommended. |
| Ohm / parser combinators | High, but runtime grammar/semantics machinery is heavy for this use. | Decent; more work to make LLM-correctable. | Weakest of the considered options. | MIT, but large runtime. | Clean grammar separation, but extra model for engineers to learn. | Not recommended. |

Current package metadata checked on 2026-06-15 with `npm view` and `npm pack --dry-run`:

| Package | Version checked | License | Package size / unpacked | Runtime role in minicycle |
|---|---:|---:|---:|---|
| `peggy` | 5.1.0 | MIT | 136.7 kB / 592.3 kB | Runner-up as dev-only parser generator. |
| `chevrotain` | 12.0.0 | Apache-2.0 | 270.8 kB / 1.2 MB | Rejected for core runtime. |
| `ohm-js` | 17.5.0 | MIT | 469.2 kB / 2.1 MB | Rejected for core runtime. |
| `fraction.js` | 5.3.4 | MIT | 34.7 kB / 147.7 kB | Rejected for core runtime; acceptable fallback. |
| `euclidean-rhythms` | 3.1.1 | MIT | 4.2 kB / 14.8 kB | Rejected for core runtime; inline Bjorklund. |

### 1.2 Recommendation: hand-written RD

Use a small scanner and a recursive-descent parser with functions named after the PEG rules:

```ts
parsePattern        -> parseSequence EOF
parseSequence       -> parseRandomChoice
parseRandomChoice   -> parseStack separated by |
parseStack          -> parseDotGroup separated by ,
parseDotGroup       -> parseStepList separated by ws '.' ws
parseStepList       -> zero or more parseTerm
parseTerm           -> bare ! | _ | opChain
parseOpChain        -> primary postfix*
parsePrimary        -> rest | subgroup | alternation | polymeter | atom
```

Why this wins:

1. **Better errors for runtime LLM-authored patterns.** A generated parser will say what token failed. A domain parser can say “leading `_` has no previous step”, “`@` expects a positive integer weight”, “unclosed `[` opened here”, or “`.` is a grouping operator only with whitespace on both sides”. These messages are directly correctable.
2. **No runtime dependency.** React Native bundles get only the code used by this parser and runtime.
3. **No Node-only API.** The scanner uses only string indexing and Unicode code units in the ASCII range specified by the grammar.
4. **Readable maintenance surface.** The code is not opaque generated output; each rule is a short method corresponding to the grammar.
5. **Custom recovery.** The parser can recover to `]`, `>`, `}`, `,`, `|`, or EOF and return multiple lint issues from `lint(input)`.

### 1.3 Runner-up: Peggy dev-only

Peggy is a credible runner-up because the supplied grammar is already PEG-style, Peggy can generate a static parser at build time, and the package can be dev-only. Use it only if the team strongly prefers grammar-as-data over handwritten code. If selected, do not ship `peggy` in the runtime bundle; check in generated ESM and wrap parse exceptions into the same `ParseIssue` contract below.

## 2. Public pipeline

The implementation pipeline is:

```txt
source string
  -> scan tokens with source spans
  -> parse AST with source spans and preorder node IDs
  -> validate AST / normalize sequence specials
  -> lower normalized IR to Pattern<MiniValue>
  -> query Pattern(TimeSpan) -> Hap<MiniValue>[] sorted by part.begin
```

Recommended public entry points:

```ts
export function parse(input: string, options?: ParseOptions): PatternOf<MiniValue>;
export function parseResult(input: string, options?: ParseOptions): ParseResult<PatternOf<MiniValue>>;
export function parseAst(input: string, options?: ParseOptions): ParseResult<AstRoot>;
export function lint(input: string, options?: ParseOptions): ParseIssue[];
```

`parse()` exists for `INTERFACE.md` compatibility. It calls `parseResult`; on failure it throws `MiniParseError`, whose `.issues` are structured. Consumers that accept LLM-authored runtime input should use `parseResult` or `lint`, not catch arbitrary exceptions.

```ts
export type ParseResult<T> =
  | { ok: true; value: T; ast?: AstRoot; warnings: ParseIssue[] }
  | { ok: false; issues: ParseIssue[] };
```

## 3. Time model

### 3.1 Fraction representation

Use an inlined immutable `BigInt` fraction:

```ts
export interface Fraction {
  readonly n: bigint;
  readonly d: bigint;
  add(x: Fraction): Fraction;
  sub(x: Fraction): Fraction;
  mul(x: Fraction): Fraction;
  div(x: Fraction): Fraction;
  compare(x: Fraction): number;
  equals(x: Fraction): boolean;
  lt(x: Fraction): boolean;
  lte(x: Fraction): boolean;
  gt(x: Fraction): boolean;
  gte(x: Fraction): boolean;
  floor(): bigint;
  cyclePos(): Fraction;
  toNumber(): number;
  toString(): string;
}
```

Implementation details:

```ts
class Fr implements Fraction {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new RangeError("Fraction denominator must not be 0");
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(abs(n), d);
    this.n = n / g;
    this.d = d / g;
  }
}
```

Parsing decimal literals must be exact. `"2.75"` becomes `11/4`, not a floating value. `".5"` becomes `1/2`. Negative decimals keep the sign on the numerator.

Do not use JavaScript `number` for internal time math. Numbers are accepted only at API boundaries for small integers or exact decimal coercion.

### 3.2 Cycle

A cycle is unit interval `[c, c+1)` for integer `c`. The top-level notation string is defined over one cycle and repeats over all integer cycles unless a combinator stretches, rotates, shifts, gates, or randomizes it.

### 3.3 TimeSpan and half-open intervals

```ts
export interface TimeSpan {
  readonly begin: Fraction;
  readonly end: Fraction;
}
```

All spans are half-open `[begin,end)`. Two spans intersect when:

```ts
max(a.begin, b.begin) < min(a.end, b.end)
```

A zero-width span returns no discrete haps.

### 3.4 Hap and onset rule

```ts
export interface Hap<T> {
  readonly whole?: TimeSpan;
  readonly part: TimeSpan;
  readonly value: T;
}
```

For discrete haps, `whole` is present and `part` is clipped to the query span. For continuous haps, `whole` is absent.

Onset is exactly:

```ts
export function hasOnset<T>(h: Hap<T>): boolean {
  return h.whole !== undefined && h.whole.begin.equals(h.part.begin);
}
```

This is a value comparison, never object identity.

### 3.5 Continuous signal handling

A continuous pattern emits haps without `whole`. Querying a raw continuous pattern over `[b,e)` returns one hap:

```ts
{ value: sampleAt(midpoint([b,e))), part: [b,e) }
```

`segment(n)` turns continuous into discrete by splitting each cycle into `n` spans and sampling each span at its midpoint. This midpoint rule is binding and is used consistently by `segment`, `range`, control sampling, and raw continuous queries.

Built-in signal formulas use cycle position `x = t.cyclePos()` sampled at the midpoint unless another combinator supplies a more specific point:

| Signal | Formula / rule | Range |
|---|---|---|
| `saw` | `x` | `0..1` |
| `isaw` | `1 - x` | `0..1` |
| `sine` | `(sin(2πx) + 1) / 2` | `0..1` |
| `cosine` | `(cos(2πx) + 1) / 2` | `0..1` |
| `tri` | `1 - abs(2x - 1) * 2` shifted/clamped to triangle over cycle | `0..1` |
| `square` | `x < 1/2 ? 0 : 1` | `0..1` |
| `saw2` | `2x - 1` | `-1..1` |
| `sine2` | `sin(2πx)` | `-1..1` |
| `cosine2` | `cos(2πx)` | `-1..1` |
| `tri2` | `2 * tri(x) - 1` | `-1..1` |
| `square2` | `x < 1/2 ? -1 : 1` | `-1..1` |
| `rand` / `rand2` | deterministic PRNG keyed by sample point; `rand2 = 2*rand - 1` | `0..1` / `-1..1` |
| `irand(n)` | `floor(rand * n)` | integers `0..n-1` |
| `brand` / `brandBy(p)` | `rand < 0.5` / `rand < p` | boolean-like `0` or `1` |
| `perlin` | deterministic 1D value noise with quintic fade over integer lattice points | `0..1` |

`perlin` is the only signal whose exact shape is not specified by the notation docs. Bind minicycle to a simple no-dependency 1D value-noise implementation for v1; if later compatibility testing requires a different curve, isolate that change in `src/random.ts` / `src/signals.ts`.

## 4. AST and normalized IR

### 4.1 Source spans and node IDs

Every AST node carries:

```ts
export interface SrcSpan {
  start: number; // UTF-16 code-unit offset, inclusive
  end: number;   // UTF-16 code-unit offset, exclusive
}

export interface AstBase {
  kind: string;
  span: SrcSpan;
  id: number; // preorder, stable for a given parse; used for random streams
}
```

The `id` must not depend on query shape. It is assigned once during parse and is used for deterministic random keys.

### 4.2 AST types

Use a compact discriminated union. Suggested TypeScript:

```ts
export interface AstRoot extends AstBase {
  kind: "Root";
  sequence: AstSequence;
}

export type AstSequence = AstChoice;

export interface AstChoice extends AstBase {
  kind: "Choice";
  alternatives: AstStack[]; // one means no pipe was present
}

export interface AstStack extends AstBase {
  kind: "Stack";
  layers: AstDotGroup[]; // one means no comma was present
}

export interface AstDotGroup extends AstBase {
  kind: "DotGroup";
  groups: AstStepList[]; // one means no dot was present
}

export interface AstStepList extends AstBase {
  kind: "StepList";
  terms: AstTerm[];
}

export type AstTerm = AstBareReplicate | AstElongate | AstOpChain;

export interface AstBareReplicate extends AstBase { kind: "BareReplicate"; }
export interface AstElongate extends AstBase { kind: "Elongate"; }

export interface AstOpChain extends AstBase {
  kind: "OpChain";
  primary: AstPrimary;
  postfixes: AstPostfix[];
}

export type AstPrimary =
  | AstAtom
  | AstRest
  | AstSubgroup
  | AstAlternation
  | AstPolymeter;

export interface AstRest extends AstBase {
  kind: "Rest";
  spelling: "~" | "-";
}

export interface AstAtom extends AstBase {
  kind: "Atom";
  token: WordToken | NumberToken | SampleIndexToken;
}

export interface WordToken { kind: "Word"; raw: string; }
export interface NumberToken { kind: "Number"; raw: string; value: Fraction; }
export interface SampleIndexToken { kind: "SampleIndex"; raw: string; name: string; index: number; }

export interface AstSubgroup extends AstBase {
  kind: "Subgroup";
  sequence: AstSequence;
}

export interface AstAlternation extends AstBase {
  kind: "Alternation";
  sequence: AstSequence;
}

export interface AstPolymeter extends AstBase {
  kind: "Polymeter";
  sequence: AstSequence;
  stepsPerCycle?: AstFactor;
}

export type AstPostfix =
  | { kind: "Fast"; span: SrcSpan; id: number; factor: AstFactor }
  | { kind: "Slow"; span: SrcSpan; id: number; factor: AstFactor }
  | { kind: "Replicate"; span: SrcSpan; id: number; count: number }
  | { kind: "Weight"; span: SrcSpan; id: number; weight: number }
  | { kind: "Euclid"; span: SrcSpan; id: number; pulses: AstEuArg; steps: AstEuArg; rotation?: AstEuArg }
  | { kind: "Degrade"; span: SrcSpan; id: number; probability: Fraction };

export type AstFactor =
  | { kind: "NumberFactor"; span: SrcSpan; id: number; value: Fraction; raw: string }
  | { kind: "SubgroupFactor"; span: SrcSpan; id: number; subgroup: AstSubgroup }
  | { kind: "AlternationFactor"; span: SrcSpan; id: number; alternation: AstAlternation };

export type AstEuArg =
  | { kind: "IntEuArg"; span: SrcSpan; id: number; value: number; raw: string }
  | { kind: "SubgroupEuArg"; span: SrcSpan; id: number; subgroup: AstSubgroup }
  | { kind: "AlternationEuArg"; span: SrcSpan; id: number; alternation: AstAlternation };
```

### 4.3 Neutral MiniValue

The parser emits neutral values:

```ts
export type MiniValue = string | number | { name: string; index: number };
```

`Atom(Number)` values are emitted as JavaScript numbers only when they are exactly representable for value use. Internally keep the `Fraction`. For numeric control builders, use the exact `Fraction` or validate safe number conversion at the edge. If the public API insists on `number`, reject unsafe numbers with a semantic issue.

### 4.4 Normalized sequence IR

Sequence normalization handles constructs that depend on prior sibling context:

- bare `!`
- bare `_`
- postfix `!n`
- postfix `@n`

Normalized IR:

```ts
interface NormStep {
  source: AstOpChain;        // the whole previous step for bare !/_ scope
  payload: AstOpChain;       // primary plus semantic postfixes excluding !n/@n
  weight: number;            // positive integer, default 1
  structuralIndex: number;   // stable left-to-right sibling index
}

interface NormStepList {
  steps: NormStep[];
}
```

Normalization algorithm:

```ts
function normalizeStepList(list: AstStepList): Result<NormStepList> {
  const out: NormStep[] = [];
  let previousTemplate: NormStep[] | null = null;

  for (const term of list.terms) {
    if (term.kind === "Elongate") {
      if (!previousTemplate) issue(E_LEADING_ELONGATION);
      for (const s of previousTemplate) s.weight += 1;
      continue;
    }

    if (term.kind === "BareReplicate") {
      if (!previousTemplate) issue(E_LEADING_REPLICATE);
      const copies = deepCloneSteps(previousTemplate);
      out.push(...copies);
      previousTemplate = copies;
      continue;
    }

    const expanded = expandPostfixReplicateAndWeight(term);
    out.push(...expanded);
    previousTemplate = expanded;
  }

  reassignStructuralIndexes(out);
  return { steps: out };
}
```

`previousTemplate` is a list because `a!3` produces three previous sibling steps. A following `_` extends all steps produced by the immediately preceding term. A following bare `!` repeats all steps produced by the immediately preceding term. This is what makes `[a b] !` repeat the whole group and `a!2 !` repeat the two-step replicated term.

`expandPostfixReplicateAndWeight` applies postfixes left-to-right:

- `Fast`, `Slow`, `Euclid`, and `Degrade` remain semantic postfixes on the payload.
- `Replicate(n)` replaces the current list with `n` copies of each current step.
- `Weight(n)` sets the weight of each current step to `n`; if multiple weights appear, the last one wins.
- `n` for `!n` must be an integer `>= 0`. `!0` yields zero sibling steps.
- `n` for `@n` must be an integer `>= 1`.

## 5. Scanner and parser details

### 5.1 Tokenization policy

The scanner is deliberately simple and ASCII-oriented because the grammar defines ASCII structural characters and words.

Token categories:

- Structural: `[ ] < > { } ( ) , | * / ! @ ? _ % : ~ .`
- Rest dash: `-` only when not followed by `DIGIT`
- Number: `-? DIGIT+ ('.' DIGIT+)?` or `-? '.' DIGIT+` where allowed
- Word: `[A-Za-z][A-Za-z0-9#]*`
- Whitespace: space, tab, CR, LF
- EOF

The scanner must preserve whitespace tokens or whitespace spans where the parser needs them. Most grammar positions skip whitespace; the dot grouping operator requires `ws '.' ws`, so the parser must know whether there was whitespace on both sides.

### 5.2 `-` disambiguation

Decision:

```txt
- followed immediately by DIGIT -> numeric sign
- otherwise -> rest token
```

Examples:

- `-2` -> number atom `-2`
- `bd - bd` -> rest in the middle
- `- -2` -> rest, then number `-2`
- `a@-1` -> parse/lint error because `@` expects a positive integer weight

### 5.3 Dot disambiguation

`.` is a grouping operator only when surrounded by whitespace. Otherwise it is either part of a number or invalid. `a.b` is not a word and not a dot group.

### 5.4 Empty groups

The grammar technically allows empty `step_list`. Implementation decision: empty sequences lower to `silence` and count as zero steps. This permits `[]`, `<>`, and `{}` syntactically but emits a semantic warning:

- `W_EMPTY_GROUP`: “empty group produces silence”

For strict mode, make it an error.

### 5.5 Bracket matching

Maintain a stack of opening bracket tokens and source positions. Unclosed bracket errors should include the opening position as `related`.

Example issue:

```json
{
  "code": "E_UNCLOSED_BRACKET",
  "message": "Unclosed '[' group.",
  "position": { "offset": 3, "line": 1, "column": 4 },
  "expected": [{ "kind": "token", "label": "]" }],
  "related": [{ "message": "'[' opened here", "position": { "offset": 0, "line": 1, "column": 1 } }]
}
```

## 6. Lowering notation to the query model

### 6.1 Pattern primitives

Core helper:

```ts
interface PatternImpl<T> extends PatternOf<T> {
  query(span: TimeSpan): Hap<T>[];
  nature: "discrete" | "continuous";
}
```

All query results must be sorted by:

1. `part.begin`
2. `part.end`
3. stable structural order

Use a hidden stable order field internally; do not expose it on public haps.

Primitive constructors:

```ts
function silence<T>(): PatternImpl<T>;
function pure<T>(value: T): PatternImpl<T>;   // one whole-cycle hap per cycle
function event<T>(value: T, whole: TimeSpan, order: number): Hap<T>;
function steady<T>(sample: (span: TimeSpan) => T): PatternImpl<T>; // no whole
```

`pure(value)` query algorithm:

```ts
for each integer cycle c intersecting query Q:
  whole = [c, c+1)
  part = intersect(whole, Q)
  if part exists: emit { value, whole, part }
```

### 6.2 Affine local lowering

Most notation nodes lower inside a supplied local span:

```ts
function lowerSequence(seq: AstSequence, ctx: LowerCtx, local: TimeSpan): Hap<MiniValue>[];
```

`LowerCtx` contains:

```ts
interface LowerCtx {
  query: TimeSpan;
  absoluteCycle: bigint;
  rngSeed: bigint;
  nodePath: readonly number[];
  orderBase: number;
}
```

The local span is always in absolute cycle coordinates. A subgroup just calls `lowerSequence` over its allocated local span.

### 6.3 Basic sequence and weighted steps

A normalized step list splits its local span by total weight.

```ts
function lowerNormStepList(list, local): Hap[] {
  const total = sum(step.weight for step of list.steps);
  let cursor = local.begin;
  for (const step of list.steps) {
    const dur = duration(local) * Frac(step.weight, total);
    const stepSpan = [cursor, cursor + dur);
    lowerPayload(step.payload, stepSpan);
    cursor += dur;
  }
}
```

Rests participate in weight and subdivision but emit no haps.

### 6.4 Subgroup `[ ... ]`

A subgroup is a primary occupying one outer step. Its inner sequence is lowered into the subgroup's allocated span.

Example:

```txt
bd [hh hh] sd
```

Outer spans are thirds; the subgroup span `[1/3,2/3)` is split into two halves.

### 6.5 Stack `,`

A stack lowers each layer over the same local span and concatenates the results.

```ts
lowerStack(stack, local) = sort(concat(layer.map(l => lowerDotGroup(l, local))))
```

Comma has the same syntax everywhere; its semantics depend on the enclosing construct:

- In `[]` and at top level: parallel layers share the same period.
- In `{}`: polymetric layers share the same pulse rate but loop independently.

### 6.6 Dot grouping `.`

A dot group splits its local span evenly by dot segment count. Each segment is treated like an implicit subgroup.

```txt
bd sd . hh hh hh == [bd sd] [hh hh hh]
```

For `m` dot segments, segment `i` occupies `[i/m,(i+1)/m)` of the local span.

### 6.7 Alternation `< ... >`

Decision: alternation advances by absolute cycle index, including when nested. In cycle `c`, choose alternative `mod(c, alternativeCount)`.

If the alternation contains a full sequence with stack/dot structure, the selected alternative is the corresponding top-level term when the content is a plain step list. For general `sequence` content, lower it as follows:

1. Normalize the sequence into top-level alternatives by reading the outermost `step_list` terms when there is no `|` or `,` at that level.
2. If the alternation content contains stack or choice, treat each top-level stack/choice branch as an alternative preserving the grammar tree.
3. Empty alternation emits silence with `W_EMPTY_GROUP`.

Simple required behavior:

```txt
<bd sd cp> cycle 0 -> bd
<bd sd cp> cycle 1 -> sd
<bd sd cp> cycle 2 -> cp
```

### 6.8 Random choice `|`

Decision: `|` chooses one alternative per absolute cycle, including when nested inside faster subgroups. All occurrences of the same `Choice` AST node in the same cycle use the same selected branch.

```ts
function lowerChoice(choice, local, ctx) {
  if (choice.alternatives.length === 1) return lowerStack(choice.alternatives[0], local, ctx);
  const c = local.begin.floor();
  const r = rand01("choice", choice.id, c);
  const i = Math.floor(r * choice.alternatives.length);
  return lowerStack(choice.alternatives[i], local, ctx);
}
```

If a local span crosses a cycle boundary, split at cycle boundaries before lowering so branch choice cannot change mid-span without a boundary.

### 6.9 Polymeter `{ ... }%n`

Polymeter is lowered differently from square grouping.

Definitions:

- `stepsPerCycle`: explicit `%n`, or first/left layer top-level step count if `%n` is absent.
- A nested group counts as one top-level step for the default count.
- Each pulse duration is `1 / stepsPerCycle` of the local cycle span.
- Each layer loops through its own top-level step list independently.

For top-level `{a b c}%2` over `[0,1)`:

```txt
pulse 0 -> a at [0,1/2)
pulse 1 -> b at [1/2,1)
cycle 1 would continue with c, then a
```

For `{a b, c d e}` with no `%n`, `stepsPerCycle = 2`, not LCM 6.

Algorithm for each cycle intersecting query:

```ts
for each polymeter layer L:
  const layerSteps = topLevelSteps(L);
  for pulse p from firstPulseIntersectingQ to lastPulseIntersectingQ:
    const globalPulseIndex = floor((absoluteTime - localCycleOrigin) * stepsPerCycle);
    const step = layerSteps[mod(globalPulseIndex, layerSteps.length)];
    const pulseSpan = [cycleStart + p/n, cycleStart + (p+1)/n);
    lower step into pulseSpan;
```

Validate `%n` after sampling/coercion:

- positive integer required
- if patternable, sample once per absolute cycle at the cycle midpoint
- non-integer `%` values are semantic errors

### 6.10 Rests

`~` and accepted `-` rests emit no haps but count as steps and can be elongated by `_`.

A rest followed by `_` lengthens the silent span. Example:

```txt
~ _ bd  -> first half silence, second half bd
```

### 6.11 Atoms

`WORD`, `NUMBER`, and `sample_index` lower to one discrete hap spanning their allocated step span.

- Word -> string
- Number -> number, after safe conversion
- Sample index -> `{ name, index }`

No sample/note/boolean meaning is assigned here.

### 6.12 Fast `*factor`

For a positive rational factor `f`, fixed-factor fast is an affine time transform around an anchor.

For a step-local postfix, the anchor is the allocated step span begin. This preserves intuitive local behavior for `bd*2 sd`.

```ts
function fastLocal(child, f, span) {
  // Conceptually query child over f copies of its local unit and map back.
  // For integer f on an atom, split span into f equal subspans.
}
```

Integer shortcut:

```ts
if f is positive integer and child is not already continuous:
  split step span into f equal subspans
  lower child into each subspan
```

General rational algorithm:

```ts
// local coordinate u in [0,1) relative to step span
// fast(f) maps target local u to source local u * f
sourceLocalSpan = [targetBeginLocal * f, targetEndLocal * f)
query child over sourceLocalSpan repeating every unit
map returned source arcs back by dividing local coordinates by f
```

Patterned factors are sampled once per absolute cycle at that cycle midpoint. A factor must be positive.

### 6.13 Slow `/factor`

Slow is inverse fast. For a step-local postfix, anchor at the step span begin so `bd/2` in cycle 0 starts at `0` and has whole `[0,2)`; when the query is `[0,1)`, `part` is clipped to `[0,1)`.

```ts
sourceLocalSpan = [targetBeginLocal / f, targetEndLocal / f)
map returned source arcs by multiplying local coordinates by f
```

Patterned factors are sampled once per absolute cycle at that cycle midpoint. Factor must be positive.

### 6.14 Replicate `!n` and bare `!`

`!n` expands into `n` sibling steps at the current sequence level. It changes the sibling count and therefore the step durations.

```txt
bd!3 sd == bd bd bd sd
```

Bare `!` repeats the immediately previous whole term as sibling(s). After a multi-token group it repeats the whole group.

### 6.15 Weight `@n` and elongation `_`

`@n` sets a positive integer sequence weight. `_` adds one weight unit to the previous whole term.

```txt
a@3 b == a _ _ b
```

Fractional, negative, and zero weights are errors.

### 6.16 Degrade `?` / `?p`

`?` lowers to `degradeBy(1/2)`. `?p` lowers to `degradeBy(p)`.

`p` is removal probability.

- `?0` keeps all events.
- `?1` removes all events.
- `?.5` is accepted as `1/2`.

Randomness is keyed by AST node ID and the event's `whole` span, not its `part`, preserving granularity-free query behavior.

### 6.17 Euclidean postfix `(k,n[,rot])`

The Euclidean postfix converts the left operand into a pulse placed on each true onset of a Bjorklund boolean vector.

Validation:

- `n` must be integer `> 0`.
- `k` must be integer `0 <= k <= n`.
- `rot` may be any integer, default `0`.
- Patterned args are sampled once per absolute cycle at the cycle midpoint.

Bjorklund orientation must satisfy:

```txt
E(3,8) = 1 0 0 1 0 0 1 0
```

Pseudocode:

```ts
function bjorklund(k: number, n: number): boolean[] {
  if (k < 0 || n < 0 || k > n) return [];
  let pulses = Array.from({ length: k }, () => [true]);
  let rests  = Array.from({ length: n - k }, () => [false]);

  while (pulses.length > 0 && rests.length > 0) {
    const take = Math.min(pulses.length, rests.length);
    for (let i = 0; i < take; i++) pulses[i] = pulses[i].concat(rests[i]);

    if (take === pulses.length) {
      rests = rests.slice(take);
    } else {
      rests = pulses.slice(take);
      pulses = pulses.slice(0, take);
    }
  }

  return flatten(pulses).concat(flatten(rests));
}
```

Rotation:

```ts
function rotateLeft<T>(xs: T[], rot: number): T[] {
  const n = xs.length;
  const r = mod(rot, n);
  return xs.map((_, i) => xs[(i + r) % n]);
}
```

Positive rotation is left/earlier. Therefore:

```txt
E(3,8,2) = 0 1 0 0 1 0 1 0
```

Lowering:

```ts
for step i in 0..n-1:
  if rotated[i] is true:
    onsetSpan = subspan(local, i/n, (i+1)/n)
    lower leftOperand into onsetSpan
```

If the left operand is a subgroup or stack, it is squeezed into each onset span. This is a minicycle decision for uniformity because the documented examples only require atom operands.

## 7. Combinator algorithms

All combinators return new patterns and mutate nothing. Patternable arguments are converted with `toPattern(arg)` and sampled deterministically at the target hap or cycle as specified.

### 7.1 Shared helpers

```ts
function query(p, span): Hap[]
function clipHaps(haps, query): Hap[]
function sortHaps(haps): Hap[]
function sampleValue<T>(p: Pattern<T>, at: Fraction): T[]
function sampleControl<T>(p: Pattern<T>, span: TimeSpan): T[] {
  return sampleValue(p, midpoint(span));
}
```

Discrete sampling at a point returns haps whose `whole` contains the point. Continuous sampling calls the continuous sampler at that point.

### 7.2 `fast(factor)`

Fixed factor:

```ts
fast(f, p)(Q):
  require f > 0
  S = [Q.begin * f, Q.end * f)
  return p(S).map(h => scaleHapTime(h, 1/f)).clip(Q).sort()
```

For patternable factor, split `Q` by absolute cycle and sample `factor` at each cycle midpoint. Apply the fixed algorithm per slice.

### 7.3 `slow(factor)`

Fixed factor:

```ts
slow(f, p)(Q):
  require f > 0
  S = [Q.begin / f, Q.end / f)
  return p(S).map(h => scaleHapTime(h, f)).clip(Q).sort()
```

For patternable factor, split by absolute cycle and sample at each cycle midpoint.

### 7.4 `rev()`

Reverse every cycle independently.

```ts
rev(p)(Q):
  out = []
  for each cycle span C intersecting Q:
    q = intersect(Q, C)
    mirroredQ = mirrorSpanWithinCycle(q, C)
    for h of p(mirroredQ):
      out.push(mirrorHapWithinCycle(h, C))
  return clip/sort(out)
```

`mirror([b,e), [c,c+1)) = [c+1-(e-c), c+1-(b-c))`.

### 7.5 `iter(n)` / `iterBack(n)`

Divide each cycle into `n` equal parts. On cycle `c`, rotate the start subdivision by `mod(c,n)` parts.

```ts
iter(n,p)(Q):
  for each cycle C with index c:
    offset = mod(c, n) / n
    rotate p within C left by offset
```

`iterBack` uses `-offset`. `n` must be positive integer after sampling.

### 7.6 `palindrome()`

Bind to `every(2, rev)` as specified. With zero-based cycles and `every` applying to the first cycle in each group, cycles `0,2,4,...` are reversed and cycles `1,3,5,...` are original.

### 7.7 `ply(n)`

Retrigger each discrete event `n` times within its own `whole`.

```ts
ply(n,p)(Q):
  for h of p(Q expanded enough to catch wholes):
    if h.whole absent: continue or segment first
    split h.whole into n equal spans
    emit value over each subspan, clipped to Q
```

`n` must be positive integer. Patterned `n` is sampled at the event midpoint.

### 7.8 `segment(n)`

For continuous pattern `p`, split each cycle into `n` equal spans and sample `p` at each span midpoint.

```ts
segment(n,p)(Q):
  for each segment S intersecting Q:
    v = sample p at midpoint(S)
    emit { value: v, whole: S, part: intersect(S,Q) }
```

For discrete `p`, `segment(n)` samples values at segment midpoints and creates segment haps. If no value exists at a segment midpoint, emit nothing.

### 7.9 `range`, `rangex`, `range2`

`range(min,max)` assumes unipolar input `v` in `[0,1]`:

```ts
min + v * (max - min)
```

`range2(min,max)` assumes bipolar input `v` in `[-1,1]`:

```ts
min + ((v + 1) / 2) * (max - min)
```

`rangex(min,max)`:

```ts
min * pow(max / min, v)
```

`rangex` requires positive `min` and `max`.

### 7.10 `struct(binary)`

`struct` takes timing from a boolean pattern and values from the receiver.

Algorithm:

```ts
struct(binary, p)(Q):
  boolHaps = query(binary, Q).filter(value === true && hasOnsetOrActive)
  out = []
  for b of boolHaps:
    sampleAt = midpoint(b.whole ?? b.part)
    values = sampleValue(p, sampleAt)
    for v of values:
      out.push({ value: v, whole: b.whole, part: intersect(b.whole, Q) })
  return sort(out)
```

If `binary` has a rest, it emits no true hap. If a non-boolean token appears in boolean context, coercion emits `E_BOOLEAN_COERCION`.

### 7.11 `mask(binary)`

`mask` keeps the receiver's existing events whose onset is inside a true boolean span. It creates no new onsets.

```ts
mask(binary,p)(Q):
  bool = query(binary, Q expanded to event whole bounds)
  return p(Q).filter(h => truthAt(binary, h.whole?.begin ?? midpoint(h.part)))
```

### 7.12 `euclid`, `euclidRot`, `euclidLegato`

`euclid(k,n)` is equivalent to `struct(euclidBool(k,n), p)`.

`euclidRot(k,n,r)` uses the positive-left rotation rule.

`euclidLegato` creates true spans from each onset to the next onset instead of one-step spans. The last onset in a cycle holds to the next cycle's first onset.

### 7.13 `every`, `firstOf`, `lastOf`

`every(n, fn)` applies `fn` to the first cycle of each `n`-cycle group.

```ts
shouldApplyEvery(c, n) = mod(c, n) === 0
shouldApplyLastOf(c, n) = mod(c, n) === n - 1
```

Split the query by cycle. For each cycle slice, query either `fn(p)` or `p`.

Patterned `n` is sampled once per cycle and must coerce to positive integer.

### 7.14 `when(test, fn)`

`when` applies a transform inside true spans of a boolean pattern.

Implementation approach:

1. Query the boolean pattern over `Q`.
2. Build disjoint true spans from true haps.
3. Query `fn(p)` inside true spans.
4. Query `p` inside the complement spans.
5. Concatenate and sort.

### 7.15 `chunk`, `chunkBack`

Split each cycle into `n` chunks. On cycle `c`, apply `fn` only to chunk `mod(c,n)`; `chunkBack` uses `n-1-mod(c,n)`.

### 7.16 `off(time, fn)`

```ts
off(dt, fn, p) = stack(p, shiftLater(dt, fn(p)))

shiftLater(dt,p)(Q):
  return p([Q.begin - dt, Q.end - dt)).map(h => shiftHap(h, dt))
```

`dt` may be patternable; sample it per cycle for cycle-level stability.

### 7.17 `superimpose`, `layer`, `stack`

```ts
superimpose(fns..., p) = stack(p, ...fns.map(fn => fn(p)))
layer(fns..., p)       = stack(...fns.map(fn => fn(p)))
stack(...patterns)(Q)  = sort(concat(patterns.map(p => p(Q))))
```

### 7.18 `jux`, `juxBy`

`jux(fn)` is stereo superposition:

```ts
jux(fn,p) = stack(p.pan(0), fn(p).pan(1))
```

`juxBy(width, fn)`:

```ts
leftPan  = 0.5 - width / 2
rightPan = 0.5 + width / 2
stack(p.pan(leftPan), fn(p).pan(rightPan))
```

If values are not `ControlMap`s, pan wraps them into control maps only when the caller has entered a control-builder surface; otherwise it emits `E_CONTROL_REQUIRED`.

### 7.19 `echo`, `echoWith`

`echo(times, time, feedback)` creates the original plus `times` delayed copies. Copy `i` is delayed by `i * time` and gain-scaled by `feedback^i`.

```ts
echo(times, dt, fb, p) = stack(
  p,
  ...range(1,times).map(i => shiftLater(i*dt, p).gain(pow(fb,i)))
)
```

`echoWith(times,time,fn)` applies `fn(p,i)` to the delayed copy.

### 7.20 `degradeBy`, `undegradeBy`

`degradeBy(amount)` removes events with probability `amount`.

```ts
degradeBy(amount,p)(Q):
  return p(Q).filter(h => rand01("degrade", nodeId, h.whole) >= amountAt(h))
```

`undegradeBy(amount)` keeps the complement on the same random stream:

```ts
undegradeBy(amount,p)(Q):
  return p(Q).filter(h => rand01("degrade", nodeId, h.whole) < amountAt(h))
```

Thus `undegradeBy(0)` removes all and `undegradeBy(1)` keeps all.

### 7.21 `sometimesBy`, shorthands, and `someCyclesBy`

`sometimesBy(p, fn)` applies a transform per event with probability `p`.

Implementation method:

```ts
sometimesBy(prob, fn, p)(Q):
  out = []
  for h of p(Q):
    selected = rand01("sometimes", nodeId, h.whole) < probAt(h)
    if selected:
      localSingle = patternFromSingleHap(h)
      out.push(...fn(localSingle).query(Q))
    else:
      out.push(h)
  return sort(out)
```

This makes event-local transforms predictable and query-granularity-free. Shorthands:

- `sometimes` = `sometimesBy(0.5)`
- `often` = `0.75`
- `rarely` = `0.25`
- `almostAlways` = `0.9`
- `almostNever` = `0.1`
- `always` = `1`
- `never` = `0`

`someCyclesBy(p,fn)` rolls once per absolute cycle and applies `fn` to the whole cycle slice.

### 7.22 `choose`, `chooseCycles`, `wchoose`, `wchooseCycles`

`chooseCycles` is the function form of notation `|`. It chooses one option per absolute cycle.

`choose` chooses per sample point / event occurrence. For discrete values, key on event `whole`. For continuous values, key on sampled point.

Weighted choice uses cumulative positive weights; weights need not sum to 1. Negative weights are errors. Zero-weight options are never selected.

### 7.23 Value arithmetic: `add`, `sub`, `mul`, `div`

For each receiver hap, sample the right-hand numeric pattern at the receiver hap midpoint and apply the operation.

```ts
mapNumeric(p, arg, op)(Q):
  for h of p(Q):
    x = sampleNumber(arg, h.whole ? midpoint(h.whole) : midpoint(h.part))
    emit h with value = op(h.value, x)
```

Non-numeric receiver values in arithmetic context produce `E_NUMERIC_COERCION` unless they are note/control values that have already been converted to numeric pitch.

### 7.24 Control-pattern builders

Builders tag values into control maps:

```ts
s("bd sd")       -> { s: "bd" }, { s: "sd" }
n("0 1")         -> { n: 0 }, { n: 1 }
note("c3 e3")    -> { note: 48 }, { note: 52 }
gain(".5 1")     -> { gain: 0.5 }, { gain: 1 }
```

Neutral token coercion:

- `Patternable<string>`: accept words and sample-index names where appropriate; reject raw numbers unless caller explicitly stringifies.
- `Patternable<number>`: accept numeric atoms; reject non-numeric words.
- `Patternable<boolean>`: true tokens `x`, `t`, `true`, `1`; false tokens `~`, `f`, `false`, `0`.

Control merging uses receiver-left structure for chained methods. The receiver supplies `whole` / onset structure; argument patterns are sampled at receiver onsets. Later calls override earlier values for the same key.

### 7.25 `note`, `n`, `scale`, and `s`

`note()` converts note names to MIDI-style numbers internally. Suggested note parser:

```txt
letter: a-g or A-G
accidental: optional #
octave: optional signed integer, default 3
C4 = 60
```

Flats are not part of the supplied grammar's word character set except as letter sequences like `eb`; because the notation spec shows `eb`, implement note-name flats semantically with suffix `b` when the word matches `[a-g]b[0-9]*`. This is a semantic interpreter rule, not a lexer rule.

`n()` is context-overloaded:

- With `.scale(...)`: scale-degree index.
- With `s()` / sample bank and no scale: sample variant index.
- With both scale and source: **scale wins**. `s` still selects source; `n` supplies pitch through the scale.

Scale degree conversion:

```ts
resolveScaleDegree(n, "C:major") -> MIDI pitch using root C3 by default
```

Minimum scale set for v1: major, minor, chromatic. Unknown scales emit `E_UNKNOWN_SCALE`.

## 8. Resolution of the 10 flagged ambiguities

| # | Ambiguity | Decision | Rationale | Fixture |
|---:|---|---|---|---|
| 1 | Euclid rotation sign | Positive rotation rotates onset vector left/earlier. `bd(3,8,2)` -> onsets at `1/8`, `1/2`, `3/4`. | The supplied interface binds this for reproducibility and matches the documented box example. | `amb01-euclid-rotation-positive-left` |
| 2 | Bare `{...}` polymeter default | Use first/left layer top-level length, not LCM. Nested group counts as one step. | The supplied interface binds this for mini-notation; LCM is reserved for an explicit constructor path if added. | `amb02-polymeter-bare-first-layer-length` |
| 3 | Continuous sample point | Sample midpoint of the target span. | Bound by the interface; avoids onset/end bias and is query stable. | `amb03-continuous-signal-midpoint-sampling` |
| 4 | Bare `!` / `_` after multi-token group | Applies to the whole preceding group step. | Grammar says previous step; a group is one step in the outer sequence. | `amb04-bare-bang-after-group-repeats-whole-group` |
| 5 | Leading `_` / `!` | Parse/lint error. | No previous step exists; treating as rest hides authoring mistakes. | `amb05-leading-specials-are-errors` |
| 6 | `-` rest vs negative sign | `-` is rest only when not immediately followed by digit; `-2` is a number. | Direct lexical lookahead, machine-correctable, supports negative numbers. | `amb06-dash-rest-vs-negative-number` |
| 7 | `|` nested inside faster subgroup | Roll once per absolute cycle for each `Choice` node, even when nested. | `|` lowers to `chooseCycles`; per-step rolling would contradict that function form. | `amb07-pipe-choice-nested-is-per-cycle` |
| 8 | `n()` overload | `.scale()` wins over sample-variant interpretation. | Once scale is present, `n` is pitch material; `s` selects the source. | `amb08-n-overload-scale-wins` |
| 9 | Fractional/negative `@` | `@` accepts positive unsigned integers only. Reject fractional, negative, and zero weights. | Docs imply `@n == n-1 underscores`; fractional holds are not portable. | `amb09-weight-must-be-positive-integer` |
| 10 | Random seeding | Fixed deterministic `minicycle-v1` stream keyed by node ID, event whole span, cycle, and operation kind. No user-facing seed in v1. | Guarantees reproducible, granularity-free renders without adding API not present in the specs. | `amb10-randomness-deterministic-and-granularity-free` |

## 9. Randomness design

Use a small deterministic PRNG implemented in `src/random.ts` with no dependency.

Recommended primitives:

```ts
function fnv1a64(input: string): bigint;
function splitmix64(x: bigint): bigint;
function unitFloat53(x: bigint): number;
```

Key construction:

```ts
function randomKey(parts: readonly (string | number | bigint | Fraction | TimeSpan | undefined)[]): bigint {
  return fnv1a64(parts.map(encodePart).join("|"));
}
```

Operation-specific keys:

- `choice`: `("minicycle-v1", "choice", nodeId, cycleIndex)`
- `degrade`: `("minicycle-v1", "degrade", nodeId, whole.begin, whole.end, structuralOrder)`
- `sometimes`: `("minicycle-v1", "sometimes", nodeId, whole.begin, whole.end, structuralOrder)`
- `someCycles`: `("minicycle-v1", "someCycles", nodeId, cycleIndex)`
- `rand` continuous: `("minicycle-v1", "rand", nodeId, samplePoint)`

Do not use `part` in event-random keys. `part` changes with query slicing; `whole` does not.

## 10. Dependency decisions

### 10.1 Runtime dependencies

Core runtime dependencies: **none**.

Reasons:

- RN/mobile bundle budget.
- Security and license simplicity.
- All required algorithms are small: scanner/parser, `Fraction`, Bjorklund, deterministic PRNG.
- Tree shaking is simplest when each module is project-owned ESM.

### 10.2 Fraction library decision

Decision: inline a minimal `BigInt` fraction.

`fraction.js` is MIT, current package metadata advertises BigInt/arbitrary precision, and it is a safe fallback if the team wants a battle-tested implementation. It is still unnecessary for minicycle v1 because the required operation set is small and the public `Fraction` interface is specific.

### 10.3 Euclidean rhythm decision

Decision: inline Bjorklund.

The current `euclidean-rhythms` npm package is MIT and tiny, but the needed algorithm is small enough to implement directly, and inlining avoids supply-chain and transitive-version drift. The implementation must be independently written from the algorithm/pseudocode above and tested against the required examples.

### 10.4 Parser dependency decision

Decision: no parser runtime dependency. Do not use Chevrotain or Ohm in the shipped core. Peggy is acceptable only as a dev-only runner-up if the team decides generated parsers are preferable.

### 10.5 Test dependencies

Unit and golden tests can use the project's normal test runner. Property tests can be hand-rolled to avoid another dependency. If the team accepts a dev-only property-test dependency, `fast-check` is MIT and current `npm pack --dry-run` reports approximately 311.8 kB package / 1.4 MB unpacked; keep it out of the runtime bundle.

## 11. Module and file breakdown

Recommended package layout:

```txt
src/
  index.ts                         public exports
  types.ts                         public Pattern, Hap, TimeSpan, MiniValue types
  fraction.ts                      BigInt Fraction implementation
  span.ts                          span, sect, clip, cycle iteration helpers
  pattern/
    core.ts                        PatternImpl wrapper, pure, silence, steady, queryArc
    sort.ts                        stable hap sorting
    affine.ts                      scale/shift/mirror time helpers
  parser/
    scanner.ts                     tokenization and source positions
    tokens.ts                      token enum and token interfaces
    ast.ts                         AST type definitions
    parser.ts                      recursive-descent parser
    normalize.ts                   !/_/!n/@n sequence normalization
    errors.ts                      ParseIssue, MiniParseError, expected sets
    lint.ts                        multi-issue recovery wrapper
  compile/
    compile.ts                     AST -> Pattern lowering entry
    lower-sequence.ts              sequence/stack/dot/subgroup lowering
    lower-primary.ts               atom/rest/group/alt/poly lowering
    lower-postfix.ts               fast/slow/euclid/degrade postfix lowering
    coerce.ts                      Patternable<T> coercions
  combinators/
    time.ts                        fast, slow, rev, iter, palindrome, segment
    structure.ts                   struct, mask, euclid, ply, chunk
    conditional.ts                 every, firstOf, lastOf, when
    layering.ts                    stack, off, superimpose, layer, jux, echo
    random.ts                      degrade, sometimes, choose, wchoose
    value.ts                       add/sub/mul/div/range/rangex/range2
  control/
    builders.ts                    note, n, s/sound, gain, pan, speed, room
    merge.ts                       ControlMap merge and receiver-left alignment
    note.ts                        note-name -> MIDI
    scale.ts                       scale degree tables and .scale() resolution
  euclid.ts                        inline Bjorklund and rotation
  random.ts                        FNV/SplitMix deterministic RNG
  internal/assert.ts               invariant helpers, no Node APIs
fixtures/
  golden-tests.json
  ambiguity-fixtures.json
test/
  golden.test.ts
  ambiguity.test.ts
  parser-errors.test.ts
  properties.test.ts
```

Build outputs:

```txt
dist/index.mjs      ESM, sideEffects false
dist/index.cjs      optional CommonJS wrapper for Node
dist/*.d.ts         declarations
```

`package.json` should set:

```json
{
  "type": "module",
  "sideEffects": false,
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.mjs",
      "require": "./dist/index.cjs"
    }
  }
}
```

No core module should import Node built-ins.

## 12. Error model

### 12.1 Issue contract

```ts
export interface SourcePosition {
  offset: number; // 0-based UTF-16 offset
  line: number;   // 1-based
  column: number; // 1-based UTF-16 column
}

export interface ExpectedItem {
  kind: "token" | "rule" | "value" | "oneOf";
  label: string;
  literal?: string;
}

export interface ParseIssue {
  code: ParseIssueCode;
  severity: "error" | "warning";
  message: string;
  position: SourcePosition;
  length: number;
  expected: ExpectedItem[];
  found?: string;
  hint?: string;
  related?: { message: string; position: SourcePosition }[];
}

export class MiniParseError extends Error {
  readonly name = "MiniParseError";
  readonly issues: ParseIssue[];
}
```

### 12.2 Required parse/semantic issue codes

Core syntax:

- `E_UNEXPECTED_TOKEN`
- `E_UNEXPECTED_EOF`
- `E_UNCLOSED_BRACKET`
- `E_EMPTY_OPERATOR_ARGUMENT`
- `E_DOT_REQUIRES_WHITESPACE`
- `E_INVALID_WORD_CHARACTER`

Context-sensitive notation:

- `E_LEADING_ELONGATION`
- `E_LEADING_REPLICATE`
- `E_WEIGHT_INTEGER`
- `E_WEIGHT_POSITIVE`
- `E_REPLICATE_INTEGER`
- `E_REPLICATE_NONNEGATIVE`
- `E_EUCLID_ARG_INTEGER`
- `E_EUCLID_STEPS_POSITIVE`
- `E_EUCLID_PULSES_RANGE`
- `E_PROBABILITY_RANGE`
- `E_FACTOR_POSITIVE`
- `E_POLYMETER_STEPS_POSITIVE`

Coercion / combinator:

- `E_NUMERIC_COERCION`
- `E_BOOLEAN_COERCION`
- `E_STRING_COERCION`
- `E_UNKNOWN_SCALE`
- `E_CONTROL_REQUIRED`
- `E_UNSAFE_NUMBER`

Warnings:

- `W_EMPTY_GROUP`
- `W_TIDAL_ONLY_DOT_GROUP`
- `W_PATTERNED_SLOW_EXTENSION` if strict Strudel/Tidal mode wants to flag undocumented patterned `/`.

### 12.3 Example errors

Input: `_ bd`

```json
{
  "code": "E_LEADING_ELONGATION",
  "severity": "error",
  "message": "'_' extends the previous step, but there is no previous step.",
  "position": { "offset": 0, "line": 1, "column": 1 },
  "length": 1,
  "expected": [{ "kind": "rule", "label": "term before '_'" }],
  "found": "_",
  "hint": "Remove '_' or place it after the step to elongate, e.g. 'bd _'."
}
```

Input: `a@1.5`

```json
{
  "code": "E_WEIGHT_INTEGER",
  "severity": "error",
  "message": "Weight '@' expects a positive integer.",
  "position": { "offset": 2, "line": 1, "column": 3 },
  "length": 3,
  "expected": [{ "kind": "value", "label": "positive integer weight" }],
  "found": "1.5",
  "hint": "Use '@2' or explicit grouping instead of a fractional weight."
}
```

### 12.4 Recovery for `lint`

The parser should collect multiple issues by synchronizing at:

```txt
EOF, ] , > , } , , , | , ws before next term
```

`parseResult` may stop after a small cap, e.g. 20 issues, to avoid pathological runtime behavior.

## 13. Test strategy

### 13.1 Golden tests

Use `fixtures/golden-tests.json` as the normative initial fixture file. Each case queries cycles `[0,1)` and compares ordered haps exactly.

Concise table of the 15 concrete golden cases:

| ID | Input | Expected over `[0,1)` |
|---|---|---|
| g01 | `bd sd` | `bd@[0,1/2)`, `sd@[1/2,1)` |
| g02 | `bd ~ sd` | `bd@[0,1/3)`, `sd@[2/3,1)` |
| g03 | `bd:3 - -2` | `{name:"bd",index:3}@[0,1/3)`, `-2@[2/3,1)` |
| g04 | `bd [hh hh] sd` | `bd@[0,1/3)`, `hh@[1/3,1/2)`, `hh@[1/2,2/3)`, `sd@[2/3,1)` |
| g05 | `[bd, hh hh]` | sorted by start/end: `hh@[0,1/2)`, `bd@[0,1)`, `hh@[1/2,1)` |
| g06 | `bd sd . hh hh hh` | `bd@[0,1/4)`, `sd@[1/4,1/2)`, `hh@[1/2,2/3)`, `hh@[2/3,5/6)`, `hh@[5/6,1)` |
| g07 | `bd*2 sd` | `bd@[0,1/4)`, `bd@[1/4,1/2)`, `sd@[1/2,1)` |
| g08 | `bd/2` | `bd whole=[0,2) part=[0,1)` |
| g09 | `bd!3 sd` | `bd@[0,1/4)`, `bd@[1/4,1/2)`, `bd@[1/2,3/4)`, `sd@[3/4,1)` |
| g10 | `bd _ _ sd` | `bd@[0,3/4)`, `sd@[3/4,1)` |
| g11 | `bd@2 sd` | `bd@[0,2/3)`, `sd@[2/3,1)` |
| g12 | `<bd sd cp>` | cycle 0 selects `bd@[0,1)` |
| g13 | `{bd sd cp}%2` | `bd@[0,1/2)`, `sd@[1/2,1)` |
| g14 | `bd(3,8,2)` | `bd@[1/8,1/4)`, `bd@[1/2,5/8)`, `bd@[3/4,7/8)` |
| g15 | `bd?0 sd?1` | `bd@[0,1/2)` |

Golden test harness:

```ts
for (const c of golden.cases) {
  const p = parse(c.input);
  const actual = serializeHaps(queryArc(p, Frac(0), Frac(1)));
  expect(actual).toEqual(c.expectedHaps);
}
```

Serialization must preserve rational strings and omit internal order fields.

### 13.2 Ambiguity fixtures

Use `fixtures/ambiguity-fixtures.json`. Each of the 10 ambiguity IDs must be in the test suite. Some are exact Hap comparisons; others assert parse errors or stability properties.

Required assertions:

- `stableAcrossRepeatedQueries`: same pattern queried twice over same span serializes identically.
- `granularityFree`: querying full span equals concatenating split spans by `whole`/value, after de-duplicating non-onset carried fragments according to the query contract.
- `allValuesEqualWithinCycle`: for nested `|`, all haps generated by the same `Choice` node in a cycle have the same chosen alternative.
- `independentNodeStreams`: AST node IDs, not global call order, determine random streams.

### 13.3 Parser tests

Unit test each grammar construct:

- whitespace runs, tabs, newlines
- dot with spaces vs decimal point vs invalid `a.b`
- `-` rest and negative numbers
- words with `#` and digits
- sample index `name:int`
- every bracket kind and mismatch
- postfix chain left associativity
- patterned `*`, `/`, Euclid args, and `%`
- rejection of patterned `!` and `@`
- probability forms `?`, `?0`, `?1`, `?.5`, `?0.5`

### 13.4 Property tests

Properties to enforce:

1. **Rational exactness:** Every emitted span boundary is a normalized `Fraction` and adjacent subdivisions sum exactly to the parent span.
2. **Half-open clipping:** No returned `part` is outside the query; haps exactly at query end are excluded.
3. **Granularity-free:** For deterministic non-random patterns, `query([a,c))` equals `query([a,b)) ++ query([b,c))` after accounting for clipped `part` spans.
4. **Onset stability:** A hap has onset iff `whole.begin == part.begin`.
5. **Sorting:** Haps always sort by `part.begin`, then `part.end`, then stable order.
6. **Parser round-trip where possible:** Pretty-print AST back to normalized notation; parse again; AST shape after normalization is equivalent.
7. **Random stability:** Random operators do not change results based on query slicing.
8. **Polymeter first-layer default:** For random generated layer lengths, bare polymeter's step rate equals left layer length.
9. **Euclid count:** `euclid(k,n)` emits exactly `k` onsets per cycle if `0 <= k <= n`.
10. **Euclid rotation:** rotation preserves onset count and is equivalent to boolean left rotation.

### 13.5 Fuzz inputs

Generate bounded random notation strings with:

- max depth, e.g. 5
- max terms per sequence, e.g. 8
- controlled postfix count, e.g. 4
- valid/invalid modes

Invalid-mode fuzz should mutate:

- missing close brackets
- leading `_` and `!`
- malformed decimals
- invalid weight args
- dangling postfix operators
- `@0`, `@-1`, `@1.5`
- `bd(3.5,8)`

The parser must never throw non-`MiniParseError` exceptions for fuzz inputs.

## 14. Risks and nasty edge cases

### 14.1 Precedence and flat n-ary operators

`,`, `|`, and `.` are flat n-ary operators, not binary-associative trees. Tests must lock this. `a | b, c` parses as `a | (b,c)` because `|` is loosest.

### 14.2 Dot vs decimal

`bd*2.5` is a decimal factor. `bd * 2 . 5` is invalid / dot grouping depending on spaces. Do not let a scanner greedily turn any dot into grouping.

### 14.3 Negative numbers vs rests

`-2` is a number; `-` is a rest. `a -2` has two sounding haps; `a - 2` has a rest in the middle.

### 14.4 `_` after transformed or replicated terms

`a!2 _` extends both siblings produced by `a!2`. This follows the “previous term” normalization. Document and test it; alternate designs are possible but less regular.

### 14.5 Slow phase

This design anchors step-local `/n` at the step's own begin. `bd/2` starts in cycle 0 and spans `[0,2)`. For a sibling like `bd cp/2`, `cp` is anchored at its slot begin and recurs every two cycles from that phase. This is a concrete minicycle convention; add compatibility tests if external dialect parity is later measured.

### 14.6 Patterned factors changing mid-query

Patterned `fast`, `slow`, `%`, and Euclid args are sampled once per absolute cycle. This avoids discontinuities inside a cycle but means a long `slow` event may have a factor chosen at its onset cycle. Keep this stable and document it.

### 14.7 Polymeter LCM temptation

Do not use LCM for bare `{...}` mini-notation. LCM is attractive for loop realignment but contradicts the bound minicycle decision.

### 14.8 Continuous values and raw query spans

Raw continuous patterns queried over large spans produce one hap sampled at that query midpoint. Schedulers usually call `segment` before using continuous values as discrete events. Tests must not assume continuous patterns have onsets.

### 14.9 Randomness and structural edits

Random keys use AST node IDs. Editing a pattern before a random node can change later node IDs and therefore random choices. That is acceptable. Query slicing must not change random choices.

### 14.10 Control pattern structure

Chained control builders use receiver-left structure. A call like `s("bd sd").gain(".5 1 .2")` samples gain at `s` onsets; it does not create new gain onsets. Use `stack` for independent simultaneous patterns.

### 14.11 Safe number conversion

`MiniValue` allows `number`, but exact rational internals may represent values not safely convertible to JS numbers. Fail on unsafe conversion instead of silently rounding.

### 14.12 React Native BigInt

BigInt support is required by this design. Modern Hermes supports BigInt, but older RN environments may not. If supporting older RN is mandatory, use a compile-time fallback fraction backend or reject unsupported environments explicitly.

## 15. Implementation milestones

1. Implement `Fraction`, `TimeSpan`, `sect`, cycle iteration, hap sorting.
2. Implement scanner with source locations and token tests.
3. Implement recursive-descent parser to AST; no lowering yet.
4. Implement parse/lint errors and recovery.
5. Implement normalization for `!`, `_`, `!n`, `@n`.
6. Implement primitives and basic lowering: atoms, rests, sequences, subgroup, stack, dot.
7. Implement fast/slow, alternation, polymeter, Euclid, degrade, random choice.
8. Implement combinator surface and control builders.
9. Wire `parseResult`, `parse`, `queryArc`.
10. Add golden fixtures and ambiguity fixtures.
11. Add property/fuzz tests.
12. Audit bundle for no Node imports and no unintended runtime dependencies.

## 16. Definition of done

A TypeScript engineer should consider v1 complete when:

- All 15 golden fixtures pass exactly.
- All 10 ambiguity fixtures pass.
- `lint` returns structured issues for invalid runtime strings without raw stack traces.
- `parse` emits neutral `MiniValue`s and leaves musical interpretation to control builders.
- Querying is pure and granularity-free over exact `Fraction` spans.
- No core runtime dependency is present in the production bundle.
- The package can run under Node and React Native without Node-only APIs.
