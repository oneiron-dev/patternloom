import type { Effects } from "../project/model.js";

// A fixed stereo impulse makes the room identical on playback and export.
function room(ctx: BaseAudioContext) {
  const ir = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 2.4), ctx.sampleRate);
  let seed = 71;
  for (let channel = 0; channel < 2; channel++) {
    const samples = ir.getChannelData(channel);
    let diffuse = 0;
    for (let i = Math.round(0.018 * ctx.sampleRate); i < samples.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      diffuse = 0.72 * diffuse + 0.28 * (seed / 2147483648 - 1);
      samples[i] = diffuse * Math.exp((-7 * i) / samples.length);
    }
  }
  return ir;
}

export function createEffects(ctx: BaseAudioContext, out: AudioNode, fx: Effects, bpm: number) {
  const input = ctx.createBiquadFilter();
  input.type = "lowpass";
  input.Q.value = -3;
  const dry = ctx.createGain();
  const drive = ctx.createGain();
  const shape = ctx.createWaveShaper();
  shape.curve = Float32Array.from({ length: 2049 }, (_, i) => 0.4 * Math.tanh(6 * (i / 1024 - 1)));
  // Both paths must have equal latency to avoid cancelling bass as drive rises.
  shape.oversample = "none";
  const bus = ctx.createGain();
  bus.channelCountMode = "explicit";
  bus.channelCount = 2;
  input.connect(dry).connect(bus);
  input.connect(shape).connect(drive).connect(bus);

  // Modulate the two sides in opposite directions, preserving each track's pan.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.38;
  const split = ctx.createChannelSplitter(2);
  const stereo = ctx.createChannelMerger(2);
  bus.connect(split);
  for (let side = 0; side < 2; side++) {
    const depth = ctx.createGain();
    depth.gain.value = side === 0 ? 0.003 : -0.003;
    const line = ctx.createDelay(0.05);
    line.delayTime.value = 0.014 + side * 0.005;
    lfo.connect(depth).connect(line.delayTime);
    split.connect(line, side).connect(stereo, 0, side);
  }
  const chorus = ctx.createGain();
  const mix = ctx.createGain();
  stereo.connect(chorus).connect(mix);
  bus.connect(mix);

  // A dotted eighth with progressively softer, darker repeats.
  const echo = ctx.createDelay(2);
  const damping = ctx.createBiquadFilter();
  damping.frequency.value = 3900;
  damping.Q.value = -3;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.36;
  const delay = ctx.createGain();
  bus.connect(echo).connect(damping).connect(feedback).connect(echo);
  damping.connect(delay).connect(mix);

  const reverb = ctx.createGain();
  // Keep kick and bass transients out of the long tail.
  const highpass = ctx.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 200;
  highpass.Q.value = -3;
  const convolver = ctx.createConvolver();
  convolver.buffer = room(ctx);
  bus.connect(highpass).connect(convolver).connect(reverb).connect(mix);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -10;
  compressor.knee.value = 8;
  compressor.ratio.value = 12;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.18;
  const volume = ctx.createGain();
  // Chords in multiple identical layers can peak during the compressor's
  // attack. Keep normal levels linear and round the last 15% of headroom.
  const ceiling = ctx.createWaveShaper();
  ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1;
    const over = Math.max(0, Math.abs(x) - 0.85);
    return x - (Math.sign(x) * over * over) / 0.3;
  });
  mix.connect(compressor).connect(volume).connect(ceiling).connect(out);

  function update(next: Effects, tempo: number, immediate = false) {
    function set(param: AudioParam, value: number, lag = 0.065) {
      if (immediate) param.value = value;
      else param.setTargetAtTime(value, ctx.currentTime, lag);
    }
    set(input.frequency, 320 * (ctx.sampleRate / 640) ** next.tone);
    set(dry.gain, 1 - next.drive);
    set(drive.gain, next.drive);
    set(chorus.gain, 0.55 * next.chorus);
    set(echo.delayTime, 45 / tempo, 0.015);
    set(delay.gain, 0.62 * next.delay);
    set(reverb.gain, 0.82 * next.reverb);
    set(volume.gain, next.volume, 0.015);
  }

  update(fx, bpm, true);
  lfo.start();
  return {
    input,
    update,
    dispose() {
      lfo.stop();
      lfo.disconnect();
      feedback.disconnect();
      input.disconnect();
      bus.disconnect();
      mix.disconnect();
      volume.disconnect();
      ceiling.disconnect();
    },
  };
}
