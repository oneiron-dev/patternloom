import { expect, test } from "bun:test";
import type { AstOpChain } from "../src/parser/ast";
import { parseAst } from "../src/parser/parser";

function tree(source: string) {
  const result = parseAst(source);
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result.value;
}

function terms(source: string) {
  return tree(source).sequence.alternatives[0].layers[0].groups[0].terms;
}

function chain(source: string): AstOpChain {
  const [term] = terms(source);
  if (term.kind !== "OpChain") throw new Error("Expected op chain");
  return term;
}

function errors(source: string) {
  const result = parseAst(source);
  if (result.ok) throw new Error(`Expected parse errors in ${source}`);
  return result.issues;
}

test("neutral atoms and whitespace preserve exact lexemes and offsets", () => {
  const source = "\nf#4\teb3  bd:03\r\n808:4 - -2 .25 ~ ";
  const atoms = terms(source).map((term) => {
    if (term.kind !== "OpChain") throw new Error("Expected op chain");
    const atom = term.primary;
    expect(source.slice(atom.span.start, atom.span.end)).toBe(
      atom.kind === "Rest" ? atom.spelling : atom.kind === "Atom" ? atom.token.raw : "",
    );
    if (atom.kind === "Atom") {
      return atom.token.kind === "Number" ? atom.token.value.toNumber() : atom.token;
    }
    if (atom.kind === "Rest") return atom.spelling;
    throw new Error("Expected an atom or rest");
  });
  expect(atoms).toEqual([
    { kind: "Word", raw: "f#4" },
    { kind: "Word", raw: "eb3" },
    { kind: "SampleIndex", raw: "bd:03", name: "bd", index: 3 },
    { kind: "SampleIndex", raw: "808:4", name: "808", index: 4 },
    "-",
    -2,
    0.25,
    "~",
  ]);
});

test("flat choices of stacks of dot groups have the prescribed precedence", () => {
  const root = tree("a | b, c d . e . f, g | h");
  expect(
    root.sequence.alternatives.map((a) => a.layers.map((l) => l.groups.map((g) => g.terms.length))),
  ).toEqual([[[1]], [[1], [2, 1, 1], [1]], [[1]]]);
  expect(chain("a*2.75").postfixes[0]).toMatchObject({
    kind: "Fast",
    factor: { kind: "NumberFactor", raw: "2.75", value: { n: 11n, d: 4n } },
  });
  const layer = tree("a,  | b").sequence.alternatives[0];
  expect(layer.layers[1].span).toEqual({ start: layer.span.end, end: layer.span.end });
  const empty = tree("a .   ").sequence.alternatives[0].layers[0];
  expect(empty.groups[1].span).toEqual({ start: empty.span.end, end: empty.span.end });
});

test("spans are half-open and IDs increase in preorder including arguments", () => {
  const root = tree(" bd*2!3@2? ");
  expect(root.span).toEqual({ start: 0, end: 11 });
  const [choice] = root.sequence.alternatives;
  const [list] = choice.layers[0].groups;
  const [term] = list.terms;
  if (term.kind !== "OpChain") throw new Error("Expected op chain");
  const [fast, repeat, weight, degrade] = term.postfixes;
  if (fast.kind !== "Fast") throw new Error("Expected Fast");
  expect(
    [
      root,
      root.sequence,
      choice,
      choice.layers[0],
      list,
      term,
      term.primary,
      fast,
      fast.factor,
      repeat,
      weight,
      degrade,
    ].map((node) => node.id),
  ).toEqual(Array.from({ length: 12 }, (_, i) => i));
  expect(term.span).toEqual({ start: 1, end: 10 });
  expect(term.postfixes.map((p) => p.kind)).toEqual(["Fast", "Replicate", "Weight", "Degrade"]);
  expect(terms("[a b] ! _ !").map((t) => t.kind)).toEqual([
    "OpChain",
    "BareReplicate",
    "Elongate",
    "BareReplicate",
  ]);
  expect(terms("a ! <b c>")).toHaveLength(3);
});

test("patterned postfixes and polymeter arguments", () => {
  const term = chain("{a [b c], d}%<2 3>*[2 3]/<1 2>( <2 3>, [4 5], -1 )");
  expect(term.primary).toMatchObject({
    kind: "Polymeter",
    stepsPerCycle: { kind: "AlternationFactor" },
  });
  expect(term.postfixes[0]).toMatchObject({ kind: "Fast", factor: { kind: "SubgroupFactor" } });
  expect(term.postfixes[1]).toMatchObject({ kind: "Slow", factor: { kind: "AlternationFactor" } });
  expect(term.postfixes[2]).toMatchObject({
    kind: "Euclid",
    pulses: { kind: "AlternationEuArg" },
    steps: { kind: "SubgroupEuArg" },
    rotation: { kind: "IntEuArg", value: -1 },
  });
});

