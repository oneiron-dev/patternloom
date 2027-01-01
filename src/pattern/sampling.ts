import type { Fraction } from "../fraction.js";
import type { PatternOf } from "../types.js";

type Sampler<T> = (at: Fraction) => T[];

// A stack may contain both signal values and discrete onsets. A single
// query window cannot sample both exactly, so retain the per-voice sampler
// for the lifetime of the composite without adding to its public API.
const samplers = new WeakMap<object, Sampler<unknown>>();

export function registerSampler<T>(p: PatternOf<T>, sample: Sampler<T>): PatternOf<T> {
  samplers.set(p, sample);
  return p;
}

export function samplerFor<T>(p: PatternOf<T>): Sampler<T> | undefined {
  return samplers.get(p) as Sampler<T> | undefined;
}
