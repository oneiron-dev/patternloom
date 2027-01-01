import { expect, test } from "bun:test";
import {
  type AstDotGroup,
  type AstSequence,
  type AstStack,
  type AstStepList,
  type AstTerm,
  Frac,
  type Fraction,
  type Hap,
  hasOnset,
  lint,
  MiniParseError,
  parse,
  parseAst,
  parseResult,
  pure,
  queryArc,
  sect,
  span,
  type TimeSpan,
} from "../src/index";

// Each test gets its own reproducible stream, independent of the library RNG.
function integers(seed: number) {
  return (limit: number) => {
    seed = (seed * 16807) % 2147483647;
    return seed % limit;
  };
}

function* notations() {
  const int = integers(76543);
  const pick = (...xs: string[]) => xs[int(xs.length)];
  function sequence(depth: number): string {
    return Array.from({ length: 1 + int(4) }, () => {
      let atom = pick("c#4", "hh:2", "~", "-", "-2", ".5", "bd", "sd");
      if (depth && !int(4)) {
        const inner = sequence(depth - 1);
        atom = pick(`[${inner}]`, `<${inner}>`, `{${inner}, x y}%3`);
      }
      const rate = pick("", "*2", "*2.5", "/2", "/.5", "*<1 3>", "/<1 2>");
      return atom + pick(rate, rate, "!2", "@3", "(2,5,1)", "?.4", "*2!2@2?", " _", " !");
    }).join(pick(" ", "  ", "\t", "\n", " . ", ",", " | "));
  }
  for (let i = 0; i < 72; i++) yield sequence(4);
}

function tree(text: string) {
  const result = parseAst(text);
  if (!result.ok) throw new MiniParseError(result.issues);
  return result.value.sequence;
}

// Rebuild all sequence separators and group delimiters from the tree, keeping
// primary lexemes and postfix arguments verbatim (they can contain decimals).
type Printable = AstSequence | AstStack | AstDotGroup | AstStepList | AstTerm;

function print(text: string, root: AstSequence) {
  function render(node: Printable): string {
    switch (node.kind) {
      case "Choice":
        return node.alternatives.map(render).join(" | ");
      case "Stack":
        return node.layers.map(render).join(", ");
      case "DotGroup":
        return node.groups.map(render).join(" . ");
      case "StepList":
        return node.terms.map(render).join(" ");
      case "Elongate":
        return "_";
      case "BareReplicate":
        return "!";
    }
    const p = node.primary;
    const ops = text.slice(p.span.end, node.span.end);
    if (p.kind === "Atom") return p.token.raw + ops;
    if (p.kind === "Rest") return p.spelling + ops;
    const body = render(p.sequence);
    if (p.kind === "Alternation") return `<${body}>${ops}`;
    if (p.kind === "Subgroup") return `[${body}]${ops}`;
    const rate = p.stepsPerCycle ? `%${text.slice(p.stepsPerCycle.span.start, p.span.end)}` : "";
    return `{${body}}${rate}${ops}`;
  }
  return render(root);
}

test("generated notation round-trips with the same tree and random node IDs", () => {
  const shape = (seq: AstSequence) =>
    JSON.stringify(seq, (key, value) =>
      key === "span" ? undefined : typeof value === "bigint" ? String(value) : value,
    );
  for (const text of notations()) {
    const seq = tree(text);
    expect(shape(tree(print(text, seq))), text).toBe(shape(seq));
  }
});

test("mutated inputs only produce structured failures", () => {
  const mutations = ["@0", "@-1", "@1.5", "(3.5,8)", "*", "/", "@", "*1.2.3"];
  let i = 0;
  for (const text of notations()) {
    const wrapped = `[${text}]`;
    const broken = [
      wrapped.slice(0, -1),
      `${i % 2 ? "!" : "_"} ${wrapped}`,
      wrapped + mutations[i++ % mutations.length],
    ];
    for (const input of broken) {
      expect(parseResult(input).ok, input).toBe(false);
      expect(
        lint(input).some((issue) => issue.severity === "error"),
        input,
      ).toBe(true);
      expect(() => parse(input), input).toThrow(MiniParseError);
    }
  }
});

function reduced(t: Fraction) {
  let a = t.n < 0n ? -t.n : t.n;
  let b = t.d;
  while (b) [a, b] = [b, a % b];
  return a === 1n && t.d > 0n;
}

