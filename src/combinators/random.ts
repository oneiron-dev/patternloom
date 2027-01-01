import { numberAt, numbers, toPattern } from "../compile/coerce";
import type { Fraction } from "../fraction";
import { fail } from "../parser/errors";
import { byCycle } from "../pattern/affine";
import { pattern, wrap } from "../pattern/core";
import { layerPath } from "../pattern/order";
import { rand01 } from "../random";
import { type Hap, midpoint, type TimeSpan } from "../span";
import type { PatFn, Patternable, PatternOf, Source } from "../types";

// Programmatic chains have no AST node ids. Use depth so sibling calls on a
// source share a stream, while a second degrade on its output rolls afresh.
const depths = new WeakMap<object, number>();

function probability(amount: Patternable<number>) {
  function validate(n: number) {
    if (!(n >= 0 && n <= 1)) fail("E_PROBABILITY_RANGE", "Probability must be between 0 and 1.");
    return n;
  }
  if (typeof amount === "number") {
    const n = validate(amount);
    return () => n;
  }
  const p = numbers(amount);
  return (at: Fraction) => validate(numberAt(p, at));
}

function key(h: Hap<unknown>) {
  const bounds = h.whole ?? h.part;
  return `${bounds.begin}:${bounds.end}:${layerPath(h)}`;
}

function eventRoll(op: "degrade" | "sometimes", amount: Patternable<number>, id: number) {
  const chance = probability(amount);
  return () => {
    // Distinguish coincident voices, restarting the count for disjoint
    // fragments of a single event (e.g. after when). Only the whole span
    // and voice index feed the random stream, never the clipped bounds.
    const voices = new Map<string, number>();
    let start: Fraction | undefined;
    return (h: Hap<unknown>) => {
      const { whole, part } = h;
      if (!start?.equals(part.begin)) {
        voices.clear();
        start = part.begin;
      }
      const at = midpoint(whole ?? part);
      const k = key(h);
      const voice = voices.get(k) ?? 0;
      voices.set(k, voice + 1);
      return rand01(op, id, whole ?? at, layerPath(h) + voice) < chance(at);
    };
  };
}

function selectEvents<T>(amount: Patternable<number>, source: Source<T>, selected: boolean) {
  const p = wrap(source);
  const id = (depths.get(source) ?? 0) + 1;
  const roll = eventRoll("degrade", amount, id);
  const result = pattern<T>((q) => {
    const hit = roll();
    return p(q).filter((h) => hit(h) === selected);
  }, p.nature);
  depths.set(result, id);
  return result;
}

export function degradeBy<T>(amount: Patternable<number>, p: Source<T>) {
  return selectEvents(amount, p, false);
}

export function undegradeBy<T>(amount: Patternable<number>, p: Source<T>) {
  return selectEvents(amount, p, true);
}

export function degrade<T>(p: Source<T>) {
  return degradeBy(0.5, p);
}

export function undegrade<T>(p: Source<T>) {
  return undegradeBy(0.5, p);
}

export function sometimesBy<T>(
  amount: Patternable<number>,
  fn: PatFn<T>,
  source: Source<T>,
): PatternOf<T> {
  const p = wrap(source);
  if (amount === 0) return p;
  if (amount === 1) return fn(p);
  const id = (depths.get(source) ?? 0) + 1;
  const roll = eventRoll("sometimes", amount, id);
  // Split before transforming. A reversal or delay can ask the selected
  // subpattern for events outside the output window.
  const selected = pattern<T>((q) => p(q).filter(roll()), p.nature);
  depths.set(selected, id);
  const change = fn(selected);
  const result = pattern<T>((q) => {
    // Put transformed voices back in their original slots for stable ties.
    // Additional or shifted events fall through to the normal time sort.
    const hit = roll();
    const slots = new Map<string, number[]>();
    const out = p(q).map((h, i) => {
      if (!hit(h)) return h;
      const k = key(h);
      const indices = slots.get(k) ?? [];
      indices.push(i);
      slots.set(k, indices);
      return undefined;
    });
    for (const indices of slots.values()) indices.reverse();
    for (const h of change(q)) {
      const slot = slots.get(key(h))?.pop();
      if (slot === undefined) out.push(h);
      else out[slot] = h;
    }
    return out.filter((h) => h !== undefined);
  }, p.nature);
  depths.set(result, id);
  return result;
}

function withChance(chance: number) {
  return <T>(fn: PatFn<T>, p: Source<T>) => sometimesBy(chance, fn, p);
}

export const sometimes = withChance(0.5);
export const often = withChance(0.75);
export const rarely = withChance(0.25);
export const almostAlways = withChance(0.9);
export const almostNever = withChance(0.1);
export const always = withChance(1);
export const never = withChance(0);

export function someCyclesBy<T>(
  amount: Patternable<number>,
  fn: PatFn<T>,
  source: Source<T>,
): PatternOf<T> {
  const p = wrap(source);
  if (amount === 0) return p;
  const transformed = fn(p);
  if (amount === 1) return transformed;
  const chance = probability(amount);
  const id = (depths.get(source) ?? 0) + 1;
  const result = byCycle(p.nature === "discrete" ? p : transformed, (q, cycle) => {
    const hit = rand01("someCycles", id, cycle.begin.n) < chance(midpoint(cycle));
    return (hit ? transformed : p)(q);
  });
  depths.set(result, id);
  return result;
}

export function someCycles<T>(fn: PatFn<T>, p: Source<T>) {
  return someCyclesBy(0.5, fn, p);
}

type Weighted<T> = [Patternable<T>, number];

function choice<T>(options: Weighted<T>[], perCycle: boolean): PatternOf<T> {
  let scale = 0;
  for (const [, weight] of options) {
    if (!Number.isFinite(weight) || weight < 0) {
      fail("E_PROBABILITY_RANGE", "Choice weights must be finite and nonnegative.");
    }
    scale = Math.max(scale, weight);
  }
  if (!scale) return pattern<T>(() => []);
  // Scaling preserves relative weights even if their unscaled sum overflows.
  let total = 0;
  const entries = options
    .filter(([, w]) => w > 0)
    .map(([option, weight]) => {
      total += weight / scale;
      return { source: toPattern<T>(option), upper: total };
    });
  const pick = (key: bigint | Fraction | TimeSpan) => {
    // Preorder node 1 is the root's Choice, matching a top-level pipe.
    const target = rand01("choice", 1, key) * total;
    return entries.find((e) => target < e.upper) ?? entries[entries.length - 1];
  };
  const discrete = entries.find((e) => e.source.nature === "discrete");
  if (perCycle) return byCycle((discrete ?? entries[0]).source, (q, c) => pick(c.begin.n).source(q));
  if (!discrete) return pattern((q) => pick(midpoint(q)).source(q), "continuous");
  return pattern((q) =>
    entries.flatMap((entry) =>
      entry.source(q).filter((h) => pick(h.whole ?? midpoint(h.part)) === entry),
    ),
  );
}

export function choose<T>(...options: Patternable<T>[]) {
  return choice<T>(
    options.map((x) => [x, 1]),
    false,
  );
}

export function chooseCycles<T>(...options: Patternable<T>[]) {
  return choice<T>(
    options.map((x) => [x, 1]),
    true,
  );
}

export function wchoose<T>(...weighted: Weighted<T>[]) {
  return choice(weighted, false);
}

export function wchooseCycles<T>(...weighted: Weighted<T>[]) {
  return choice(weighted, true);
}
