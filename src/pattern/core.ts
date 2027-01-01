import { Frac, type Fraction } from "../fraction.js";
import { fail } from "../parser/errors.js";
import { cycles, type Hap, midpoint, sect, span, type TimeSpan } from "../span.js";
import type { Pattern, PatternOf, Source } from "../types.js";
import { Fluent } from "./fluent.js";
import { inheritRandomDepth } from "./order.js";
import { samplerFor } from "./sampling.js";

// Keep Function.prototype (call, bind, etc.) and share one set of fluent methods.
Object.setPrototypeOf(Fluent.prototype, Function.prototype);

function ordered<T>(haps: Hap<T>[], q: TimeSpan): Hap<T>[] {
  const out: Hap<T>[] = [];
  for (const h of haps) {
    const part = sect(q, h.part);
    if (part) out.push({ ...h, part });
  }
  return out.sort((a, b) => a.part.begin.compare(b.part.begin) || a.part.end.compare(b.part.end));
}

export function pattern<T>(fn: Pattern<T>, nature: PatternOf<T>["nature"] = "discrete"): PatternOf<T> {
  const run = (q: TimeSpan) => {
    if (q.begin.gte(q.end)) {
      // An exact point query is also our internal continuous sampling protocol.
      return nature === "continuous" && q.begin.equals(q.end) ? fn(q) : [];
    }
    if (nature === "discrete" && q.end.floor() - q.begin.floor() > 65536n)
      fail("E_LIMIT_EXCEEDED", "Query a smaller range of cycles.");
    return ordered(fn(q), q);
  };
  Object.setPrototypeOf(run, Fluent.prototype);
  Object.defineProperties(run, { query: { value: run }, nature: { value: nature } });
  return run as PatternOf<T>;
}

export function wrap<T>(p: Source<T>): PatternOf<T> {
  if (p instanceof Fluent && typeof p.query === "function") return p as PatternOf<T>;
  return pattern(typeof p === "function" ? p : (q) => p.query(q));
}

export function query<T>(p: Source<T>, q: TimeSpan): Hap<T>[] {
  return wrap(p)(q);
}

export function queryArc<T>(p: Source<T>, begin: Fraction | number, end: Fraction | number): Hap<T>[] {
  return query(p, span(begin, end));
}

export const silence = pattern<never>(() => []);

export function pure<T>(value: T): PatternOf<T> {
  return pattern((q) => Array.from(cycles(q), (whole) => ({ value, whole, part: whole })));
}

export function signal<T>(sample: (at: Fraction) => T): PatternOf<T> {
  return pattern((q) => [{ value: sample(midpoint(q)), part: q }], "continuous");
}

export function steady<T>(value: T): PatternOf<T> {
  return signal(() => value);
}

export function sampleValue<T>(source: Source<T>, at: Fraction): T[] {
  const p = wrap(source);
  const sample = samplerFor(p);
  if (sample) return sample(at);
  if (p.nature === "continuous") return p(span(at, at)).map((h) => h.value);
  // Use a real half-open interval, never an epsilon. Keep all coincident voices.
  const haps = p(span(at, Frac(at.floor() + 1n))).filter((h) => h.part.begin.equals(at));
  if (haps.every((h) => h.whole)) return haps.map((h) => h.value);
  // A bare callback can hide a continuous source. Query a window centered
  // exactly on the point so the signal sees its true sampling position.
  // Avoid straddling an interior cycle boundary. A per-cycle transform
  // such as rev would otherwise sample two differently clipped midpoints.
  const phase = at.cyclePos();
  const left = phase.n === 0n ? Frac(1, 2) : phase;
  const right = Frac(1).sub(phase);
  const radius = left.lt(right) ? left : right;
  const signals = p(span(at.sub(radius), at.add(radius))).filter(
    (h) => !h.whole && h.part.begin.lte(at) && at.lt(h.part.end),
  );
  let i = 0;
  return haps.map((h) => (h.whole ? h.value : (signals[i++] ?? h).value));
}

export function mapValues<T, U>(source: Source<T>, fn: (value: T, hap: Hap<T>) => U): PatternOf<U> {
  const p = wrap(source);
  const mapped = pattern((q) => p(q).map((h) => ({ ...h, value: fn(h.value, h) })), p.nature);
  return inheritRandomDepth(p, mapped);
}