function checkWindow(haps: Hap<unknown>[], window: TimeSpan, text: string) {
  let last: TimeSpan | undefined;
  for (const h of haps) {
    const { part, whole } = h;
    if (!whole) throw new Error(`Expected a discrete event for ${text}`);
    expect([whole.begin, whole.end, part.begin, part.end].every(reduced), text).toBe(true);
    expect(whole.begin.lte(part.begin) && part.end.lte(whole.end), text).toBe(true);
    expect(
      window.begin.lte(part.begin) && part.begin.lt(part.end) && part.end.lte(window.end),
      text,
    ).toBe(true);
    expect(hasOnset(h), text).toBe(whole.begin.equals(part.begin));
    if (last)
      expect(last.begin.compare(part.begin) || last.end.compare(part.end), text).toBeLessThanOrEqual(0);
    last = part;
  }
}

test("arbitrary windows clip carries without changing random decisions or event multiplicity", () => {
  // Equal starts can change order when clipping changes the end-time tie breaker.
  const keys = (haps: Hap<unknown>[]) =>
    haps
      .map(
        ({ value, whole, part }) =>
          `${JSON.stringify(value)} ${whole?.begin} ${whole?.end} ${part.begin} ${part.end}`,
      )
      .sort();
  const int = integers(12345);
  const window = span(Frac(-7, 5), Frac(11, 6));
  for (const text of ["bd/2", "[a? b | c d?]*3, x/3", ...notations()]) {
    const p = parse(text);
    const full = p.query(window);
    checkWindow(full, window, text);
    const cut = Frac(int(51) - 22, 16);
    expect(queryArc(p, cut, cut)).toHaveLength(0);
    for (const sub of [span(window.begin, cut), span(cut, window.end)]) {
      const actual = p.query(sub);
      checkWindow(actual, sub, text);
      const expected = full.flatMap((h) => {
        const part = sect(h.part, sub);
        return part ? [{ ...h, part }] : [];
      });
      expect(keys(actual), text).toEqual(keys(expected));
    }
  }
});

test("nested weighted subdivisions tile a complete cycle exactly", () => {
  const int = integers(987);
  for (let i = 0; i < 24; i++) {
    const text = Array.from({ length: 2 + int(6) }, () => `[a!${1 + int(7)} b]@${1 + int(9)}`).join(" ");
    let cursor = Frac(0);
    for (const { part } of queryArc(parse(text), 0, 1)) {
      expect(part.begin.equals(cursor), text).toBe(true);
      cursor = part.end;
    }
    expect(cursor.equals(Frac(1)), text).toBe(true);
  }
});

test("nested speed changes agree with a single rate across whole and sliced queries", () => {
  for (const inner of ["*2", "/2", "*3?0", "/5"]) {
    for (const outer of [2, 3, 4]) {
      const source = `[x${inner}]*${outer}`;
      const actual = parse(source);
      const expected = parse(`x*${outer}${inner}`);
      for (const q of [span(0, 1), span(0.25, 0.75), span(-0.25, 1.25)]) {
        expect(actual.query(q), source).toEqual(expected.query(q));
      }
    }
  }
});

test("bare polymeter loops right-hand pulses at the first layer's rate, in layer order", () => {
  const int = integers(9231);
  for (let i = 0; i < 24; i++) {
    const left = 1 + int(8);
    const right = 1 + int(9);
    const labels = Array.from({ length: right }, (_, j) => `r${j}`);
    const text = `{l!${left}, ${labels.join(" ")}}`;
    const haps = queryArc(parse(text), -1, 2);
    expect(haps, text).toHaveLength(6 * left);
    for (let j = -left; j < 2 * left; j++) {
      const pair = haps.slice(2 * (j + left), 2 * (j + left + 1));
      expect(
        pair.map((h) => h.value),
        text,
      ).toEqual(["l", labels[((j % right) + right) % right]]);
      expect(
        pair.every((h) => h.part.begin.equals(Frac(j, left))),
        text,
      ).toBe(true);
    }
  }
});

test("Euclidean notation matches the left rotation of a fluent rhythm", () => {
  for (let n = 1; n <= 12; n++) {
    for (let k = 0; k <= n; k++) {
      const shift = k + 1;
      const base = queryArc(pure("x").euclid(k, n), 0, 1).filter(hasOnset);
      expect(base).toHaveLength(k);
      const expected = base
        .map((h) => h.part.begin.sub(Frac(shift, n)).cyclePos())
        .sort((a, b) => a.compare(b));
      const rotated = queryArc(parse(`x(${k},${n},${shift})`), 0, 1).filter(hasOnset);
      expect(rotated.map((h) => h.part.begin)).toEqual(expected);
    }
  }
});
