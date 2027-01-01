import { bjorklund } from "../euclid.js";
import { Frac } from "../fraction.js";
import type { AstEuArg, AstFactor, AstPostfix } from "../parser/ast.js";
import { fail } from "../parser/errors.js";
import { rand01 } from "../random.js";
import { slice } from "../span.js";
import { type Argument, type Context, type Render, speed } from "./lower.js";

type CompileArgument = (node: AstFactor | AstEuArg) => Argument;

function degrade(base: Render, node: number, probability: number): Render {
  if (probability === 0) return base;
  if (probability === 1) return () => [];
  return (ctx, local) => {
    const events = base(ctx, local);
    if (events.length === 0) return events;
    ctx.spend(events.length);
    // Coincident atoms have independent streams. Two fragments of the same
    // atom share one draw, even if a nested speed transform sliced it.
    return events.filter(({ whole, order }) => rand01("degrade", node, whole, order) >= probability);
  };
}

function integer(arg: Argument, ctx: Context): number {
  const value = arg(ctx);
  if (value.d !== 1n) fail("E_EUCLID_ARG_INTEGER", "Euclidean arguments must be integers.");
  return value.toNumber();
}

function euclid(base: Render, pulses: Argument, steps: Argument, rotation?: Argument): Render {
  return (ctx, local) => {
    const k = integer(pulses, ctx);
    const n = integer(steps, ctx);
    const rot = rotation ? integer(rotation, ctx) : 0;
    if (n > 0) ctx.spend(n);
    const hits = bjorklund(k, n, rot);
    const out: ReturnType<Render> = [];
    for (let i = 0; i < n; i++) {
      if (!hits[i]) continue;
      for (const event of base(ctx, slice(local, i, n))) out.push(event);
    }
    return out;
  };
}

/** Structural postfixes have already been expanded by normalizeStepList. */
export function postfix(base: Render, ops: AstPostfix[], argument: CompileArgument): Render {
  // Adjacent rates are one affine transform. Keeping them together also
  // avoids expanding intermediate repeats, e.g. for x*100/100.
  let rates: { factor: Argument; slow: boolean }[] = [];
  function applyRates() {
    if (rates.length === 0) return;
    const chain = rates;
    rates = [];
    base = speed(base, (ctx) => {
      let rate = Frac(1);
      for (const { factor, slow } of chain) {
        const f = factor(ctx);
        if (f.n <= 0n) fail("E_FACTOR_POSITIVE", "Speed factors must be positive.");
        rate = slow ? rate.div(f) : rate.mul(f);
      }
      return rate;
    });
  }

  for (const op of ops) {
    if (op.kind === "Fast" || op.kind === "Slow") {
      rates.push({ factor: argument(op.factor), slow: op.kind === "Slow" });
      continue;
    }
    applyRates();
    if (op.kind === "Degrade") {
      base = degrade(base, op.id, op.probability.toNumber());
    } else if (op.kind === "Euclid") {
      base = euclid(base, argument(op.pulses), argument(op.steps), op.rotation && argument(op.rotation));
    }
  }
  applyRates();
  return base;
}
