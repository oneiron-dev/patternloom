import { decimal, Frac, type Fraction } from "../fraction.js";
import type {
  AstAlternation,
  AstChoice,
  AstDotGroup,
  AstEuArg,
  AstFactor,
  AstOpChain,
  AstPostfix,
  AstPrimary,
  AstRoot,
  AstStack,
  AstStepList,
  AstSubgroup,
  AstTerm,
} from "./ast.js";
import { Diagnostics, type ParseOptions, type ParseResult } from "./errors.js";
import { scan } from "./scanner.js";
import type { Token } from "./tokens.js";

type Marker = { id: number; start: number };
type EuRole = "pulses" | "steps" | "rotation";
type NumericRole = EuRole | "speed" | "polymeter";
const closers = new Set(["]", ">", "}", ")"]);
const separators = new Set(["", ".", ",", "|"]);
const operators = new Set(["*", "/", "@", "!", "?", "("]);
const unsigned = /^\d+$/;

/** Keep recursion, bigint construction, and the token buffer bounded for live input. */
const maxLength = 1_048_576;
const maxNesting = 128;
const maxOperators = 256;
const maxDigits = 512;

export function parseAst(input: string, options: ParseOptions = {}): ParseResult<AstRoot> {
  const diagnostics = new Diagnostics(input.slice(0, maxLength), options);
  const tokens = scan(input.length > maxLength ? "" : input);
  if (input.length > maxLength) {
    diagnostics.report(
      "E_LIMIT_EXCEEDED",
      { start: maxLength, end: maxLength },
      `Pattern exceeds ${maxLength} UTF-16 code units.`,
    );
  }
  const root = new Parser(input, tokens, diagnostics, options.strict).parse();
  return diagnostics.result(root);
}

class Parser {
  private index = 0;
  private nextId = 0;
  private depth = 0;
  private operatorDepth = 0;
  private role?: NumericRole;

  constructor(
    private readonly source: string,
    private readonly tokens: Token[],
    private readonly diagnostics: Diagnostics,
    private readonly strict = false,
  ) {}

  private get current(): Token {
    return this.diagnostics.full ? this.tokens[this.tokens.length - 1] : this.tokens[this.index];
  }

  private get adjacent() {
    return this.index > 0 && this.tokens[this.index - 1].end === this.current.start;
  }

  private take() {
    const token = this.current;
    if (token.kind !== "eof") this.index++;
    return token;
  }

  private accept(raw: string): boolean {
    if (this.current.raw !== raw) return false;
    this.take();
    return true;
  }

  // Allocate before descending, then finish the span after the last child.
  private mark(): Marker {
    const { start, raw } = this.current;
    // Empty sequences attach to the preceding separator, so trailing spaces
    // cannot put their zero-width spans outside the enclosing node.
    const empty = separators.has(raw) || closers.has(raw);
    return { id: this.nextId++, start: empty && this.index ? this.tokens[this.index - 1].end : start };
  }

  private finish({ id, start }: Marker) {
    const end = Math.max(start, this.tokens[this.index - 1]?.end ?? start);
    return { id, span: { start, end } };
  }

  parse(): AstRoot {
    const id = this.nextId++;
    return { kind: "Root", id, span: { start: 0, end: this.source.length }, sequence: this.sequence() };
  }

  private sequence(): AstChoice {
    const mark = this.mark();
    const alternatives = [this.stack()];
    while (this.accept("|")) alternatives.push(this.stack());
    return { kind: "Choice", ...this.finish(mark), alternatives };
  }

  private stack(): AstStack {
    const mark = this.mark();
    const layers = [this.dotGroup()];
    while (this.accept(",")) layers.push(this.dotGroup());
    return { kind: "Stack", ...this.finish(mark), layers };
  }

