import { expect, test } from "bun:test";
import {
  echoWith,
  hasOnset,
  jux,
  layer,
  MiniParseError,
  off,
  parse,
  type Pattern,
  pure,
  queryArc,
  s,
  saw,
  span,
  stack,
  superimpose,
} from "../src/index";

function values<T>(p: Pattern<T>) {
  return queryArc(p, 0, 1).map((h) => h.value);
}

test("stack sorts by time and retains layer order for equal extents", () => {
  const p = stack(parse("a"), parse("b"), parse("c d"));
  expect(values(p)).toEqual(["c", "a", "b", "d"]);
  expect(queryArc(p, 0, 0.25).map((h) => h.value)).toEqual(["a", "b", "c"]);
});

test("layer and superimpose transform independent copies", () => {
  const p = pure(3);
  const withOriginal = superimpose(
    p,
    (x) => x.add(1),
    (x) => x.mul(2),
  );
  const withoutOriginal = p.layer(
    (x) => x.add(1),
    (x) => x.mul(2),
  );
  expect(values(withOriginal)).toEqual([3, 4, 6]);
  expect(values(withoutOriginal)).toEqual([4, 6]);
  expect(queryArc(layer(p), 0, 1)).toEqual([]);
  expect(values(p)).toEqual([3]);
});

test("off shifts the transformed query and preserves tails from earlier cycles", () => {
  const p = off(0.75, (x) => x.add(2), parse("1 ~"));
  const haps = queryArc(p, 0, 1);
  expect(haps).toEqual([
    { value: 3, whole: span(-0.25, 0.25), part: span(0, 0.25) },
    { value: 1, whole: span(0, 0.5), part: span(0, 0.5) },
    { value: 3, whole: span(0.75, 1.25), part: span(0.75, 1) },
  ]);
  expect(haps.map(hasOnset)).toEqual([false, true, true]);
  expect(() => p.off(1e20, (x) => x)).toThrow(MiniParseError);
});

test("patterned delays are sampled once per cycle, independent of query cuts", () => {
  const p = parse("x ~").off("<.25 .5>", (x) => x);
  const starts = (a: number, b: number) =>
    queryArc(p, a, b)
      .filter(hasOnset)
      .map((h) => h.whole?.begin.toNumber());
  expect(starts(0, 2)).toEqual([0, 0.25, 1, 1.5]);
  expect([...starts(0, 0.3), ...starts(0.3, 1.25), ...starts(1.25, 2)]).toEqual(starts(0, 2));
});

test("continuous copies are delayed before sampling", () => {
  const p = saw.off(0.25, (x) => x).segment(2);
  expect(values(p)).toEqual([0.25, 0, 0.75, 0.5]);
});

test("nested stacks sample continuous and discrete voices at the same instant", () => {
  const voices = stack(saw, pure(3));
  expect(values(voices.segment(2))).toEqual([0.25, 3, 0.75, 3]);
  expect(values(voices.struct("x x"))).toEqual([0.25, 3, 0.75, 3]);
  const nested = stack(voices, pure(5));
  expect(values(nested.segment(2))).toEqual([0.25, 3, 5, 0.75, 3, 5]);
  expect(values(voices.off(0.25, (p) => p).segment(1))).toEqual([0.5, 3, 0.25, 3]);
});

test("jux and juxBy pan original and transformed control maps at their own onsets", () => {
  const drums = s("bd sd").pan(0.3);
  const stereo = jux((x) => x.rev(), drums);
  expect(values(stereo)).toEqual([
    { s: "bd", pan: 0 },
    { s: "sd", pan: 1 },
    { s: "sd", pan: 0 },
    { s: "bd", pan: 1 },
  ]);
  const variable = drums.juxBy("0 .5", (x) => x);
  expect(queryArc(variable, 0, 1).map((h) => h.value.pan)).toEqual([0.5, 0.5, 0.25, 0.75]);
  expect(queryArc(drums, 0, 1).map((h) => h.value.pan)).toEqual([0.3, 0.3]);
});

test("jux rejects untagged values, including sample tokens", () => {
  for (const token of ["bd", "bd:3", "42"]) {
    try {
      values(parse(token).jux((x) => x));
      throw new Error("Expected an untagged value to fail");
    } catch (error) {
      if (!(error instanceof MiniParseError)) throw error;
      expect(error.issues[0]?.code).toBe("E_CONTROL_REQUIRED");
    }
  }
});

test("echo compounds feedback on the original gain and keeps exact decimal offsets", () => {
  const p = s("bd ~").gain(0.5).echo(3, 0.1, 0.5);
  const haps = queryArc(p, 0, 1).filter(hasOnset);
  expect(haps.map((h) => h.value.gain)).toEqual([0.5, 0.25, 0.125, 0.0625]);
  expect(haps.map((h) => h.whole?.begin.toString())).toEqual(["0/1", "1/10", "1/5", "3/10"]);
  expect(queryArc(s("bd ~").echo(1, 0.5, ".25 .75"), 0, 1).map((h) => h.value)).toEqual([
    { s: "bd" },
    { s: "bd", gain: 0.75 },
  ]);
});

test("echoWith numbers delayed copies from one and accepts neutral values", () => {
  const p = echoWith(2, 0.25, (x, i) => x.add(i), parse("5 ~"));
  expect(values(p)).toEqual([5, 6, 7]);
  const noEcho = p.echoWith(0, 0.25, (x) => x);
  expect(queryArc(noEcho, 0, 1)).toEqual(queryArc(p, 0, 1));
  const reversed = parse("x ~ ~ ~").echoWith(1, 0.25, (copy) => copy.rev());
  expect(queryArc(reversed, 0, 1).map((h) => h.whole)).toEqual([span(0, 0.25), span(0.5, 0.75)]);
  expect(() => p.echoWith(-1, 0.5, (x) => x)).toThrow(MiniParseError);
  expect(() => p.echoWith(100_000, 0.5, (x) => x)).toThrow(MiniParseError);
});
