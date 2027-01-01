import type { Hit, Synth } from "./types.js";

// Each note has its own filter and envelope. Keep the gate open long enough
// to finish the attack, even when a fast subdivision lasts only a few ms.
function voice(hit: Hit, attack: number, sustain: number, release: number) {
  const { ctx, out, start, hz } = hit;
  const gate = Math.max(0.016, hit.length);
  const peak = start + Math.min(attack, gate * 0.6);
  const off = start + gate;
  const stop = off + release;
  const amp = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = -3;
  filter.connect(amp).connect(out);
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(0.22, peak);
  const held = Math.min(off, peak + 0.19);
  amp.gain.linearRampToValueAtTime(0.22 * sustain, held);
  if (held < off) amp.gain.setValueAtTime(0.22 * sustain, off);
  amp.gain.exponentialRampToValueAtTime(0.0002, stop - 0.005);
  amp.gain.linearRampToValueAtTime(0, stop);

  function sourceAt(type: OscillatorType, frequency: number) {
    const source = ctx.createOscillator();
    source.type = type;
    source.frequency.value = frequency;
    source.start(start);
    source.stop(stop);
    return source;
  }

  function osc(type: OscillatorType, level: number, frequency = hz) {
    const source = sourceAt(type, frequency);
    const mix = ctx.createGain();
    mix.gain.value = level;
    source.connect(mix).connect(filter);
    return source;
  }

  function lfo(rate: number, amount: number) {
    const depth = ctx.createGain();
    depth.gain.value = amount;
    sourceAt("sine", rate).connect(depth);
    return depth;
  }

  function sweep(from: number, to: number, seconds: number) {
    const corner = (ratio: number) => Math.min(hz * ratio, ctx.sampleRate * 0.46);
    filter.frequency.setValueAtTime(corner(from), start);
    filter.frequency.exponentialRampToValueAtTime(corner(to), start + seconds);
  }

  return { osc, filter, lfo, sweep, off };
}

const Pad: Synth = (hit) => {
  const { hz, start } = hit;
  const { osc, filter, lfo, sweep, off } = voice(hit, 0.34, 0.91, 1.35);
  osc("triangle", 0.54);
  osc("sawtooth", 0.32).detune.value = -6;
  osc("sawtooth", 0.32).detune.value = 6;
  sweep(1.8, 5, Math.min(0.78, off - start));
  filter.frequency.setTargetAtTime(hz * 1.5, off, 0.26);
  lfo(0.23, 360).connect(filter.detune);
};

const Bass: Synth = (hit) => {
  const { hz, start } = hit;
  const { osc, sweep } = voice(hit, 0.009, 0.82, 0.12);
  const body = osc("sine", 0.76);
  body.frequency.setValueAtTime(hz * 1.055, start);
  body.frequency.exponentialRampToValueAtTime(hz, start + 0.034);
  osc("triangle", 0.23);
  if (hz * 2 < hit.ctx.sampleRate * 0.48) osc("sawtooth", 0.14, hz * 2);
  sweep(9, 2.8, 0.15);
};

const Reed: Synth = (hit) => {
  const { hz, start } = hit;
  const { osc, sweep, lfo } = voice(hit, 0.049, 0.84, 0.24);
  const reed = osc("square", 0.65);
  const breath = osc("sine", 0.26);
  if (hz * 2 < hit.ctx.sampleRate * 0.48) osc("sine", 0.1, hz * 2);
  sweep(2, 6, 0.102);
  const depth = lfo(5.3, 0);
  depth.gain.setValueAtTime(0, start + 0.09);
  depth.gain.linearRampToValueAtTime(14, start + 0.36);
  depth.connect(reed.detune);
  depth.connect(breath.detune);
};

const Pulse: Synth = (hit) => {
  const { ctx, hz } = hit;
  const { osc, filter, lfo, sweep } = voice(hit, 0.007, 0.68, 0.16);
  // Subtract a moving, delayed copy of a band-limited saw. The delay
  // expressed as a fraction of one period is the pulse's duty cycle.
  const delay = ctx.createDelay(1 / hz);
  const invert = ctx.createGain();
  invert.gain.value = -0.75;
  delay.delayTime.value = 0.37 / hz;
  osc("sawtooth", 0.75).connect(delay).connect(invert).connect(filter);
  lfo(1.4, 0.12 / hz).connect(delay.delayTime);
  sweep(12, 4, 0.21);
};

export const oscillators: Record<"Pad" | "Bass" | "Reed" | "Pulse", Synth> = { Pad, Bass, Reed, Pulse };
