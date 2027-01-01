import { Frac, type Fraction } from "../fraction.js";
import type {
  AstChoice,
  AstDotGroup,
  AstEuArg,
  AstFactor,
  AstOpChain,
  AstPolymeter,
  AstPrimary,
  AstRoot,
  AstStack,
  AstStepList,
  MiniValue,
} from "../parser/ast.js";
import { fail } from "../parser/errors.js";
import { MAX_STEPS, normalizeStepList } from "../parser/normalize.js";
import { rand01 } from "../random.js";
import { cycles, duration, type Hap, midpoint, sect, slice, span, type TimeSpan } from "../span.js";
import type { Pattern } from "../types.js";
import type { Argument, Context, Render } from "./lower.js";
import { postfix } from "./lower-postfix.js";

const silence: Render = () => [];

function modulo(index: bigint, length: number): number {
  const n = BigInt(length);
  return Number(((index % n) + n) % n);
}

function compare(a: Hap<MiniValue>, b: Hap<MiniValue>) {
  return a.part.begin.compare(b.part.begin) || a.part.end.compare(b.part.end);
}

function cycleSpan(c: bigint) {
  return span(Frac(c), Frac(c + 1n));
}

/** A single choice node uses one draw per absolute cycle, even inside *n. */
function select(options: Render[], choiceId?: number): Render {
  if (options.length === 0) return silence;
  if (options.length === 1) return options[0];
  return (ctx, local) => {
    const within = sect(local, cycleSpan(ctx.cycle));
    if (!within) return [];
    const i =
      choiceId === undefined
        ? modulo(ctx.cycle, options.length)
        : Math.floor(rand01("choice", choiceId, ctx.cycle) * options.length);
    return options[i](ctx, within);
  };
}

function stack(layers: Render[]): Render {
  if (layers.length === 1) return layers[0];
  return (ctx, local) => {
    ctx.spend(layers.length);
    return layers.flatMap((layer) => layer(ctx, local));
  };
}

interface Step {
  render: Render;
  weight: number;
}

function weighted(steps: Step[]): Render {
  if (steps.length === 0) return silence;
  if (steps.length === 1) return steps[0].render;
  const total = steps.reduce((n, s) => n + s.weight, 0);
  return (ctx, local) => {
    ctx.spend(steps.length);
    const unit = duration(local).div(Frac(total));
    let cursor = local.begin;
    const out: ReturnType<Render> = [];
    for (const { render, weight } of steps) {
      const end = cursor.add(unit.mul(Frac(weight)));
      for (const h of render(ctx, span(cursor, end))) out.push(h);
      cursor = end;
    }
    return out;
  };
}

function meter(layers: Render[][], count?: Argument): Render {
  const first = layers[0].length;
  if (!count && !first) return silence;
  return (ctx, local) => {
    const rate = count ? count(ctx) : Frac(first);
    if (rate.d !== 1n || rate.n <= 0n)
      fail("E_POLYMETER_STEPS_POSITIVE", "Polymeter requires a positive integer step count.");
    const n = Number(rate.n);
    ctx.spend(n * layers.length);
    const out: ReturnType<Render> = [];
    for (const layer of layers) {
      if (!layer.length) continue;
      // The layer wraps at its own length, never at the query boundary.
      const offset = modulo(ctx.cycle * rate.n, layer.length);
      for (let i = 0; i < n; i++) {
        const step = layer[(offset + i) % layer.length];
        for (const h of step(ctx, slice(local, i, n))) out.push(h);
      }
    }
    return out;
  };
}

