// Utility Functions

import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Utility function to merge Tailwind classes
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Audio Metering Utilities

/**
 * Converts an amplitude value to decibels (dBFS)
 * @param amplitude Amplitude value (0-1)
 * @param minDb Minimum dB value for clipping
 * @returns dB value
 */
export function amplitudeToDB(amplitude: number, minDb = -90): number {
  // Use proper dBFS calculation (0 dBFS = 1.0 amplitude)
  if (amplitude <= 0) return minDb;
  return 20 * Math.log10(amplitude);
}

/**
 * Converts a decibel value to a normalized value (0-1)
 * @param db The decibel value
 * @param minDb The minimum dB value (defaults to -90)
 * @param maxDb The maximum dB value (defaults to 0)
 * @returns Normalized value between 0-1
 */
export function dbToNormalized(db: number, minDb = -90, maxDb = 0): number {
  // Clamp dB to range
  const clampedDb = Math.max(minDb, Math.min(maxDb, db));
  // Map to 0-1 range
  return (clampedDb - minDb) / (maxDb - minDb);
}

/**
 * Apply ballistics to a meter value (smoothing)
 * @param currentValue Current meter value
 * @param targetValue Target meter value
 * @param attackTime Attack time in ms
 * @param releaseTime Release time in ms
 * @param deltaTime Time since last update in ms
 * @returns New meter value
 */
export function applyBallistics(
  currentValue: number,
  targetValue: number,
  attackTime: number,
  releaseTime: number,
  deltaTime = 16.67
): number {
  // Calculate coefficients based on time constants
  const attackCoeff = 1 - Math.exp(-deltaTime / attackTime);
  const releaseCoeff = 1 - Math.exp(-deltaTime / releaseTime);

  // Apply different coefficient based on whether level is rising or falling
  const coeff = targetValue > currentValue ? attackCoeff : releaseCoeff;

  // Apply smoothing
  return currentValue + coeff * (targetValue - currentValue);
}

/**
 * Convert hex color to rgba string
 * @param hex Hex color string
 * @param alpha Alpha value (0-1)
 * @returns rgba string
 */
export function hexToRgba(hex: string, alpha = 1): string {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return `rgba(0, 0, 0, ${alpha})`;

  const r = parseInt(result[1], 16);
  const g = parseInt(result[2], 16);
  const b = parseInt(result[3], 16);

  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
