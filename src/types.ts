import type { Hap, TimeSpan } from "./span.js";
import type { Fluent } from "./pattern/fluent.js";

export type Pattern<T> = (window: TimeSpan) => Hap<T>[];
export type Source<T> = Pattern<T> | { query: Pattern<T> };
export type Patternable<T> = T | string | Source<T>;
export type PatFn<T> = (p: PatternOf<T>) => PatternOf<T>;
export type ControlMap = Record<string, unknown>;
export type ControlPattern = PatternOf<ControlMap>;

/** The same pattern can be called directly, queried, or transformed fluently. */
export interface PatternOf<T> extends Fluent<T> {
  (window: TimeSpan): Hap<T>[];
}
