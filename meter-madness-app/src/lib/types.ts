// Audio Metering Types
export interface MeterColors {
  safe: string;
  warning: string;
  clip: string;
}

export interface OscilloscopeProps {
  analyserNode?: AnalyserNode | null;
  leftAnalyser?: AnalyserNode | null;
  rightAnalyser?: AnalyserNode | null;
  colors?: {
    safe: string;
    warning: string;
    clip: string;
  };
  clipLevel?: number;
  warnLevel?: number;
  dbMin?: number;
  backgroundColor?: string;
  labelColor?: string;
  resolution?: number;
  lineWidth?: number;
  gridOpacity?: number;
  visualStyle?: 'classic' | 'dots' | 'bars' | 'vector';
  renderAlgorithm?: 'raw' | 'interpolated' | 'fft';
  persistence?: number;
  verticalOffset?: number;
  colorMode?: 'amplitude' | 'vertical';
}

export interface WaveformProps {
  audioBuffer: AudioBuffer | null;
  currentTime: number;
  clipLevel?: number;
  warnLevel?: number;
  dbMin?: number;
  colors?: {
    safe: string;
    warning: string;
    clip: string;
  };
  backgroundColor?: string;
  labelColor?: string;
  visualStyle?: 'classic' | 'minimal' | 'blocks' | 'points';
  renderAlgorithm?: 'peak' | 'rms' | 'average';
  zoom?: number;
  lineWidth?: number;
  fillOpacity?: number;
  unplayedOpacity?: number;
  attackTime?: number;
  releaseTime?: number;
  peakHold?: number;
  clipIndicatorDuration?: number;
}
