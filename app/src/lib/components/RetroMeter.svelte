<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { amplitudeToDB, applyBallistics } from '$lib/audio-utils';
	import type { MeterColors } from '$lib/audio-types';

	let {
		analyserNode,
		colors = {
			needle: '#ffffff',
			scale: '#666666',
			warning: '#f59e0b',
			clip: '#ef4444'
		},
		clipLevel = -3,
		warnLevel = -12,
		attackTime = 300,
		releaseTime = 300
	} = $props<{
		analyserNode: AnalyserNode | null;
		colors?: {
			needle: string;
			scale: string;
			warning: string;
			clip: string;
		};
		clipLevel?: number;
		warnLevel?: number;
		attackTime?: number;
		releaseTime?: number;
	}>();

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null = null;
	let animationFrame: number;
	let currentLevel = $state(-60);
	let dataArray: Float32Array;

	// VU meter constants
	const CENTER_X = 64;
	const CENTER_Y = 64;
	const NEEDLE_LENGTH = 48;
	const MIN_ANGLE = Math.PI;
	const MAX_ANGLE = 0;
	const DB_MIN = -60;
	const DB_MAX = 0;

	function updateMeter() {
		if (!ctx || !analyserNode) return;

		// Get time domain data for RMS calculation
		analyserNode.getFloatTimeDomainData(dataArray);

		// Calculate RMS
		let sum = 0;
		for (let i = 0; i < dataArray.length; i++) {
			sum += dataArray[i] * dataArray[i];
		}
		const rms = Math.sqrt(sum / dataArray.length);
		const db = amplitudeToDB(rms, DB_MIN);

		// Apply ballistics
		currentLevel = applyBallistics(currentLevel, db, attackTime, releaseTime);

		drawMeter();
		animationFrame = requestAnimationFrame(updateMeter);
	}

	function drawMeter() {
		if (!ctx) return;

		// Clear canvas
		ctx.clearRect(0, 0, 128, 128);

		// Draw background circle
		ctx.fillStyle = '#1a1a1a';
		ctx.beginPath();
		ctx.arc(CENTER_X, CENTER_Y, 60, 0, Math.PI * 2);
		ctx.fill();

		// Draw scale arc
		ctx.strokeStyle = colors.scale;
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(CENTER_X, CENTER_Y, 55, MIN_ANGLE, MAX_ANGLE);
		ctx.stroke();

		// Draw scale marks and labels
		drawScale();

		// Draw warning and clip zones
		drawWarningZone();
		drawClipZone();

		// Draw needle
		drawNeedle();

		// Draw center dot
		ctx.fillStyle = '#333333';
		ctx.beginPath();
		ctx.arc(CENTER_X, CENTER_Y, 4, 0, Math.PI * 2);
		ctx.fill();
	}

	function drawScale() {
		if (!ctx) return;

		ctx.fillStyle = colors.scale;
		ctx.font = '10px monospace';
		ctx.textAlign = 'center';

		const dbMarks = [0, -3, -6, -12, -18, -24, -36, -48, -60];

		dbMarks.forEach((db, index) => {
			const angle = MIN_ANGLE + (MAX_ANGLE - MIN_ANGLE) * ((DB_MAX - db) / (DB_MAX - DB_MIN));

			// Calculate position for mark
			const markLength = index % 2 === 0 ? 8 : 4; // Major and minor marks
			const x1 = CENTER_X + Math.cos(angle) * (55 - markLength);
			const y1 = CENTER_Y + Math.sin(angle) * (55 - markLength);
			const x2 = CENTER_X + Math.cos(angle) * 55;
			const y2 = CENTER_Y + Math.sin(angle) * 55;

			// Draw mark
			ctx.strokeStyle = colors.scale;
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.moveTo(x1, y1);
			ctx.lineTo(x2, y2);
			ctx.stroke();

			// Draw label for major marks
			if (index % 2 === 0) {
				const labelX = CENTER_X + Math.cos(angle) * 45;
				const labelY = CENTER_Y + Math.sin(angle) * 45 + 3;
				ctx.fillText(db.toString(), labelX, labelY);
			}
		});
	}

	function drawWarningZone() {
		if (!ctx) return;

		const warnAngle =
			MIN_ANGLE + (MAX_ANGLE - MIN_ANGLE) * ((DB_MAX - warnLevel) / (DB_MAX - DB_MIN));
		const clipAngle =
			MIN_ANGLE + (MAX_ANGLE - MIN_ANGLE) * ((DB_MAX - clipLevel) / (DB_MAX - DB_MIN));

		ctx.strokeStyle = colors.warning + '60';
		ctx.lineWidth = 8;
		ctx.beginPath();
		ctx.arc(CENTER_X, CENTER_Y, 55, warnAngle, clipAngle);
		ctx.stroke();
	}

	function drawClipZone() {
		if (!ctx) return;

		const clipAngle =
			MIN_ANGLE + (MAX_ANGLE - MIN_ANGLE) * ((DB_MAX - clipLevel) / (DB_MAX - DB_MIN));

		ctx.strokeStyle = colors.clip + '60';
		ctx.lineWidth = 8;
		ctx.beginPath();
		ctx.arc(CENTER_X, CENTER_Y, 55, clipAngle, MAX_ANGLE);
		ctx.stroke();
	}

	function drawNeedle() {
		if (!ctx) return;

		// Calculate needle angle based on current level
		const normalizedLevel = Math.max(0, Math.min(1, (currentLevel - DB_MIN) / (DB_MAX - DB_MIN)));
		const needleAngle = MIN_ANGLE + (MAX_ANGLE - MIN_ANGLE) * normalizedLevel;

		// Calculate needle tip position
		const tipX = CENTER_X + Math.cos(needleAngle) * NEEDLE_LENGTH;
		const tipY = CENTER_Y + Math.sin(needleAngle) * NEEDLE_LENGTH;

		// Draw needle
		ctx.strokeStyle = colors.needle;
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(CENTER_X, CENTER_Y);
		ctx.lineTo(tipX, tipY);
		ctx.stroke();

		// Draw needle tip
		ctx.fillStyle = colors.needle;
		ctx.beginPath();
		ctx.arc(tipX, tipY, 2, 0, Math.PI * 2);
		ctx.fill();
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

<div class="retro-meter">
	<canvas bind:this={canvas} width="128" height="128"></canvas>
</div>

<style>
	.retro-meter {
		width: 100%;
		height: 100%;
		background-color: #0a0a0a;
		border-radius: 8px;
		border: 1px solid #333333;
		display: flex;
		align-items: center;
		justify-content: center;
		position: relative;
		overflow: hidden;
	}

	.retro-meter canvas {
		max-width: 100%;
		max-height: 100%;
		display: block;
	}
</style>