  private dotGroup(): AstDotGroup {
    const mark = this.mark();
    const groups = [this.stepList()];
    while (this.current.raw === ".") {
      const dot = this.take();
      if (
        !/[ \r\n\t]/.test(this.source.charAt(dot.start - 1)) ||
        !/[ \r\n\t]/.test(this.source.charAt(dot.end))
      ) {
        this.diagnostics.report(
          "E_DOT_REQUIRES_WHITESPACE",
          dot,
          "Group with a dot surrounded by whitespace.",
          ["space . space"],
        );
      } else if (this.strict) {
        this.diagnostics.report("W_TIDAL_ONLY_DOT_GROUP", dot, "Dot grouping is a Tidal extension.");
      }
      groups.push(this.stepList());
    }
    return { kind: "DotGroup", ...this.finish(mark), groups };
  }

  private stepList(): AstStepList {
    const mark = this.mark();
    const terms: AstTerm[] = [];
    // On a malformed term consume at least its first token, then resume at
    // the next step or hand separators and matching brackets to the caller.
    while (!separators.has(this.current.raw)) {
      const token = this.current;
      if (this.depth && closers.has(token.raw)) break;
      if (token.raw === "!" || token.raw === "_") {
        const start = this.mark();
        this.take();
        const repeat = token.raw === "!";
        if (repeat && this.adjacent && this.current.kind === "number") {
          this.diagnostics.report(
            "E_UNEXPECTED_TOKEN",
            token,
            "Attach a counted repeat directly to its step.",
            ["step!count"],
          );
        } else if (!terms.length) {
          this.diagnostics.report(
            repeat ? "E_LEADING_REPLICATE" : "E_LEADING_ELONGATION",
            token,
            `'${token.raw}' needs a preceding step.`,
            [{ kind: "rule", label: `term before ${token.raw}` }],
          );
        } else {
          terms.push({ kind: repeat ? "BareReplicate" : "Elongate", ...this.finish(start) });
        }
      } else {
        const term = this.chain();
        if (term) terms.push(term);
      }
    }
    return { kind: "StepList", ...this.finish(mark), terms };
  }

  private chain(): AstOpChain | undefined {
    const mark = this.mark();
    const siblingDepth = this.operatorDepth;
    this.operatorDepth = 0;
    const primary = this.primary();
    const postfixes: AstPostfix[] = [];
    while (primary && this.adjacent && operators.has(this.current.raw)) {
      if (this.current.raw === "!") {
        const next = this.tokens[this.index + 1];
        if (
          next.start !== this.current.end ||
          (next.kind !== "number" && next.raw !== "[" && next.raw !== "<")
        )
          break;
      }
      const postfix = this.postfix();
      if (!postfix) break;
      postfixes.push(postfix);
      // Nested groups also contribute to the eventual query call depth.
      if (++this.operatorDepth > maxOperators) {
        this.diagnostics.report(
          "E_LIMIT_EXCEEDED",
          postfix.span,
          `More than ${maxOperators} nested postfix operators.`,
        );
        this.index = this.tokens.length - 1;
        break;
      }
    }
    this.operatorDepth = Math.max(siblingDepth, this.operatorDepth);
    if (primary) return { kind: "OpChain", ...this.finish(mark), primary, postfixes };
  }

