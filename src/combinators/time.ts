import { numberAt, numbers, positiveInt } from "../compile/coerce.js";
import { Frac, type Fraction } from "../fraction.js";
import { fail } from "../parser/errors.js";
import { byCycle, checkSize, remap } from "../pattern/affine.js";
import { pattern, query, sampleValue, wrap } from "../pattern/core.js";
import { inheritOrder } from "../pattern/order.js";
import { registerSampler, samplerFor } from "../pattern/sampling.js";
import { cycles, duration, type Hap, midpoint, sect, slice, span, type TimeSpan } from "../span.js";
import type { Patternable, PatternOf, Source } from "../types.js";

// Mixed stacks need the same source-time mapping when sampled at an instant.
function mapSampleTime<T>(
  p: Source<T>,
  result: PatternOf<T>,
  sourceTime: (at: Fraction, cycle: TimeSpan) => Fraction,
): PatternOf<T> {
  const sample = samplerFor(wrap(p));
  if (!sample) return result;
  return registerSampler(result, (at) => {
    const c = at.floor();
    return sample(sourceTime(at, span(Frac(c), Frac(c + 1n))));
  });
}

function tempo<T>(factor: Patternable<number>, p: Source<T>, inverse: boolean): PatternOf<T> {
  const { nature } = wrap(p);
  function rate(n: number): Fraction {
    if (!(n > 0) || !Number.isFinite(n)) fail("E_FACTOR_POSITIVE", "Speed must be positive.");
    if (n > Number.MAX_SAFE_INTEGER) fail("E_UNSAFE_NUMBER", "Speed is too large to represent.");
    return inverse ? Frac(1, n) : Frac(n);
  }
  function scaled(q: TimeSpan, f: Fraction) {
    const source = span(q.begin.mul(f), q.end.mul(f));
    if (nature === "discrete") checkSize(duration(source));
    return remap(p, source, (s) => span(s.begin.div(f), s.end.div(f)));
  }
  // Fixed factors can stretch a single whole across several cycle boundaries.
  if (typeof factor === "number") {
    const f = rate(factor);
    return mapSampleTime(
      p,
      pattern((q) => scaled(q, f), nature),
      (at) => at.mul(f),
    );
  }
  const factors = numbers(factor);
  const rateAt = (cycle: TimeSpan) => rate(numberAt(factors, midpoint(cycle)));
  const result = byCycle(p, (q, cycle) => scaled(q, rateAt(cycle)));
  return mapSampleTime(p, result, (at, cycle) => at.mul(rateAt(cycle)));
}

export function fast<T>(factor: Patternable<number>, p: Source<T>): PatternOf<T> {
  return tempo(factor, p, false);
}

export function slow<T>(factor: Patternable<number>, p: Source<T>): PatternOf<T> {
  return tempo(factor, p, true);
}

export const density = fast;
export const sparsity = slow;

function reverseCycles<T>(p: Source<T>, evenOnly: boolean): PatternOf<T> {
  return byCycle(p, (q, cycle) => {
    if (evenOnly && cycle.begin.n % 2n !== 0n) return query(p, q);
    const axis = cycle.begin.add(cycle.end);
    const mirror = (s: TimeSpan) => span(axis.sub(s.end), axis.sub(s.begin));
    return remap(p, mirror(q), mirror);
  });
}

export function rev<T>(p: Source<T>): PatternOf<T> {
  return reverseCycles(p, false);
}

export function palindrome<T>(p: Source<T>): PatternOf<T> {
  return reverseCycles(p, true);
}

function subdivisionCount(n: Patternable<number>): (whole: TimeSpan) => number {
  if (typeof n === "number") {
    const count = positiveInt(n);
    return () => count;
  }
  const counts = numbers(n);
  return (whole) => positiveInt(numberAt(counts, midpoint(whole)));
}

