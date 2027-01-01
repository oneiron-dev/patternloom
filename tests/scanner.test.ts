import { expect, test } from "bun:test";
import { scan } from "../src/parser/scanner";

test("scanner preserves gaps, UTF-16 offsets and the end of input", () => {
  expect(scan(" \ta\r\n.  😺b ")).toEqual([
    { kind: "word", raw: "a", start: 2, end: 3 },
    { kind: "symbol", raw: ".", start: 5, end: 6 },
    { kind: "invalid", raw: "😺", start: 8, end: 10 },
    { kind: "word", raw: "b", start: 10, end: 11 },
    { kind: "eof", raw: "", start: 12, end: 12 },
  ]);
  expect(scan("")).toEqual([{ kind: "eof", raw: "", start: 0, end: 0 }]);
});

test("numbers take a leading dash only before a digit, and a dot only before decimals", () => {
  expect(scan("- -2 -0.25 -.5 a.b 3. 2.75").map((t) => [t.kind, t.raw])).toEqual([
    ["symbol", "-"],
    ["number", "-2"],
    ["number", "-0.25"],
    ["symbol", "-"],
    ["number", ".5"],
    ["word", "a"],
    ["symbol", "."],
    ["word", "b"],
    ["number", "3"],
    ["symbol", "."],
    ["number", "2.75"],
    ["eof", ""],
  ]);
});

test("words include octaves and sharps but stop at operators", () => {
  const symbols = "[]<>{}(),|*/!@?_%:~.-";
  expect(scan("F#4a:3*<2 4>?.25").map((t) => t.raw)).toEqual([
    "F#4a",
    ":",
    "3",
    "*",
    "<",
    "2",
    "4",
    ">",
    "?",
    ".25",
    "",
  ]);
  expect(
    scan(symbols)
      .slice(0, -1)
      .map((t) => [t.kind, t.raw]),
  ).toEqual([...symbols].map((raw) => ["symbol", raw]));
  expect(scan("#+é\u00a0").map((t) => t.kind)).toEqual([
    "invalid",
    "invalid",
    "invalid",
    "invalid",
    "eof",
  ]);
});
