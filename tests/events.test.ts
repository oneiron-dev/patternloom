import { expect, test } from "bun:test";
import { createTransport, renderEvents } from "../src/events";
import { Frac, MiniParseError, note, pure, saw } from "../src/index";

test("renderEvents returns portable onset times and whole durations", () => {
  const events = renderEvents("bd:2 ~ sd", { bpm: 90, beatsPerCycle: 3 });
  expect(JSON.parse(JSON.stringify(events))).toEqual([
    { begin: "0/1", end: "1/3", time: 0, duration: 2 / 3, value: { name: "bd", index: 2 } },
    { begin: "2/3", end: "1/1", time: 4 / 3, duration: 2 / 3, value: "sd" },
  ]);
  expect(renderEvents("x/2", { end: 0.1 })).toEqual([
    { begin: "0/1", end: "2/1", time: 0, duration: 4, value: "x" },
  ]);
  expect(renderEvents("x/2", { begin: 0.1, end: 2 })).toEqual([]);
});

test("window origin is exact even for large and negative cycle positions", () => {
  const begin = Frac(1n << 70n).add(Frac(1, 3));
  const events = renderEvents("a b c", { begin });
  expect(events.map(({ value, time }) => [value, time])).toEqual([
    ["b", 0],
    ["c", 2 / 3],
    ["a", 4 / 3],
  ]);
  expect(renderEvents("a b", { begin: -0.75, end: 0 })).toEqual([
    { begin: "-1/2", end: "0/1", time: 0.5, duration: 1, value: "b" },
  ]);
});

test("typed game payloads and control maps pass through, unsampled signals have no onsets", () => {
  expect(renderEvents(note("c4").pan(0.2))[0].value).toEqual({ note: 60, pan: 0.2 });
  const hits = createTransport(pure({ action: "jump" })).advanceTo(1);
  expect(hits[0].value.action).toBe("jump");
  expect(renderEvents(saw)).toEqual([]);
  expect(renderEvents(saw.segment(2)).map((e) => e.value)).toEqual([0.25, 0.75]);
});

test("polling at irregular frame times preserves onsets, simultaneous order and absolute offsets", () => {
  const source = "[a/2, b*3, c(3,8), <d e>?0.3]";
  const options = { begin: Frac(-1), bpm: 125, beatsPerCycle: 3 };
  const transport = createTransport(source, options);
  const times = [0, 0.01, 0.01, 0.1, 0.48, 1, 1.44, 1.440001, 3, 3.8, 4.32];
  const hits = times.flatMap((time) => transport.advanceTo(time));
  expect(hits).toEqual(renderEvents(source, { ...options, end: 2 }));
  expect(transport.advanceTo(4.32)).toEqual([]);
  const next = transport.advanceTo(4.33);
  expect(next.length).toBeGreaterThan(0);
  expect(next.every((e) => e.time === 4.32)).toBe(true);
});

test("invalid options and rewinds are rejected without moving the cursor", () => {
  expect(() => renderEvents("[")).toThrow(MiniParseError);
  for (const n of [-1, 0, Number.NaN, Number.POSITIVE_INFINITY, Number.MIN_VALUE]) {
    expect(() => renderEvents("a", { bpm: n })).toThrow(RangeError);
    expect(() => createTransport("~", { bpm: n })).toThrow(RangeError);
  }
  expect(() => createTransport("a", { beatsPerCycle: 0 })).toThrow(RangeError);
  expect(() => renderEvents("a", { begin: 2, end: 1 })).toThrow(RangeError);
  expect(() => renderEvents("a", { end: 4097 })).toThrow(RangeError);
  const transport = createTransport("a b");
  expect(transport.advanceTo(1).map((e) => e.value)).toEqual(["a"]);
  for (const n of [0.9, Number.NaN, Number.POSITIVE_INFINITY, 10000]) {
    expect(() => transport.advanceTo(n)).toThrow(RangeError);
  }
  expect(transport.advanceTo(2).map((e) => e.value)).toEqual(["b"]);
});
