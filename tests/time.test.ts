import { describe, expect, test } from "bun:test";
import { decimal, Frac } from "../src/fraction";
import { cycles, duration, hasOffset, hasOnset, midpoint, sect, slice, span } from "../src/span";

describe("rational time", () => {
  test("normalizes the sign, denominator, and zero", () => {
    expect(Frac(12, -18).toString()).toBe("-2/3");
    expect(Frac(-12n, -18n).equals(Frac(2, 3))).toBe(true);
    expect(Frac(0, -3).toString()).toBe("0/1");
    expect(Frac(1).toString()).toBe("1/1");
    expect(Frac(Frac(1, 2), 3).toString()).toBe("1/6");
  });

  test("computes exact arithmetic without mutating inputs", () => {
    const third = Frac(1, 3);
    expect(third.add(third).add(third).equals(Frac(1))).toBe(true);
    expect(third.sub(Frac(1, 2)).toString()).toBe("-1/6");
    expect(third.mul(Frac(-6n)).toString()).toBe("-2/1");
    expect(third.div(Frac(-4, 5)).toString()).toBe("-5/12");
    expect(third.toString()).toBe("1/3");
    expect(third.toNumber()).toBe(1 / 3);
  });

  test("compares beyond number precision", () => {
    const n = 2n ** 100n;
    const a = Frac(n - 1n, n);
    const b = Frac(n, n + 1n);
    expect(a.toNumber()).toBe(b.toNumber());
    expect(a.compare(b)).toBeLessThan(0);
    expect(a.lt(b) && a.lte(b) && b.gt(a) && b.gte(a)).toBe(true);
    expect(a.compare(a)).toBe(0);
    expect(a.lte(a) && a.gte(a)).toBe(true);
    expect(a.equals(b)).toBe(false);
  });

  test("rounds the ratio once at the number boundary", () => {
    for (const value of [0.9999999999999999, -1e-315, Number.MIN_VALUE]) {
      expect(Frac(value).toNumber()).toBe(value);
    }
    const large = 1n << 2000n;
    expect(Frac(large + 1n, 2n * large).toNumber()).toBe(0.5);
    expect(Frac(large).toNumber()).toBe(Infinity);
    expect(Frac(1n, large).toNumber()).toBe(0);
  });

  test("parses exact decimal digits and accepts decimal query boundaries", () => {
    expect(decimal("2.75").toString()).toBe("11/4");
    expect(decimal(".5").toString()).toBe("1/2");
    expect(decimal("-.5").toString()).toBe("-1/2");
    expect(decimal("-00.0750").toString()).toBe("-3/40");
    expect(decimal("0.1234567890123456789").n).toBe(1234567890123456789n);
    expect(Frac(-0.3).add(Frac(0.1)).toString()).toBe("-1/5");
    expect(Frac(0.25, 0.5).toString()).toBe("1/2");
    expect(Frac(1e-7).toString()).toBe("1/10000000");
  });

  test("rejects zero division, unsafe integers, and malformed inputs", () => {
    expect(() => Frac(1, 0)).toThrow(RangeError);
    expect(() => Frac(5).div(Frac(0))).toThrow(RangeError);
    for (const n of [NaN, Infinity, -Infinity, 2 ** 53]) {
      expect(() => Frac(n)).toThrow(RangeError);
      expect(() => Frac(1, n)).toThrow(RangeError);
    }
    for (const bad of ["", "1.", "-", ".", "2.0.0", "1e2", " 2"]) {
      expect(() => decimal(bad)).toThrow();
    }
  });

  test("floors toward negative infinity, with nonnegative cycle positions", () => {
    expect(Frac(-7, 3).floor()).toBe(-3n);
    expect(Frac(-7, 3).cyclePos().toString()).toBe("2/3");
    expect(Frac(-1).floor()).toBe(-1n);
    expect(Frac(-1).cyclePos().equals(Frac(0))).toBe(true);
    expect(Frac(7, 3).floor()).toBe(2n);
  });
});

describe("half-open spans", () => {
  test("intersects only positive overlaps", () => {
    const a = span(-0.5, 0.5);
    expect(sect(a, span(0.5, 1))).toBeNull();
    expect(sect(a, span(0, 0))).toBeNull();
    expect(sect(a, span(-1, 0))).toEqual(span(-0.5, 0));
    expect(sect(span(0, 2), a)).toEqual(span(0, 0.5));
    expect(sect(a, a)).toEqual(a);
  });

  test("cycles are full spans even at fractional query boundaries", () => {
    expect([...cycles(span(-1.25, 1))]).toEqual([span(-2, -1), span(-1, 0), span(0, 1)]);
    expect([...cycles(span(-0.25, 0.25))]).toEqual([span(-1, 0), span(0, 1)]);
    expect([...cycles(span(0.25, 0.25))]).toEqual([]);
    expect([...cycles(span(1, 0))]).toEqual([]);
  });

  test("subdivides nonunit spans exactly and samples their midpoints", () => {
    const local = span(Frac(-1, 3), Frac(3, 2));
    let cursor = local.begin;
    for (let i = 0; i < 7; i++) {
      const part = slice(local, i, 7);
      expect(part.begin.equals(cursor)).toBe(true);
      expect(duration(part).toString()).toBe("11/42");
      expect(midpoint(part).sub(part.begin).toString()).toBe("11/84");
      cursor = part.end;
    }
    expect(cursor.equals(local.end)).toBe(true);
  });

  test("onset and offset are value comparisons, absent for continuous haps", () => {
    const whole = span(Frac(1, 3), 2);
    const head = { value: "a", whole, part: span(Frac(2, 6), 1) };
    const tail = { value: "a", whole, part: span(1, Frac(4, 2)) };
    expect(hasOnset(head)).toBe(true);
    expect(hasOffset(head)).toBe(false);
    expect(hasOnset(tail)).toBe(false);
    expect(hasOffset(tail)).toBe(true);
    expect(hasOnset({ part: whole, value: 1 })).toBe(false);
    expect(hasOffset({ part: whole, value: 1 })).toBe(false);
  });
});
