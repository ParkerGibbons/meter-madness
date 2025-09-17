// Audio Metering Types

export interface MeterColors {
  safe: string;
  warning: string;
  clip: string;
}

export interface AudioSample {
  name: string;
  path: string;
  description: string;
}

export interface MeterSettings {
  clipLevel: number;
  warnLevel: number;
  dbMin: number;
  colors: MeterColors;
  attackTime: number;
  releaseTime: number;
}

export interface AudioContextInfo {
  sampleRate: number;
  bufferSize: number;
  numberOfChannels: number;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
}
