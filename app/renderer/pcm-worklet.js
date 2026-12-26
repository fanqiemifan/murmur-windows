// Captures mono float32 input in 1024-sample blocks and posts them to the overlay script.
// The overlay resamples 48k/44.1k -> 16k, streams PCM to /v1/live and keeps the same samples for the WAV upload.
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(1024);
    this.filled = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    let offset = 0;
    while (offset < channel.length) {
      const space = this.block.length - this.filled;
      const take = Math.min(space, channel.length - offset);
      this.block.set(channel.subarray(offset, offset + take), this.filled);
      this.filled += take;
      offset += take;
      if (this.filled === this.block.length) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(1024);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-capture', PcmCaptureProcessor);
