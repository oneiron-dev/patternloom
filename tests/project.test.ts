import { expect, test } from "bun:test";
import { presets } from "../project/presets";
import { parseProject, stringifyProject } from "../project/project";

function project(song: unknown) {
  return parseProject(JSON.stringify({ version: 1, song }));
}

test("studio projects round-trip as versioned, editable JSON", () => {
  for (const preset of presets) {
    const text = stringifyProject(preset);
    expect(JSON.parse(text)).toEqual({ version: 1, song: preset });
    const song = parseProject(text);
    expect(song).toEqual(preset);
    expect(song.tracks[0]).not.toBe(preset.tracks[0]);
  }
});

const base = presets[0];
const track = base.tracks[0];

test("project bounds are inclusive and accept rests, muted tracks and signed octaves", () => {
  const lane = {
    ...track,
    pattern: "<c-1 127 ~>".padEnd(512),
    gain: 0,
    pan: 1,
    muted: true,
    solo: true,
  };
  for (const [bpm, count] of [
    [40, 1],
    [220, 6],
  ]) {
    const song = { ...base, bpm, tracks: Array(count).fill(lane) };
    expect(project(song)).toEqual(song);
  }
});

test("drum validation skips numbers inside patterned timing arguments", () => {
  const lane = { ...track, voice: "Drums" as const, pattern: "bd(<3 4>,8) hh*<2 3>" };
  expect(project({ ...base, tracks: [lane] }).tracks).toEqual([lane]);
});

test("project errors identify malformed JSON, versions and song fields", () => {
  expect(() => parseProject("{")).toThrow(/JSON/);
  expect(() => parseProject("null")).toThrow(/project/i);
  expect(() => parseProject('{"version":2}')).toThrow(/version/i);
  expect(() => project(null)).toThrow(/song/i);
  expect(() => project({ ...base, name: 42 })).toThrow(/name/i);
  for (const bpm of [39, 221, "120", null]) expect(() => project({ ...base, bpm })).toThrow(/bpm/i);
  for (const tracks of [[], Array(7).fill(track), null]) {
    expect(() => project({ ...base, tracks })).toThrow(/tracks/i);
  }
  for (const key of Object.keys(base.fx)) {
    for (const bad of [undefined, -0.01, 1.01, "1"]) {
      expect(() => project({ ...base, fx: { ...base.fx, [key]: bad } })).toThrow(key);
    }
  }
  expect(() => stringifyProject({ ...base, bpm: Number.NaN })).toThrow(/bpm/i);
});

test("invalid lanes identify the track and fail before playback", () => {
  for (const change of [
    { voice: "Unknown" },
    { pattern: " ".repeat(513) },
    { pattern: 42 },
    { gain: 1.1 },
    { pan: -0.1 },
    { muted: 0 },
    { solo: "yes" },
    { pattern: "[c3" },
    { pattern: "e3*65" },
    { pattern: "<c4 wrong>" },
    { voice: "Drums", pattern: "bd | snare" },
    { pattern: "128" },
    { pattern: "-5" },
  ]) {
    expect(() => project({ ...base, tracks: [track, { ...track, ...change }] })).toThrow(/Track 2/);
  }
});
