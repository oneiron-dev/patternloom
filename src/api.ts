import { compile } from "./compile/compile";
import type { MiniValue } from "./parser/ast";
import { MiniParseError, type ParseIssue, type ParseOptions, type ParseResult } from "./parser/errors";
import { parseAst } from "./parser/parser";
import { pattern } from "./pattern/core";
import type { PatternOf } from "./types";

export function parseResult(input: string, options?: ParseOptions): ParseResult<PatternOf<MiniValue>> {
  const result = parseAst(input, options);
  if (!result.ok) return result;
  try {
    return {
      ok: true,
      value: pattern(compile(result.value)),
      ast: result.value,
      warnings: result.warnings,
    };
  } catch (error) {
    if (error instanceof MiniParseError) return { ok: false, issues: error.issues };
    throw error;
  }
}

export function parse(input: string, options?: ParseOptions): PatternOf<MiniValue> {
  const result = parseResult(input, options);
  if (!result.ok) throw new MiniParseError(result.issues);
  return result.value;
}

export function lint(input: string, options?: ParseOptions): ParseIssue[] {
  const result = parseResult(input, options);
  return result.ok ? result.warnings : result.issues;
}
