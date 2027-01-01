import { expect, test } from "bun:test";
import { compile } from "../src/compile/compile";
import { Frac } from "../src/fraction";
import { MiniParseError } from "../src/parser/errors";
import { parseAst } from "../src/parser/parser";
import { hasOnset, span } from "../src/span";

function lower(source: string) {
  const ast = parseAst(source);
  if (!ast.ok) throw new MiniParseError(ast.issues);
  return compile(ast.value);
}

function values(source: string, begin = 0, end = 1) {
  return lower(source)(span(begin, end)).map((h) => h.value);
}

test("weighted templates act on enclosing terms and count rests", () => {
  const haps = lower("a!2 _ ~ [b c] !")(span(0, 1));
  expect(haps.map((h) => h.whole?.begin)).toEqual([0, 4, 10, 11, 12, 13].map((i) => Frac(i, 14)));
  expect(values("a!0 b")).toEqual(["b"]);
  expect(lower("~ _ bd")(span(0, 1))[0].whole).toEqual(span(Frac(2, 3), 1));
  expect(values("[] <> {}")).toEqual([]);
});

test("stack order uses clipped part and stable layer order even for identical haps", () => {
  const p = lower("a, b b, c, c");
  expect(p(span(0, 1)).map((h) => h.value)).toEqual(["b", "a", "c", "c", "b"]);
  expect(p(span(0.1, 0.2)).map((h) => h.value)).toEqual(["a", "b", "c", "c"]);
});

test("sample descriptors are fresh on each query", () => {
  const p = lower("bd:3");
  const first = p(span(0, 1))[0].value;
  if (typeof first === "object") first.index = 8;
  expect(p(span(0, 1))[0].value).toEqual({ name: "bd", index: 3 });
});

test("alternation follows the absolute cycle through nested groups and negative time", () => {
  expect(values("[<a b c>]*2", -1, 2)).toEqual(["c", "c", "a", "a", "b", "b"]);
  expect(values("<a b, [c d]>", 0, 2)).toEqual(["a", "b", "c", "d"]);
  expect(values("<a b | c, d>", 0, 2)).toEqual(["a", "b", "c", "d"]);
});

test("polymeter tracks pulse phase across zero and layers with nested steps", () => {
  expect(values("{a b c}%2", -1, 2)).toEqual(["b", "c", "a", "b", "c", "a"]);
  expect(values("{[a b] c, d e f}", 1, 2)).toEqual(["a", "f", "b", "c", "d"]);
  expect(values("{a b c}%<2 4>", 1, 2)).toHaveLength(4);
});

test("slot-anchored slow events can ring over a cycle boundary without retriggering", () => {
  const p = lower("a b/2");
  const whole = span(0.5, 1.5);
  expect(p(span(1, 1.25))).toEqual([
    { value: "a", whole: span(1, 1.5), part: span(1, 1.25) },
    { value: "b", whole, part: span(1, 1.25) },
  ]);
  expect(
    p(span(0, 4))
      .filter((h) => h.value === "b")
      .map((h) => h.whole),
  ).toEqual([whole, span(2.5, 3.5)]);
  expect(
    p(span(1, 1.25))
      .filter(hasOnset)
      .map((h) => h.value),
  ).toEqual(["a"]);
  expect(values("[a b]/2", -2, 2)).toEqual(["a", "b", "a", "b"]);
  expect(lower("bd/2")(span(-1, 0))[0].whole).toEqual(span(-2, 0));
});

test("nested affine transforms neither double-count nor break unisons", () => {
  const window = span(-1, 2);
  expect(lower("[x*2]*2")(window)).toEqual(lower("x*4")(window));
  expect(lower("[x/2]*2")(window)).toEqual(lower("x")(window));
  expect(lower("a [x/2]*2@2 z")(window)).toEqual(lower("a x@2 z")(window));
  expect(lower("[x/2]*2 y")(window)).toEqual(lower("x y")(window));
  expect(lower("x/2, x/2")(span(0, 2))).toHaveLength(2);
});

test("all fragments of a degraded atom share a single random decision", () => {
  const p = lower("[a/2,b/2]*2?");
  for (let c = -4; c < 4; c++) {
    const full = p(span(c, c + 1));
    const part = span(c + 0.6, c + 0.9);
    expect(p(part)).toEqual(full.map((h) => ({ ...h, part })));
  }
});

test("fractional factors stretch or compress exact slot widths and sample the cycle midpoint", () => {
  expect(lower("bd*2.75")(span(0, 1)).map((h) => h.whole?.begin)).toEqual([
    Frac(0),
    Frac(4, 11),
    Frac(8, 11),
  ]);
  expect(lower("bd*.5")(span(0, 2))).toEqual([{ value: "bd", whole: span(0, 2), part: span(0, 2) }]);
  expect(values("bd*[2 3] sd")).toEqual(["bd", "bd", "bd", "sd"]);
  expect(values("bd*<2 3>", 0, 2)).toHaveLength(5);
});

test("query expansion is bounded before allocating enormous pulse vectors", () => {
  for (const source of ["a*999999999", "{a}%999999999", "a(1,999999999)"]) {
    expect(() => lower(source)(span(0, 1))).toThrow(MiniParseError);
  }
});
