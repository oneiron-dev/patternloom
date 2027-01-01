import { expect, test } from "bun:test";
import {
  type Pattern,
  Frac,
  MiniParseError,
  add,
  brand,
  brandBy,
  cosine,
  cosine2,
  div,
  irand,
  isaw,
  mul,
  n,
  note,
  parse,
  perlin,
  pure,
  queryArc,
  rand,
  rand2,
  range,
  range2,
  rangex,
  saw,
  saw2,
  sine,
  sine2,
  span,
  square,
  square2,
  sub,
  tri,
  tri2,
} from "../src/index";

function values<T>(p: Pattern<T>, begin = 0, end = 1) {
  return queryArc(p, begin, end).map((h) => h.value);
}

test("raw waveforms use a single midpoint even across cycles, with no whole", () => {
  expect(queryArc(saw, -2, 1.5)).toEqual([{ value: 0.75, part: span(-2, 1.5) }]);
  expect(values(isaw, -0.5, 0)).toEqual([0.25]);
  expect(values(square)).toEqual([1]);
  const half = Frac(1, 2);
  const before = half.sub(Frac(1n, 10n ** 24n));
  expect(queryArc(square, before, half)[0].value).toBe(0);
  expect(values(tri.segment(4))).toEqual([0.25, 0.75, 0.75, 0.25]);
  expect(values(square.segment(4))).toEqual([0, 0, 1, 1]);
  expect(values(sine, 0, 0.5)).toEqual([1]);
  expect(values(cosine)).toEqual([0]);
  for (const [uni, bi] of [
    [saw, saw2],
    [tri, tri2],
    [square, square2],
    [sine, sine2],
    [cosine, cosine2],
    [rand, rand2],
  ] as const) {
    const expected = values(uni.segment(8)).map((x) => 2 * x - 1);
    for (const [i, x] of values(bi.segment(8)).entries()) expect(x).toBeCloseTo(expected[i], 12);
  }
});

test("noise, random integers and binary signals share reproducible samples", () => {
  const floats = values(rand.segment(12));
  expect(new Set(floats).size).toBe(12);
  expect(floats.every((x) => x >= 0 && x < 1)).toBe(true);
  expect(values(rand.segment(12))).toEqual(floats);
  expect(values(irand(5).segment(12))).toEqual(floats.map((x) => Math.floor(x * 5)));
  expect(values(brand.segment(12))).toEqual(floats.map((x) => Number(x < 0.5)));
  expect(values(brandBy(0.8).segment(12))).toEqual(floats.map((x) => Number(x < 0.8)));
  expect(values(brandBy(0))).toEqual([0]);
  expect(values(brandBy(1))).toEqual([1]);
  for (const x of [-1, 1.5, Number.NaN]) {
    expect(() => irand(x)).toThrow(MiniParseError);
    expect(() => brandBy(x)).toThrow(MiniParseError);
  }
});

test("value noise interpolates the adjacent lattice points with quintic fade", () => {
  const [a] = values(perlin, -2, 0);
  const [b] = values(perlin, -1, 1);
  expect(a).not.toBe(b);
  expect(values(perlin, -1, -0.5)[0]).toBeCloseTo(a + (b - a) * 0.103515625, 12);
  const ramp = values(perlin.segment(24), -1, 0);
  expect(ramp).toEqual(values(perlin.segment(24), -1, 0));
  expect(ramp.every((x) => x >= 0 && x <= 1)).toBe(true);
});

test("linear, bipolar and exponential ranges accept time-varying endpoints", () => {
  expect(values(range(1, 9, saw).segment(2))).toEqual([3, 7]);
  expect(values(range2(1, 9, saw2.segment(2)))).toEqual([3, 7]);
  expect(values(rangex(2, 32, saw.segment(2)))).toEqual([4, 16]);
  expect(values(saw.range("1 2", "5 10").segment(2))).toEqual([2, 8]);
  expect(values(saw2.range2(5, 1))).toEqual([3]);
  expect(values(saw.rangex(1, 4))).toEqual([2]);
  expect(() => values(saw.rangex(0, 100))).toThrow(MiniParseError);
  expect(() => values(saw.rangex(1, -1))).toThrow(MiniParseError);
});

test("elementwise arithmetic samples at whole midpoint regardless of clipping", () => {
  const p = parse("1 2").add("10 20 30 40");
  expect(values(p)).toEqual([21, 42]);
  expect(queryArc(p, 0, Frac(1, 8)).map((h) => h.value)).toEqual([21]);
  expect(values(div(2, mul(4, sub(1, add(1, p)))))).toEqual([42, 84]);
  expect(values(saw.add(isaw).segment(4))).toEqual([1, 1, 1, 1]);
  expect(values(pure(10).sub(2).mul(3).div(4))).toEqual([6]);
  expect(() => values(parse("word").add(2))).toThrow(MiniParseError);
  expect(() => values(pure(1).add("word"))).toThrow(MiniParseError);
  expect(() => values(pure(1).div(0))).toThrow(MiniParseError);
});

test("arithmetic adjusts converted pitch or degree and leaves the source untouched", () => {
  const original = note("c3").s("piano").gain(0.3);
  expect(values(original.add(7))).toEqual([{ note: 55, s: "piano", gain: 0.3 }]);
  expect(values(original)).toEqual([{ note: 48, s: "piano", gain: 0.3 }]);
  expect(values(n("1 2").mul(2))).toEqual([{ n: 2 }, { n: 4 }]);
});
