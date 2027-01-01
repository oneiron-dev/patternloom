import type { Fraction } from "../fraction.js";

export type MiniValue = string | number | { name: string; index: number };

/** UTF-16 source offsets, with an exclusive end. */
export interface SrcSpan {
  start: number;
  end: number;
}

export interface AstBase {
  kind: string;
  span: SrcSpan;
  /** Preorder index, assigned at parse time for stable random streams. */
  id: number;
}

export interface AstRoot extends AstBase {
  kind: "Root";
  sequence: AstSequence;
}

export type AstSequence = AstChoice;

export interface AstChoice extends AstBase {
  kind: "Choice";
  alternatives: AstStack[];
}

export interface AstStack extends AstBase {
  kind: "Stack";
  layers: AstDotGroup[];
}

export interface AstDotGroup extends AstBase {
  kind: "DotGroup";
  groups: AstStepList[];
}

export interface AstStepList extends AstBase {
  kind: "StepList";
  terms: AstTerm[];
}

export type AstTerm = AstBareReplicate | AstElongate | AstOpChain;

export interface AstBareReplicate extends AstBase {
  kind: "BareReplicate";
}
export interface AstElongate extends AstBase {
  kind: "Elongate";
}

export interface AstOpChain extends AstBase {
  kind: "OpChain";
  primary: AstPrimary;
  postfixes: AstPostfix[];
}

export type AstPrimary = AstAtom | AstRest | AstSubgroup | AstAlternation | AstPolymeter;

export interface AstRest extends AstBase {
  kind: "Rest";
  spelling: "~" | "-";
}

export interface AstAtom extends AstBase {
  kind: "Atom";
  token: WordToken | NumberToken | SampleIndexToken;
}

export interface WordToken {
  kind: "Word";
  raw: string;
}
export interface NumberToken {
  kind: "Number";
  raw: string;
  value: Fraction;
}
export interface SampleIndexToken {
  kind: "SampleIndex";
  raw: string;
  name: string;
  index: number;
}

export interface AstSubgroup extends AstBase {
  kind: "Subgroup";
  sequence: AstSequence;
}

export interface AstAlternation extends AstBase {
  kind: "Alternation";
  sequence: AstSequence;
}

export interface AstPolymeter extends AstBase {
  kind: "Polymeter";
  sequence: AstSequence;
  stepsPerCycle?: AstFactor;
}

type NodeMeta = Pick<AstBase, "id" | "span">;

export type AstPostfix = NodeMeta &
  (
    | { kind: "Fast"; factor: AstFactor }
    | { kind: "Slow"; factor: AstFactor }
    | { kind: "Replicate"; count: number }
    | { kind: "Weight"; weight: number }
    | { kind: "Euclid"; pulses: AstEuArg; steps: AstEuArg; rotation?: AstEuArg }
    | { kind: "Degrade"; probability: Fraction }
  );

export type AstFactor = NodeMeta &
  (
    | { kind: "NumberFactor"; value: Fraction; raw: string }
    | { kind: "SubgroupFactor"; subgroup: AstSubgroup }
    | { kind: "AlternationFactor"; alternation: AstAlternation }
  );

export type AstEuArg = NodeMeta &
  (
    | { kind: "IntEuArg"; value: number; raw: string }
    | { kind: "SubgroupEuArg"; subgroup: AstSubgroup }
    | { kind: "AlternationEuArg"; alternation: AstAlternation }
  );
