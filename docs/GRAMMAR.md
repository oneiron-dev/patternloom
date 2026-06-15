# Mini-Notation Grammar

The grammar below specifies the **mini-notation string** — the textual rhythm/pattern language that `patternloom` parses (e.g. `"bd [hh hh] <sd cp> bd(3,8)"`). It is the parser target: the input is a string, the output is a syntax tree that a later stage lowers into a queryable `Pattern` (see [`INTERFACE.md`](INTERFACE.md) for the runtime contract and [`NOTATION-SPEC.md`](NOTATION-SPEC.md) for the surface notation in prose).

This grammar describes the *notation* (syntax + intended meaning), not any library's implementation. It was derived from public documentation of Tidal/Strudel-style mini-notation; no Strudel or TidalCycles source code was consulted (provenance in [`SOURCES.md`](SOURCES.md)). It deliberately covers **only the pattern string**, not the surrounding function chain (`note(...)`, `.fast(2)`, `.jux(rev)`, etc.) — those are an API surface, not part of the notation grammar, and live in `INTERFACE.md`.

Where the documentation was silent or contradictory, a concrete choice is made here and called out in [Notes](#notes-grammar-decisions--documented-ambiguities) so an implementer can re-decide. Two kinds of choice are distinguished:

- **Parse decisions** — resolved *in this grammar* (a token shape, a precedence, an associativity).
- **Lowering / semantic decisions** — deliberately *not* encoded here because they concern timing, not structure; the grammar records the structure and the downstream lowering stage resolves the meaning. Where this spec set has already resolved such a decision (e.g. Euclid rotation sign, continuous sample point), the resolution lives in `NOTATION-SPEC.md` / `INTERFACE.md` and is cross-referenced below rather than re-litigated.

Target dialect: where Tidal and Strudel diverge, **patternloom most resembles the Strudel JS dialect** (consistent with `NOTATION-SPEC.md` §16 and `INTERFACE.md`). Features documented for only one dialect are flagged so an implementer can gate them.

---

## Grammar (PEG-style)

The grammar is written in a PEG flavour: `/` is ordered choice (first match wins), `*` zero-or-more, `+` one-or-more, `?` optional, `(...)` grouping, `!x` negative lookahead, `&x` positive lookahead. Lexical tokens are `UPPERCASE`; syntactic rules are `lower_case`. Insignificant whitespace handling is described in [Lexical tokens](#lexical-tokens); rules below assume the lexer/scanner skips runs of inter-step whitespace except where a rule consumes it explicitly.

```peg
(* ─────────────────────────────────────────────────────────────────────
   patternloom mini-notation — pattern string grammar
   Entry point: pattern
   ───────────────────────────────────────────────────────────────────── *)

pattern        = ws? sequence ws? EOF ;

(* ── Sequences ──────────────────────────────────────────────────────────
   A sequence is the universal "list of steps over a time span" production.
   It is what the top level, [..], <..>, and {..} all contain.
   The dot '.' and the layer comma ',' are sequence-level structure, so the
   precedence cascade is:   random_choice( stack( dot_group( step_list ) ) ) *)

sequence       = random_choice ;

random_choice  = stack ( ws? "|" ws? stack )* ;        (* a | b | c   *)

stack          = dot_group ( ws? "," ws? dot_group )* ; (* a , b , c   *)

dot_group      = step_list ( ws "." ws step_list )* ;   (* a b . c d e *)

step_list      = ( ws? term )* ;        (* whitespace-separated steps   *)

(* ── A term: one positioned element plus its postfix operators ──────────
   "term" is a single slot-occupant after operators are attached. The bare
   '!' and bare '_' replicate/elongate operators are handled at the step
   level because they are space-separated standalone tokens, not postfixes. *)

term           = bare_replicate          (* standalone  !          *)
               / elongation              (* standalone  _          *)
               / op_chain ;

bare_replicate = "!" !DIGIT ;  (* a ! !   → repeat previous step as siblings  *)
elongation     = "_" ;         (* a _ _   → extend previous event             *)
                               (* note: "!3" attached to a primary is a       *)
                               (* postfix (replicate_op); a bare "!" is this  *)

(* A primary followed by any number of postfix operators.
   Operators left-associate and may be freely combined, e.g.  bd*2!3@2?  *)
op_chain       = primary postfix* ;

postfix        = fast_op
               / slow_op
               / replicate_op
               / weight_op
               / euclid_op
               / degrade_op ;

fast_op        = "*" factor ;            (* speed up / subdivide-in-slot   *)
slow_op        = "/" factor ;            (* slow down / once per n cycles  *)
replicate_op   = "!" INT ;               (* expand into n sibling steps    *)
weight_op      = "@" UNSIGNED ;          (* weight/elongation, default 1   *)
degrade_op     = "?" PROB? ;             (* random drop; default p = 0.5   *)

(* Euclid is a postfix taking 2 or 3 INTEGER (possibly patterned) arguments.
   k = onsets, n = steps, rot = rotation (all whole numbers). *)
euclid_op      = "(" ws? eu_arg ws? "," ws? eu_arg
                     ( ws? "," ws? eu_arg )? ws? ")" ;
eu_arg         = subgroup / alternation / INT ;   (* patterned or scalar int *)

(* ── Operator arguments may themselves be patterns ─────────────────────
   e.g.  bd*<2 3>   or   bd*[2 3]   or   bd(<3 5>,8).
   A bare scalar argument is the common case. *)
factor         = subgroup                (* *[2 3]   alternation/sequence  *)
               / alternation             (* *<2 3>                         *)
               / NUMBER ;                (* *2  or  *2.75                  *)

(* ── Primaries: the things that occupy a slot ──────────────────────────*)
primary        = rest
               / subgroup
               / alternation
               / polymeter
               / atom ;

(* '~' is canonical; '-' is the alternate rest. '-' is tried as a rest only
   when it is NOT the leading sign of a NUMBER (negative-number lookahead). *)
rest           = "~" / ( "-" !DIGIT ) ;  (* counted silent step            *)

subgroup       = "[" ws? sequence ws? "]" ;   (* grouping; may stack/pipe *)

alternation    = "<" ws? sequence ws? ">" ;   (* one element per cycle     *)

polymeter      = "{" ws? sequence ws? "}" polymeter_steps? ;
polymeter_steps = "%" factor ;           (* steps per cycle; optional      *)

(* ── Atoms: terminal step values ───────────────────────────────────────
   The parser emits a neutral token; whether it is a sample, note, index,
   or boolean is decided by the wrapping function (s()/note()/n()/struct()/
   mask()/when()), not the grammar. See Notes 14 & 17.                      *)
atom           = sample_index            (* name:index   — try first       *)
               / WORD                    (* bd, hh, c, eb, f#4, superpiano  *)
               / NUMBER ;                (* 60, 0, 2.75, -2                 *)

sample_index   = WORD ":" INT ;          (* arpy:1, 808:4, bd:3            *)
```

---

## Lexical tokens

Tokens are matched greedily (longest match). The scanner treats runs of insignificant whitespace as a single separator between steps; whitespace is **not** allowed inside a token (so `bd : 3` is three things, `bd:3` is one).

```peg
(* ── Whitespace ────────────────────────────────────────────────────────
   Space, tab, CR, LF are all step separators; a run of them = one gap.
   '.' as a grouping operator (rule dot_group) requires surrounding ws to
   distinguish it from a decimal point inside a NUMBER. *)
ws             = WHITESPACE+ ;
WHITESPACE     = " " / "\t" / "\r" / "\n" ;

(* ── Numbers ───────────────────────────────────────────────────────────
   NUMBER  : signed, optional decimal part. Used as a STEP value and as the
             patterned-or-scalar argument to * and / (factor).
   UNSIGNED: NUMBER without a leading '-' (used by @ weight — negative
             weight is nonsensical; see Note 7).
   INT     : non-negative integer. Used by sample indices, replicate
             counts, and euclid arguments (k, n, rot are whole numbers).
   PROB    : a removal probability in 0..1; a bare leading '.' is allowed
             (?.5) as well as the 0-prefixed form (?0.5). *)
NUMBER         = "-"? UNSIGNED ;
UNSIGNED       = DIGIT+ ( "." DIGIT+ )? / "." DIGIT+ ;
INT            = DIGIT+ ;
PROB           = ( "0"? "." DIGIT+ )          (* .5  /  0.5  /  0.25       *)
               / ( "1" ( "." "0"+ )? )        (* 1   /  1.0                *)
               / "0" ;                         (* 0                         *)
DIGIT          = "0".."9" ;

(* ── Words ─────────────────────────────────────────────────────────────
   A WORD is a bare identifier naming a sound/note/label. It starts with a
   letter and may carry accidentals (#) and octave/sample digits. Note-name
   structure (letter + accidental + octave) is NOT enforced by the lexer —
   note() interprets it. A WORD never contains ':' (that starts a
   sample_index), '.', any operator/bracket char, or whitespace.
   '.' is DELIBERATELY EXCLUDED from a WORD — see Note 2. *)
WORD           = WORD_START WORD_CONT* ;
WORD_START     = LETTER ;
WORD_CONT      = LETTER / DIGIT / "#" ;            (* '#' = sharp           *)
LETTER         = "a".."z" / "A".."Z" ;

(* Reserved / structural characters that terminate or cannot appear in a WORD:
       ~  -  .  [  ]  <  >  {  }  (  )  ,  |  *  /  !  @  ?  _  %  :  + whitespace
   '.' is never part of a WORD: it is only a decimal point (inside NUMBER)
   or the whitespace-delimited dot-group operator (rule dot_group). *)
```

### Boolean atoms (struct / mask / when)

The grammar emits **neutral atoms**; it does not have a boolean token category. When an atom appears inside a *boolean-pattern* argument — i.e. inside `struct(...)`, `mask(...)`, or `when(...)` (see [`INTERFACE.md`](INTERFACE.md) §6.1) — the lowering stage reinterprets each step as a boolean. The documented boolean surface is:

| Atom seen | Boolean value |
|---|---|
| `x`, `t`, `true`, `1` | **true** (a hit / pass) |
| `~` (rest), `f`, `false`, `0` | **false** (a gap / silence) |

So `struct("x ~ x ~")`, `mask("<1 [0 1]>")`, and `struct("1 0 1 0")` all parse with the ordinary `sequence` / `atom` / `rest` rules above — the boolean meaning is a *deferred interpretation* of those atoms, exactly like the sample-vs-note interpretation of a bare `WORD` (Note 14). The grammar does not validate that a struct/mask argument contains only booleans; an out-of-set token there is a semantic, not a syntactic, error. See Note 17.

### Token / semantic cheat-sheet

| Surface form | Token / rule | Meaning |
|---|---|---|
| `bd`, `hh`, `c`, `eb`, `f#4`, `superpiano` | `WORD` / `atom` | a named step (sample name, note name, or label — caller decides) |
| `60`, `0`, `2.75`, `-2` | `NUMBER` / `atom` | a numeric step (note number, sample index, raw value — caller decides) |
| `arpy:1`, `808:4`, `bd:3` | `sample_index` | name + variant index within that name's set |
| `~`, `-` | `rest` | a counted silent step (occupies its slot, emits nothing); `~` canonical, `-` alternate (Note 18) |
| `x`, `t`, `1` / `~`, `f`, `0` | `atom` / `rest` | boolean **true** / **false** *when inside* `struct`/`mask`/`when` (Note 17) |
| `[a b c]` | `subgroup` | group → one outer step; contents subdivide that slot evenly |
| `[a, b, c]` | `stack` inside `subgroup` | parallel layers, same time span (polyphony / polyrhythm) |
| `<a b c>` | `alternation` | one element per cycle, advancing each cycle (≈ `[a b c]/3`) |
| `{a b c}`, `{a b c}%n` | `polymeter` | shared step rate, length independent of cycle; `%n` = steps/cycle |
| `{a b, c d e}` | `stack` inside `polymeter` | stacked polymetric layers (different lengths, same pulse) |
| `a b . c d e` | `dot_group` | `.` groups segments without brackets ≈ `[a b] [c d e]` |
| `a*n`, `a*<2 3>` | `fast_op` | subdivide a's own slot into n faster hits (length unchanged) |
| `a/n`, `a/<2 3>` | `slow_op` | stretch a over n cycles (plays once every n cycles) |
| `a!n`, `a !` | `replicate_op` / `bare_replicate` | expand into n separate sibling steps |
| `a@n` | `weight_op` | a takes n units of the slot vs weight-1 neighbours |
| `a _ _` | `elongation` | extend previous event by one slot per `_` |
| `a?`, `a?0.3`, `a?.3` | `degrade_op` | drop a with **removal** probability p (default 0.5) |
| `name(k,n)`, `name(k,n,rot)` | `euclid_op` | Euclidean rhythm: k onsets over n steps, optional rotation |
| `a \| b \| c` | `random_choice` | choose one alternative at random, once per cycle (≈ `chooseCycles`/`randcat`) |

---

## Precedence & associativity

From **tightest binding (innermost) to loosest (outermost)**:

1. **Atom delimiters** — `name:index` binds before anything else; the colon and its index are part of the token.
2. **Postfix operators** — `*` `/` `!` `@` `?` and the euclid `(...)` attach to the single primary on their immediate left. They are **left-associative** and chain: `bd*2!3@2?` parses as `((((bd)*2)!3)@2)?`. A subgroup/alternation/polymeter as a whole can be a primary, so `[a b]*2`, `<a b>*2`, `{a b}%4` all attach the postfix to the entire group.
3. **Standalone `_` and `!`** — the bare elongation/replicate tokens are space-separated *steps* that act on the **previous step**; they are resolved at `step_list` level, after each step's own postfixes are parsed.
4. **Whitespace sequencing** — steps separated by whitespace form an ordered `step_list`; this is the basic "divide the span evenly by step count" layer.
5. **Dot grouping `.`** — splits a `step_list` into sub-groups; binds looser than whitespace sequencing but tighter than `,` and `|`. `a b . c d` ⇒ two groups `[a b]` and `[c d]` that then split the span. (Decision: `.` is **flat / left-listed**, not nested — see Notes.)
6. **Layer stacking `,`** — separates parallel layers that share the enclosing time span. Binds looser than `.`.
7. **Random choice `|`** — separates whole-span alternatives chosen per cycle. **Loosest** structural operator; binds looser than `,`.

Bracket nesting (`[]`, `<>`, `{}`, `()`) always overrides precedence — anything inside a bracket pair is parsed as a fresh `sequence` and resolved before the bracket is treated as a primary.

The three sequence-level operators are each **flat n-ary** (not binary-associative): `a, b, c` is three layers, `a | b | c` is three alternatives, `a . b . c` is three dot-groups — no implicit left/right nesting among siblings.

---

## Notes (grammar decisions & documented ambiguities)

The notation docs are prose, not a formal spec, so several points are underspecified or differ between dialects. Each item below is either a **deliberate parse decision** (resolved here) or a pointer to a **lowering/semantic decision** resolved elsewhere in this spec set. An implementer may flip any parse decision with a localized change.

1. **Whitespace runs.** Examples only ever show single spaces. Decision: any run of `space | tab | CR | LF` is a single step separator (`ws = WHITESPACE+`). Tabs/newlines are accepted as separators even though the docs only show spaces. Multi-line pattern strings are therefore legal.

2. **The dot `.` is overloaded — resolved.** It is both a decimal point inside `NUMBER` (`2.75`) and a no-bracket grouping operator (`a b . c d`). Decision: a `.` is the **grouping operator only when surrounded by whitespace**; inside a token it is a decimal point and nothing else. **A `WORD` never contains `.`** — `WORD_CONT` excludes it. (The earlier draft both admitted `.` in a `WORD` and recommended forbidding it; this version forbids it outright, eliminating that contradiction.) Consequence: `a.b` with no surrounding spaces is *not* a valid word — write `a . b` (dot-group) or `a b` (two steps). The surrounding-whitespace rule for the operator is this grammar's choice (the docs do not state it).

3. **Dot grouping nesting.** Docs only show a two-segment example (`bd sd . hh hh hh`). Decision: `.` is **flat left-listed** within a `step_list` (`a . b . c` = three equal sibling groups). Whether deeper interplay with brackets associates left or right is not documented; flat-listing avoids the question. The `.` operator is **Tidal-flavoured** — confirmed in Tidal docs, not confirmed on the Strudel mini-notation page; an implementation may gate it behind a dialect flag (`NOTATION-SPEC.md` §13 / Ambiguities).

4. **`!` and `_` have two forms.** Both appear as a **postfix with a count** (`a!3`; the `@`-weighted analogue `a@3`) and as a **standalone space-separated token** that acts on the previous step (`a ! !`, `a _ _`). The grammar models both: `replicate_op`/`weight_op` as postfixes, `bare_replicate`/`elongation` as steps. The `bare_replicate` rule uses negative lookahead (`"!" !DIGIT`) so `a!3` always lexes as the counted postfix and a lone `!` lexes as the standalone form. Decision for the standalone forms after a **multi-token group**: a bare `!`/`_` following `]`/`>`/`}` repeats/extends the **whole preceding group** (the previous *step*, which is the group), not its last inner token. The docs do not settle this (`NOTATION-SPEC.md` Ambiguities lists it as open); this is the chosen reading — flagged here as decided-in-grammar.

5. **Leading `_` / leading `!` with no previous event.** Undocumented. Decision: a `bare_replicate` or `elongation` with no preceding step is a **parse error** (there is nothing to replicate/extend). An implementer who prefers leniency may instead treat it as a rest. (`NOTATION-SPEC.md` Ambiguities notes the leading underscore is undocumented; this grammar makes the strict choice and records the lenient alternative.)

6. **Star vs bang.** `*n` subdivides a step **within its own slot** (sequence length unchanged); `!n` adds **n sibling steps** (sequence length grows). Both are kept as distinct postfix rules. `*` and `/` are inverses in spirit (`a/n` = play once every n cycles). Even spacing of `*`-crammed repeats and *which* cycle a `/`-divided step sounds on are semantic, not syntactic — out of scope for the grammar.

7. **`@` weight argument — non-negative scalar only.** `weight_op = "@" UNSIGNED`. A weight is a ratio of slot units, so a **negative weight is nonsensical** and is rejected at the lexical level (the earlier draft's `@ NUMBER` silently admitted `@-2`). A *decimal* weight (`a@1.5`) is admitted because `UNSIGNED` allows a fractional part; whether fractional weight is meaningful is **unstated** in the docs (the `@n` ≡ `(n-1)` trailing-underscore equivalence implies integers — `NOTATION-SPEC.md` §7 / Ambiguities), so the parser is permissive and the lowering stage may round or warn. **Patterned weights are undocumented** and are *not* admitted by `weight_op`; only `*`, `/`, the euclid args, and `%n` take patterned arguments (Note 9).

8. **Decimal vs integer arguments.** `NUMBER` permits decimals (`*2.75`), documented for Strudel but not Tidal; a Tidal-strict mode could restrict `factor` to `INT`. By contrast the following are restricted to **whole numbers** because the documented notation only ever shows integers there and fractional values are meaningless:
   - replicate counts (`!n`) → `INT`
   - sample indices (`name:n`) → `INT`
   - euclid arguments `k`, `n`, `rot` → `INT` (so `bd(3.5,8)` is a **parse error**, not silently-legal-but-meaningless as in the earlier draft)

9. **Patterned operator arguments — aligned across docs.** Decision, matching the documented set rather than over-generalising:
   - `*` (fast) takes a patterned `factor` — **documented** (`bd*<2 3>`).
   - `/` (slow) takes a patterned `factor` — admitted by symmetry, **flagged as undocumented** on the canonical pages (`NOTATION-SPEC.md` §7 / Ambiguities list `/`, `!`, `@` patterning as undocumented).
   - euclid `k`, `n`, `rot` take patterned `eu_arg` (subgroup / alternation / `INT`) — **documented for Strudel** (`bd(<3 5>,8)`).
   - `%n` (polymeter steps) takes a patterned `factor` — **documented for Strudel**.
   - `!` (replicate count) and `@` (weight) take **plain scalars only** — patterned forms are undocumented and not admitted.

   This is the single consistent set the three docs now agree on: the grammar is no longer broader than what `NOTATION-SPEC.md` calls documented. The `/`-patterning permissiveness is the one place the grammar admits an undocumented-but-symmetric form, and it is explicitly flagged so a strict mode can disable it.

10. **Degrade probability `?p` — removal probability.** The number after `?` is the **probability of removal** (`?0.1` = 10% chance dropped), per the canonical definitions — *not* a keep-probability, despite one ambiguous `?0.8` example in the docs (which simply means 80% removal). `PROB` is constrained to the `0..1` range syntactically and accepts a **bare-leading-dot** form (`?.5`) as well as `?0.5`, since Strudel-style probabilities may omit the leading zero (the earlier draft's `PROB` rejected `?.5`). Default (bare `?`) is `0.5`. The exact RNG/seed behavior is semantic and intentionally unspecified here (see `INTERFACE.md` §5 / `NOTATION-SPEC.md` §12 on determinism).

11. **Random choice `|` vs alternation `<>` vs degrade `?` — three distinct constructs.** `|` = stochastic per-cycle pick among alternatives (`random_choice`); `<>` = deterministic per-cycle rotation (`alternation`); `?` = per-event probabilistic drop (`degrade_op`). They must not be conflated. The function-form of `|` is `chooseCycles` / `randcat` (per-cycle uniform choice over the alternatives); top-level `a | b | c` selects one alternative for the whole cycle. The per-step behaviour of `|` *nested inside a faster subgroup* is **not formalized** in the docs and is a lowering decision (`NOTATION-SPEC.md` §12 / Ambiguities).

12. **Stack `,` location.** A comma may appear inside `[ ]` and inside `{ }`, and (per Strudel) at the bare top level (`a, b, c`). The grammar routes `,` through `stack`, which sits inside `sequence`, so it is admitted in all three positions uniformly. The **semantic** difference — comma-in-`[]` = same period / different rates (polyrhythm) vs comma-in-`{}` = same step rate / different lengths (polymeter) — is determined by the enclosing bracket kind, not by the comma syntax.

13. **Polymeter default steps (`{...}` with no `%n`) — lowering decision, with a recommended default.** Documented inconsistently: Tidal says "length of the first/left layer"; Strudel's `polymeter()` constructor prose implies "LCM of layer lengths." This is a **lowering/semantic** decision, not a parse decision — the grammar makes `%n` optional and records its absence; the default is resolved downstream. Because patternloom targets the Strudel dialect but the surface mini-notation behaviour Strudel documents for bare `{...}` is **"steps-per-cycle = length of the first/left layer"** (`NOTATION-SPEC.md` §9 body), **that is the recommended default**, with the constructor's LCM behaviour reserved for the explicit `polymeter()` API path. An implementer may choose otherwise but must pick one and document it; this note gives the single answer the prior draft left fully open.

14. **Atom interpretation is deferred.** `atom` emits a neutral token (`WORD`, `NUMBER`, or `sample_index`). Whether a bare `c` is the note C or a sample named `c`, and whether `3` is a pitch/index/raw value, is **not** decided by this grammar — it is the job of the wrapping function (`s()`, `note()`, `n()`). The parser should preserve enough information (raw text, and the name/index split for `sample_index`) for the caller to interpret. `n()` itself is overloaded (scale-degree index with `.scale()` vs sample-variant index with `s()`/`.bank()`); that disambiguation is by surrounding-chain context, not by the mini-notation token (`INTERFACE.md` §6.2).

15. **Note-name structure is not enforced.** `WORD` admits letters, digits, and `#` so `f#4`, `eb3`, `superpiano` all lex as one word. The grammar does **not** validate that a word is a well-formed note (letter + accidental + octave); default octave and the set of accepted accidentals (`#` is shown; flats and `s`/`es` suffixes are not documented on the surveyed pages) are left to the note-interpreting layer.

16. **Interval convention.** Time-slot boundaries are conventionally **half-open `[begin, end)`** (adjacent steps don't overlap), consistent with `INTERFACE.md` §4 and `NOTATION-SPEC.md`. This is a lowering/semantics concern; the grammar produces only structure, not time spans, so it is noted here for the downstream stage rather than encoded.

17. **Boolean-pattern tokens (`struct` / `mask` / `when`) — interpretation, not lexing.** The grammar has **no boolean token category**: a boolean pattern such as `"x ~ x ~"`, `"1 0 1 0"`, or `"<1 [0 1]>"` parses with the ordinary `sequence`/`atom`/`rest` rules. The boolean meaning is applied by the lowering stage *only inside a boolean-pattern argument* (the `struct`, `mask`, `when` combinators, `INTERFACE.md` §6.1), mapping `x`/`t`/`true`/`1` → **true** and `~`/`f`/`false`/`0` → **false**. This mirrors the sample-vs-note deferral of Note 14: the same surface token is a sound name in `s(...)` and a boolean in `struct(...)`. The grammar does not reject a non-boolean atom inside such an argument — that is a semantic error for the caller, not a syntax error.

18. **Alternate rest `-`.** `~` is the canonical rest; Strudel's docs mention `-` *may also* act as a rest "in some places" without delimiting where (`NOTATION-SPEC.md` §4 / Ambiguities, `SOURCES.md`). Decision: admit `-` as a rest via `rest = "~" / ( "-" !DIGIT )`. The negative-number lookahead is the disambiguator: a `-` **immediately followed by a digit** is the leading sign of a `NUMBER` (so `-2` is a numeric step, not a rest), whereas a `-` *not* followed by a digit (e.g. `bd - bd`, or `- -`) is a rest. This resolves the three-way ambiguity of `-` (rest / negative-number sign / nothing) that the prior draft left unaddressed by omitting `-` from the `rest` production entirely. An implementer targeting strict Tidal (which uses only `~`) may drop the `-` alternative behind a dialect flag.

19. **Euclid arity, base pattern, and rotation.** `euclid_op` accepts 2 or 3 comma-separated integer (possibly patterned) arguments: `(k,n)` and `(k,n,rot)`. The algorithm is the standard **Bjorklund / Euclidean** distribution (k onsets spread as evenly as possible over n steps; `rot` rotates the result) — `NOTATION-SPEC.md` §11, `INTERFACE.md` §7, implementable via the MIT `euclidean-rhythms` package. Two clarifications the prior draft omitted:
    - **Base pattern (left operand).** The value to the left of the parentheses — the pulse placed on each onset — attaches as a postfix to **any primary**, including a subgroup or stack: `[bd cp](3,8)` and `<bd cp>(3,8)` are grammatically valid (the group is the primary, the euclid is its postfix). The documented examples only show a single `WORD`/`NUMBER` to the left; the grammar permits a group for uniformity, and the lowering stage decides how a multi-element base distributes across the onsets (a semantic concern the docs do not address).
    - **Rotation sign — resolved downstream.** The grammar does not encode rotation direction. The rotation *sign* is resolved by this spec set (not left dialect-open): per the authoritative Tidal box example `(3,8) = x~~x~~x~` and `(3,8,2) = ~x~~x~x~`, a **positive offset rotates the pattern earlier (left)** — see `INTERFACE.md` §7. `NOTATION-SPEC.md` §11 records the cross-dialect wording difference; `INTERFACE.md` §7 is the resolved decision an implementer builds against.

20. **Continuous sample point — resolved downstream.** Not a grammar concern (the grammar has no continuous signals — those enter via the combinator surface, not the mini-notation string), but noted for cross-doc consistency: where a continuous signal is sampled within a slice is **resolved to the midpoint of each slice** by this spec set (`INTERFACE.md` §5). `NOTATION-SPEC.md`'s Ambiguities section records the upstream-docs disagreement (McLean = midpoint vs Strudel user docs = unspecified); the resolution an implementer builds against is "midpoint."
