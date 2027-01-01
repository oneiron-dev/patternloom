import { expect, test } from "bun:test";
import {
  Frac,
  type Hap,
  type TimeSpan,
  hasOnset,
  lint,
  MiniParseError,
  n,
  parse,
  queryArc,
  saw,
} from "../src/index";
import ambiguity from "./fixtures/ambiguity-fixtures.json";
import golden from "./fixtures/golden-tests.json";

function rational(text: string) {
  const [num = "", den = "1"] = text.split("/");
  return Frac(BigInt(num), BigInt(den));
}

function bounds([begin = "", end = ""]: string[]) {
  return [rational(begin), rational(end)] as const;
}

function encode({ begin, end }: TimeSpan) {
  return [begin, end].map(({ n, d }) => (d === 1n ? String(n) : `${n}/${d}`));
}

function serialize({ value, whole, part }: Hap<unknown>) {
  return { value, whole: whole && encode(whole), part: encode(part) };
}

for (const { id, input, expectedHaps } of golden.cases) {
  test(id, () => {
    expect(queryArc(parse(input), ...bounds(golden.query)).map(serialize)).toEqual(expectedHaps);
  });
}

for (const fixture of ambiguity.cases) {
  test(fixture.id, () => {
    const { input, expression, expectedHaps, expectedErrors, assertions } = fixture;
    if (expectedErrors) {
      for (const error of expectedErrors) {
        expect(() => parse(error.input)).toThrow(MiniParseError);
        const issues = lint(error.input).filter((issue) => issue.severity === "error");
        expect(
          issues.map(({ code, position, expected }) => ({
            code: String(code),
            position: position.offset,
            expected: expected.map((item) => item.label),
          })),
        ).toEqual([{ code: error.code, position: error.position, expected: error.expected }]);
      }
      return;
    }

    const window = bounds(ambiguity.query);
    if (expression === "saw.segment(4)") {
      // This fixture writes numeric signal values as rational strings.
      expect(queryArc(saw.segment(4), ...window).map(serialize)).toEqual(
        expectedHaps?.map((h) => ({ ...h, value: rational(String(h.value)).toNumber() })),
      );
      return;
    }
    if (expression === 'n("0").scale("C:major").s("piano")') {
      expect(queryArc(n("0").scale("C:major").s("piano"), ...window).map(serialize)).toEqual(
        expectedHaps,
      );
      return;
    }
    if (!input) throw new Error(`Unsupported fixture: ${fixture.id}`);
    const pattern = parse(input);
    const haps = queryArc(pattern, ...window);
    if (expectedHaps) expect(haps.map(serialize)).toEqual(expectedHaps);

    for (const check of assertions ?? []) {
      switch (check.type) {
        case "hapCount":
          if (!("value" in check) || check.value === undefined) throw new Error("Missing hap count");
          expect(haps.length).toBe(check.value);
          break;
        case "allValuesEqualWithinCycle": {
          if (!("cycle" in check) || check.cycle === undefined) throw new Error("Missing cycle");
          const cycle = check.cycle;
          const values = queryArc(pattern, cycle, cycle + 1).map((h) => h.value);
          expect(new Set(values).size).toBe(1);
          break;
        }
        case "stableAcrossRepeatedQueries":
          expect(queryArc(pattern, ...window).map(serialize)).toEqual(haps.map(serialize));
          break;
        case "granularityFree": {
          if (!check.fullQuery || !check.splitQueries) throw new Error("Missing query ranges");
          const onsets = (range: string[]) =>
            queryArc(pattern, ...bounds(range))
              .filter(hasOnset)
              .map(({ value, whole }) => ({ value, whole: whole && encode(whole) }));
          expect(check.splitQueries.flatMap(onsets)).toEqual(onsets(check.fullQuery));
          break;
        }
        case "independentNodeStreams": {
          // Vary only the first probability so later AST node IDs remain stable.
          const second = (source: string) =>
            queryArc(parse(source), 0, 64)
              .filter((h) => h.value === "b")
              .map(serialize);
          const baseline = second(input);
          expect(baseline.length).toBeGreaterThan(0);
          expect(baseline.length).toBeLessThan(64);
          for (const p of ["?0", "?1"]) expect(second(input.replace("?0.5", p))).toEqual(baseline);
          break;
        }
        default:
          throw new Error(`Unsupported assertion: ${check.type}`);
      }
    }
  });
}
