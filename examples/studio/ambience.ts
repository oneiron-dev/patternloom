// Each cycle has its own seed so an offline render follows the same river.
export function atmosphere(
  hour: number,
  ctx: BaseAudioContext,
  out: AudioNode,
  start: number,
  seconds: number,
  cycle: number,
): void {
  let seed = Math.imul(cycle + 1, 0x9e3779b1) ^ (hour << 16);
  seed ^= seed >>> 16;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function whistle(
    at: number,
    length: number,
    pan: number,
    pitch: number[],
    level: number,
    attack: number,
  ) {
    const tone = ctx.createOscillator();
    const amp = ctx.createGain();
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    const end = at + length;
    tone.frequency.setValueCurveAtTime(pitch, at, length);
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + attack);
    amp.gain.exponentialRampToValueAtTime(level * 0.005, end - 0.002);
    amp.gain.linearRampToValueAtTime(0, end);
    tone.connect(amp).connect(side).connect(out);
    tone.start(at);
    tone.stop(end);
  }

  const pan = (random() < 0.5 ? -1 : 1) * (0.24 + 0.45 * random());
  const at = start + seconds * (0.08 + random() * 0.22);
  if (hour === 0) {
    // Dawn. A quick rising call and a softer falling answer.
    const f = 1320 + 510 * random();
    whistle(at, 0.16, pan, [0.78 * f, f, 1.24 * f, 1.13 * f, f], 0.074, 0.046);
    const g = f * (1.05 + 0.23 * random());
    whistle(at + 0.17 + random() * 0.2, 0.21, pan * 0.72, [g, 1.11 * g, g, 0.8 * g], 0.053, 0.052);
  } else if (hour === 1) {
    // Noon. Filtered noise on two banks and a pair of bubbles rising through it.
    const f = 480 + random() * 320;
    const g = 740 + random() * 460;
    whistle(at, 0.11, pan, [f, 1.7 * f, 1.9 * f, 2 * f], 0.065, 0.006);
    whistle(at + seconds * 0.45, 0.09, -pan, [g, 1.5 * g, 1.65 * g], 0.048, 0.005);

    const water = ctx.createBuffer(2, Math.ceil(seconds * 16000), 16000);
    for (let bank = 0; bank < 2; bank++) {
      const stream = water.getChannelData(bank);
      let flow = 0;
      let low = 0;
      for (let i = 0; i < stream.length; i++) {
        flow += 0.32 * (random() * 2 - 1 - flow);
        low += 0.15 * (flow - low);
        const swell = 0.8 + 0.2 * Math.sin(i * 0.0006 + bank * 3);
        stream[i] = (flow - low) * swell * 0.045 * Math.min(1, i / 2400, (stream.length - i - 1) / 2400);
      }
    }
    const source = ctx.createBufferSource();
    source.buffer = water;
    source.connect(out);
    source.start(start);
    source.stop(start + seconds);
  } else if (hour === 2) {
    // Dusk. Crickets take turns, each with its own wing speed.
    for (let bank = 0; bank < 2; bank++) {
      const f = 2660 + random() * 540;
      const step = 0.041 + 0.013 * random();
      const count = 3 + Math.floor(3 * random());
      const first = bank ? at + seconds * (0.32 + 0.1 * random()) : at;
      for (let i = 0; i < count; i++) {
        const volume = (bank ? 0.032 : 0.063) * Math.sin((Math.PI * (i + 1)) / (count + 1));
        whistle(first + i * step, step * 0.83, bank ? -pan : pan, [f, f * 1.028, f], volume, 0.011);
      }
    }
  } else if (hour === 3) {
    // Night. The higher, inharmonic modes of the chime fade first.
    const f = [587.33, 880, 1174.66][Math.floor(random() * 3)];
    const ring = Math.min(2.4, seconds * 0.69);
    whistle(at, ring, pan, [f, f], 0.067, 0.018);
    whistle(at, ring * 0.68, -pan, [f * 2.76, f * 2.76], 0.023, 0.006);
    whistle(at, ring * 0.18, pan, [f * 4.1, f * 4.1], 0.011, 0.003);
  }
}
