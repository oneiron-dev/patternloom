import type { AstRoot, SrcSpan } from "./ast.js";

export type ParseIssueCode =
  | "E_UNEXPECTED_TOKEN"
  | "E_UNEXPECTED_EOF"
  | "E_UNCLOSED_BRACKET"
  | "E_EMPTY_OPERATOR_ARGUMENT"
  | "E_DOT_REQUIRES_WHITESPACE"
  | "E_INVALID_WORD_CHARACTER"
  | "E_LEADING_ELONGATION"
  | "E_LEADING_REPLICATE"
  | "E_WEIGHT_INTEGER"
  | "E_WEIGHT_POSITIVE"
  | "E_REPLICATE_INTEGER"
  | "E_REPLICATE_NONNEGATIVE"
  | "E_EUCLID_ARG_INTEGER"
  | "E_EUCLID_STEPS_POSITIVE"
  | "E_EUCLID_PULSES_RANGE"
  | "E_PROBABILITY_RANGE"
  | "E_FACTOR_POSITIVE"
  | "E_POLYMETER_STEPS_POSITIVE"
  | "E_NUMERIC_COERCION"
  | "E_BOOLEAN_COERCION"
  | "E_STRING_COERCION"
  | "E_UNKNOWN_SCALE"
  | "E_CONTROL_REQUIRED"
  | "E_UNSAFE_NUMBER"
  | "E_LIMIT_EXCEEDED"
  | "W_EMPTY_GROUP"
  | "W_TIDAL_ONLY_DOT_GROUP"
  | "W_PATTERNED_SLOW_EXTENSION";

export interface SourcePosition {
  /** Zero-based UTF-16 offset. Lines and UTF-16 columns start at one. */
  offset: number;
  line: number;
  column: number;
}

export interface ExpectedItem {
  kind: "token" | "rule" | "value" | "oneOf";
  label: string;
  literal?: string;
}

export interface ParseIssue {
  code: ParseIssueCode;
  severity: "error" | "warning";
  message: string;
  position: SourcePosition;
  length: number;
  expected: ExpectedItem[];
  found?: string;
  hint?: string;
  related?: { message: string; position: SourcePosition }[];
}

export interface ParseOptions {
  /** Treat empty groups as errors. */
  strict?: boolean;
  /** Defaults to 20. Errors take priority over warnings. */
  maxIssues?: number;
}

export type ParseResult<T> =
  { ok: true; value: T; ast?: AstRoot; warnings: ParseIssue[] } | { ok: false; issues: ParseIssue[] };

export class MiniParseError extends Error {
  readonly name = "MiniParseError";

  constructor(readonly issues: ParseIssue[]) {
    super(issues[0]?.message ?? "Invalid mini-notation.");
  }
}

/** Programmatic arguments have no source span. */
export function fail(code: ParseIssueCode, message: string): never {
  throw new MiniParseError([
    {
      code,
      severity: "error",
      message,
      position: { offset: 0, line: 1, column: 1 },
      length: 0,
      expected: [],
    },
  ]);
}

/** One collector per parse. A full warning list cannot stop syntax checking. */
export class Diagnostics {
  private readonly errors: ParseIssue[] = [];
  private readonly warnings: ParseIssue[] = [];
  private readonly limit: number;
  private lineStarts?: number[];

  constructor(
    private readonly source: string,
    private readonly options: ParseOptions = {},
  ) {
    const { maxIssues = 20 } = options;
    this.limit = Number.isFinite(maxIssues) ? Math.max(1, Math.floor(maxIssues)) : 20;
  }

  get full(): boolean {
    return this.errors.length >= this.limit;
  }

  position(offset: number): SourcePosition {
    // Build the index only when a diagnostic needs a source location.
    if (!this.lineStarts) {
      this.lineStarts = [0];
      const newline = /\r\n?|\n/g;
      while (newline.test(this.source)) this.lineStarts.push(newline.lastIndex);
    }
    let lo = 0;
    let hi = this.lineStarts.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (this.lineStarts[mid] <= offset) lo = mid;
      else hi = mid;
    }
    return { offset, line: lo + 1, column: offset - this.lineStarts[lo] + 1 };
  }

  report(
    code: ParseIssueCode,
    { start, end }: SrcSpan,
    message: string,
    expected: (string | ExpectedItem)[] = [],
    extras: Pick<ParseIssue, "hint" | "related"> = {},
  ): void {
    const warn = code.startsWith("W_") && !(this.options.strict && code === "W_EMPTY_GROUP");
    const issues = warn ? this.warnings : this.errors;
    if (issues.length >= this.limit) return;
    issues.push({
      code,
      severity: warn ? "warning" : "error",
      message,
      position: this.position(start),
      length: end - start,
      expected: expected.map((item) =>
        typeof item === "string" ? { kind: "value", label: item } : item,
      ),
      ...(end > start ? { found: this.source.slice(start, end) } : {}),
      ...extras,
    });
  }

  result<T>(value: T): ParseResult<T> {
    if (this.errors.length) {
      return { ok: false, issues: this.errors.concat(this.warnings).slice(0, this.limit) };
    }
    return { ok: true, value, warnings: this.warnings };
  }
}
