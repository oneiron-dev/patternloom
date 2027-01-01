import type { Song, Track, Voice } from "./model.js";

function track(voice: Voice, pattern: string, gain: number, pan = 0.5): Track {
  return { voice, pattern, gain, pan, muted: false, solo: false };
}

export const presets: Song[] = [
  {
    name: "River glass",
    bpm: 86,
    tracks: [
      track("Harp", "f#4 [a4 d5] ~ [<e5 b4> a4]", 0.84, 0.58),
      track("Pad", "<[d4,f#4,a4] [b3,d4,f#4]>", 0.42, 0.38),
      track("Bass", "<d2 b1 g1 a1>@2 ~ a2", 0.68),
      track("Drums", "bd [~ hh] rim [~ hh?]", 0.52),
    ],
    fx: { tone: 0.85, drive: 0.08, chorus: 0.22, delay: 0.31, reverb: 0.38, volume: 0.78 },
  },
  {
    name: "Willow bend",
    bpm: 74,
    tracks: [
      track("Keys", "[e3,g3,d4] ~ [<a3 c4> g3] d4", 0.74, 0.39),
      track("Reed", "~ g4@2 <e4 [~ a4]>", 0.45, 0.61),
      track("Bells", "<d5 a4>(3,8,2)", 0.38, 0.73),
      track("Bass", "<c2 e2 a1 g1> ~ [~ g2] ~", 0.61),
    ],
    fx: { tone: 0.73, drive: 0.12, chorus: 0.47, delay: 0.16, reverb: 0.48, volume: 0.8 },
  },
  {
    name: "Lantern drift",
    bpm: 68,
    tracks: [
      track("Glass", "c5 ~ [<g4 bb4> f4] ~", 0.64, 0.4),
      track("Bells", "~ [~ <d5 g5>] ~ a4?", 0.45, 0.69),
      track("Pad", "<[f3,a3,e4] [g3,bb3,d4]>", 0.53),
      track("Drums", "bd ~ [rim ~] <~ oh>", 0.38),
    ],
    fx: { tone: 0.8, drive: 0.04, chorus: 0.32, delay: 0.4, reverb: 0.65, volume: 0.76 },
  },
  {
    name: "Last ferry",
    bpm: 112,
    tracks: [
      track("Pulse", "[b3 ~] e4(3,4) ~ <g4 d4>", 0.46, 0.59),
      track("Keys", "~ [g3,b3,d4] ~ [f#3,b3]", 0.64, 0.33),
      track("Bass", "<e2 g1 c2 b1> [~ b2] e2 ~", 0.78),
      track("Drums", "[bd ~ bd cp, hh*8, ~ sd ~ ~]", 0.65),
    ],
    fx: { tone: 0.76, drive: 0.33, chorus: 0.17, delay: 0.23, reverb: 0.19, volume: 0.75 },
  },
];
