/**
 * SuaraAI AudioWorkletProcessor
 * Downsamples arbitrary browser/iOS sample rates (e.g., 48kHz / 44.1kHz)
 * into raw 16kHz, 16-bit signed little-endian mono PCM chunks (~64ms each).
 */
class Pcm16DownsamplerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.chunkSize = 1024; // 64ms at 16kHz — great balance of latency & efficiency on iOS
    this.outBuffer = new Int16Array(this.chunkSize);
    this.outIndex = 0;

    // Resampling state (continuous across render quanta)
    this.ratio = sampleRate / this.targetRate;
    this.srcOffset = 0;
    this.accSum = 0;
    this.accCount = 0;

    this.rmsSum = 0;
    this.rmsCount = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    const channel = input[0];
    const ratio = this.ratio;

    for (let i = 0; i < channel.length; i++) {
      const sample = channel[i];
      this.accSum += sample;
      this.accCount++;
      this.srcOffset += 1;

      if (this.srcOffset >= ratio) {
        this.srcOffset -= ratio;
        const avg = this.accCount > 0 ? this.accSum / this.accCount : sample;
        this.accSum = 0;
        this.accCount = 0;

        // Clamp and convert float [-1, 1] to Int16
        const clamped = avg > 1 ? 1 : avg < -1 ? -1 : avg;
        this.outBuffer[this.outIndex++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;

        this.rmsSum += clamped * clamped;
        this.rmsCount++;

        if (this.outIndex >= this.chunkSize) {
          const rms = Math.sqrt(this.rmsSum / Math.max(1, this.rmsCount));
          const copy = new Int16Array(this.outBuffer);
          this.port.postMessage(
            { pcm: copy.buffer, rms },
            [copy.buffer]
          );
          this.outIndex = 0;
          this.rmsSum = 0;
          this.rmsCount = 0;
        }
      }
    }

    return true;
  }
}

registerProcessor('pcm16-downsampler', Pcm16DownsamplerProcessor);
