import { expect, test } from "bun:test";
import { encodeWav } from "../audio/wav";

function buffer(...samples: number[][]) {
  return {
    numberOfChannels: samples.length,
    length: samples[0].length,
    sampleRate: 44100,
    getChannelData: (index: number) => Float32Array.from(samples[index]),
  } as AudioBuffer;
}

test("WAV header records PCM format, frame size and data length", async () => {
  const wav = encodeWav(buffer([0, 0, 0], [0, 0, 0]));
  const bytes = await wav.arrayBuffer();
  const data = new DataView(bytes);
  const tag = (i: number) => new TextDecoder().decode(bytes.slice(i, i + 4));
  expect(wav.type).toBe("audio/wav");
  expect(wav.size).toBe(44 + 3 * 4);
  expect(tag(0)).toBe("RIFF");
  expect(data.getUint32(4, true)).toBe(wav.size - 8);
  expect(tag(8)).toBe("WAVE");
  expect(tag(12)).toBe("fmt ");
  expect(data.getUint32(16, true)).toBe(16);
  expect(data.getUint16(20, true)).toBe(1);
  expect(data.getUint16(22, true)).toBe(2);
  expect(data.getUint32(24, true)).toBe(44100);
  expect(data.getUint32(28, true)).toBe(4 * 44100);
  expect(data.getUint16(32, true)).toBe(4);
  expect(data.getUint16(34, true)).toBe(16);
  expect(tag(36)).toBe("data");
  expect(data.getUint32(40, true)).toBe(12);
});

test("PCM samples interleave by frame and clip instead of wrapping", async () => {
  const wav = encodeWav(buffer([1.3, 0.5, 0], [-2, -0.5, Number.NaN]));
  const data = new DataView(await wav.arrayBuffer());
  expect(Array.from({ length: 6 }, (_, i) => data.getInt16(44 + 2 * i, true))).toEqual([
    32767, -32768, 16384, -16384, 0, 0,
  ]);
});
