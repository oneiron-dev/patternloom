import { fail } from "./parser/errors.js";
import { MAX_STEPS } from "./parser/normalize.js";

/** Distribute k pulses over n steps, then rotate left by the signed offset. */
export function bjorklund(k: number, n: number, rotation = 0): boolean[] {
  if (![k, n, rotation].every(Number.isSafeInteger)) {
    fail("E_EUCLID_ARG_INTEGER", "Euclidean arguments must be safe integers.");
  }
  if (n <= 0) fail("E_EUCLID_STEPS_POSITIVE", "Step count must be positive.");
  if (k < 0 || k > n)
    fail("E_EUCLID_PULSES_RANGE", "Pulse count must lie between 0 and the step count.");
  if (n > MAX_STEPS) fail("E_LIMIT_EXCEEDED", `Euclidean rhythm exceeds ${MAX_STEPS} steps.`);

  // Each round has just two distinct groups. Keep their multiplicities and
  // append complete rounds at once, avoiding quadratic copies for sparse beats.
  let group = "1";
  let extra = "0";
  let count = k;
  let remaining = n - k;
  // Leave a singleton remainder at the end so E(3,8) starts 100 100 10.
  while (count > 0 && remaining > 1) {
    if (remaining >= count) {
      group += extra.repeat(Math.floor(remaining / count));
      remaining %= count;
    } else {
      [group, extra] = [group + extra, group];
      [count, remaining] = [remaining, count - remaining];
    }
  }

  const bits = group.repeat(count) + extra.repeat(remaining);
  const offset = ((rotation % n) + n) % n;
  return Array.from({ length: n }, (_, i) => bits[(i + offset) % n] === "1");
}
