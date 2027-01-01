export const voices = [
  "Keys",
  "Bells",
  "Harp",
  "Glass",
  "Pad",
  "Bass",
  "Reed",
  "Pulse",
  "Drums",
] as const;
export type Voice = (typeof voices)[number];
export interface Track {
  voice: Voice;
  pattern: string;
  gain: number;
  pan: number;
  muted: boolean;
  solo: boolean;
}
export interface Effects {
  tone: number;
  drive: number;
  chorus: number;
  delay: number;
  reverb: number;
  volume: number;
}
export interface Song {
  name: string;
  bpm: number;
  tracks: Track[];
  fx: Effects;
}
