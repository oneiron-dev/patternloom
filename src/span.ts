import { Frac, type Fraction } from "./fraction.js";

/** A half-open interval measured in cycles. */
export interface TimeSpan {
  readonly begin: Fraction;
  readonly end: Fraction;
}

export interface Hap<T> {
  /** Logical extent, absent for continuous signals. */
  readonly whole?: TimeSpan;
  /** Portion returned by the query. */
  readonly part: TimeSpan;
  readonly value: T;
}

export function span(begin: Fraction | number, end: Fraction | number): TimeSpan {
  return { begin: Frac(begin), end: Frac(end) };
}

export function sect(a: TimeSpan, b: TimeSpan): TimeSpan | null {
  const begin = a.begin.gt(b.begin) ? a.begin : b.begin;
  const end = a.end.lt(b.end) ? a.end : b.end;
  return begin.lt(end) ? { begin, end } : null;
}

export function hasOnset<T>(h: Hap<T>): boolean {
  return h.whole?.begin.equals(h.part.begin) ?? false;
}

export function hasOffset<T>(h: Hap<T>): boolean {
  return h.whole?.end.equals(h.part.end) ?? false;
}

export function duration(s: TimeSpan): Fraction {
  return s.end.sub(s.begin);
}

export function midpoint(s: TimeSpan): Fraction {
  return s.begin.add(s.end).div(Frac(2));
}

/** Each full cycle intersecting the query, including partially covered cycles. */
export function* cycles(q: TimeSpan): Generator<TimeSpan> {
  if (q.begin.gte(q.end)) return;
  let begin = Frac(q.begin.floor());
  while (begin.lt(q.end)) {
    const end = Frac(begin.n + 1n);
    yield { begin, end };
    begin = end;
  }
}

/** The i-th of n equal subdivisions, starting from zero. */
export function slice(s: TimeSpan, i: number, n: number): TimeSpan {
  const width = duration(s).div(Frac(n));
  const begin = s.begin.add(width.mul(Frac(i)));
  return { begin, end: begin.add(width) };
}
