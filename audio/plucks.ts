import type { Hit, Synth } from "./types.js";

/** A resonant mode rings down from the strike, then damps faster at key-up. */
function mode(
  { ctx, out, start, length, hz }: Hit,
  ratio: number,
  peak: number,
  attack: number,
  decay: number,
  release: number,
  modulationTarget?: AudioParam,
) {
  const frequency = hz * ratio;
  if (frequency >= ctx.sampleRate * 0.48) return;

  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  const gate = Math.max(0.012, length);
  const strike = start + Math.min(attack, gate * 0.7);
  const held = Math.min(start + gate - strike, 7 * decay);
  const level = peak * Math.exp(-held / decay);
  const end = strike + held + Math.min(release, 7 * decay);
  osc.frequency.value = frequency;
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(peak, strike);
  amp.gain.exponentialRampToValueAtTime(level, strike + held);
  amp.gain.exponentialRampToValueAtTime(level * 0.001, end);
  amp.gain.linearRampToValueAtTime(0, end + 0.004);
  osc.connect(amp);
  if (modulationTarget) amp.connect(modulationTarget);
  else amp.connect(out);
  osc.onended = () => {
    osc.disconnect();
    amp.disconnect();
  };
  osc.start(start);
  osc.stop(end + 0.005);
  return osc;
}

export const plucks: Record<"Keys" | "Bells" | "Harp" | "Glass", Synth> = {
  Keys(hit) {
    // Frequency modulation from a struck tine fades before the warm body tone.
    const body = mode(hit, 1, 0.185, 0.008, 1.35, 0.32);
    if (!body) return;
    const depth = Math.min(hit.hz * 1.15, hit.ctx.sampleRate * 0.055);
    mode(hit, 2.004, depth, 0.002, 0.105, 0.09, body.frequency);
    mode(hit, 2, 0.041, 0.006, 0.38, 0.2);
  },
  Bells(hit) {
    // A lingering hum below the strike tone and a much shorter metallic rim.
    mode(hit, 0.5, 0.044, 0.012, 0.94, 1.5);
    mode(hit, 1, 0.113, 0.003, 0.73, 1.25);
    mode(hit, 2.756, 0.06, 0.002, 0.32, 0.78);
    mode(hit, 5.404, 0.036, 0.002, 0.105, 0.36);
  },
  Harp(hit) {
    // String tension relaxes after the pluck. Higher modes shed energy first.
    const fundamental = mode(hit, 1, 0.163, 0.002, 0.49, 0.84);
    fundamental?.detune.setValueAtTime(9, hit.start);
    fundamental?.detune.setTargetAtTime(0, hit.start, 0.024);
    mode(hit, 2.001, 0.078, 0.002, 0.24, 0.47);
    mode(hit, 3.004, 0.052, 0.002, 0.115, 0.29);
    mode(hit, 4.01, 0.032, 0.002, 0.056, 0.17);
    mode(hit, 6.034, 0.022, 0.001, 0.023, 0.08);
  },
  Glass(hit) {
    // Two close resonances beat gently under a delayed, airy overtone.
    mode(hit, 1, 0.129, 0.084, 3.6, 1.42);
    mode(hit, 1.003, 0.069, 0.13, 2.9, 1.26);
    mode(hit, 3.97, 0.024, 0.23, 0.69, 0.86);
  },
};
