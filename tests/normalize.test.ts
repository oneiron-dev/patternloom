import { expect, test } from "bun:test";
import { MiniParseError } from "../src/parser/errors";
import { MAX_STEPS, normalizeStepList } from "../src/parser/normalize";
import { parseAst } from "../src/parser/parser";

function steps(input: string) {
  const parsed = parseAst(input);
  if (!parsed.ok) throw new MiniParseError(parsed.issues);
  return parsed.value.sequence.alternatives[0].layers[0].groups[0];
}

test("bare replication and elongation scope over a whole replicated group", () => {
  const list = steps("[a b]!2 _ ! _ _ ! c");
  const result = normalizeStepList(list);
  expect(result.map((s) => s.weight)).toEqual([2, 2, 4, 4, 4, 4, 1]);
  expect(result.map((s) => s.structuralIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  for (const step of result.slice(0, 6)) {
    expect(list.terms[0]).toBe(step.source);
    expect(step.payload.primary.kind).toBe("Subgroup");
  }
  expect(normalizeStepList(list)).toEqual(result);
});

test("replication multiplies, the final weight wins and semantic postfix order survives", () => {
  const list = steps("a*2!2@4?0.3!3@2/3(1,4)");
  const result = normalizeStepList(list);
  expect(result.map((s) => s.weight)).toEqual([2, 2, 2, 2, 2, 2]);
  const { payload, source } = result[0];
  expect(payload.postfixes.map((p) => p.kind)).toEqual(["Fast", "Degrade", "Slow", "Euclid"]);
  expect(source.postfixes).toHaveLength(8);
  expect(payload.id).toBe(source.id);
});

test("zero replication resets the previous template, and rests consume weight", () => {
  const result = normalizeStepList(steps("a b!0 ! _ ~ _ !"));
  expect(result.map((s) => [s.payload.primary.kind, s.weight])).toEqual([
    ["Atom", 1],
    ["Rest", 2],
    ["Rest", 2],
  ]);
  expect(normalizeStepList(steps("a!0"), 0)).toEqual([]);
  expect(normalizeStepList(steps("a!1000!1000!0 b"))).toHaveLength(1);
});

test("expansion respects the remaining budget, including bare copies", () => {
  expect(normalizeStepList(steps("a!2 !"), 4)).toHaveLength(4);
  for (const [input, budget] of [
    ["a!2 !", 3],
    ["a!1000!1000", MAX_STEPS],
    ["a!999999999", MAX_STEPS],
  ] as const) {
    const list = steps(input);
    expect(() => normalizeStepList(list, budget)).toThrow(MiniParseError);
  }
});

test("cumulative weights and elongation cannot silently lose precision", () => {
  for (const suffix of [" _", " b", " !"]) {
    const list = steps(`a@${Number.MAX_SAFE_INTEGER}${suffix}`);
    expect(() => normalizeStepList(list)).toThrow(MiniParseError);
  }
});
