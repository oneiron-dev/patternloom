import { describe, expect, test } from "bun:test";
import { bjorklund } from "../src/euclid";
import { Frac } from "../src/fraction";
import { MiniParseError } from "../src/parser/errors";
import { rand01 } from "../src/random";
import { span } from "../src/span";

describe("Bjorklund distribution", () => {
  test("orients the tresillo and rotates earlier for positive offsets", () => {
    const bits = (r = 0) => bjorklund(3, 8, r).map(Number).join("");
    expect(bits()).toBe("10010010");
    expect(bits(2)).toBe("01001010");
    expect(bits(-6)).toBe(bits(2));
    expect(bits(19)).toBe(bits(3));
  });

  test("preserves counts and evens out cyclic gaps, including empty and full rhythms", () => {
    for (let n = 1; n <= 32; n++) {
      for (let k = 0; k <= n; k++) {
        const bits = bjorklund(k, n);
        const hits = bits.flatMap((hit, i) => (hit ? [i] : []));
        expect(bits).toHaveLength(n);
        expect(hits).toHaveLength(k);
        expect(bjorklund(k, n, 1)).toEqual([...bits.slice(1), bits[0]]);
        const gaps = hits.map((i, j) => (hits[j + 1] ?? n) - i);
        expect(gaps.every((gap) => gap === Math.floor(n / k) || gap === Math.ceil(n / k))).toBe(true);
      }
    }
  });

  test("handles sparse and dense rhythms up to the step budget", () => {
    for (const k of [1, 65534]) {
      expect(bjorklund(k, 65536).filter(Boolean)).toHaveLength(k);
    }
  });

  test("reports typed issues before allocating invalid rhythms", () => {
    for (const [k, n, rotation, code] of [
      [1, 0, 0, "E_EUCLID_STEPS_POSITIVE"],
      [-1, 2, 0, "E_EUCLID_PULSES_RANGE"],
      [4, 3, 0, "E_EUCLID_PULSES_RANGE"],
      [1, 4, 0.5, "E_EUCLID_ARG_INTEGER"],
      [NaN, 4, 0, "E_EUCLID_ARG_INTEGER"],
      [1, 65537, 0, "E_LIMIT_EXCEEDED"],
    ] as const) {
      try {
        bjorklund(k, n, rotation);
        throw new Error("Expected invalid rhythm to fail");
      } catch (error) {
        if (!(error instanceof MiniParseError)) throw error;
        expect(error.issues[0]?.code).toBe(code);
      }
    }
  });
});

describe("minicycle-v1 deterministic draws", () => {
  test("pins choice, event and signal streams with normalized rational keys", () => {
    expect(rand01("choice", 1, 0n)).toBe(0.6319278821626273);
    const whole = span(Frac(-2, 6), Frac(1, 2));
    const roll = rand01("degrade", 9, whole, 2);
    expect(roll).toBe(0.38584375457985465);
    expect(rand01("rand", 0, Frac(2, 4))).toBe(0.06477531171497486);
    expect(rand01("degrade", 9, whole.begin, whole.end, 2)).toBe(roll);
    expect(rand01("degrade", 9, whole, 1)).not.toBe(roll);
    expect(rand01("degrade", 8, whole, 2)).not.toBe(roll);
    expect(rand01("sometimes", 9, whole, 2)).not.toBe(roll);
  });

  test("uses exact cycle indices and always lies in [0,1)", () => {
    const large = 1n << 80n;
    expect(rand01("choice", 1, large)).not.toBe(rand01("choice", 1, large + 1n));
    const draws = Array.from({ length: 512 }, (_, i) => rand01("choice", 1, BigInt(i - 256)));
    expect(Math.min(...draws)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...draws)).toBeLessThan(1);
  });
});
