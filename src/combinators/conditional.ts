import { booleans, numberAt, numbers, positiveInt } from "../compile/coerce.js";
import type { Fraction } from "../fraction.js";
import { checkSize } from "../pattern/affine.js";
import { pattern, sampleValue, wrap } from "../pattern/core.js";
import { cycles, duration, type Hap, midpoint, sect, slice, span, type TimeSpan } from "../span.js";
import type { PatFn, Patternable, PatternOf, Source } from "../types.js";

/** Merge overlapping true windows before querying either branch. */
function during<T>(test: PatternOf<boolean>, fn: PatFn<T>, p: Source<T>): PatternOf<T> {
  const original = wrap(p);
  const changed = fn(original);
  if (original.nature === "continuous" && changed.nature === "continuous") {
    return pattern((q) => {
      const active = sampleValue(test, midpoint(q)).some(Boolean);
      return (active ? changed : original).query(q);
    }, "continuous");
  }

  return pattern((q) => {
    const out: Hap<T>[] = [];
    let cursor = q.begin;
    function append(source: PatternOf<T>, until: Fraction) {
      if (cursor.gte(until)) return;
      for (const h of source.query(span(cursor, until))) {
        checkSize(out.length + 1);
        out.push(h);
      }
      cursor = until;
    }

    let activeEnd = cursor;
    for (const { value, part } of test.query(q)) {
      if (!value) continue;
      if (part.begin.gt(activeEnd)) {
        append(changed, activeEnd);
        append(original, part.begin);
      }
      if (part.end.gt(activeEnd)) activeEnd = part.end;
    }
    append(changed, activeEnd);
    append(original, q.end);
    return out;
  });
}

export function when<T>(test: Patternable<boolean>, fn: PatFn<T>, p: Source<T>): PatternOf<T> {
  return during(booleans(test), fn, p);
}

// Each periodic condition contributes at most one true interval per cycle.
function periodic(
  n: Patternable<number>,
  select: (cycle: TimeSpan, index: number, count: number) => TimeSpan | null,
): PatternOf<boolean> {
  const period = typeof n === "number" ? positiveInt(n) : numbers(n);
  return pattern((q) => {
    checkSize(duration(q));
    const hits: Hap<boolean>[] = [];
    for (const cycle of cycles(q)) {
      const count = typeof period === "number" ? period : positiveInt(numberAt(period, midpoint(cycle)));
      const modulus = BigInt(count);
      const index = Number(((cycle.begin.floor() % modulus) + modulus) % modulus);
      const whole = select(cycle, index, count);
      if (!whole) continue;
      const part = sect(whole, q);
      if (part) hits.push({ whole, part, value: true });
    }
    return hits;
  });
}

export function every<T>(n: Patternable<number>, fn: PatFn<T>, p: Source<T>): PatternOf<T> {
  return during(
    periodic(n, (cycle, i) => (i === 0 ? cycle : null)),
    fn,
    p,
  );
}

export function firstOf<T>(n: number, fn: PatFn<T>, p: Source<T>): PatternOf<T> {
  return every(n, fn, p);
}

export function lastOf<T>(n: number, fn: PatFn<T>, p: Source<T>): PatternOf<T> {
  return during(
    periodic(n, (cycle, i) => (i === n - 1 ? cycle : null)),
    fn,
    p,
  );
}

export function chunk<T>(n: number, fn: PatFn<T>, p: Source<T>): PatternOf<T> {
  return during(periodic(n, slice), fn, p);
}

export function chunkBack<T>(n: number, fn: PatFn<T>, p: Source<T>): PatternOf<T> {
  return during(
    periodic(n, (cycle, i) => slice(cycle, n - 1 - i, n)),
    fn,
    p,
  );
}
