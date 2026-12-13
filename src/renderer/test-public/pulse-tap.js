// Spike S3 measurement: reports the audio-clock time of each sync pulse that passes through (design 6.6).
class PulseTap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.last = -1
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0]
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        const t = (currentFrame + i) / sampleRate
        if (Math.abs(channel[i]) > 0.5 && t - this.last > 0.1) {
          this.last = t
          this.port.postMessage(t)
        }
      }
    }
    return true
  }
}
registerProcessor('pulse-tap', PulseTap)
