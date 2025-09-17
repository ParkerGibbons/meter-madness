<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { amplitudeToDB, dbToNormalized, applyBallistics } from '$lib/audio-utils';
	import type { MeterColors } from '$lib/audio-types';

	let {
		analyserNode,
		colors = { safe: '#10b981', warning: '#f59e0b', clip: '#ef4444' },
		clipLevel = -3,
		warnLevel = -12,
		dbMin = -48,
		attackTime = 10,
		releaseTime = 100,
		style = 'vertical',
		label = 'Audio Meter'
	} = $props<{
		analyserNode: AnalyserNode | null;
		colors?: MeterColors;
		clipLevel?: number;
		warnLevel?: number;
		dbMin?: number;
		attackTime?: number;
		releaseTime?: number;
		style?: 'vertical' | 'horizontal' | 'circular';
		label?: string;
	}>();

	let meterCanvas: HTMLCanvasElement;
	let animationFrame: number;
	let currentLevel = $state(0);
	let peakLevel = $state(0);
	let lastUpdateTime = $state(0);

	const dataArray = new Uint8Array(256);

	function updateMeter() {
		if (!analyserNode || !meterCanvas) return;

		const canvas = meterCanvas;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		// Get frequency data
		analyserNode.getByteFrequencyData(dataArray);

		// Calculate RMS level
		let sum = 0;
		for (let i = 0; i < dataArray.length; i++) {
			sum += (dataArray[i] / 255) ** 2;
		}
		const rms = Math.sqrt(sum / dataArray.length);
		const db = amplitudeToDB(rms, dbMin);

		// Apply ballistics
		const now = Date.now();
		const deltaTime = now - lastUpdateTime;
		currentLevel = applyBallistics(currentLevel, db, attackTime, releaseTime, deltaTime);
		
		// Update peak hold
		if (currentLevel > peakLevel) {
			peakLevel = currentLevel;
		} else {
			// Peak decay
			peakLevel = Math.max(peakLevel - 0.5, currentLevel);
		}
		
		lastUpdateTime = now;

		// Draw meter
		drawMeter(ctx, canvas, currentLevel, peakLevel);

		animationFrame = requestAnimationFrame(updateMeter);
	}

	function drawMeter(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, level: number, peak: number) {
		const { width, height } = canvas;
		ctx.clearRect(0, 0, width, height);

		// Normalize levels
		const normalizedLevel = dbToNormalized(level, dbMin, 0);
		const normalizedPeak = dbToNormalized(peak, dbMin, 0);
		const normalizedWarn = dbToNormalized(warnLevel, dbMin, 0);
		const normalizedClip = dbToNormalized(clipLevel, dbMin, 0);

		if (style === 'vertical') {
			drawVerticalMeter(ctx, width, height, normalizedLevel, normalizedPeak, normalizedWarn, normalizedClip);
		} else if (style === 'horizontal') {
			drawHorizontalMeter(ctx, width, height, normalizedLevel, normalizedPeak, normalizedWarn, normalizedClip);
		} else {
			drawCircularMeter(ctx, width, height, normalizedLevel, normalizedPeak, normalizedWarn, normalizedClip);
		}

		// Draw label
		ctx.fillStyle = '#ffffff';
		ctx.font = '12px monospace';
		ctx.textAlign = 'center';
		ctx.fillText(label, width / 2, height - 5);
	}

	function drawVerticalMeter(
		ctx: CanvasRenderingContext2D,
		width: number,
		height: number,
		level: number,
		peak: number,
		warnThreshold: number,
		clipThreshold: number
	) {
		const barWidth = width * 0.8;
		const barHeight = height - 30;
		const barX = (width - barWidth) / 2;
		const barY = 20;

		// Draw background
		ctx.fillStyle = '#1a1a1a';
		ctx.fillRect(barX, barY, barWidth, barHeight);

		// Draw warning and clip zones
		const warnY = barY + barHeight * (1 - warnThreshold);
		const clipY = barY + barHeight * (1 - clipThreshold);

		ctx.fillStyle = colors.warning + '20';
		ctx.fillRect(barX, warnY, barWidth, clipY - warnY);

		ctx.fillStyle = colors.clip + '20';
		ctx.fillRect(barX, clipY, barWidth, barY + barHeight - clipY);

		// Draw level bar
		const levelHeight = barHeight * level;
		const levelY = barY + barHeight - levelHeight;

		let barColor = colors.safe;
		if (level > clipThreshold) barColor = colors.clip;
		else if (level > warnThreshold) barColor = colors.warning;

		ctx.fillStyle = barColor;
		ctx.fillRect(barX, levelY, barWidth, levelHeight);

		// Draw peak indicator
		if (peak > 0) {
			const peakY = barY + barHeight * (1 - peak);
			ctx.fillStyle = '#ffffff';
			ctx.fillRect(barX - 2, peakY - 1, barWidth + 4, 2);
		}
	}

	function drawHorizontalMeter(
		ctx: CanvasRenderingContext2D,
		width: number,
		height: number,
		level: number,
		peak: number,
		warnThreshold: number,
		clipThreshold: number
	) {
		const barWidth = width - 20;
		const barHeight = height * 0.6;
		const barX = 10;
		const barY = (height - barHeight) / 2;

		// Draw background
		ctx.fillStyle = '#1a1a1a';
		ctx.fillRect(barX, barY, barWidth, barHeight);

		// Draw warning and clip zones
		const warnX = barX + barWidth * warnThreshold;
		const clipX = barX + barWidth * clipThreshold;

		ctx.fillStyle = colors.warning + '20';
		ctx.fillRect(warnX, barY, clipX - warnX, barHeight);

		ctx.fillStyle = colors.clip + '20';
		ctx.fillRect(clipX, barY, barX + barWidth - clipX, barHeight);

		// Draw level bar
		const levelWidth = barWidth * level;

		let barColor = colors.safe;
		if (level > clipThreshold) barColor = colors.clip;
		else if (level > warnThreshold) barColor = colors.warning;

		ctx.fillStyle = barColor;
		ctx.fillRect(barX, barY, levelWidth, barHeight);

		// Draw peak indicator
		if (peak > 0) {
			const peakX = barX + barWidth * peak;
			ctx.fillStyle = '#ffffff';
			ctx.fillRect(peakX - 1, barY - 2, 2, barHeight + 4);
		}
	}

	function drawCircularMeter(
		ctx: CanvasRenderingContext2D,
		width: number,
		height: number,
		level: number,
		peak: number,
		warnThreshold: number,
		clipThreshold: number
	) {
		const centerX = width / 2;
		const centerY = height / 2;
		const radius = Math.min(width, height) / 2 - 20;

		// Draw background arc
		ctx.strokeStyle = '#1a1a1a';
		ctx.lineWidth = 8;
		ctx.beginPath();
		ctx.arc(centerX, centerY, radius, Math.PI, 0);
		ctx.stroke();

		// Draw level arc
		const angle = Math.PI * level;

		let arcColor = colors.safe;
		if (level > clipThreshold) arcColor = colors.clip;
		else if (level > warnThreshold) arcColor = colors.warning;

		ctx.strokeStyle = arcColor;
		ctx.lineWidth = 8;
		ctx.beginPath();
		ctx.arc(centerX, centerY, radius, Math.PI, Math.PI + angle);
		ctx.stroke();

		// Draw peak indicator
		if (peak > 0) {
			const peakAngle = Math.PI * peak;
			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc(centerX, centerY, radius + 5, Math.PI + peakAngle - 0.05, Math.PI + peakAngle + 0.05);
			ctx.stroke();
		}
	}

	onMount(() => {
		if (analyserNode) {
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
			updateMeter();
		}
	});
</script>

<div class="audio-meter">
	<canvas bind:this={meterCanvas} class="w-full h-full"></canvas>
</div>

<style>
	.audio-meter {
		width: 100%;
		height: 100%;
		background-color: #111827;
		border-radius: 8px;
		border: 1px solid #374151;
	}
</style>
