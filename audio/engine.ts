import { drums } from "./drums.js";
import { createEffects } from "./effects.js";
import type { Song, Track, Voice } from "../project/model.js";
import type { Synth } from "./types.js";
import { oscillators } from "./oscillators.js";
import { plucks } from "./plucks.js";
import { score, type Step } from "../project/score.js";
import { encodeWav } from "./wav.js";

export const synths: Record<Voice, Synth> = { ...plucks, ...oscillators, Drums: drums };

/** Schedule a sound at each cycle boundary. Start and duration are in audio clock seconds. */
export type CycleSound = (
  ctx: BaseAudioContext,
  out: AudioNode,
  start: number,
  seconds: number,
  cycle: number,
) => void;

function period(bpm: number) {
  if (!Number.isFinite(bpm) || bpm < 1 || bpm > 1000) throw new RangeError("Invalid tempo.");
  return 240 / bpm;
}

interface Channel {
  track: Track;
  input: GainNode;
  panner: StereoPannerNode;
  cycle: number;
  steps: Step[];
  audible: boolean;
}

/** A common signal path for real-time and offline rendering. */
class Mixer {
  private readonly fx;
  readonly output;
  private channels: Channel[] = [];
  private accent?: { sound: CycleSound; bus: GainNode };
  seconds: number;

  constructor(
    private readonly ctx: BaseAudioContext,
    song: Song,
    accent?: CycleSound,
  ) {
    this.seconds = period(song.bpm);
    this.output = ctx.createGain();
    this.output.connect(ctx.destination);
    this.fx = createEffects(ctx, this.output, song.fx, song.bpm);
    this.mix(song.tracks);
    this.setAccent(accent);
  }

  update(song: Song, accent?: CycleSound) {
    this.seconds = period(song.bpm);
    this.fx.update(song.fx, song.bpm);
    this.mix(song.tracks);
    this.setAccent(accent);
  }

  private setAccent(sound?: CycleSound) {
    if (this.accent?.sound === sound) return;
    if (this.accent) {
      const { bus } = this.accent;
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.004);
      setTimeout(() => bus.disconnect(), 32);
      this.accent = undefined;
    }
    if (sound) {
      const bus = this.ctx.createGain();
      bus.connect(this.fx.input);
      this.accent = { sound, bus };
    }
  }

  private mix(tracks: Track[]) {
    const solo = tracks.some((t) => t.solo);
    const remaining = this.channels;
    const now = this.ctx.currentTime;
    this.channels = tracks.map((track) => {
      const audible = !track.muted && (!solo || track.solo);
      const gain = audible ? track.gain : 0;
      const pan = 2 * track.pan - 1;
      // Match by sound so that removing a row won't interrupt other sustained notes.
      const match = remaining.findIndex(
        (c) => c.track.voice === track.voice && c.track.pattern === track.pattern,
      );
      if (match >= 0) {
        const [channel] = remaining.splice(match, 1);
        channel.input.gain.setTargetAtTime(gain, now, 0.008);
        channel.panner.pan.setTargetAtTime(pan, now, 0.008);
        channel.audible = audible;
        return channel;
      }
      const input = this.ctx.createGain();
      const panner = this.ctx.createStereoPanner();
      input.gain.value = gain;
      panner.pan.value = pan;
      input.connect(panner).connect(this.fx.input);
      return { track: { ...track }, input, panner, cycle: -1, steps: [], audible };
    });
    for (const old of remaining) {
      old.input.gain.setTargetAtTime(0, now, 0.004);
      setTimeout(() => old.panner.disconnect(), 32);
    }
  }

  schedule(from: number, to: number, start: number) {
    if (this.accent) {
      const { sound, bus } = this.accent;
      for (let cycle = Math.ceil(from); cycle < to; cycle++) {
        sound(this.ctx, bus, start + (cycle - from) * this.seconds, this.seconds, cycle);
      }
    }
    for (const c of this.channels) {
      if (!c.audible) continue;
      for (let cycle = Math.floor(from); cycle < to; cycle++) {
        if (cycle !== c.cycle) {
          c.steps = score(c.track, cycle);
          c.cycle = cycle;
        }
        for (const { begin, length, hz, drum } of c.steps) {
          if (begin < from || begin >= to) continue;
          synths[c.track.voice]({
            ctx: this.ctx,
            out: c.input,
            start: start + (begin - from) * this.seconds,
            length: length * this.seconds,
            hz,
            drum,
          });
        }
      }
    }
  }

  dispose() {
    this.accent?.bus.disconnect();
    this.fx.dispose();
    this.output.disconnect();
  }
}

