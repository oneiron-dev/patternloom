import {
  Frac,
  type Fraction,
  type Hap,
  hasOnset,
  type MiniValue,
  parse,
  queryArc,
  type Source,
  type TimeSpan,
} from "./index.js";

export interface TimedEvent<T = MiniValue> {
  /** Absolute cycle coordinates of the whole note, encoded as exact ratios. */
  begin: string;
  end: string;
  /** Seconds from the requested origin, and full duration in seconds. */
  time: number;
  duration: number;
  /** Custom patterns should use JSON-compatible values when crossing a bridge. */
  value: T;
}

export interface TransportOptions {
  /** Starting cycle, defaults to 0. */
  begin?: number | Fraction;
  /** Defaults to 120 beats per minute and 4 beats per cycle. */
  bpm?: number;
  beatsPerCycle?: number;
}

export interface EventOptions extends TransportOptions {
  /** Exclusive end in cycles. Defaults to one cycle after begin. */
  end?: number | Fraction;
}

export interface Transport<T = MiniValue> {
  /** Return onsets in [previous, elapsedSeconds), with times relative to the original start. */
  advanceTo(elapsedSeconds: number): TimedEvent<T>[];
}

type Input = string | Source<unknown>;
type Onset = Hap<unknown> & { whole: TimeSpan };

function timeline(input: Input, { begin = 0, bpm = 120, beatsPerCycle = 4 }: TransportOptions) {
  if (!(bpm > 0 && beatsPerCycle > 0 && Number.isFinite(bpm) && Number.isFinite(beatsPerCycle))) {
    throw new RangeError("bpm and beatsPerCycle must be positive finite numbers.");
  }
  const period = Frac(60, bpm).mul(Frac(beatsPerCycle));
  const cycleSeconds = period.toNumber();
  if (!Number.isFinite(cycleSeconds) || cycleSeconds === 0) {
    throw new RangeError("Cycle duration is outside the supported range.");
  }
  const origin = Frac(begin);
  const pattern = typeof input === "string" ? parse(input) : input;

  const seconds = (cycles: Fraction) => {
    const value = cycles.mul(period).toNumber();
    if (!Number.isFinite(value) || (value === 0 && cycles.n !== 0n)) {
      throw new RangeError("Event time is outside the supported range.");
    }
    return value;
  };

  function read(from: Fraction, to: Fraction): TimedEvent<unknown>[] {
    if (to.lt(from)) throw new RangeError("Time must move forward.");
    if (to.equals(from)) return [];
    if (to.sub(from).gt(Frac(4096))) throw new RangeError("Read at most 4096 cycles at once.");
    const hits = queryArc(pattern, from, to).filter((h): h is Onset => hasOnset(h));
    // Clipping a chord to a tiny frame can hide differences in release times.
    // Use whole extents to keep simultaneous voices in the same order.
    hits.sort((a, b) => a.whole.begin.compare(b.whole.begin) || a.whole.end.compare(b.whole.end));
    return hits.map(({ whole, value }) => ({
      begin: whole.begin.toString(),
      end: whole.end.toString(),
      time: seconds(whole.begin.sub(origin)),
      duration: seconds(whole.end.sub(whole.begin)),
      value,
    }));
  }

  return { origin, period, read };
}

/** Render true starts only. Notes held past the window retain their full duration. */
export function renderEvents(input: string, options?: EventOptions): TimedEvent[];
export function renderEvents<T>(input: Source<T>, options?: EventOptions): TimedEvent<T>[];
export function renderEvents<T>(
  input: string | Source<T>,
  options?: EventOptions,
): TimedEvent<T | MiniValue>[];
export function renderEvents(input: Input, options: EventOptions = {}): TimedEvent<unknown>[] {
  const { origin, read } = timeline(input, options);
  return read(origin, options.end === undefined ? origin.add(Frac(1)) : Frac(options.end));
}

/** Poll from a game loop or native clock. Pass elapsed seconds, never a frame delta. */
export function createTransport(input: string, options?: TransportOptions): Transport;
export function createTransport<T>(input: Source<T>, options?: TransportOptions): Transport<T>;
export function createTransport<T>(
  input: string | Source<T>,
  options?: TransportOptions,
): Transport<T | MiniValue>;
export function createTransport(input: Input, options: TransportOptions = {}): Transport<unknown> {
  const { origin, period, read } = timeline(input, options);
  let cursor = origin;
  return {
    advanceTo(elapsedSeconds) {
      const next = origin.add(Frac(elapsedSeconds).div(period));
      const events = read(cursor, next);
      cursor = next;
      return events;
    },
  };
}
