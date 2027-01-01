import { fail } from "../parser/errors.js";
import { pattern, sampleValue, wrap } from "../pattern/core.js";
import { inheritRandomDepth } from "../pattern/order.js";
import { midpoint } from "../span.js";
import type { ControlMap, ControlPattern, PatternOf, Source } from "../types.js";

function isSample(value: unknown): value is { name: string; index: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string" &&
    "index" in value &&
    typeof value.index === "number"
  );
}

export function isControlMap(value: unknown): value is ControlMap {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !isSample(value);
}

export function asSound(value: unknown): ControlMap {
  if (isSample(value)) return { s: value.name, n: value.index };
  if (typeof value === "string") return { s: value };
  fail("E_STRING_COERCION", "A sound requires a name or a name:index sample.");
}

function asControls(value: unknown): ControlMap {
  if (isControlMap(value)) return value;
  if (typeof value === "number") return { n: value };
  return asSound(value);
}

/** Sample at the original onset even when the query catches only a tail. */
export function alignValues<A, B, C>(
  receiver: Source<A>,
  param: Source<B>,
  combine: (left: A, right: B) => C,
): PatternOf<C> {
  const left = wrap(receiver);
  const mapped = pattern(
    (q) =>
      left(q).flatMap((h) => {
        const at = h.whole?.begin ?? midpoint(h.part);
        return sampleValue(param, at).map((v) => ({ ...h, value: combine(h.value, v) }));
      }),
    left.nature,
  );
  return inheritRandomDepth(left, mapped);
}

export function align<T>(
  receiver: Source<unknown>,
  param: Source<T>,
  combine: (left: ControlMap, right: T) => ControlMap,
): ControlPattern {
  return alignValues(receiver, param, (left, right) => combine(asControls(left), right));
}
