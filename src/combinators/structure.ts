import { booleans, numberAt, numbers } from "../compile/coerce.js";
import { bjorklund } from "../euclid.js";
import { Frac, type Fraction } from "../fraction.js";
import { pattern, sampleValue, wrap } from "../pattern/core.js";
import { cycles, midpoint, sect, slice, span, type Hap, type TimeSpan } from "../span.js";
import type { Patternable, PatternOf, Source } from "../types.js";

export function struct<T>(binary: Patternable<boolean>, source: Source<T>): PatternOf<T> {
  const gate = booleans(binary);
  return pattern((q) => {
    const out: Hap<T>[] = [];
    for (const hit of gate.query(q)) {
      if (!hit.value) continue;
      // A sliced gate still samples the midpoint of its entire hit.
      for (const value of sampleValue(source, midpoint(hit.whole ?? hit.part))) {
        out.push({ ...hit, value });
      }
    }
    return out;
  }, gate.nature);
}

export function mask<T>(binary: Patternable<boolean>, source: Source<T>): PatternOf<T> {
  const gate = booleans(binary);
  const p = wrap(source);
  return pattern(
    (q) => p.query(q).filter((h) => sampleValue(gate, h.whole?.begin ?? midpoint(h.part)).some(Boolean)),
    p.nature,
  );
}

type Param = Patternable<number>;

function pulses(k: Param, n: Param, rotation: Param, legato: boolean): PatternOf<boolean> {
  const count = numbers(k);
  const steps = numbers(n);
  const offset = numbers(rotation);
  return pattern((q) => {
    const out: Hap<boolean>[] = [];
    const emit = (whole: TimeSpan) => {
      const part = sect(whole, q);
      if (part) out.push({ value: true, whole, part });
    };

    // Legato needs both adjacent cycles: the previous onset can still be
    // sounding and the next cycle's first pulse determines the final release.
    const range = legato ? span(q.begin.sub(Frac(1)), q.end.add(Frac(1))) : q;
    let held: Fraction | undefined;
    for (const cycle of cycles(range)) {
      const at = midpoint(cycle);
      const hits = bjorklund(numberAt(count, at), numberAt(steps, at), numberAt(offset, at));
      if (legato && !hits.includes(true)) {
        // A zero-pulse cycle is silence, so release any carry at its start.
        if (held) emit(span(held, cycle.begin));
        held = undefined;
        continue;
      }
      for (let i = 0; i < hits.length; i++) {
        if (!hits[i]) continue;
        const step = slice(cycle, i, hits.length);
        if (held) emit(span(held, step.begin));
        if (step.begin.gte(q.end)) return out;
        if (legato) held = step.begin;
        else emit(step);
      }
    }
    return out;
  });
}

export function euclid<T>(k: Param, n: Param, source: Source<T>): PatternOf<T> {
  return euclidRot(k, n, 0, source);
}

export function euclidRot<T>(k: Param, n: Param, rotation: Param, source: Source<T>): PatternOf<T> {
  return struct(pulses(k, n, rotation, false), source);
}

export function euclidLegato<T>(k: Param, n: Param, source: Source<T>): PatternOf<T>;
export function euclidLegato<T>(
  k: Param,
  n: Param,
  rotation: Param | undefined,
  source: Source<T>,
): PatternOf<T>;
export function euclidLegato<T>(
  k: Param,
  n: Param,
  ...args: [Source<T>] | [Param | undefined, Source<T>]
): PatternOf<T> {
  const [rotation, source] = args.length === 1 ? ([0, args[0]] as const) : args;
  return struct(pulses(k, n, rotation ?? 0, true), source);
}