function rotate<T>(count: Patternable<number>, p: Source<T>, direction: 1n | -1n): PatternOf<T> {
  const countAt = subdivisionCount(count);
  const offsetAt = (cycle: TimeSpan) => Frac(direction * cycle.begin.n, countAt(cycle)).cyclePos();
  const result = byCycle(p, (q, cycle) => {
    const offset = offsetAt(cycle);
    if (offset.n === 0n) return query(p, q);

    // The wrapped part must also read from this cycle, e.g. when rotating alternations.
    const cut = cycle.end.sub(offset);
    const shift = (part: TimeSpan, delta: Fraction) =>
      remap(p, span(part.begin.add(delta), part.end.add(delta)), (s) =>
        span(s.begin.sub(delta), s.end.sub(delta)),
      );
    if (q.begin.gte(cut)) return shift(q, offset.sub(Frac(1)));
    if (q.end.lte(cut)) return shift(q, offset);
    return shift(span(q.begin, cut), offset).concat(shift(span(cut, q.end), offset.sub(Frac(1))));
  });
  return mapSampleTime(p, result, (at, cycle) => cycle.begin.add(at.add(offsetAt(cycle)).cyclePos()));
}

export function iter<T>(n: Patternable<number>, p: Source<T>): PatternOf<T> {
  return rotate(n, p, 1n);
}

export function iterBack<T>(n: Patternable<number>, p: Source<T>): PatternOf<T> {
  return rotate(n, p, -1n);
}

/** Only visit subdivisions intersecting the window; keep their full spans for sampling. */
function* subdivisions(parent: TimeSpan, active: TimeSpan, n: number) {
  const step = duration(parent).div(Frac(n));
  const first = active.begin.sub(parent.begin).div(step).floor();
  for (let i = Number(first); i < n; i++) {
    const whole = slice(parent, i, n);
    if (whole.begin.gte(active.end)) break;
    const part = sect(whole, active);
    if (part) yield { whole, part };
  }
}

export function ply<T>(n: Patternable<number>, p: Source<T>): PatternOf<T> {
  const countAt = subdivisionCount(n);
  return pattern((q) => {
    checkSize(duration(q));
    const out: Hap<T>[] = [];
    for (const h of query(p, q)) {
      if (!h.whole) continue;
      for (const timing of subdivisions(h.whole, h.part, countAt(h.whole))) {
        checkSize(out.length + 1);
        out.push(inheritOrder(h, { ...h, ...timing }));
      }
    }
    return out;
  });
}

// Segment visits midpoints in order. Sweep discrete haps once, so a dense
// event stream can be resampled without rendering it again at each point.
function samples<T>(p: PatternOf<T>, cycle: TimeSpan): (whole: TimeSpan) => T[] {
  if (p.nature === "continuous" || samplerFor(p)) return (whole) => sampleValue(p, midpoint(whole));
  const source = p.query(cycle);
  if (source.some((h) => !h.whole)) {
    // A bare callback can also return a mix of notes and signals.
    return (whole) => {
      const at = midpoint(whole);
      return p
        .query(whole)
        .filter((h) => h.part.begin.lte(at) && at.lt(h.part.end))
        .map((h) => h.value);
    };
  }
  let index = 0;
  let active: Hap<T>[] = [];
  return (whole) => {
    const at = midpoint(whole);
    while (index < source.length && source[index].part.begin.lte(at)) active.push(source[index++]);
    active = active.filter((h) => h.part.end.gt(at));
    // A query beginning at this point clips all active starts to the same time.
    return active.sort((a, b) => a.part.end.compare(b.part.end)).map((h) => h.value);
  };
}

export function segment<T>(n: Patternable<number>, p: Source<T>): PatternOf<T> {
  const countAt = subdivisionCount(n);
  const source = wrap(p);
  return pattern((q) => {
    const out: Hap<T>[] = [];
    let visited = 0;
    for (const cycle of cycles(q)) {
      const active = sect(cycle, q);
      if (!active) continue;
      const valuesAt = samples(source, cycle);
      for (const timing of subdivisions(cycle, active, countAt(cycle))) {
        checkSize(++visited);
        for (const value of valuesAt(timing.whole)) {
          checkSize(out.length + 1);
          out.push({ ...timing, value });
        }
      }
    }
    return out;
  });
}
