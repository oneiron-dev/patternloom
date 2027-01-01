import { numberAt, numbers, numeric } from "../compile/coerce.js";
import { alignValues, isControlMap } from "../control/merge.js";
import { Frac, type Fraction } from "../fraction.js";
import { fail } from "../parser/errors.js";
import { byCycle, checkSize, remap } from "../pattern/affine.js";
import { pattern, sampleValue, wrap } from "../pattern/core.js";
import { withLayer } from "../pattern/order.js";
import { registerSampler, samplerFor } from "../pattern/sampling.js";
import { type Hap, span, type TimeSpan } from "../span.js";
import type { ControlMap, PatFn, Patternable, PatternOf, Source } from "../types.js";

function combine<T>(patterns: PatternOf<T>[]): PatternOf<T> {
  const continuous = patterns.length > 0 && patterns.every((p) => p.nature === "continuous");
  function collect<U>(read: (p: PatternOf<T>) => U[], tag?: (item: U, index: number) => U): U[] {
    const out: U[] = [];
    for (const [index, p] of patterns.entries()) {
      const layer = read(p);
      checkSize(out.length + layer.length);
      for (const item of layer) out.push(tag ? tag(item, index) : item);
    }
    return out;
  }
  const result = pattern<T>(
    (q) => collect<Hap<T>>((p) => p.query(q), withLayer),
    continuous ? "continuous" : "discrete",
  );
  if (!continuous && patterns.some((p) => p.nature === "continuous" || samplerFor(p))) {
    registerSampler(result, (at) => collect((p) => sampleValue(p, at)));
  }
  return result;
}

export function stack<T>(...sources: Source<T>[]): PatternOf<T> {
  return combine(sources.map((p) => wrap(p)));
}

export function layer<T>(source: Source<T>, ...fns: PatFn<T>[]): PatternOf<T> {
  const p = wrap(source);
  return combine(fns.map((fn) => fn(p)));
}

export function superimpose<T>(source: Source<T>, ...fns: PatFn<T>[]): PatternOf<T> {
  const p = wrap(source);
  return combine([p, ...fns.map((fn) => fn(p))]);
}

function delayTime(time: Patternable<number>) {
  return typeof time === "number" ? offset(numeric(time)) : numbers(time);
}

function offset(n: number) {
  if (Math.abs(n) > Number.MAX_SAFE_INTEGER) fail("E_UNSAFE_NUMBER", "Delay is too large to represent.");
  return Frac(n);
}

function shiftLater<T>(p: PatternOf<T>, time: Fraction | PatternOf<number>, i = 1): PatternOf<T> {
  const multiple = Frac(i);
  // Shift the query back first, including any earlier onsets still ringing in this window.
  function shifted(q: TimeSpan, dt: Fraction): Hap<T>[] {
    const source = span(q.begin.sub(dt), q.end.sub(dt));
    return remap(p, source, (s) => span(s.begin.add(dt), s.end.add(dt)));
  }

  const dt =
    typeof time === "function"
      ? (cycle: bigint) => offset(numberAt(time, Frac(2n * cycle + 1n, 2))).mul(multiple)
      : time.mul(multiple);
  const result =
    typeof dt === "function"
      ? byCycle(p, (q, cycle) => shifted(q, dt(cycle.begin.n)))
      : pattern((q) => shifted(q, dt), p.nature);
  const sample = samplerFor(p);
  if (sample)
    registerSampler(result, (at) => sample(at.sub(typeof dt === "function" ? dt(at.floor()) : dt)));
  return result;
}

export function off<T>(time: Patternable<number>, fn: PatFn<T>, source: Source<T>): PatternOf<T> {
  const p = wrap(source);
  return combine([p, shiftLater(fn(p), delayTime(time))]);
}

function adjust<T>(
  p: PatternOf<T>,
  param: PatternOf<number>,
  update: (value: ControlMap, amount: number) => ControlMap,
): PatternOf<T> {
  return alignValues<T, number, T>(p, param, (value, amount) => {
    if (!isControlMap(value)) fail("E_CONTROL_REQUIRED", "Use a control pattern such as s() or note().");
    return { ...value, ...update(value, amount) };
  });
}

export function juxBy<T>(width: Patternable<number>, fn: PatFn<T>, source: Source<T>): PatternOf<T> {
  const p = wrap(source);
  const amount = numbers(width);
  const side = (voice: PatternOf<T>, sign: number) =>
    adjust(voice, amount, (_, w) => ({
      pan: 0.5 + (sign * w) / 2,
    }));
  return combine([side(p, -1), side(fn(p), 1)]);
}

export function jux<T>(fn: PatFn<T>, source: Source<T>): PatternOf<T> {
  return juxBy(1, fn, source);
}

export function echoWith<T>(
  times: number,
  time: Patternable<number>,
  fn: (p: PatternOf<T>, i: number) => PatternOf<T>,
  source: Source<T>,
): PatternOf<T> {
  if (!Number.isInteger(times)) fail("E_REPLICATE_INTEGER", "Echo count must be an integer.");
  if (times < 0) fail("E_REPLICATE_NONNEGATIVE", "Echo count cannot be negative.");
  checkSize(times + 1);
  const p = wrap(source);
  const dt = delayTime(time);
  const voices = [p];
  for (let i = 1; i <= times; i++) voices.push(fn(shiftLater(p, dt, i), i));
  return combine(voices);
}

export function echo<T>(
  times: number,
  time: Patternable<number>,
  feedback: Patternable<number>,
  source: Source<T>,
): PatternOf<T> {
  const amount = numbers(feedback);
  return echoWith(
    times,
    time,
    (copy, i) =>
      adjust(copy, amount, (value, fb) => {
        const gain = numeric(value.gain ?? 1) * fb ** i;
        if (!Number.isFinite(gain)) fail("E_UNSAFE_NUMBER", "Echo gain must be finite.");
        return { gain };
      }),
    source,
  );
}
