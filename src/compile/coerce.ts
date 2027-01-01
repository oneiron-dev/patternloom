import { parse } from "../api.js";
import type { Fraction } from "../fraction.js";
import { fail } from "../parser/errors.js";
import { MAX_STEPS } from "../parser/normalize.js";
import { mapValues, pure, sampleValue, wrap } from "../pattern/core.js";
import type { Patternable, PatternOf, Source } from "../types.js";

export function toPattern<T>(arg: Patternable<T>): PatternOf<T> {
  if (typeof arg === "string") return parse(arg) as PatternOf<T>;
  if (
    typeof arg === "function" ||
    (arg && typeof arg === "object" && "query" in arg && typeof arg.query === "function")
  )
    return wrap(arg as Source<T>);
  return pure(arg as T);
}

export function numeric(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    fail("E_NUMERIC_COERCION", "Expected a finite number.");
  return value;
}

export function numbers(arg: Patternable<number>) {
  return mapValues(toPattern(arg), numeric);
}

export function numberAt(p: Source<number>, at: Fraction) {
  return numeric(sampleValue(p, at)[0]);
}

export function positiveInt(n: number) {
  if (!Number.isInteger(n) || n <= 0) fail("E_FACTOR_POSITIVE", "Expected a positive integer.");
  if (n > MAX_STEPS) fail("E_LIMIT_EXCEEDED", "Too many subdivisions.");
  return n;
}

export function booleans(arg: Patternable<boolean>) {
  return mapValues(toPattern<unknown>(arg), (v) => {
    if (v === true || v === 1 || v === "t" || v === "true" || v === "x" || v === "1") return true;
    if (v === false || v === 0 || v === "f" || v === "false" || v === "0" || v === "~") return false;
    fail("E_BOOLEAN_COERCION", "Expected x, t, true, 1, ~, f, false or 0.");
  });
}
