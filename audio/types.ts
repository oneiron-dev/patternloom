export interface Hit {
  ctx: BaseAudioContext;
  out: AudioNode;
  start: number;
  length: number;
  hz: number;
  drum?: string;
}
export type Synth = (hit: Hit) => void;
