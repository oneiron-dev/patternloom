import { Frac, type Fraction } from "../fraction.js";
import { fail } from "../parser/errors.js";
import { MAX_STEPS } from "../parser/normalize.js";
import { cycles, duration, type Hap, midpoint, sect, span, type TimeSpan } from "../span.js";
import type { PatternOf, Source } from "../types.js";
import { pattern, query, wrap } from "./core.js";
import { inheritOrder } from "./order.js";

export function checkSize(size: number | Fraction) {
  if (typeof size === "number" ? size > MAX_STEPS : size.gt(Frac(MAX_STEPS))) {
    fail("E_LIMIT_EXCEEDED", "Time transform is too large. Query a shorter span or lower the factor.");
  }
}

/** Query in source time, then map both the logical extent and its active slice back. */
export function remap<T>(p: Source<T>, source: TimeSpan, back: (s: TimeSpan) => TimeSpan): Hap<T>[] {
  return query(p, source).map((h) =>
    h.whole
      ? inheritOrder(h, { ...h, whole: back(h.whole), part: back(h.part) })
      : { ...h, part: back(h.part) },
  );
}

export function byCycle<T>(
  p: Source<T>,
  transform: (q: TimeSpan, cycle: TimeSpan) => Hap<T>[],
): PatternOf<T> {
  const { nature } = wrap(p);
  return pattern((q) => {
    // A raw signal is a single sample, including when the window crosses cycles.
    if (nature === "continuous") {
      const at = midpoint(q);
      const c = at.floor();
      return transform(span(at, at), span(Frac(c), Frac(c + 1n))).map((h) => ({ ...h, part: q }));
    }
    checkSize(duration(q));
    const out: Hap<T>[] = [];
    for (const cycle of cycles(q)) {
      const part = sect(cycle, q);
      if (!part) continue;
      for (const h of transform(part, cycle)) {
        checkSize(out.length + 1);
        out.push(h);
      }
    }
    return out;
  }, nature);
}
