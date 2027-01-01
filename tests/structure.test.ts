import { expect, test } from "bun:test";
import {
  euclid,
  euclidLegato,
  euclidRot,
  Frac,
  hasOnset,
  mask,
  MiniParseError,
  parse,
  pure,
  queryArc,
  saw,
  span,
  struct,
} from "../src/index";

test("struct samples every voice at each true whole midpoint, even on a partial query", () => {
  const voices = parse("[a b c d,e]");
  const rhythm = struct("x t", voices);
  expect(queryArc(rhythm, 0, 1).map((h) => h.value)).toEqual(["b", "e", "d", "e"]);
  const tails = queryArc(rhythm, 0.125, 0.25);
  expect(tails.map((h) => h.value)).toEqual(["b", "e"]);
  for (const h of tails) {
    expect(h.whole).toEqual(span(0, 0.5));
    expect(h.part).toEqual(span(0.125, 0.25));
    expect(hasOnset(h)).toBe(false);
  }
  expect(queryArc(saw.struct("true 1 f 0"), 0, 1).map((h) => h.value)).toEqual([0.125, 0.375]);
});

test("mask gates original onsets without chopping notes or retriggering tails", () => {
  const sustained = pure("pad").mask("x ~");
  expect(queryArc(sustained, 0.75, 1)).toEqual([
    { value: "pad", whole: span(0, 1), part: span(0.75, 1) },
  ]);
  expect(queryArc(mask("~ x", pure("pad")), 0, 1)).toEqual([]);
  expect(queryArc(parse("a b c d").mask("false 1 t ~"), 0, 1).map((h) => h.value)).toEqual(["b", "c"]);
  expect(() => queryArc(saw.struct("maybe"), 0, 1)).toThrow(MiniParseError);
});

test("Euclidean gates sample patterned inputs per cycle and rotate left", () => {
  const rhythm = euclidRot("<3 2>", "<8 4>", "<2 0>", pure("bd"));
  expect(queryArc(parse("bd(<3 2>,<8 4>,<2 0>)"), 0, 2)).toEqual(queryArc(rhythm, 0, 2));
  expect(queryArc(saw.euclid(3, 8), 0, 1).map((h) => h.value)).toEqual([1 / 16, 7 / 16, 13 / 16]);
  expect(queryArc(euclid(0, 8, saw), 0, 1)).toEqual([]);
  expect(() => queryArc(pure("bd").euclidRot(4, 3, 0), 0, 1)).toThrow(MiniParseError);
});

test("rotated legato recovers a previous-cycle tail and holds the last pulse into the next", () => {
  const rhythm = euclidLegato(3, 8, 2, saw);
  const haps = queryArc(rhythm, 0, 1);
  expect(haps.map((h) => h.whole)).toEqual([
    span(-0.25, 0.125),
    span(0.125, 0.5),
    span(0.5, 0.75),
    span(0.75, 1.125),
  ]);
  expect(haps.map((h) => h.value)).toEqual([15 / 16, 5 / 16, 10 / 16, 15 / 16]);
  expect(haps.filter(hasOnset)).toHaveLength(3);
  expect(queryArc(rhythm, -0.125, 0.125)).toEqual([
    { whole: span(-0.25, 0.125), part: span(-0.125, 0.125), value: 15 / 16 },
  ]);
});

test("legato uses the actual next cycle's rotation and a zero pulse cycle is silent", () => {
  const rhythm = pure(1).euclidLegato(1, "<4 3>", "<0 1>");
  const haps = queryArc(rhythm, 0, 2);
  expect(haps.map((h) => h.whole)).toEqual([span(0, Frac(5, 3)), span(Frac(5, 3), 2)]);
  expect(queryArc(rhythm, 1, 1.5)[0]?.whole).toEqual(span(0, Frac(5, 3)));
  expect(queryArc(euclidLegato("<1 0>", 4, pure(1)), 0, 2)).toEqual([
    { whole: span(0, 1), part: span(0, 1), value: 1 },
  ]);
});

test("legato and ordinary Euclidean gates share onsets across negative and positive cycles", () => {
  for (let n = 1; n <= 8; n++) {
    for (let k = 1; k <= n; k++) {
      const rhythm = pure("a");
      const ordinary = queryArc(rhythm.euclidRot(k, n, -1), -1, 1);
      const held = queryArc(rhythm.euclidLegato(k, n, -1), -1, 1);
      expect(held.filter(hasOnset).map((h) => h.whole?.begin)).toEqual(
        ordinary.map((h) => h.whole?.begin),
      );
      expect(ordinary).toHaveLength(k * 2);
      expect(held.every((h, i) => i === 0 || h.part.begin.equals(held[i - 1].part.end))).toBe(true);
    }
  }
});
