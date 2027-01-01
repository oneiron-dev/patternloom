import { numberAt, numbers, numeric } from "../compile/coerce.js";
import { fail } from "../parser/errors.js";
import { mapValues } from "../pattern/core.js";
import { midpoint } from "../span.js";
import type { Patternable, PatternOf, Source } from "../types.js";

type Operand = Patternable<number>;

function checked(result: number): number {
  if (!Number.isFinite(result)) fail("E_UNSAFE_NUMBER", "Arithmetic result must be finite.");
  return result;
}

function arithmetic(op: (a: number, b: number) => number) {
  return <T>(arg: Operand, p: Source<T>): PatternOf<T> => {
    const right = numbers(arg);
    return mapValues(p, (value, h) => {
      const b = numberAt(right, midpoint(h.whole ?? h.part));
      const apply = (a: unknown) => checked(op(numeric(a), b));
      if (typeof value === "object" && value !== null) {
        if ("note" in value) return { ...value, note: apply(value.note) };
        if ("n" in value) return { ...value, n: apply(value.n) };
      }
      return apply(value) as T;
    });
  };
}

export const add = arithmetic((a, b) => a + b);
export const sub = arithmetic((a, b) => a - b);
export const mul = arithmetic((a, b) => a * b);
export const div = arithmetic((a, b) => a / b);

function rescale(curve: (v: number, min: number, max: number) => number) {
  return (min: Operand, max: Operand, p: Source<unknown>): PatternOf<number> => {
    const low = numbers(min);
    const high = numbers(max);
    return mapValues(p, (value, h) => {
      const t = midpoint(h.whole ?? h.part);
      return checked(curve(numeric(value), numberAt(low, t), numberAt(high, t)));
    });
  };
}

export const range = rescale((x, lo, hi) => lo + x * (hi - lo));
export const range2 = rescale((x, lo, hi) => lo + ((x + 1) / 2) * (hi - lo));
export const rangex = rescale((x, lo, hi) => {
  if (lo <= 0 || hi <= 0) fail("E_FACTOR_POSITIVE", "rangex expects two positive bounds.");
  return lo * (hi / lo) ** x;
});
