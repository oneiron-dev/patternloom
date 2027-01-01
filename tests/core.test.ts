import { expect, test } from "bun:test";
import {
  saw,
  struct,
  Frac,
  pure,
  rev,
  steady,
  queryArc,
  silence,
  span,
  type Pattern,
} from "../src/index";

test("fluent patterns are also bare query functions", () => {
  const p = pure("x");
  const q = span(-0.5, 1.25);
  expect(p(q)).toEqual(p.query(q));
  expect(p(q).map((h) => h.part)).toEqual([span(-0.5, 0), span(0, 1), span(1, 1.25)]);
  expect(queryArc(silence, 0, 1)).toEqual([]);
  expect(queryArc(steady(2), 0, 3)).toEqual([{ value: 2, part: span(0, 3) }]);
  expect(queryArc(p, Frac(1, 7), Frac(1, 7))).toEqual([]);
});
test("queryArc sorts and clips raw callback results without mutating them", () => {
  const whole = span(0, 2);
  const uncut = [
    { value: "b", whole, part: whole },
    { value: "a", whole, part: span(0, 1) },
  ];
  const callback: Pattern<string> = () => uncut;
  expect(queryArc(callback, 0.25, 1.5).map((h) => h.part)).toEqual([span(0.25, 1), span(0.25, 1.5)]);
  expect(uncut[0].part).toEqual(whole);
});

test("bound query functions also work as raw sources", () => {
  expect(
    pure("a")
      .stack(pure("b").query.bind(null))(span(0, 1))
      .map((h) => h.value),
  ).toEqual(["a", "b"]);
});

test("sample anonymous callbacks and mapped stacks at the gate midpoint", () => {
  const bare: Pattern<number> = (q) => saw(q);
  expect(struct("x x", bare)(span(0, 1)).map((h) => h.value)).toEqual([0.25, 0.75]);
  expect(
    saw
      .stack(pure(0))
      .add(1)
      .struct("x x")(span(0, 1))
      .map((h) => h.value),
  ).toEqual([1.25, 1, 1.75, 1]);
});

test("reversed callback and mixed signal sampling stays within the target cycle", () => {
  const bare: Pattern<number> = (q) => saw(q);
  const gate = "x x x x";
  const expected = [0.875, 0.625, 0.375, 0.125];
  expect(queryArc(rev(bare).struct(gate), -1, 0).map((h) => h.value)).toEqual(expected);
  const mixed = saw.stack(pure(0)).add(1).rev().struct(gate);
  expect(queryArc(mixed, 0, 1).map((h) => h.value)).toEqual(expected.flatMap((v) => [1 + v, 1]));
});
