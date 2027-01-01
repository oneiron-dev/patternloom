import { expect, test } from "bun:test";
import {
  chunk,
  chunkBack,
  every,
  Frac,
  firstOf,
  hasOnset,
  lastOf,
  MiniParseError,
  parse,
  pure,
  queryArc,
  saw,
  span,
  when,
} from "../src/index";

test("groups start at multiples of n, including before cycle zero", () => {
  const p = pure(0);
  const first = every(3, (x) => x.add(1), p);
  const last = lastOf(3, (x) => x.add(1), p);
  const values = (pat: typeof p) => queryArc(pat, -3, 3).map((h) => h.value);
  expect(values(first)).toEqual([1, 0, 0, 1, 0, 0]);
  expect(values(last)).toEqual([0, 0, 1, 0, 0, 1]);
  expect(values(firstOf(3, (x) => x.add(1), p))).toEqual(values(first));
  expect(values(p.firstOf(3, (x) => x.add(1)))).toEqual(values(first));
  expect(values(p.lastOf(3, (x) => x.add(1)))).toEqual(values(last));
});

test("every samples the period at each cycle midpoint, including partial queries", () => {
  const p = parse("a b").every("2 3", (x) => x.rev());
  expect(queryArc(p, 2, 4).map((h) => h.value)).toEqual(["a", "b", "b", "a"]);
  expect(queryArc(p, 2, Frac(9, 4)).map((h) => h.value)).toEqual(["a"]);
});

test("when unions overlapping true spans and preserves the complement", () => {
  const p = when("[x ~, ~ x x ~, 0]", (x) => x.add(10), pure(1));
  const haps = queryArc(p, 0, 1);
  expect(haps.map((h) => [h.value, h.part])).toEqual([
    [11, span(Frac(0), Frac(3, 4))],
    [1, span(Frac(3, 4), Frac(1))],
  ]);
  expect(haps.every((h) => h.whole?.begin.equals(Frac(0)) && h.whole.end.equals(Frac(1)))).toBe(true);
  expect(haps.filter(hasOnset)).toHaveLength(1);
});

test("when handles rests, true and false tokens and clipped input", () => {
  const p = parse("0 1 2 3").when("~ true f 1", (x) => x.add(4));
  expect(queryArc(p, Frac(1, 8), Frac(7, 8)).map((h) => h.value)).toEqual([0, 5, 2, 7]);
  const invalid = () => p.when("maybe", (x) => x);
  expect(() => queryArc(invalid(), 0, 1)).toThrow(MiniParseError);
});

test("chunk selects one exact rotating slice and chunkBack mirrors its index", () => {
  const p = parse("0 1 2");
  const add = (x: typeof p) => x.add(3);
  const forward = chunk(3, add, p);
  const backward = chunkBack(3, add, p);
  expect(queryArc(forward, -1, 2).map((h) => h.value)).toEqual([0, 1, 5, 3, 1, 2, 0, 4, 2]);
  expect(queryArc(backward, -1, 2).map((h) => h.value)).toEqual([3, 1, 2, 0, 1, 5, 0, 4, 2]);
  const partial = queryArc(p.chunk(3, add), Frac(1, 6), Frac(1, 2));
  expect(partial.map((h) => h.value)).toEqual([3, 1]);
});

test("conditional signal transforms are sampled at segment midpoints", () => {
  const p = saw.chunkBack(2, (x) => x.add(1)).when("1 0", (x) => x.add(2));
  expect(queryArc(p.segment(2), 0, 2).map((h) => h.value)).toEqual([2.25, 1.75, 3.25, 0.75]);
});

test("invalid or fractional periods and chunk counts fail with typed errors", () => {
  const p = pure(1);
  const identity = (x: typeof p) => x;
  for (const count of [0, -2, 1.5]) {
    expect(() => queryArc(p.every(count, identity), 0, 1)).toThrow(MiniParseError);
    expect(() => queryArc(p.chunk(count, identity), 0, 1)).toThrow(MiniParseError);
  }
});
