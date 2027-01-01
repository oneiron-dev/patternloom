import { expect, test } from "bun:test";
import {
  type ControlPattern,
  Frac,
  gain,
  MiniParseError,
  n,
  note,
  pan,
  parse,
  pure,
  queryArc,
  room,
  s,
  saw,
  sound,
  speed,
} from "../src/index";

function values(p: ControlPattern, cycles = 1) {
  return queryArc(p, 0, cycles).map((h) => h.value);
}

test("pitch, sample and index interpretations are separate from parsing", () => {
  expect(values(note("c C4 eb3 f#4 B#3 cb4 c-1 64"))).toEqual(
    [48, 60, 51, 66, 60, 59, 0, 64].map((note) => ({ note })),
  );
  expect(values(parse("eb3").note())).toEqual([{ note: 51 }]);
  expect(values(parse("c bd:2").sound())).toEqual([{ s: "c" }, { s: "bd", n: 2 }]);
  expect(values(parse("0 3").n().s("hh"))).toEqual([
    { n: 0, s: "hh" },
    { n: 3, s: "hh" },
  ]);
  expect(values(sound("hh:2"))).toEqual([{ s: "hh", n: 2 }]);
  expect(values(note(61.5))).toEqual([{ note: 61.5 }]);
});

test("control builders preserve the receiver, override collisions and sample onsets", () => {
  const source = note("c g").s("sine").gain(0.1);
  const mixed = source.gain(".5 1 .2").pan(saw).speed(-1).room(0.2);
  expect(values(mixed)).toEqual([
    { note: 48, s: "sine", gain: 0.5, pan: 0, speed: -1, room: 0.2 },
    { note: 55, s: "sine", gain: 1, pan: 0.5, speed: -1, room: 0.2 },
  ]);
  expect(values(source)[0]).toEqual({ note: 48, s: "sine", gain: 0.1 });
  expect(queryArc(mixed, Frac(1, 3), Frac(1, 2))[0]?.value).toEqual(values(mixed)[0]);
  expect(values(room(0.2, speed(-1, pan(saw, gain(".5 1 .2", source)))))).toEqual(values(mixed));
  expect(values(s("bd sd").gain("~ 1"))).toEqual([{ s: "sd", gain: 1 }]);
});

test("control constructors also tag independent numeric patterns", () => {
  expect(values(gain(".25 1"))).toEqual([{ gain: 0.25 }, { gain: 1 }]);
  expect(values(pan(0))).toEqual([{ pan: 0 }]);
  expect(values(speed("-1 2"))).toEqual([{ speed: -1 }, { speed: 2 }]);
  expect(values(room(0.4))).toEqual([{ room: 0.4 }]);
});

test("scales wrap below the root, above one octave and across patterned scale names", () => {
  expect(values(n("-8 -1 0 2 7 8").scale("C:major"))).toEqual(
    [35, 47, 48, 52, 60, 62].map((note) => ({ note })),
  );
  expect(values(parse("0 2").scale("<A4:minor Eb:major>"), 2)).toEqual(
    [69, 72, 51, 55].map((note) => ({ note })),
  );
  expect(values(n(1).scale(pure("F#:chromatic")))).toEqual([{ note: 55 }]);
  expect(values(n(saw.segment(2).range(0, 3)).scale("C:major"))).toEqual([{ note: 48 }, { note: 52 }]);
});

test("scale takes precedence over sample variants in either chain order", () => {
  const degrees = n("2 4");
  const expected = [
    { note: 52, s: "piano" },
    { note: 55, s: "piano" },
  ];
  expect(values(degrees.s("piano").scale("C:major"))).toEqual(expected);
  expect(values(degrees.scale("C:major").s("piano"))).toEqual(expected);
  expect(values(degrees.s("piano"))).toEqual([
    { n: 2, s: "piano" },
    { n: 4, s: "piano" },
  ]);
});

test("invalid control inputs report structured issues", () => {
  function code(build: () => ControlPattern) {
    try {
      values(build());
    } catch (error) {
      if (!(error instanceof MiniParseError)) throw error;
      return error.issues[0]?.code;
    }
  }
  expect(code(() => n(0).scale("C:unknown"))).toBe("E_UNKNOWN_SCALE");
  expect(code(() => note("bd"))).toBe("E_NUMERIC_COERCION");
  expect(code(() => note(Number.MAX_SAFE_INTEGER + 1))).toBe("E_UNSAFE_NUMBER");
  expect(code(() => n("c"))).toBe("E_NUMERIC_COERCION");
  expect(code(() => s("1"))).toBe("E_STRING_COERCION");
  expect(code(() => gain("foo"))).toBe("E_NUMERIC_COERCION");
});
