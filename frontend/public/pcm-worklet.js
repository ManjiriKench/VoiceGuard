// Converts the audio graph's float samples into 16-bit PCM chunks of 0.25 s.
class PcmSender extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunk = new Int16Array(4000);
    this.filled = 0;
  }

  process(inputs) {
    const channels = inputs[0];
    if (!channels || channels.length === 0) return true;
    for (let i = 0; i < channels[0].length; i++) {
      let sample = 0;
      for (const channel of channels) sample += channel[i];
      sample = Math.max(-1, Math.min(1, sample / channels.length));
      this.chunk[this.filled++] = sample * 32767;
      if (this.filled === this.chunk.length) {
        this.port.postMessage(this.chunk.buffer.slice(0));
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-sender', PcmSender);
