import { Frac, type Fraction } from "./fraction.js";
import { fail } from "./parser/errors.js";
import { signal } from "./pattern/core.js";
import { rand01 } from "./random.js";

function wave(shape: (phase: number) => number) {
  return signal((t) => shape(t.cyclePos().toNumber()));
}

const half = Frac(1, 2);
const tau = 2 * Math.PI;
const triangle = (x: number) => 1 - Math.abs(2 * x - 1);

export const saw = wave((x) => x);
export const isaw = wave((x) => 1 - x);
export const sine = wave((x) => (1 + Math.sin(tau * x)) / 2);
export const cosine = wave((x) => (1 + Math.cos(tau * x)) / 2);
export const tri = wave(triangle);
export const square = signal<number>((t) => (t.cyclePos().lt(half) ? 0 : 1));

export const saw2 = wave((x) => 2 * x - 1);
export const sine2 = wave((x) => Math.sin(tau * x));
export const cosine2 = wave((x) => Math.cos(tau * x));
export const tri2 = wave((x) => 2 * triangle(x) - 1);
export const square2 = signal<number>((t) => (t.cyclePos().lt(half) ? -1 : 1));

// The random variants all derive from the same draw at the exact sample point.
const draw = (t: Fraction) => rand01("rand", 1, t);
export const rand = signal(draw);
export const rand2 = signal((t) => 2 * draw(t) - 1);

export function irand(n: number) {
  if (!Number.isSafeInteger(n) || n <= 0) {
    fail("E_NUMERIC_COERCION", "irand expects a positive integer.");
  }
  return signal((t) => Math.floor(draw(t) * n));
}

export function brandBy(p: number) {
  if (!(p >= 0 && p <= 1)) {
    fail("E_PROBABILITY_RANGE", "brandBy expects a probability between 0 and 1.");
  }
  return signal((t) => Number(draw(t) < p));
}

export const brand = brandBy(0.5);

/** One-dimensional value noise with a quintic fade between integer samples. */
export const perlin = signal((t) => {
  const i = t.floor();
  const x = t.cyclePos().toNumber();
  const fade = x ** 3 * (x * (6 * x - 15) + 10);
  const a = rand01("perlin", 1, i);
  const b = rand01("perlin", 1, i + 1n);
  return a + (b - a) * fade;
});
