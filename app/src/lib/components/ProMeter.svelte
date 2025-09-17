<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { amplitudeToDB, dbToNormalized, applyBallistics } from '$lib/audio-utils';
	import type { MeterColors } from '$lib/audio-types';

	let {
		leftAnalyser,
		rightAnalyser,
		colors = { safe: '#10b981', warning: '#f59e0b', clip: '#ef4444' },
		clipLevel = -3,
		warnLevel = -12,
		attackTime = 15,
		releaseTime = 250,
		peakHold = 1000
	} = $props<{
		leftAnalyser: AnalyserNode | null;
		rightAnalyser: AnalyserNode | null;
		colors?: MeterColors;
		clipLevel?: number;
		warnLevel?: number;
		attackTime?: number;
		releaseTime?: number;
		peakHold?: number;
	}>();

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null = null;
	let animationFrame: number;
	let width = 0;
	let height = 0;
	let dpr = 1;

	// Meter state
	let leftLevel = $state(-60);
	let rightLevel = $state(-60);
	let leftPeakLevel = $state(-60);
	let rightPeakLevel = $state(-60);
	let leftPeakTime = $state(0);
	let rightPeakTime = $state(0);
	let leftClipTime = $state(0);
	let rightClipTime = $state(0);

	// Data arrays
	let leftDataArray: Float32Array;
	let rightDataArray: Float32Array;

	const DB_MIN = -60;
	const DB_MAX = 0;

	function setupCanvas() {
		if (!canvas) return;

		const rect = canvas.getBoundingClientRect();
		width = rect.width;
		height = rect.height;
		dpr = window.devicePixelRatio || 1;

		canvas.width = width * dpr;
		canvas.height = height * dpr;
		canvas.style.width = `${width}px`;
		canvas.style.height = `${height}px`;

		ctx = canvas.getContext('2d');
		if (ctx) {
			ctx.scale(dpr, dpr);
		}

		// Initialize data arrays
		if (leftAnalyser) {
			leftDataArray = new Float32Array(leftAnalyser.frequencyBinCount);
		}
		if (rightAnalyser) {
			rightDataArray = new Float32Array(rightAnalyser.frequencyBinCount);
		}
	}

	function updateMeter() {
		if (!ctx || !leftAnalyser || !rightAnalyser) return;

		const now = Date.now();

		// Get frequency data
		leftAnalyser.getFloatFrequencyData(leftDataArray);
		rightAnalyser.getFloatFrequencyData(rightDataArray);

		// Calculate RMS levels
		let leftSum = 0;
		let rightSum = 0;
		for (let i = 0; i < leftDataArray.length; i++) {
			leftSum += Math.pow(10, leftDataArray[i] / 20);
			rightSum += Math.pow(10, rightDataArray[i] / 20);
		}
		const leftRms = Math.sqrt(leftSum / leftDataArray.length);
		const rightRms = Math.sqrt(rightSum / rightDataArray.length);

		const leftDb = amplitudeToDB(leftRms, DB_MIN);
		const rightDb = amplitudeToDB(rightRms, DB_MIN);

		// Apply ballistics
		leftLevel = applyBallistics(leftLevel, leftDb, attackTime, releaseTime);
		rightLevel = applyBallistics(rightLevel, rightDb, attackTime, releaseTime);

		// Update peaks
		if (leftLevel > leftPeakLevel) {
			leftPeakLevel = leftLevel;
			leftPeakTime = now;
		} else if (now - leftPeakTime > peakHold) {
			leftPeakLevel = Math.max(leftPeakLevel - 0.5, leftLevel);
		}

		if (rightLevel > rightPeakLevel) {
			rightPeakLevel = rightLevel;
			rightPeakTime = now;
		} else if (now - rightPeakTime > peakHold) {
			rightPeakLevel = Math.max(rightPeakLevel - 0.5, rightLevel);
		}

		// Check for clipping
		if (leftLevel > clipLevel) leftClipTime = now;
		if (rightLevel > clipLevel) rightClipTime = now;

		drawMeter();
		animationFrame = requestAnimationFrame(updateMeter);
	}

	function drawMeter() {
		if (!ctx) return;

		// Clear canvas
		ctx.clearRect(0, 0, width, height);

		// Draw background
		ctx.fillStyle = '#1a1a1a';
		ctx.fillRect(0, 0, width, height);

		// Draw scale
		drawScale();

		// Draw meters
		drawChannelMeter(leftLevel, leftPeakLevel, leftClipTime, 0, 'L');
		drawChannelMeter(rightLevel, rightPeakLevel, rightClipTime, 1, 'R');
	}

	function drawScale() {
		if (!ctx) return;

		const meterWidth = width / 2 - 20;
		const meterHeight = height - 40;
		const startY = 20;

		// Draw dB scale
		ctx.fillStyle = '#666666';
		ctx.font = '10px monospace';
		ctx.textAlign = 'right';

		const dbMarks = [0, -3, -6, -12, -18, -24, -36, -48, -60];
		dbMarks.forEach((db) => {
			if (db >= DB_MIN) {
				const y = startY + meterHeight * (1 - dbToNormalized(db, DB_MIN, DB_MAX));
				ctx.fillText(db.toString(), meterWidth - 5, y + 3);

				// Draw tick marks
				ctx.strokeStyle = '#333333';
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.moveTo(meterWidth - 10, y);
				ctx.lineTo(meterWidth - 2, y);
				ctx.stroke();
			}
		});
	}

	function drawChannelMeter(
		level: number,
		peakLevel: number,
		clipTime: number,
		channel: number,
		label: string
	) {
		if (!ctx) return;

		const meterWidth = width / 2 - 20;
		const meterHeight = height - 40;
		const startX = channel * (width / 2) + 10;
		const startY = 20;

		// Draw meter background
		ctx.fillStyle = '#000000';
		ctx.fillRect(startX, startY, meterWidth, meterHeight);

		// Draw warning and clip zones
		const warnY = startY + meterHeight * (1 - dbToNormalized(warnLevel, DB_MIN, DB_MAX));
		const clipY = startY + meterHeight * (1 - dbToNormalized(clipLevel, DB_MIN, DB_MAX));

		ctx.fillStyle = colors.warning + '20';
		ctx.fillRect(startX, warnY, meterWidth, clipY - warnY);

		ctx.fillStyle = colors.clip + '20';
		ctx.fillRect(startX, clipY, meterWidth, startY + meterHeight - clipY);

		// Draw level bar
		const levelHeight = meterHeight * dbToNormalized(level, DB_MIN, DB_MAX);
		const levelY = startY + meterHeight - levelHeight;

		let barColor = colors.safe;
		if (level > clipLevel) barColor = colors.clip;
		else if (level > warnLevel) barColor = colors.warning;

		// Create gradient
		const gradient = ctx.createLinearGradient(startX, levelY, startX, startY + meterHeight);
		gradient.addColorStop(0, barColor + 'FF');
		gradient.addColorStop(1, barColor + '80');

		ctx.fillStyle = gradient;
		ctx.fillRect(startX, levelY, meterWidth, levelHeight);

		// Draw peak indicator
		if (peakLevel > DB_MIN) {
			const peakY = startY + meterHeight * (1 - dbToNormalized(peakLevel, DB_MIN, DB_MAX));
			ctx.fillStyle = '#ffffff';
			ctx.fillRect(startX - 2, peakY - 1, meterWidth + 4, 2);
		}

		// Draw clip indicator
		const now = Date.now();
		if (now - clipTime < 2000) {
			ctx.fillStyle = colors.clip;
			ctx.fillRect(startX - 2, startY, 4, meterHeight);
		}

		// Draw channel label
		ctx.fillStyle = '#ffffff';
		ctx.font = 'bold 12px monospace';
		ctx.textAlign = 'center';
		ctx.fillText(label, startX + meterWidth / 2, startY - 5);
	}

	onMount(() => {
		setupCanvas();
		if (leftAnalyser && rightAnalyser) {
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
		if (leftAnalyser && rightAnalyser) {
			setupCanvas();
			updateMeter();
		}
	});
</script>

<div class="pro-meter">
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.pro-meter {
		width: 100%;
		height: 100%;
		background-color: #0a0a0a;
		border-radius: 8px;
		border: 1px solid #333333;
		position: relative;
		overflow: hidden;
	}

	.pro-meter canvas {
		width: 100%;
		height: 100%;
		display: block;
	}
</style>