  private primary(): AstPrimary | undefined {
    const mark = this.mark();
    const adjacent = this.adjacent;
    const previous = this.tokens[this.index - 1];
    const token = this.take();
    const { raw } = token;
    if (raw === "-" || raw === "~") return { kind: "Rest", spelling: raw, ...this.finish(mark) };
    if (raw === "[" || raw === "<" || raw === "{") {
      const sequence = this.group(token, this.role);
      if (raw === "[") return { kind: "Subgroup", sequence, ...this.finish(mark) };
      if (raw === "<") return { kind: "Alternation", sequence, ...this.finish(mark) };
      const stepsPerCycle = this.adjacent && this.accept("%") ? this.factor("%") : undefined;
      return {
        kind: "Polymeter",
        sequence,
        ...this.finish(mark),
        ...(stepsPerCycle && { stepsPerCycle }),
      };
    }
    if (token.kind !== "word" && token.kind !== "number") {
      this.diagnostics.report(
        token.kind === "invalid" ? "E_INVALID_WORD_CHARACTER" : "E_UNEXPECTED_TOKEN",
        token,
        `Unexpected '${raw}' at the start of a step.`,
        [{ kind: "rule", label: "step" }],
      );
      return;
    }
    if (adjacent && (previous.kind === "word" || previous.kind === "number") && raw.startsWith(".")) {
      this.diagnostics.report(
        "E_DOT_REQUIRES_WHITESPACE",
        token,
        "Separate decimal values with whitespace.",
        ["whitespace"],
      );
    }
    // Numeric drum-machine names such as 808:4 are also sample banks.
    if ((token.kind === "word" || unsigned.test(raw)) && this.adjacent && this.accept(":")) {
      const index = this.current;
      if (!this.adjacent || !unsigned.test(index.raw)) {
        this.diagnostics.report(
          index.kind === "eof" ? "E_UNEXPECTED_EOF" : "E_UNEXPECTED_TOKEN",
          index,
          "Expected a sample index directly after ':'.",
          ["non-negative integer index"],
        );
        return;
      }
      this.take();
      const meta = this.finish(mark);
      if (this.role) this.nonNumeric(token);
      return {
        kind: "Atom",
        ...meta,
        token: {
          kind: "SampleIndex",
          name: raw,
          index: this.integer(index),
          raw: this.source.slice(token.start, index.end),
        },
      };
    }
    if (token.kind === "word") {
      if (this.role) this.nonNumeric(token);
      return { kind: "Atom", ...this.finish(mark), token: { kind: "Word", raw } };
    }
    const value = this.number(token);
    if (this.role) this.validate(token, value, this.role);
    return { kind: "Atom", ...this.finish(mark), token: { kind: "Number", raw, value } };
  }

  private group(open: Token, role?: NumericRole): AstChoice {
    const close = open.raw === "[" ? "]" : open.raw === "<" ? ">" : "}";
    const parent = this.role;
    this.role = role;
    if (++this.depth > maxNesting) {
      this.diagnostics.report("E_LIMIT_EXCEEDED", open, `Groups may nest at most ${maxNesting} levels.`);
      this.index = this.tokens.length - 1;
    }
    const empty = this.current.raw === close;
    const sequence = this.sequence();
    this.close(open, close);
    if (empty)
      this.diagnostics.report(
        "W_EMPTY_GROUP",
        { start: open.start, end: this.tokens[this.index - 1].end },
        "Empty group produces silence.",
      );
    this.depth--;
    this.role = parent;
    return sequence;
  }

  private close(open: Token, close: string) {
    if (!this.accept(close)) {
      this.diagnostics.report(
        "E_UNCLOSED_BRACKET",
        this.current,
        `Unclosed '${open.raw}' group.`,
        [{ kind: "token", label: close }],
        {
          related: [
            { message: `'${open.raw}' opened here`, position: this.diagnostics.position(open.start) },
          ],
        },
      );
    }
  }

