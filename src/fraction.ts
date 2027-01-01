/** Exact cycle time, always reduced with a positive denominator. */
export type Fraction = Rational;

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

class Rational {
  readonly n: bigint;
  readonly d: bigint;

  constructor(n: bigint, d = 1n) {
    if (d === 0n) throw new RangeError("A fraction cannot have a zero denominator");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n < 0n ? -n : n, d);
    this.n = n / g;
    this.d = d / g;
    Object.freeze(this);
  }

  add(x: Fraction): Fraction {
    return new Rational(this.n * x.d + x.n * this.d, this.d * x.d);
  }

  sub(x: Fraction): Fraction {
    return new Rational(this.n * x.d - x.n * this.d, this.d * x.d);
  }

  mul(x: Fraction): Fraction {
    return new Rational(this.n * x.n, this.d * x.d);
  }

  div(x: Fraction): Fraction {
    return new Rational(this.n * x.d, this.d * x.n);
  }

  compare(x: Fraction): number {
    const delta = this.n * x.d - x.n * this.d;
    return delta < 0n ? -1 : delta > 0n ? 1 : 0;
  }

  equals(x: Fraction): boolean {
    return this.n === x.n && this.d === x.d;
  }

  lt(x: Fraction): boolean {
    return this.compare(x) < 0;
  }

  lte(x: Fraction): boolean {
    return this.compare(x) <= 0;
  }

  gt(x: Fraction): boolean {
    return this.compare(x) > 0;
  }

  gte(x: Fraction): boolean {
    return this.compare(x) >= 0;
  }

  floor(): bigint {
    // BigInt division truncates toward zero.
    const truncated = this.n / this.d;
    return this.n % this.d < 0n ? truncated - 1n : truncated;
  }

  cyclePos(): Fraction {
    return new Rational(this.n - this.floor() * this.d, this.d);
  }

  toNumber(): number {
    const n = Number(this.n);
    const d = Number(this.d);
    if (Number.isSafeInteger(n) && Number.isSafeInteger(d)) return n / d;
    // Large inputs could round or overflow before division. Scale the ratio
    // in units of the last representable bit, then round ties to even.
    let a = this.n < 0n ? -this.n : this.n;
    let b = this.d;
    let exponent = a.toString(2).length - b.toString(2).length;
    if (a >> BigInt(exponent) < b) exponent--;
    const unit = Math.max(-1074, exponent - 52);
    if (unit < 0) a <<= BigInt(-unit);
    else b <<= BigInt(unit);
    let bits = a / b;
    const twiceRemainder = 2n * (a % b);
    if (twiceRemainder > b || (twiceRemainder === b && bits % 2n !== 0n)) bits++;
    const ratio = Number(bits) * 2 ** unit;
    return this.n < 0n ? -ratio : ratio;
  }

  toString(): string {
    return `${this.n}/${this.d}`;
  }
}

/** Read a notation literal directly from its digits, bypassing floating point. */
export function decimal(raw: string): Fraction {
  if (!/^-?(?:\d+|\d*\.\d+)$/.test(raw)) throw new RangeError("Invalid decimal literal");
  const point = raw.indexOf(".");
  if (point === -1) return new Rational(BigInt(raw));
  return new Rational(BigInt(raw.replace(".", "")), 10n ** BigInt(raw.length - point - 1));
}

function fromScalar(value: number | bigint): Fraction {
  if (typeof value === "bigint" || Number.isSafeInteger(value)) return new Rational(BigInt(value));
  if (!Number.isFinite(value) || Number.isInteger(value)) {
    throw new RangeError("Expected a finite decimal or safe integer. Use bigint for larger integers.");
  }
  // Small decimal inputs may be printed with a negative exponent.
  const [digits = "", places] = String(value).split("e-");
  const base = decimal(digits);
  return places ? new Rational(base.n, base.d * 10n ** BigInt(places)) : base;
}

export function Frac(n: number | bigint | Fraction, d?: number | bigint): Fraction {
  if (typeof n === "object") return d === undefined ? n : n.div(fromScalar(d));
  if (
    d !== undefined &&
    (typeof n === "bigint" || Number.isSafeInteger(n)) &&
    (typeof d === "bigint" || Number.isSafeInteger(d))
  ) {
    return new Rational(BigInt(n), BigInt(d));
  }
  const numerator = fromScalar(n);
  return d === undefined ? numerator : numerator.div(fromScalar(d));
}