test("degrade distinguishes a bare question mark and an adjacent probability", () => {
  expect(
    chain("x??0?1?.5?0.5?1.0").postfixes.map((p) => p.kind === "Degrade" && p.probability.toNumber()),
  ).toEqual([0.5, 0, 1, 0.5, 0.5, 1]);
  expect(terms("a? 1")).toHaveLength(2);
  expect(terms("a!0")).toHaveLength(1);
});

test("brackets include opener information and empty groups become silence", () => {
  for (const [open, close] of [
    ["[", "]"],
    ["<", ">"],
    ["{", "}"],
    ["(", ")"],
  ]) {
    const source = open === "(" ? "x(1,2" : `x ${open}a`;
    const [issue] = errors(source);
    expect(issue.code).toBe("E_UNCLOSED_BRACKET");
    expect(issue.position.offset).toBe(source.length);
    expect(issue.expected[0].label).toBe(close);
    expect(issue.related?.[0].position.offset).toBe(source.indexOf(open));
  }
  for (const bad of ["<a]", "[a}", "a)", "{[a}]", "x(1,2>"])
    expect(errors(bad).length).toBeGreaterThan(0);
  for (const bad of ["x(", "x(1", "x(1,", "x(1,2,"]) {
    expect(errors(bad)[0]).toMatchObject({
      code: "E_UNCLOSED_BRACKET",
      position: { offset: bad.length },
    });
  }
  const empty = parseAst("[] <> {}");
  expect(empty.ok && empty.warnings.map((w) => w.code)).toEqual(Array(3).fill("W_EMPTY_GROUP"));
  expect(parseAst("[]", { strict: true }).ok).toBe(false);
});

test("semantic and syntax issues point to invalid operands", () => {
  for (const [input, code] of [
    ["_", "E_LEADING_ELONGATION"],
    ["!", "E_LEADING_REPLICATE"],
    ["a.b", "E_DOT_REQUIRES_WHITESPACE"],
    ["a .b", "E_DOT_REQUIRES_WHITESPACE"],
    ["x$", "E_INVALID_WORD_CHARACTER"],
    ["x*", "E_EMPTY_OPERATOR_ARGUMENT"],
    ["a@0", "E_WEIGHT_POSITIVE"],
    ["a@1.5", "E_WEIGHT_INTEGER"],
    ["a@-1", "E_WEIGHT_INTEGER"],
    ["a!1.5", "E_REPLICATE_INTEGER"],
    ["a!-1", "E_REPLICATE_NONNEGATIVE"],
    ["a@<1 2>", "E_WEIGHT_INTEGER"],
    ["a![2 3]", "E_REPLICATE_INTEGER"],
    ["x*0", "E_FACTOR_POSITIVE"],
    ["x/-2", "E_FACTOR_POSITIVE"],
    ["x*[1 foo]", "E_NUMERIC_COERCION"],
    ["x*<2 0>", "E_FACTOR_POSITIVE"],
    ["x(2,<0 4>)", "E_EUCLID_STEPS_POSITIVE"],
    ["{x}%<2 2.5>", "E_POLYMETER_STEPS_POSITIVE"],
    ["x(2.5,8)", "E_EUCLID_ARG_INTEGER"],
    ["x(9,8)", "E_EUCLID_PULSES_RANGE"],
    ["x(1,0)", "E_EUCLID_STEPS_POSITIVE"],
    ["x?1.1", "E_PROBABILITY_RANGE"],
    ["x?-1", "E_PROBABILITY_RANGE"],
    ["{x}%2.5", "E_POLYMETER_STEPS_POSITIVE"],
    ["9007199254740993", "E_UNSAFE_NUMBER"],
    ["0.10000000000000001", "E_UNSAFE_NUMBER"],
  ] as const)
    expect(errors(input)[0].code).toBe(code);
  for (const bad of ["bd :3", "bd: 3", "bd:-1", "a *2", "a* 2", "1.2.3", "x(1)", "x(1,2,3,4)"]) {
    expect(parseAst(bad).ok).toBe(false);
  }
});

test("lint recovers after errors and caps output", () => {
  const input = "_ bad@0\n !.3 , ! | a@1.2";
  expect(errors(input).length).toBeGreaterThanOrEqual(4);
  const capped = parseAst(input, { maxIssues: 2 });
  expect(!capped.ok && capped.issues).toHaveLength(2);
  expect(errors("[".repeat(5000))[0].code).toBe("E_LIMIT_EXCEEDED");
  expect(errors(`a${"?".repeat(300)}`)[0].code).toBe("E_LIMIT_EXCEEDED");
  expect(errors("a".repeat(1_100_000))[0].code).toBe("E_LIMIT_EXCEEDED");
});
