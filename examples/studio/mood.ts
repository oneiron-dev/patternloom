import type { CycleSound } from "../../audio/index";
import type { Song } from "../../project/index";
import { atmosphere } from "./ambience";

// Map the dial values through a curve instead of overwriting the project.
// Every effect can still be dialled all the way down to zero.
export const moods = [
  {
    description: "A little chorus spreads the sound wide, like mist over the river.",
    sound: "Birdsong",
    tone: 0.95,
    drive: 1.4,
    chorus: 0.42,
    delay: 1.3,
    reverb: 0.65,
  },
  {
    description: "A bright, dry mix brings the first pluck of each note into focus.",
    sound: "Running water",
    tone: 0.7,
    drive: 1.2,
    chorus: 1.4,
    delay: 1.75,
    reverb: 2.1,
  },
  {
    description: "Warm harmonics and a stronger echo trail each note across the water.",
    sound: "Crickets",
    tone: 2.35,
    drive: 0.59,
    chorus: 1.1,
    delay: 0.46,
    reverb: 0.92,
  },
  {
    description: "High notes soften and the reverb lingers in the space between beats.",
    sound: "Wind chimes",
    tone: 3.85,
    drive: 1.65,
    chorus: 0.82,
    delay: 0.86,
    reverb: 0.3,
  },
];

const layers = moods.map<CycleSound>(
  (_, hour) =>
    (...args) =>
      atmosphere(hour, ...args),
);

export function riverSounds(song: Song, hour: number) {
  if (song.tracks.some((t) => t.solo)) return;
  if (song.tracks.some((t) => !t.muted && t.gain > 0 && /[a-z0-9]/i.test(t.pattern))) {
    return layers[hour];
  }
}

export function mixAtHour(song: Song, hour: number): Song {
  const curve = moods[hour];
  const fx = { ...song.fx };
  for (const key of ["tone", "drive", "chorus", "delay", "reverb"] as const) {
    fx[key] = fx[key] ** curve[key];
  }
  return { ...song, fx };
}
