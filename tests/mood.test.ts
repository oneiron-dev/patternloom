import { expect, test } from "bun:test";
import { hours, localHour } from "../examples/studio/hours";
import { mixAtHour, moods, riverSounds } from "../examples/studio/mood";
import { presets, stringifyProject } from "../project/index";

test("the local clock crosses all four skies, including the wrap at midnight", () => {
  expect([0, 3.99, 4, 8.99, 9, 15.99, 16, 19.49, 19.5, 23.99].map(localHour)).toEqual([
    3, 3, 0, 0, 1, 1, 2, 2, 3, 3,
  ]);
  expect(hours).toHaveLength(moods.length);
});

test("four different mixes keep every note, voice, tempo, volume and saved setting", () => {
  for (const song of presets) {
    const saved = stringifyProject(song);
    const variations = hours.map((_, i) => mixAtHour(song, i));
    for (const variant of variations) {
      expect(variant.tracks).toBe(song.tracks);
      expect(variant.bpm).toBe(song.bpm);
      expect(variant.fx.volume).toBe(song.fx.volume);
      for (const dial of Object.values(variant.fx)) {
        expect(dial).toBeGreaterThanOrEqual(0);
        expect(dial).toBeLessThanOrEqual(1);
      }
    }
    const [dawn, noon, dusk, night] = variations.map((v) => v.fx);
    expect(dawn.chorus).toBeGreaterThan(noon.chorus);
    expect(dusk.delay).toBeGreaterThan(dawn.delay);
    expect(dusk.drive).toBeGreaterThan(noon.drive);
    expect(night.reverb).toBeGreaterThan(dusk.reverb);
    expect(night.tone).toBeLessThan(noon.tone);
    expect(stringifyProject(song)).toEqual(saved);
  }
});

test("sky effects respect a dry mix and master mute", () => {
  const fx = { tone: 1, drive: 0, chorus: 0, delay: 0, reverb: 0, volume: 0 };
  for (const i of hours.keys()) expect(mixAtHour({ ...presets[0], fx }, i).fx).toEqual(fx);
});

test("ambience follows the hour without restarting on edits, and respects silence and solo", () => {
  const song = structuredClone(presets[0]);
  const dawn = riverSounds(song, 0);
  expect(dawn).toBeFunction();
  expect(riverSounds(song, 1)).not.toBe(dawn);
  song.tracks[1].gain = 0;
  expect(riverSounds(song, 0)).toBe(dawn);
  song.tracks[0].solo = true;
  expect(riverSounds(song, 0)).toBeUndefined();
  for (const t of song.tracks) {
    t.solo = false;
    t.muted = true;
  }
  expect(riverSounds(song, 0)).toBeUndefined();
  song.tracks[0].muted = false;
  song.tracks[0].pattern = "~";
  expect(riverSounds(song, 0)).toBeUndefined();
});
