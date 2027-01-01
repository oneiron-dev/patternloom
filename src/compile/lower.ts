import { Frac, type Fraction } from "../fraction.js";
import type { MiniValue } from "../parser/ast.js";
import { duration, type Hap, sect, span, type TimeSpan } from "../span.js";

export interface Context {
  /** Absolute target cycle, unchanged by step-local time transforms. */
  cycle: bigint;
  query: TimeSpan;
  /** Offset of this repetition from its anchor, and its length in cycles. */
  origin: Fraction;
  period: Fraction;
  samples: Map<Argument, Fraction>;
  spend(count?: number): void;
}

/** Internal atom identity survives clipping and nested time transforms. */
interface Event extends Hap<MiniValue> {
  whole: TimeSpan;
  order: number;
}

export type Render = (ctx: Context, local: TimeSpan) => Event[];
export type Argument = (ctx: Context) => Fraction;

/** Apply a speed to a single step. Slow affects both duration and recurrence. */
export function speed(base: Render, factor: Argument): Render {
  return (ctx, local) => {
    let rate = ctx.samples.get(factor);
    if (!rate) {
      rate = factor(ctx);
      ctx.samples.set(factor, rate);
    }
    if (rate.n === rate.d) return base(ctx, local);
    const width = duration(local);
    const step = width.div(rate);
    const out: ReturnType<Render> = [];

    // With siblings, a fast token can only subdivide its own slot. A final
    // fractional repeat keeps its logical extent but plays up to the slot end.
    if (rate.n > rate.d && width.lt(ctx.period)) {
      const query = sect(ctx.query, local);
      if (!query) return [];
      const count = Number((rate.n + rate.d - 1n) / rate.d);
      ctx.spend(count);
      for (let i = 0; i < count; i++) {
        const origin = step.mul(Frac(i));
        const begin = local.begin.add(origin);
        const slot = span(begin, begin.add(step));
        const part = sect(query, slot);
        if (!part) continue;
        // Nested transforms use this slot's clock, anchored at local.begin.
        const child = { ...ctx, query: part, origin, period: step };
        for (const h of base(child, slot)) out.push(h);
      }
      return out;
    }

    // A whole local cycle repeats every 1/rate units. Keep the phase of a
    // slowed sibling fixed (in "bd cp/2", cp starts at 1/2, 5/2, ...).
    const period = ctx.period.div(rate);
    const phase = local.begin.sub(ctx.origin);
    const first = ctx.query.begin.sub(phase).div(period).floor();
    let origin = period.mul(Frac(first));
    const end = ctx.query.end.sub(phase);
    ctx.spend(Number((rate.n + rate.d - 1n) / rate.d));
    for (; origin.lt(end); origin = origin.add(period)) {
      const begin = origin.add(phase);
      const slot = span(begin, begin.add(step));
      const query = sect(slot, ctx.query);
      if (!query) continue;
      for (const h of base({ ...ctx, origin, period, query }, slot)) out.push(h);
    }
    return out;
  };
}
