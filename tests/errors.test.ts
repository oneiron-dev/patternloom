import { expect, test } from "bun:test";
import { Diagnostics, fail, MiniParseError } from "../src/parser/errors";

test("diagnostics retain UTF-16 offsets and handle CR, LF and CRLF", () => {
  const diagnostics = new Diagnostics("a\r\nb\rc\n🎶 a@1.5");
  diagnostics.report("E_WEIGHT_INTEGER", { start: 12, end: 15 }, "Invalid weight.", [
    "positive integer weight",
  ]);
  expect(diagnostics.result(null)).toEqual({
    ok: false,
    issues: [
      {
        code: "E_WEIGHT_INTEGER",
        severity: "error",
        message: "Invalid weight.",
        position: { offset: 12, line: 4, column: 6 },
        length: 3,
        found: "1.5",
        expected: [{ kind: "value", label: "positive integer weight" }],
      },
    ],
  });
});

test("an EOF diagnostic points back to the opening bracket", () => {
  const diagnostics = new Diagnostics("[bd");
  const related = [{ message: "Opened here", position: diagnostics.position(0) }];
  diagnostics.report(
    "E_UNCLOSED_BRACKET",
    { start: 3, end: 3 },
    "Unclosed group.",
    [{ kind: "token", label: "]" }],
    { related, hint: "Close the group." },
  );
  const result = diagnostics.result(null);
  if (result.ok) throw new Error("Expected a parse issue.");
  expect(result.issues[0]).toMatchObject({
    length: 0,
    position: { offset: 3, line: 1, column: 4 },
    expected: [{ kind: "token", label: "]" }],
    related: [{ message: "Opened here", position: { offset: 0, line: 1, column: 1 } }],
    hint: "Close the group.",
  });
  const error = new MiniParseError(result.issues);
  expect(error).toBeInstanceOf(Error);
  expect(error.name).toBe("MiniParseError");
  expect(error.message).toContain("Unclosed group.");
  expect(error.issues).toEqual(result.issues);
});

test("empty groups warn by default and fail in strict mode", () => {
  for (const strict of [true, false]) {
    const diagnostics = new Diagnostics("[]", { strict });
    diagnostics.report("W_EMPTY_GROUP", { start: 0, end: 2 }, "Empty group.");
    const result = diagnostics.result(42);
    expect(result.ok).toBe(!strict);
    if (result.ok) {
      expect(result.value).toBe(42);
      expect(result.warnings[0]?.severity).toBe("warning");
    } else {
      expect(result.issues[0]?.severity).toBe("error");
    }
  }
});

test("a warning cannot hide an error at the issue limit", () => {
  const diagnostics = new Diagnostics("[] @ @", { maxIssues: 1 });
  diagnostics.report("W_EMPTY_GROUP", { start: 0, end: 2 }, "Empty group.");
  expect(diagnostics.full).toBe(false);
  diagnostics.report("E_UNEXPECTED_TOKEN", { start: 3, end: 4 }, "Unexpected @.");
  expect(diagnostics.full).toBe(true);
  diagnostics.report("E_UNEXPECTED_TOKEN", { start: 5, end: 6 }, "Unexpected @.");
  const result = diagnostics.result(null);
  if (result.ok) throw new Error("Expected a parse issue.");
  expect(result.issues).toHaveLength(1);
  expect(result.issues[0]?.position.offset).toBe(3);
});

test("runtime coercion errors carry the same issue shape", () => {
  try {
    fail("E_BOOLEAN_COERCION", "Expected a boolean.");
  } catch (error) {
    if (!(error instanceof MiniParseError)) throw error;
    expect(error.issues[0]).toMatchObject({
      code: "E_BOOLEAN_COERCION",
      message: "Expected a boolean.",
      severity: "error",
      expected: [],
    });
    return;
  }
  throw new Error("Expected a MiniParseError.");
});
