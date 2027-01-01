import { expect, test } from "bun:test";
import { compile } from "../src/compile/compile";
import { Frac } from "../src/fraction";
import { MiniParseError } from "../src/parser/errors";
import { parseAst } from "../src/parser/parser";
import { span } from "../src/span";

function read(source: string) {
  const ast = parseAst(source);
  if (!ast.ok) throw new MiniParseError(ast.issues);
  return compile(ast.value);
}

test("adjacent rates compose exactly, including patterned factors", () => {
  const window = span(0, 2);
  expect(read("x*2.75/2.75")(window)).toEqual(read("x")(window));
  expect(read("x/2*4")(window)).toEqual(read("x*2")(window));
  expect(read("x*<2 3>/[4 1]")(window)).toEqual(read("x*<2 3>")(window));
});

test("Euclidean pulses squeeze the full operand and preserve postfix order", () => {
  const window = span(0, 1);
  expect(read("[a b](1,2)")(window)).toEqual(read("[a b] ~")(window));
  expect(read("x*2(1,2)")(window)).toEqual(read("x x ~ ~")(window));
  expect(read("x(1,2)*2")(window)).toEqual(read("x ~ x ~")(window));
});

test("patterned Euclidean arguments are sampled at cycle midpoints", () => {
  const hits = read("x(<1 2>,[3 4],<0 1>)")(span(0, 2));
  expect(hits.map((h) => h.whole?.begin)).toEqual([Frac(0), Frac(5, 4), Frac(7, 4)]);
});

test("invalid sampled arguments fail with typed diagnostics", () => {
  for (const source of ["x*<0 1>", "x/[2 0]", "x(<.5 1>,4)", "x(<5 1>,4)", "x(1,<0 2>)"]) {
    expect(() => read(source)(span(0, 1))).toThrow(MiniParseError);
  }
});

test("degradation rolls independently for simultaneous voices, never per query fragment", () => {
  const p = read("[a,b]?");
  let splitVoices = false;
  for (let c = -8; c < 8; c++) {
    const full = p(span(c, c + 1));
    if (full.length === 1) splitVoices = true;
    const slice = span(c + 0.25, c + 0.5);
    expect(p(slice)).toEqual(full.map((h) => ({ ...h, part: slice })));
  }
  expect(splitVoices).toBe(true);
});
