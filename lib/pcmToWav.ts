export function pcmToWav(pcmBuffer: Uint8Array, sampleRate = 24000, channels = 1, bitDepth = 16) {
  const wav = new ArrayBuffer(44 + pcmBuffer.byteLength);
  const bytes = new Uint8Array(wav);
  const view = new DataView(wav);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  const stride = channels * bitDepth / 8;
  tag(0, "RIFF");
  view.setUint32(4, 36 + pcmBuffer.byteLength, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * stride, true);
  view.setUint16(32, stride, true);
  view.setUint16(34, bitDepth, true);
  tag(36, "data");
  view.setUint32(40, pcmBuffer.byteLength, true);
  bytes.set(pcmBuffer, 44);
  return wav;
}
