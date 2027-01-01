import { describe, expect, test } from "bun:test";
import {
  density,
  Frac,
  fast,
  hasOnset,
  iter,
  iterBack,
  MiniParseError,
  palindrome,
  parse,
  ply,
  pure,
  queryArc,
  rev,
  saw,
  segment,
  slow,
  span,
  sparsity,
} from "../src/index";

describe("time transforms", () => {
  test("fast scales both whole and part exactly, and slow is its inverse", () => {
    const p = parse("a b");
    const sped = fast(1.5, p);
    expect(queryArc(sped, Frac(1, 6), 1)).toEqual([
      { value: "a", whole: span(0, Frac(1, 3)), part: span(Frac(1, 6), Frac(1, 3)) },
      { value: "b", whole: span(Frac(1, 3), Frac(2, 3)), part: span(Frac(1, 3), Frac(2, 3)) },
      { value: "a", whole: span(Frac(2, 3), 1), part: span(Frac(2, 3), 1) },
    ]);
    expect(queryArc(slow(1.5, sped), -1.5, 2)).toEqual(queryArc(p, -1.5, 2));
    expect(density).toBe(fast);
    expect(sparsity).toBe(slow);
  });

  test("slow preserves the original onset across windows and cycle boundaries", () => {
    const p = pure(12).slow(3);
    expect(queryArc(p, 0.5, 2.5)).toEqual([{ value: 12, whole: span(0, 3), part: span(0.5, 2.5) }]);
    expect(queryArc(p, -0.5, 0.5).map(hasOnset)).toEqual([false, true]);
  });

  test("patterned factors use the absolute cycle midpoint even for partial queries", () => {
    const p = parse("<a b>").fast("<[1 2] 3>");
    expect(queryArc(p, 0, 2).map((h) => h.value)).toEqual(["a", "b", "b", "a", "b"]);
    expect(queryArc(p, 0.1, 0.2)[0]?.whole).toEqual(span(0, 0.5));
    expect(queryArc(pure("a").slow("<1 2>"), 1, 2)[0]?.whole).toEqual(span(0, 2));
  });

  test("rev mirrors each cycle and palindrome reverses even cycles", () => {
    const p = parse("a b@2");
    expect(queryArc(rev(p), 0.5, 1)[0]).toEqual({
      value: "b",
      whole: span(0, Frac(2, 3)),
      part: span(0.5, Frac(2, 3)),
    });
    expect(queryArc(p.rev().rev(), -1.5, 1.25)).toEqual(queryArc(p, -1.5, 1.25));
    expect(queryArc(palindrome(p), -1, 2).map((h) => h.value)).toEqual(["a", "b", "b", "a", "a", "b"]);
  });

  test("iter wraps within each cycle in both directions, including negative cycles", () => {
    const p = parse("a b c");
    expect(
      queryArc(iter(3, p), -1, 2)
        .map((h) => h.value)
        .join(""),
    ).toBe("cababcbca");
    expect(
      queryArc(iterBack(3, p), 1, 3)
        .map((h) => h.value)
        .join(""),
    ).toBe("cabbca");
    expect(queryArc(parse("<a b> <c d>").iter(2), 1.25, 1.75).map((h) => h.value)).toEqual(["d", "b"]);
    expect(queryArc(p.iter("<1 3>"), 1, 2)).toEqual(queryArc(iter(3, p), 1, 2));
  });

  test("continuous transformations preserve midpoint sampling, also through segmentation", () => {
    expect(queryArc(saw.rev(), 0, 2.5)).toEqual([{ value: 0.75, part: span(0, 2.5) }]);
    expect(queryArc(saw.fast(2).segment(4), 0, 1).map((h) => h.value)).toEqual([0.25, 0.75, 0.25, 0.75]);
    expect(queryArc(saw.iter(2).segment(2), 1, 2).map((h) => h.value)).toEqual([0.75, 0.25]);
    const mixed = saw.stack(pure(2)).segment(2);
    expect(queryArc(mixed, 0, 1).map((h) => h.value)).toEqual([0.25, 2, 0.75, 2]);
    const rotated = saw.stack(pure(2)).slow(2).iter(2).segment(1);
    expect(queryArc(rotated, 1, 2).map((h) => h.value)).toEqual([0.5, 2]);
  });

  test("ply samples the count per whole event, even when only tails are queried", () => {
    const p = ply("2 3", parse("a b"));
    expect(queryArc(p, 0, 1).map((h) => h.value)).toEqual(["a", "a", "b", "b", "b"]);
    expect(queryArc(p, 0.6, 0.75)).toEqual([
      { value: "b", whole: span(0.5, Frac(2, 3)), part: span(0.6, Frac(2, 3)) },
      { value: "b", whole: span(Frac(2, 3), Frac(5, 6)), part: span(Frac(2, 3), 0.75) },
    ]);
    expect(queryArc(pure(1).slow(2).ply(4), 1, 2).map(hasOnset)).toEqual([true, true]);
  });

  test("segment samples all voices at whole slice midpoints and respects rests", () => {
    const p = segment("<2 4>", parse("[a b] ~, x"));
    expect(queryArc(p, 0, 2).map((h) => h.value)).toEqual(["b", "x", "x", "a", "x", "b", "x", "x", "x"]);
    expect(queryArc(saw.segment(4), 0.01, 0.05)).toEqual([
      { value: 0.125, whole: span(0, 0.25), part: span(0.01, 0.05) },
    ]);
  });

  test("segment reads a dense discrete source once per cycle", () => {
    const p = pure(1).fast(128);
    let reads = 0;
    const resampled = segment(129, (q) => {
      reads++;
      return p.query(q);
    });
    expect(queryArc(resampled, 0, 2)).toHaveLength(258);
    expect(reads).toBe(2);
  });

  test("invalid counts and factors fail with typed errors before expanding", () => {
    const p = pure(0);
    for (const transform of [
      () => p.fast(0),
      () => p.slow(-2),
      () => p.ply(0),
      () => p.iter(1.5),
      () => p.segment("2.5"),
      () => p.fast(1e9),
      () => p.ply(1e9),
    ])
      expect(() => queryArc(transform(), 0, 1)).toThrow(MiniParseError);
  });
});
