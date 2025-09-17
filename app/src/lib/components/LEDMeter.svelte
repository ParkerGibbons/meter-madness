<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { amplitudeToDB, dbToNormalized, applyBallistics } from '$lib/audio-utils';
	import type { MeterColors } from '$lib/audio-types';

	let {
		analyserNode,
		colors = { safe: '#10b981', warning: '#f59e0b', clip: '#ef4444' },
		clipLevel = -3,
		warnLevel = -12,
		attackTime = 10,
		releaseTime = 100,
		orientation = 'vertical'
	} = $props<{
		analyserNode: AnalyserNode | null;
		colors?: MeterColors;
		clipLevel?: number;
		warnLevel?: number;
		attackTime?: number;
		releaseTime?: number;
		orientation?: 'vertical' | 'horizontal';
	}>();

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null = null;
	let animationFrame: number;
	let currentLevel = $state(-60);
	let peakLevel = $state(-60);
	let peakTime = $state(0);
	let dataArray: Float32Array;

	const DB_MIN = -60;
	const DB_MAX = 0;
	const LED_COUNT = 32;
	const PEAK_HOLD_TIME = 1000;

	function updateMeter() {
		if (!ctx || !analyserNode) return;

		const now = Date.now();

		// Get frequency data
		analyserNode.getFloatFrequencyData(dataArray);

		// Calculate RMS level
		let sum = 0;
		for (let i = 0; i < dataArray.length; i++) {
			sum += Math.pow(10, dataArray[i] / 20);
		}
		const rms = Math.sqrt(sum / dataArray.length);
		const db = amplitudeToDB(rms, DB_MIN);

		// Apply ballistics
		currentLevel = applyBallistics(currentLevel, db, attackTime, releaseTime);

		// Update peak
		if (currentLevel > peakLevel) {
			peakLevel = currentLevel;
			peakTime = now;
		} else if (now - peakTime > PEAK_HOLD_TIME) {
			peakLevel = Math.max(peakLevel - 0.5, currentLevel);
		}

		drawMeter();
		animationFrame = requestAnimationFrame(updateMeter);
	}

	function drawMeter() {
		if (!ctx) return;

		// Clear canvas
		ctx.clearRect(0, 0, canvas.width, canvas.height);

		// Draw background
		ctx.fillStyle = '#0a0a0a';
		ctx.fillRect(0, 0, canvas.width, canvas.height);

		if (orientation === 'vertical') {
			drawVerticalLEDs();
		} else {
			drawHorizontalLEDs();
		}
	}

	function drawVerticalLEDs() {
		if (!ctx) return;

		const ledWidth = canvas.width - 20;
		const ledHeight = (canvas.height - 20) / LED_COUNT;
		const startX = 10;
		const startY = 10;

		// Calculate active LEDs
		const normalizedLevel = dbToNormalized(currentLevel, DB_MIN, DB_MAX);
		const normalizedPeak = dbToNormalized(peakLevel, DB_MIN, DB_MAX);
		const activeLEDs = Math.floor(normalizedLevel * LED_COUNT);
		const peakLED = Math.floor(normalizedPeak * LED_COUNT);

		for (let i = 0; i < LED_COUNT; i++) {
			const y = startY + i * ledHeight;
			const ledIndex = LED_COUNT - 1 - i; // Reverse order for vertical

			let ledColor = '#333333'; // Inactive color
			let glowIntensity = 0;

			if (ledIndex < activeLEDs) {
				// Determine color based on level
				const ledNormalized = ledIndex / LED_COUNT;

				if (ledNormalized > dbToNormalized(clipLevel, DB_MIN, DB_MAX)) {
					ledColor = colors.clip;
					glowIntensity = 1.0;
				} else if (ledNormalized > dbToNormalized(warnLevel, DB_MIN, DB_MAX)) {
					ledColor = colors.warning;
					glowIntensity = 0.8;
				} else {
					ledColor = colors.safe;
					glowIntensity = 0.6;
				}
			}

			// Draw LED with glow effect
			ctx.shadowColor = ledColor;
			ctx.shadowBlur = glowIntensity * 8;
			ctx.fillStyle = ledColor;
			ctx.fillRect(startX, y, ledWidth, ledHeight - 1);

			// Draw peak indicator
			if (ledIndex === peakLED && peakLED > activeLEDs) {
				ctx.shadowColor = '#ffffff';
				ctx.shadowBlur = 10;
				ctx.fillStyle = '#ffffff';
				ctx.fillRect(startX, y, ledWidth, ledHeight - 1);
			}

			ctx.shadowBlur = 0;
		}
	}

	function drawHorizontalLEDs() {
		if (!ctx) return;

		const ledWidth = (canvas.width - 20) / LED_COUNT;
		const ledHeight = canvas.height - 20;
		const startX = 10;
		const startY = 10;

		// Calculate active LEDs
		const normalizedLevel = dbToNormalized(currentLevel, DB_MIN, DB_MAX);
		const normalizedPeak = dbToNormalized(peakLevel, DB_MIN, DB_MAX);
		const activeLEDs = Math.floor(normalizedLevel * LED_COUNT);
		const peakLED = Math.floor(normalizedPeak * LED_COUNT);

		for (let i = 0; i < LED_COUNT; i++) {
			const x = startX + i * ledWidth;

			let ledColor = '#333333'; // Inactive color
			let glowIntensity = 0;

			if (i < activeLEDs) {
				// Determine color based on level
				const ledNormalized = i / LED_COUNT;

				if (ledNormalized > dbToNormalized(clipLevel, DB_MIN, DB_MAX)) {
					ledColor = colors.clip;
					glowIntensity = 1.0;
				} else if (ledNormalized > dbToNormalized(warnLevel, DB_MIN, DB_MAX)) {
					ledColor = colors.warning;
					glowIntensity = 0.8;
				} else {
					ledColor = colors.safe;
					glowIntensity = 0.6;
				}
			}

			// Draw LED with glow effect
			ctx.shadowColor = ledColor;
			ctx.shadowBlur = glowIntensity * 8;
			ctx.fillStyle = ledColor;
			ctx.fillRect(x, startY, ledWidth - 1, ledHeight);

			// Draw peak indicator
			if (i === peakLED && peakLED > activeLEDs) {
				ctx.shadowColor = '#ffffff';
				ctx.shadowBlur = 10;
				ctx.fillStyle = '#ffffff';
				ctx.fillRect(x, startY, ledWidth - 1, ledHeight);
			}

			ctx.shadowBlur = 0;
		}
	}

	onMount(() => {
		if (analyserNode) {
			dataArray = new Float32Array(analyserNode.frequencyBinCount);
			updateMeter();
		}
	});

	onDestroy(() => {
		if (animationFrame) {
			cancelAnimationFrame(animationFrame);
		}
	});

	// Watch for analyser changes
	$effect(() => {
		if (analyserNode) {
			dataArray = new Float32Array(analyserNode.frequencyBinCount);
			updateMeter();
		}
	});
</script>

<div class="led-meter">
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.led-meter {
		width: 100%;
		height: 100%;
		background-color: #0a0a0a;
		border-radius: 8px;
		border: 1px solid #333333;
		position: relative;
		overflow: hidden;
	}

	.led-meter canvas {
		width: 100%;
		height: 100%;
		display: block;
	}
</style>
