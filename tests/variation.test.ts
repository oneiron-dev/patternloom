import { expect, test } from "bun:test";
import type { Song } from "../project/model";
import { presets } from "../project/presets";
import { parseProject, stringifyProject } from "../project/project";
import { score } from "../project/score";
import { variation } from "../project/variation";

function patterns(song: Song) {
  return song.tracks.map((track) => track.pattern);
}

test("a variation changes the groove without editing the source or changing the mix", () => {
  const song = structuredClone(presets[0]);
  song.tracks[1].muted = true;
  song.tracks[2].solo = true;
  const before = structuredClone(song);
  const after = variation(song, () => 0);
  expect(patterns(after)).not.toEqual(patterns(song));
  expect(patterns(after)).not.toEqual(patterns(variation(song, () => 0.9)));
  expect(after).toEqual(variation(song, () => 0));
  expect(after.tracks[1].pattern).toContain(song.tracks[1].pattern); // alternate entire chords
  after.tracks.forEach((track, i) => {
    track.pattern = before.tracks[i].pattern;
  });
  expect(after).toEqual(before);
  after.fx.volume = 0;
  expect(song).toEqual(before);
});

test("only note atoms can supply pitch, never Euclidean arguments or speed factors", () => {
  const song = structuredClone(presets[0]);
  song.tracks[0].pattern = "60(3,8) [67*<2 3> eb5] 72?1";
  song.tracks[1].pattern = "[- ~]";
  song.tracks[2].pattern = "b1 [";
  const changed = variation(song, () => 0.3);
  const pitches = score(changed.tracks[0], 0).map((step) => step.hz);
  expect(new Set(pitches)).toEqual(new Set([60, 67, 75].map((n) => 440 * 2 ** ((n - 69) / 12))));
  expect(patterns(changed).slice(1, 3)).toEqual(patterns(song).slice(1, 3));
});

test("repeated variations of every preset stay playable and compact", () => {
  for (const preset of presets) {
    let song = preset;
    for (let i = 0; i < 12; i++) {
      const next = variation(song, () => (i % 4) / 4);
      expect(patterns(next)).not.toEqual(patterns(song));
      for (const track of next.tracks) {
        expect(track.pattern.length).toBeLessThan(65);
        const hits = score(track, i);
        expect(hits.length).toBeGreaterThan(0);
        expect(hits.length).toBeLessThanOrEqual(16);
      }
      song = next;
    }
  }
});

test("percussion variations keep the user's kit, including hats-only lanes", () => {
  const song = structuredClone(presets[0]);
  for (const sounds of [["hh"], ["bd"], ["bd", "sd", "rim", "cp", "oh", "hh"]]) {
    song.tracks[3].pattern = sounds.join(" ");
    const track = variation(song, () => 0).tracks[3];
    const kit = [0, 1, 2].flatMap((i) => score(track, i).map((step) => step.drum));
    expect(new Set(kit)).toEqual(new Set(sounds));
  }
});

test("negative octave names keep their pitches through variation and export", () => {
  const song = structuredClone(presets[0]);
  song.tracks[0].pattern = "c-1 [f#-1 a-1]";
  const changed = parseProject(stringifyProject(variation(song, () => 0)));
  const pitches = (input: Song) => score(input.tracks[0], 0).map((step) => step.hz);
  expect(pitches(changed)).toEqual(pitches(song));
});
