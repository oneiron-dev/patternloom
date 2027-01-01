import type { Synth } from "./types.js";

// Percussion rings out independently of the gate. Cache one short, mono strike
// per drum and context so a dense pattern schedules only buffer sources.
const kits = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

function strike(ctx: BaseAudioContext, drum: string): AudioBuffer {
  const rate = ctx.sampleRate;
  const tau = 2 * Math.PI;
  const length = drum === "hh" || drum === "rim" ? 0.12 : 0.55;
  const buffer = ctx.createBuffer(1, Math.ceil(rate * length), rate);
  const data = buffer.getChannelData(0);

  // Subtract two one-pole low passes to give the noise a band of its own.
  function noiseBand(lo: number, hi: number) {
    const a = 1 - Math.exp((-tau * lo) / rate);
    const b = 1 - Math.exp((-tau * hi) / rate);
    let low = 0;
    let high = 0;
    let seed = 711;
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const sample = seed / 2147483648 - 1;
      low += a * (sample - low);
      high += b * (sample - high);
      return high - low;
    };
  }

  const ring = (hz: number, t: number) => Math.sin(tau * hz * t);
  const body = noiseBand(800, 5300);
  const air = noiseBand(5300, 11500);
  const metal = [4123, 5663, 7141, 8491, 10027, 11471].filter((hz) => hz < rate * 0.46);
  const burst = (t: number, decay: number) =>
    t <= 0 ? 0 : Math.min(1, t / 0.0008) * Math.exp(-decay * t);

  function sample(t: number): number {
    switch (drum) {
      case "bd": {
        // Integral of a falling pitch, from a short beater transient to 49 Hz.
        const phase = tau * (49 * t + 2.6 * (1 - Math.exp(-70 * t)));
        return (
          Math.tanh(1.45 * Math.sin(phase)) * Math.exp(-9 * t) +
          0.19 * Math.sin(2 * phase) * Math.exp(-25 * t) +
          0.25 * body() * Math.exp(-240 * t)
        );
      }
      case "sd":
        return (
          body() * Math.exp(-17 * t) +
          0.37 * ring(187, t) * Math.exp(-29 * t) +
          0.21 * ring(322, t) * Math.exp(-41 * t)
        );
      case "hh":
      case "oh": {
        let shimmer = 0;
        for (const hz of metal) shimmer += ring(hz, t);
        return (air() + 0.035 * shimmer) * Math.exp((drum === "hh" ? -58 : -10) * t);
      }
      case "cp": {
        // Three close hand strikes and a diffuse tail.
        const envelope = burst(t, 190) + 0.85 * burst(t - 0.012, 180) + 0.75 * burst(t - 0.027, 19);
        return Math.tanh(2 * body()) * envelope;
      }
      case "rim":
        return (
          (ring(537, t) + 0.6 * ring(823, t)) * Math.exp(-60 * t) +
          (ring(1724, t) + body()) * Math.exp(-140 * t)
        );
      default:
        throw new Error(`Unknown drum: ${drum}`);
    }
  }

  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const fade = Math.min(1, i / (rate * 0.0015), (data.length - 1 - i) / (rate * 0.008));
    data[i] = sample(i / rate) * fade;
    peak = Math.max(peak, Math.abs(data[i]));
  }
  const level = drum === "hh" || drum === "oh" ? 0.14 : 0.22;
  for (let i = 0; i < data.length; i++) data[i] *= level / peak;
  return buffer;
}

export const drums: Synth = ({ ctx, out, start, drum = "bd" }) => {
  let kit = kits.get(ctx);
  if (!kit) {
    kit = new Map();
    kits.set(ctx, kit);
  }
  let buffer = kit.get(drum);
  if (!buffer) {
    buffer = strike(ctx, drum);
    kit.set(drum, buffer);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(out);
  source.onended = () => source.disconnect();
  source.start(start);
};
