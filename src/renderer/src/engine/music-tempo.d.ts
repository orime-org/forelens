// It comes without types: what we use of it.
declare module 'music-tempo' {
  export default class MusicTempo {
    constructor(audioData: Float32Array, params?: { bufferSize?: number; hopSize?: number; timeStep?: number })
    tempo: string
    beats: number[]
    spectralFlux: number[]
  }
}