/** Normalize once and retain only render functions, independent of query order. */
export function compile(ast: AstRoot): Pattern<MiniValue> {
  let remaining = MAX_STEPS;
  const compiled = new Map<AstOpChain, Render>();

  function steps(list: AstStepList): Step[] {
    const normalized = normalizeStepList(list, remaining);
    remaining -= normalized.length;
    return normalized.map(({ payload, weight }) => {
      // All replicas of a term share its payload, including nested subgroups.
      let render = compiled.get(payload);
      if (!render) {
        render = postfix(primary(payload.primary), payload.postfixes, argument);
        compiled.set(payload, render);
      }
      return { render, weight };
    });
  }

  function group(layer: AstDotGroup): Step[] {
    if (layer.groups.length === 1) return steps(layer.groups[0]);
    return layer.groups.map((list) => ({ render: weighted(steps(list)), weight: 1 }));
  }

  function dot(layer: AstDotGroup): Render {
    return weighted(group(layer));
  }

  function parallel(branch: AstStack): Render {
    return stack(branch.layers.map(dot));
  }

  function alternate(seq: AstChoice): Render {
    if (seq.alternatives.length > 1) return select(seq.alternatives.map(parallel));
    const { layers } = seq.alternatives[0];
    if (layers.length > 1) return select(layers.map(dot));
    return select(group(layers[0]).map((step) => step.render));
  }

  function polymeter(node: AstPolymeter): Render {
    const count = node.stepsPerCycle && argument(node.stepsPerCycle);
    const branches = node.sequence.alternatives.map(({ layers }) =>
      meter(
        layers.map((layer) => group(layer).map((step) => step.render)),
        count,
      ),
    );
    return select(branches, node.sequence.id);
  }

  function primary(node: AstPrimary): Render {
    switch (node.kind) {
      case "Rest":
        return silence;
      case "Subgroup":
        return sequence(node.sequence);
      case "Alternation":
        return alternate(node.sequence);
      case "Polymeter":
        return polymeter(node);
      case "Atom": {
        const { token, id: order } = node;
        const atom =
          token.kind === "Number"
            ? token.value.toNumber()
            : token.kind === "Word"
              ? token.raw
              : { name: token.name, index: token.index };
        return (ctx, whole) => {
          const part = sect(whole, ctx.query);
          if (!part) return [];
          const value = typeof atom === "object" ? { ...atom } : atom;
          return [{ value, whole, part, order }];
        };
      }
    }
  }

  function argument(node: AstFactor | AstEuArg): Argument {
    if (node.kind === "NumberFactor" || node.kind === "IntEuArg") {
      const scalar = Frac(node.value);
      return () => scalar;
    }
    const render = primary("subgroup" in node ? node.subgroup : node.alternation);
    const sample: Argument = (ctx) => {
      const known = ctx.samples.get(sample);
      if (known) return known;
      const q = cycleSpan(ctx.cycle);
      const at = midpoint(q);
      const hits = render({ ...ctx, query: q, origin: q.begin, period: Frac(1) }, q);
      const value = hits.sort(compare).find(({ part }) => part.begin.lte(at) && at.lt(part.end))?.value;
      if (typeof value !== "number") fail("E_NUMERIC_COERCION", "Expected a number at cycle midpoint.");
      const result = Frac(value);
      ctx.samples.set(sample, result);
      return result;
    };
    return sample;
  }

  function sequence(seq: AstChoice): Render {
    return select(seq.alternatives.map(parallel), seq.id);
  }

  const render = sequence(ast.sequence);
  return (query) => run(render, query);
}

/** Join adjacent fragments of sustained notes without merging unisons. */
function run(render: Render, query: TimeSpan): Hap<MiniValue>[] {
  let budget = 524_288;
  function spend(count = 1) {
    budget -= count;
    if (budget < 0)
      fail("E_LIMIT_EXCEEDED", "Pattern too dense. Query a shorter span or reduce repeats.");
  }
  const out: Hap<MiniValue>[] = [];
  const tails = new Map<string, number[]>();
  for (const cycle of cycles(query)) {
    spend();
    const part = sect(query, cycle);
    if (!part) continue;
    const ctx: Context = {
      cycle: cycle.begin.n,
      origin: cycle.begin,
      period: Frac(1),
      query: part,
      samples: new Map<Argument, Fraction>(),
      spend,
    };
    for (const { order, ...h } of render(ctx, cycle)) {
      const w = h.whole;
      if (w.begin.equals(h.part.begin) && w.end.equals(h.part.end)) {
        out.push(h);
        continue;
      }
      const key = `${order}:${w.begin}:${w.end}:`;
      const earlier = tails.get(key + h.part.begin);
      let index = earlier?.pop();
      if (earlier?.length === 0) tails.delete(key + h.part.begin);
      if (index === undefined) index = out.push(h) - 1;
      else out[index] = { ...h, part: span(out[index].part.begin, h.part.end) };
      if (w.end.gt(h.part.end) && h.part.end.lt(query.end)) {
        const indices = tails.get(key + h.part.end) ?? [];
        indices.push(index);
        tails.set(key + h.part.end, indices);
      }
    }
  }
  return out.sort(compare);
}
