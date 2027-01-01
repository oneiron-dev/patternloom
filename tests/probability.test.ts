import { expect, test } from "bun:test";
import {
  choose,
  chooseCycles,
  degradeBy,
  hasOnset,
  MiniParseError,
  type PatternOf,
  parse,
  pure,
  queryArc,
  someCyclesBy,
  steady,
  undegradeBy,
  wchoose,
  wchooseCycles,
} from "../src/index";

function values<T>(p: PatternOf<T>, start = 0, end = 1) {
  return queryArc(p, start, end).map((h) => h.value);
}

test("degrade and undegrade partition events, including overlapping voices", () => {
  const p = parse("[a b, c d, e]");
  const kept = degradeBy(0.3, p);
  const dropped = undegradeBy(0.3, p);
  const before = queryArc(p, -4, 20);
  const a = queryArc(kept, -4, 20);
  const b = queryArc(dropped, -4, 20);
  const keys = (xs: typeof before) => xs.map((h) => `${h.whole?.begin}-${h.value}`).sort();
  expect([...keys(a), ...keys(b)].sort()).toEqual(keys(before));
  expect(a.length).toBeGreaterThan(b.length);
  expect(b.length).toBeGreaterThan(0);
  expect(values(p.degrade(), 0, 8)).toEqual(values(p.degradeBy(0.5), 0, 8));
  expect(values(p.undegrade(), 0, 8)).toEqual(values(p.undegradeBy(0.5), 0, 8));
  expect(values(p.degrade().degrade(), 0, 8).length).toBeLessThan(values(p.degrade(), 0, 8).length);
});

test("event probabilities are sampled on the whole, independent of clipping", () => {
  const p = parse("a b");
  expect(values(p.degradeBy("0 1"))).toEqual(["a"]);
  expect(values(p.undegradeBy("0 1"))).toEqual(["b"]);
  expect(values(p.degradeBy("0 1 0 1"), 0, 0.1)).toEqual([]);
  expect(values(p.degradeBy(0), 0.2, 0.7)).toEqual(["a", "b"]);
  expect(values(p.undegradeBy(0))).toEqual([]);
  expect(() => values(p.degradeBy(1.5))).toThrow(MiniParseError);
  expect(() => values(p.undegradeBy("-1"))).toThrow(MiniParseError);
});

test("mapping a value or merging controls preserves the next random stream", () => {
  const first = pure(1).fast(16).degrade();
  const starts = (p: PatternOf<unknown>) => queryArc(p, -2, 3).map((h) => h.whole?.begin.toString());
  const expected = starts(first.degrade());
  expect(expected.length).toBeLessThan(starts(first).length);
  expect(starts(first.add(1).degrade())).toEqual(expected);
  expect(starts(first.gain(0.5).pan(0.1).degrade())).toEqual(expected);
  expect(starts(first.add(1).n().gain(0.5).undegrade())).toEqual(starts(first.undegrade()));
});

test("when fragments never reroll the same voice", () => {
  const p = pure("x")
    .when("x ~ x ~", (x) => x)
    .degrade();
  for (let c = 0; c < 8; c++) {
    const whole = values(p, c, c + 1);
    const pieces = [0, 1, 2, 3].flatMap((i) => values(p, c + i / 4, c + (i + 1) / 4));
    expect(whole).toEqual(pieces);
  }
});

test("stacked voices retain their stream when clipping changes the sort order", () => {
  const voices = pure("a").stack(pure("b").when("x ~", (x) => x));
  for (const p of [voices.degrade(), voices.rev().undegrade(), voices.ply(1).degrade()]) {
    for (let c = -4; c < 4; c++) {
      const whole = new Set(values(p, c, c + 1));
      expect(new Set(values(p, c + 0.1, c + 0.2))).toEqual(whole);
      expect(new Set(values(p, c + 0.55, c + 0.8))).toEqual(whole);
    }
  }
});

test("sometimes transforms only selected events, even if they move to a different query", () => {
  const p = parse("1 2");
  const r = p.sometimesBy("1 0", (x) => x.rev().add(10));
  expect(values(r, 0, 0.5)).toEqual([]);
  expect(values(r, 0.5, 1)).toEqual(values(r));
  expect(new Set(values(r))).toEqual(new Set([11, 2]));
  const voices = parse("1, 2, 3");
  expect(
    values(
      voices.sometimes((x) => x.add(0)),
      0,
      8,
    ),
  ).toEqual(values(voices, 0, 8));
  const echoes = p.sometimes((x) => x.off(0.25, (y) => y.add(10)));
  const hits = (start: number, end: number) =>
    queryArc(echoes, start, end)
      .filter(hasOnset)
      .map((h) => [h.whole?.begin.toString(), h.value]);
  expect(hits(-2, 3)).toEqual([...hits(-2, 0.6), ...hits(0.6, 3)]);
});

test("probability aliases agree with sometimesBy", () => {
  const p = pure(1).ply(8);
  const add = (x: PatternOf<number>) => x.add(1);
  for (const [alias, amount] of [
    ["never", 0],
    ["almostNever", 0.1],
    ["rarely", 0.25],
    ["sometimes", 0.5],
    ["often", 0.75],
    ["almostAlways", 0.9],
    ["always", 1],
  ] as const) {
    expect(values(p[alias](add), 0, 8)).toEqual(values(p.sometimesBy(amount, add), 0, 8));
  }
  expect(values(p.never(add))).toEqual(Array(8).fill(1));
  expect(values(p.always(add))).toEqual(Array(8).fill(2));
});

test("someCycles rolls once per cycle including negative and sliced cycles", () => {
  const p = pure(0).ply(8);
  const r = p.someCycles((x) => x.add(1));
  for (let c = -4; c < 4; c++) {
    expect(new Set([...values(r, c, c + 0.3), ...values(r, c + 0.3, c + 1)]).size).toBe(1);
  }
  expect(
    values(
      someCyclesBy("<1 0>", (x) => x.add(1), p),
      0,
      2,
    ),
  ).toEqual([...Array(8).fill(1), ...Array(8).fill(0)]);
});

test("cycle choice reproduces pipe syntax and honors zero weights", () => {
  const p = chooseCycles(parse("a b"), parse("c d"), parse("e f"));
  expect(values(p, -4, 8)).toEqual(values(parse("a b | c d | e f"), -4, 8));
  expect(values(wchooseCycles(["a", 0], ["b", 3]), -4, 8)).toEqual(Array(12).fill("b"));
  expect(() => wchooseCycles(["a", -1], ["b", 1])).toThrow(MiniParseError);
});

test("event choice uses each whole or continuous sample point", () => {
  const p = choose("a*16", "b*16");
  expect(values(p)).toHaveLength(16);
  expect(new Set(values(p)).size).toBe(2);
  expect(values(p)).toEqual([...values(p, 0, 0.5), ...values(p, 0.5, 1)]);
  const q = choose(steady(0), steady(1)).segment(32);
  expect(new Set(values(q))).toEqual(new Set([0, 1]));
  expect(values(wchoose([1, 0], [2, 4]).segment(4))).toEqual([2, 2, 2, 2]);
  expect(() => wchoose([1, Number.NaN])).toThrow(MiniParseError);
});
