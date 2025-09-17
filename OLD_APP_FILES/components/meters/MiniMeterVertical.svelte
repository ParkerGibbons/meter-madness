<script lang="ts">
	import { onMount } from 'svelte';

	let {
		leftAnalyser = null,
		rightAnalyser = null,
		colors = {
			safe: '#10b981',
			warning: '#f59e0b',
			clip: '#ef4444'
		},
		isPlaying = true,
		warningThreshold = -12,
		clipThreshold = -3
	} = $props<{
		leftAnalyser: AnalyserNode | null;
		rightAnalyser: AnalyserNode | null;
		colors?: {
			safe: string;
			warning: string;
			clip: string;
		};
		isPlaying?: boolean;
		warningThreshold?: number;
		clipThreshold?: number;
	}>();

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null = null;
	let leftLevel = $state(0);
	let rightLevel = $state(0);
	let leftPeak = $state(0);
	let rightPeak = $state(0);
	let leftPeakTimeout: number;
	let rightPeakTimeout: number;
	let animationFrame: number;
	let leftDataArray: Float32Array;
	let rightDataArray: Float32Array;
	let isRunning = $state(false);

	// Constants for meter display
	const BLOCKS = 6;
	const DB_MIN = -60; // Match main meter range
	const DB_WARN = warningThreshold;
	const DB_CLIP = clipThreshold;
	const PEAK_HOLD_MS = 2000;

	let leftClipTimeout: number;
	let rightClipTimeout: number;
	let leftIsClipping = $state(false);
	let rightIsClipping = $state(false);

	function updatePeak(channel: 'left' | 'right', value: number, dbValue: number) {
		const peak = channel === 'left' ? leftPeak : rightPeak;
		const timeout = channel === 'left' ? leftPeakTimeout : rightPeakTimeout;
		const clipTimeout = channel === 'left' ? leftClipTimeout : rightClipTimeout;

		// Handle clipping state
		if (dbValue >= DB_CLIP) {
			if (clipTimeout) clearTimeout(clipTimeout);
			if (channel === 'left') {
				leftIsClipping = true;
				leftClipTimeout = window.setTimeout(() => (leftIsClipping = false), PEAK_HOLD_MS);
			} else {
				rightIsClipping = true;
				rightClipTimeout = window.setTimeout(() => (rightIsClipping = false), PEAK_HOLD_MS);
			}
		}

		// Only update peak if the new value is higher
		if (value > peak) {
			if (timeout) clearTimeout(timeout);
			if (channel === 'left') {
				leftPeak = value;
				leftPeakTimeout = window.setTimeout(() => (leftPeak = 0), PEAK_HOLD_MS);
			} else {
				rightPeak = value;
				rightPeakTimeout = window.setTimeout(() => (rightPeak = 0), PEAK_HOLD_MS);
			}
		}
	}

	function updateLevels() {
		if (!leftAnalyser || !rightAnalyser || !isRunning) {
			return;
		}

		// Initialize data arrays if needed
		if (!leftDataArray || leftDataArray.length !== leftAnalyser.frequencyBinCount) {
			leftDataArray = new Float32Array(leftAnalyser.frequencyBinCount);
		}
		if (!rightDataArray || rightDataArray.length !== rightAnalyser.frequencyBinCount) {
			rightDataArray = new Float32Array(rightAnalyser.frequencyBinCount);
		}

		// Get data from both analyzers
		leftAnalyser.getFloatTimeDomainData(leftDataArray);
		rightAnalyser.getFloatTimeDomainData(rightDataArray);

		// Process left channel
		let peakLeft = 0;
		for (let i = 0; i < leftDataArray.length; i++) {
			peakLeft = Math.max(peakLeft, Math.abs(leftDataArray[i]));
		}

		// Process right channel
		let peakRight = 0;
		for (let i = 0; i < rightDataArray.length; i++) {
			peakRight = Math.max(peakRight, Math.abs(rightDataArray[i]));
		}

		// Convert to dB with proper scaling
		const dbLeft = 20 * Math.log10(Math.max(peakLeft, 1e-10));
		const dbRight = 20 * Math.log10(Math.max(peakRight, 1e-10));

		// Normalize to 0-1 range with smoother scaling
		const normalizeDb = (db: number) => {
			// Clamp to range and normalize
			const clamped = Math.max(DB_MIN, Math.min(0, db));
			return (clamped - DB_MIN) / -DB_MIN;
		};

		const normalizedLeft = normalizeDb(dbLeft);
		const normalizedRight = normalizeDb(dbRight);

		// Update peaks independently
		updatePeak('left', normalizedLeft, dbLeft);
		updatePeak('right', normalizedRight, dbRight);

		// Smoother response for level changes
		const attackTime = 0.1; // Fast attack
		const releaseTime = 0.8; // Slower release

		const getCoeff = (time: number) => Math.exp(-1 / (time * 60));
		const attackCoeff = getCoeff(attackTime);
		const releaseCoeff = getCoeff(releaseTime);

		// Apply ballistics
		leftLevel =
			normalizedLeft > leftLevel
				? normalizedLeft * (1 - attackCoeff) + leftLevel * attackCoeff
				: normalizedLeft * (1 - releaseCoeff) + leftLevel * releaseCoeff;

		rightLevel =
			normalizedRight > rightLevel
				? normalizedRight * (1 - attackCoeff) + rightLevel * attackCoeff
				: normalizedRight * (1 - releaseCoeff) + rightLevel * releaseCoeff;

		draw();
		animationFrame = requestAnimationFrame(updateLevels);
	}

	function draw() {
		if (!ctx) return;

		// Clear canvas
		ctx.fillStyle = '#000000';
		ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

		const width = ctx.canvas.width;
		const height = ctx.canvas.height;

		// Block dimensions
		const blockWidth = 8;
		const blockHeight = 6;
		const blockGap = 2;
		const channelGap = 4;

		// Calculate positions for two vertical channels side by side
		const totalWidth = blockWidth * 2 + channelGap;
		const startX = Math.floor((width - totalWidth) / 2);

		// Draw function for a single channel
		function drawChannel(x: number, level: number, peakLevel: number, isClipping: boolean) {
			if (!ctx) return;

			for (let i = 0; i < BLOCKS; i++) {
				// Calculate y position from bottom to top
				const y = height - 2 - (i + 1) * (blockHeight + blockGap);

				// Calculate thresholds for this block - map to exact dB values
				const blockThresholds = [
					-50, // First green
					-40,
					-30,
					-20, // Last green
					DB_WARN, // Yellow
					DB_CLIP // Red/clip
				];

				const blockDb = blockThresholds[i];
				const nextBlockDb = i < BLOCKS - 1 ? blockThresholds[i + 1] : 0;

				// Normalize block thresholds to 0-1 range
				const blockStart = (blockDb - DB_MIN) / -DB_MIN;

				// Determine segment color based on dB thresholds
				let color;
				if (blockDb >= DB_CLIP) {
					// For the clip segment, show red if we're in a clipping state, regardless of current level
					color = isClipping ? colors.clip : colors.safe;
					// Force the clip segment to stay lit while in clipping state
					if (isClipping) {
						const isLit = true;
						ctx.fillStyle = isLit ? color : 'rgba(255, 255, 255, 0.08)';
						ctx.beginPath();
						ctx.roundRect(Math.round(x), Math.round(y), blockWidth, blockHeight, 1);
						ctx.fill();
						continue;
					}
				} else if (blockDb >= DB_WARN) {
					color = colors.warning;
				} else {
					color = colors.safe;
				}

				// Simple threshold check - if level is above this block's threshold, light it up
				const isLit = level >= blockStart;

				// Draw block with anti-aliased edges
				ctx.fillStyle = isLit ? color : 'rgba(255, 255, 255, 0.08)';
				ctx.beginPath();
				ctx.roundRect(Math.round(x), Math.round(y), blockWidth, blockHeight, 1);
				ctx.fill();
			}
		}

		// Draw both channels
		drawChannel(startX, leftLevel, leftPeak, leftIsClipping); // Left channel
		drawChannel(startX + blockWidth + channelGap, rightLevel, rightPeak, rightIsClipping); // Right channel

		if (!isPlaying) {
			ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
			ctx.fillRect(0, 0, width, height);
		}
	}

	function startUpdates() {
		if (isRunning) return;
		isRunning = true;
		updateLevels();
	}

	function stopUpdates() {
		isRunning = false;
		if (animationFrame) {
			cancelAnimationFrame(animationFrame);
		}
		if (leftPeakTimeout) clearTimeout(leftPeakTimeout);
		if (rightPeakTimeout) clearTimeout(rightPeakTimeout);
		if (leftClipTimeout) clearTimeout(leftClipTimeout);
		if (rightClipTimeout) clearTimeout(rightClipTimeout);
		leftIsClipping = false;
		rightIsClipping = false;
	}

	$effect(() => {
		if (isPlaying && leftAnalyser && rightAnalyser) {
			startUpdates();
		} else {
			stopUpdates();
		}
		draw(); // Always redraw to show current state
	});

	onMount(() => {
		ctx = canvas.getContext('2d');
		if (!ctx) return;

		// Set up canvas with fixed dimensions, no scaling
		canvas.width = 32; // Doubled from 16
		canvas.height = 64; // Doubled from 32

		// Disable image smoothing for crisp pixels
		ctx.imageSmoothingEnabled = false;

		// Initial draw
		draw();

		return () => {
			stopUpdates();
		};
	});
</script>

<div
	class="border-border inline-block h-[64px] w-[32px] rounded-md border bg-card shadow-[0_-1px_0_1px_rgba(255,255,255,0.1)_inset]"
>
	<canvas bind:this={canvas} width="32" height="64" class="h-full w-full"></canvas>
</div>
