/** Interleaved little-endian 16-bit PCM with a standard RIFF/WAVE header. */
export function encodeWav(audio: AudioBuffer): Blob {
  const { numberOfChannels, length, sampleRate } = audio;
  const frameBytes = 2 * numberOfChannels;
  const dataBytes = frameBytes * length;
  const bytes = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(bytes);
  const tag = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  tag(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numberOfChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * frameBytes, true);
  view.setUint16(32, frameBytes, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, dataBytes, true);

  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    let offset = 44 + 2 * channel;
    for (let i = 0; i < length; i++, offset += frameBytes) {
      const value = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, Math.round(value * (value < 0 ? 32768 : 32767)), true);
    }
  }
  return new Blob([bytes], { type: "audio/wav" });
}