  private postfix(): AstPostfix | undefined {
    const mark = this.mark();
    const op = this.take();
    if (op.raw === "(") return this.euclid(mark, op);
    if (op.raw === "*" || op.raw === "/") {
      const factor = this.factor(op.raw);
      if (factor) return { kind: op.raw === "*" ? "Fast" : "Slow", factor, ...this.finish(mark) };
      return;
    }
    const arg = this.current;
    if (op.raw === "?") {
      let probability = Frac(1, 2);
      if (this.adjacent && arg.kind === "number") {
        this.take();
        probability = this.number(arg);
        if (!/^(?:0|0?\.\d+|1(?:\.0+)?)$/.test(arg.raw)) {
          this.diagnostics.report("E_PROBABILITY_RANGE", arg, "Probability must be in [0,1].", [
            "0 to 1",
          ]);
        }
      }
      return { kind: "Degrade", probability, ...this.finish(mark) };
    }
    if (!this.adjacent || arg.kind === "eof") {
      this.missing(op.raw);
      return;
    }
    if (arg.kind === "number") this.take();
    if (op.raw === "@") {
      if (!unsigned.test(arg.raw)) {
        this.diagnostics.report(
          "E_WEIGHT_INTEGER",
          arg,
          "Weight '@' expects a positive integer.",
          ["positive integer weight"],
          { hint: "Use '@2' or explicit grouping instead of a fractional weight." },
        );
        return;
      }
      const weight = this.integer(arg);
      if (weight === 0)
        this.diagnostics.report("E_WEIGHT_POSITIVE", arg, "Weight must be positive.", ["integer >= 1"]);
      return { kind: "Weight", weight, ...this.finish(mark) };
    }
    if (!/^-?\d+$/.test(arg.raw)) {
      this.diagnostics.report("E_REPLICATE_INTEGER", arg, "Repeat count must be an integer.", [
        "integer count",
      ]);
      return;
    }
    const count = this.integer(arg);
    if (arg.raw.startsWith("-"))
      this.diagnostics.report("E_REPLICATE_NONNEGATIVE", arg, "Repeat count must be non-negative.", [
        "integer >= 0",
      ]);
    return { kind: "Replicate", count, ...this.finish(mark) };
  }

  private factor(operator: string): AstFactor | undefined {
    const mark = this.mark();
    const role = operator === "%" ? "polymeter" : "speed";
    const arg = this.current;
    if (this.adjacent && arg.kind === "number") {
      this.take();
      const value = this.number(arg);
      this.validate(arg, value, role);
      return { kind: "NumberFactor", ...this.finish(mark), raw: arg.raw, value };
    }
    if (this.adjacent && (arg.raw === "[" || arg.raw === "<")) {
      if (operator === "/" && this.strict)
        this.diagnostics.report("W_PATTERNED_SLOW_EXTENSION", arg, "Patterned slow is an extension.");
      const value = this.argumentGroup(role);
      return value.kind === "Subgroup"
        ? { kind: "SubgroupFactor", ...this.finish(mark), subgroup: value }
        : { kind: "AlternationFactor", ...this.finish(mark), alternation: value };
    }
    this.missing(operator);
  }

  private argumentGroup(role: NumericRole): AstSubgroup | AstAlternation {
    const mark = this.mark();
    const open = this.take();
    const sequence = this.group(open, role);
    return { kind: open.raw === "[" ? "Subgroup" : "Alternation", ...this.finish(mark), sequence };
  }

  private euclid(mark: Marker, open: Token): AstPostfix | undefined {
    const pulses = this.euArg("pulses");
    if (!this.accept(",")) {
      if (this.current.kind === "eof" || (closers.has(this.current.raw) && this.current.raw !== ")")) {
        this.close(open, ")");
      } else {
        this.diagnostics.report(
          "E_UNEXPECTED_TOKEN",
          this.current,
          "Expected ',' before Euclidean step count.",
          [{ kind: "token", label: "," }],
        );
        this.accept(")");
      }
      return;
    }
    const steps = this.euArg("steps");
    const rotation = this.accept(",") ? this.euArg("rotation") : undefined;
    if (this.current.raw === ",") {
      this.diagnostics.report(
        "E_UNEXPECTED_TOKEN",
        this.current,
        "Euclidean rhythms accept two or three arguments.",
        [{ kind: "token", label: ")" }],
      );
      while (this.current.kind !== "eof" && !closers.has(this.current.raw)) this.take();
    }
    this.close(open, ")");
    if (!pulses || !steps) return;
    if (
      pulses.kind === "IntEuArg" &&
      steps.kind === "IntEuArg" &&
      steps.value > 0 &&
      pulses.value > steps.value
    ) {
      this.diagnostics.report(
        "E_EUCLID_PULSES_RANGE",
        pulses.span,
        "Euclidean pulse count exceeds step count.",
        [`0 to ${steps.value}`],
      );
    }
    return { kind: "Euclid", ...this.finish(mark), pulses, steps, ...(rotation && { rotation }) };
  }

