import type { AstOpChain, AstStepList } from "./ast.js";
import { fail } from "./errors.js";

export const MAX_STEPS = 65_536;

export interface NormStep {
  source: AstOpChain;
  payload: AstOpChain;
  weight: number;
  structuralIndex: number;
}

// All siblings expanded from one term are identical until emitted. Keep a
// single template so a long run of "_" takes constant work per underscore.
interface Template {
  source: AstOpChain;
  payload: AstOpChain;
  weight: number;
  count: number;
}

function template(source: AstOpChain): Template {
  let count = 1;
  let weight = 1;
  const postfixes = source.postfixes.filter((op) => {
    if (op.kind === "Replicate") {
      // Saturate until emission: a later !0 may still remove the whole term.
      count = Math.min(MAX_STEPS + 1, count * op.count);
      return false;
    }
    if (op.kind === "Weight") {
      weight = op.weight;
      return false;
    }
    return true;
  });
  return { source, payload: { ...source, postfixes }, count, weight };
}

export function normalizeStepList(list: AstStepList, budget = MAX_STEPS): NormStep[] {
  const steps: NormStep[] = [];
  let totalWeight = 0;
  let previous: Template | undefined;

  function emit({ source, payload, count, weight }: Template) {
    if (steps.length + count > Math.min(MAX_STEPS, budget)) {
      fail("E_LIMIT_EXCEEDED", `Expanded pattern exceeds ${MAX_STEPS} steps.`);
    }
    totalWeight += count * weight;
    if (!Number.isSafeInteger(totalWeight)) {
      fail("E_UNSAFE_NUMBER", "Combined step weights exceed the safe integer range.");
    }
    for (let i = 0; i < count; i++) {
      steps.push({ source, payload, weight, structuralIndex: steps.length });
    }
  }

  for (const term of list.terms) {
    if (term.kind === "Elongate") {
      if (!previous) fail("E_LEADING_ELONGATION", "'_' needs a preceding step.");
      previous.weight++;
    } else if (term.kind === "BareReplicate") {
      if (!previous) fail("E_LEADING_REPLICATE", "'!' needs a preceding step.");
      emit(previous); // Keep the template for the new copy and any following "_".
    } else {
      if (previous) emit(previous);
      previous = template(term);
    }
  }
  if (previous) emit(previous);
  return steps;
}
