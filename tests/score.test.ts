import { expect, test } from "bun:test";
import { type Track, voices } from "../project/model";
import { presets } from "../project/presets";
import { score } from "../project/score";

function lane(pattern: string, voice: Track["voice"] = "Keys"): Track {
  return { voice, pattern, gain: 0.5, pan: 0.5, muted: false, solo: false };
}

test("pitch names, accidentals and MIDI numbers share concert tuning", () => {
  const notes = score(lane("a4 [69 eb4] ~"), 2);
  expect(notes.slice(0, 2).map((step) => step.hz)).toEqual([440, 440]);
  expect(notes[2].hz).toBeCloseTo(440 / Math.SQRT2);
  expect(notes.map((step) => step.begin)).toEqual([2, 7 / 3, 5 / 2]);
  expect(notes.map((step) => step.length)).toEqual([1 / 3, 1 / 6, 1 / 6]);
});

test("the scheduler gets onsets and full durations, never carried fragments", () => {
  const held = lane("a4/2");
  expect(score(held, 0)).toEqual([{ begin: 0, length: 2, hz: 440 }]);
  expect(score(held, 1)).toEqual([]);
  expect(score(held, 2)).toEqual([{ begin: 2, length: 2, hz: 440 }]);
  expect(score(lane("~"), 0)).toEqual([]);
});

test("drums use percussion codes and preserve simultaneous onsets", () => {
  const beat = score(lane("[bd ~ rim ~, hh*2]", "Drums"), 0);
  expect(beat.map((step) => [step.begin, step.drum])).toEqual([
    [0, "bd"],
    [0, "hh"],
    [0.5, "rim"],
    [0.5, "hh"],
  ]);
});

test("studio rejects malformed input and unsafe live scheduling loads", () => {
  expect(() => score(lane("[a4"), 0)).toThrow(/column/i);
  expect(() => score(lane("hat", "Drums"), 0)).toThrow(/hh/);
  expect(() => score(lane("sd"), 0)).toThrow(/note/i);
  expect(() => score(lane("128"), 0)).toThrow(/127/);
  expect(() => score(lane("a4*65"), 0)).toThrow(/64/);
  expect(() => score(lane("c3/5"), 0)).toThrow(/4 cycles/);
});

test("all four presets sound over a four-cycle render and showcase every voice", () => {
  expect(presets).toHaveLength(4);
  const heard = new Set<string>();
  for (const song of presets) {
    expect(song.tracks).toHaveLength(4);
    for (const track of song.tracks) {
      const steps = [0, 1, 2, 3].flatMap((cycle) => score(track, cycle));
      expect(steps.length).toBeGreaterThan(0);
      expect(
        steps.every((s) => s.begin >= 0 && s.begin < 4 && s.length > 0 && (s.drum || s.hz > 0)),
      ).toBe(true);
      heard.add(track.voice);
    }
  }
  expect(heard).toEqual(new Set(voices));
});