  private euArg(role: EuRole): AstEuArg | undefined {
    const mark = this.mark();
    const token = this.current;
    // Let close() report a missing ')' with the matching opener location.
    if (token.kind === "eof" || (closers.has(token.raw) && token.raw !== ")")) return;
    if (token.raw === "[" || token.raw === "<") {
      const value = this.argumentGroup(role);
      return value.kind === "Subgroup"
        ? { kind: "SubgroupEuArg", ...this.finish(mark), subgroup: value }
        : { kind: "AlternationEuArg", ...this.finish(mark), alternation: value };
    }
    if (token.kind !== "number") {
      this.diagnostics.report("E_EUCLID_ARG_INTEGER", token, `Expected Euclidean ${role}.`, [
        "integer or pattern",
      ]);
      return;
    }
    this.take();
    const value = this.number(token);
    this.validate(token, value, role);
    return { kind: "IntEuArg", ...this.finish(mark), raw: token.raw, value: value.toNumber() };
  }

  private missing(operator: string) {
    this.diagnostics.report(
      "E_EMPTY_OPERATOR_ARGUMENT",
      this.current,
      `Expected a value directly after '${operator}'.`,
      ["operator argument"],
    );
  }

  private nonNumeric(token: Token) {
    this.diagnostics.report("E_NUMERIC_COERCION", token, "Operator patterns require numeric values.", [
      "number",
    ]);
  }

  private integer(token: Token): number {
    const n = Number(token.raw);
    if (!Number.isSafeInteger(n))
      this.diagnostics.report("E_UNSAFE_NUMBER", token, "Integer exceeds the safe number range.", [
        "safe integer",
      ]);
    return n;
  }

  private number(token: Token): Fraction {
    if (token.raw.length > maxDigits) {
      this.diagnostics.report("E_LIMIT_EXCEEDED", token, "Number is too long.");
      return Frac(0);
    }
    const exact = decimal(token.raw);
    const n = exact.toNumber();
    if (!Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER || !Frac(n).equals(exact)) {
      this.diagnostics.report(
        "E_UNSAFE_NUMBER",
        token,
        "This literal would lose precision as a number.",
        ["safe number"],
      );
    }
    return exact;
  }

  // Apply the same scalar constraints to values inside patterned arguments.
  private validate(token: Token, value: Fraction, role: NumericRole) {
    if (role === "speed") {
      if (value.n <= 0n)
        this.diagnostics.report("E_FACTOR_POSITIVE", token, "Speed factors must be positive.", [
          "positive factor",
        ]);
    } else if (role === "polymeter") {
      if (value.n <= 0n || value.d !== 1n)
        this.diagnostics.report(
          "E_POLYMETER_STEPS_POSITIVE",
          token,
          "Polymeter requires a positive integer step count.",
          ["positive integer"],
        );
    } else if (token.raw.includes(".")) {
      this.diagnostics.report("E_EUCLID_ARG_INTEGER", token, "Euclidean arguments must be integers.", [
        "integer",
      ]);
    } else if (role === "steps" && value.n <= 0n) {
      this.diagnostics.report("E_EUCLID_STEPS_POSITIVE", token, "Euclidean steps must be positive.", [
        "positive integer",
      ]);
    } else if (role === "pulses" && value.n < 0n) {
      this.diagnostics.report("E_EUCLID_PULSES_RANGE", token, "Euclidean pulses cannot be negative.", [
        "integer >= 0",
      ]);
    }
  }
}