interface Tempo {
  time: number;
  cycle: number;
  seconds: number;
}

export class Engine {
  private ctx?: AudioContext;
  private mixer?: Mixer;
  private timer?: ReturnType<typeof setInterval>;
  private tempo: Tempo[] = [];
  onError?: (message: string) => void;

  position(): number {
    const now = this.ctx?.currentTime ?? 0;
    for (let i = this.tempo.length - 1; i >= 0; i--) {
      const { time, cycle, seconds } = this.tempo[i];
      if (time <= now) return cycle + (now - time) / seconds;
    }
    return 0;
  }

  async play(song: Song, accent?: CycleSound) {
    this.stop();
    const ctx = new AudioContext();
    this.ctx = ctx;
    try {
      const mixer = new Mixer(ctx, song, accent);
      this.mixer = mixer;
      await ctx.resume();
      if (this.ctx !== ctx) return;

      let time = ctx.currentTime + 0.05;
      let cycle = 0;
      const tick = () => {
        const now = ctx.currentTime;
        // Tempo edits take effect at the first unscheduled instant. Keep the
        // previous mapping until the playhead catches up to the new tempo.
        while (this.tempo.length > 1 && this.tempo[1].time <= now) this.tempo.shift();
        if (this.tempo.at(-1)?.seconds !== mixer.seconds) {
          this.tempo.push({ time, cycle, seconds: mixer.seconds });
        }
        // Skip elapsed onsets after a suspended tab instead of firing a burst.
        const start = Math.max(now, time);
        const end = now + 0.12;
        const from = cycle + (start - time) / mixer.seconds;
        const to = cycle + (end - time) / mixer.seconds;
        mixer.schedule(from, to, start);
        time = end;
        cycle = to;
      };
      tick();
      this.timer = setInterval(() => {
        try {
          tick();
        } catch (error) {
          this.stop();
          this.onError?.(error instanceof Error ? error.message : String(error));
        }
      }, 25);
    } catch (error) {
      if (this.ctx !== ctx) return;
      this.stop();
      throw error;
    }
  }

  /** Pass the same callback to keep the accent active. Omitting it fades the accent out. */
  update(song: Song, accent?: CycleSound) {
    this.mixer?.update(song, accent);
  }

  stop() {
    clearInterval(this.timer);
    const { ctx, mixer } = this;
    this.ctx = undefined;
    this.mixer = undefined;
    this.tempo = [];
    if (!ctx) return;
    mixer?.output.gain.setTargetAtTime(0, ctx.currentTime, 0.003);
    setTimeout(() => {
      mixer?.dispose();
      void ctx.close();
    }, 24);
  }
}

export async function renderWav(song: Song, cycles: number, accent?: CycleSound): Promise<Blob> {
  const duration = cycles * period(song.bpm);
  if (!Number.isInteger(cycles) || cycles < 1 || duration > 120)
    throw new RangeError("Invalid export length.");
  const sampleRate = 44100;
  const frames = Math.round(sampleRate * duration);
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  const mixer = new Mixer(ctx, song, accent);
  try {
    mixer.schedule(0, cycles, 0);
    // Keep the file exactly on the cycle grid and fade through the last samples.
    mixer.output.gain.setValueAtTime(1, duration - 0.012);
    mixer.output.gain.linearRampToValueAtTime(0, (frames - 1) / sampleRate);
    return encodeWav(await ctx.startRendering());
  } finally {
    mixer.dispose();
  }
}
