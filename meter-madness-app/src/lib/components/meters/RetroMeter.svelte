<script lang="ts">
	let {
		audioBuffer = null,
		currentTime = 0,
		attackTime = 300,
		releaseTime = 300,
		dimOnPause = false,
		isPlaying = true,
		analyserNode = null,
		colors = {
			needle: '#ffffff',
			scale: '#666666',
			warning: '#f59e0b',
			clip: '#ef4444'
		},
		clipLevel = 0,
		warnLevel = -12
	} = $props<{
		audioBuffer: AudioBuffer | null;
		currentTime?: number;
		attackTime?: number;
		releaseTime?: number;
		dimOnPause?: boolean;
		isPlaying?: boolean;
		analyserNode: AnalyserNode | null;
		colors?: {
			needle: string;
			scale: string;
			warning: string;
			clip: string;
		};
		clipLevel?: number;
		warnLevel?: number;
	}>();

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null = null;
	let currentLevel = $state(0);
	let animationFrame: number;
	let dataArray: Float32Array;
	let isRunning = $state(false);

	// Constants for VU meter
	const CENTER_X = 32;
	const CENTER_Y = 48;
	const NEEDLE_LENGTH = 28;
	const MIN_ANGLE = Math.PI;
	const MAX_ANGLE = 0;
	const DB_MIN = -60;
	const DB_WARN = -12;
	const DB_CLIP = 0;
	const PADDING = 4;

	// VU meter scale points (in dBFS)
	const SCALE_POINTS = [
		{ value: -40, label: '-40', major: true },
		{ value: -30, label: '', major: false },
		{ value: -24, label: '', major: false },
		{ value: -18, label: '', major: false },
		{ value: -12, label: '-12', major: true },
		{ value: -9, label: '', major: false },
		{ value: -6, label: '-6', major: true },
		{ value: -3, label: '', major: false },
		{ value: 0, label: '0', major: true },
		{ value: 3, label: '+3', major: true }
	];

	function dbToAngle(db: number): number {
		// Map dB range (-40 to +3) to angle range (PI to 0)
		const normalizedValue = (db + 40) / 43; // -40dB -> 0, +3dB -> 1
		return Math.PI * (1 - normalizedValue);
	}

	function drawArc(ctx: CanvasRenderingContext2D) {
		const radius = NEEDLE_LENGTH + 2;

		// Draw subtle background
		ctx.fillStyle = '#000000';
		ctx.fillRect(0, 0, canvas.width, canvas.height);

		// Create gradient for the entire arc
		const arcGradient = ctx.createLinearGradient(
			CENTER_X - radius + PADDING,
			CENTER_Y,
			CENTER_X + radius - PADDING,
			CENTER_Y
		);

		// Safe zone (green)
		arcGradient.addColorStop(0, 'rgba(16, 185, 129, 0.3)');
		arcGradient.addColorStop(0.7, 'rgba(16, 185, 129, 0.3)');

		// Warning zone (yellow)
		arcGradient.addColorStop(0.75, 'rgba(245, 158, 11, 0.4)');
		arcGradient.addColorStop(0.85, 'rgba(245, 158, 11, 0.4)');

		// Clip zone (red)
		arcGradient.addColorStop(0.9, 'rgba(239, 68, 68, 0.5)');
		arcGradient.addColorStop(1, 'rgba(239, 68, 68, 0.5)');

		// Draw the colored arc background
		ctx.beginPath();
		ctx.strokeStyle = arcGradient;
		ctx.lineWidth = 3;
		ctx.arc(CENTER_X, CENTER_Y, radius - PADDING, Math.PI, 0);
		ctx.stroke();

		// Draw thin white arc overlay for definition
		ctx.beginPath();
		ctx.strokeStyle = 'rgba(255,255,255,0.15)';
		ctx.lineWidth = 0.5;
		ctx.arc(CENTER_X, CENTER_Y, radius - PADDING, Math.PI, 0);
		ctx.stroke();

		// Draw scale markings and labels
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.font = '6px system-ui';

		SCALE_POINTS.forEach(({ value, label, major }) => {
			const angle = dbToAngle(value);
			const labelRadius = radius - PADDING + 5;

			// Draw tick mark
			const startRadius = radius - PADDING - (major ? 2 : 1);
			const x1 = CENTER_X + Math.cos(angle) * startRadius;
			const y1 = CENTER_Y - Math.sin(angle) * startRadius;
			const x2 = CENTER_X + Math.cos(angle) * (radius - PADDING);
			const y2 = CENTER_Y - Math.sin(angle) * (radius - PADDING);

			ctx.beginPath();
			ctx.strokeStyle = major ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.2)';
			ctx.lineWidth = major ? 0.5 : 0.25;
			ctx.moveTo(x1, y1);
			ctx.lineTo(x2, y2);
			ctx.stroke();

			// Draw label only for major ticks
			if (major && label) {
				const labelX = CENTER_X + Math.cos(angle) * labelRadius;
				const labelY = CENTER_Y - Math.sin(angle) * labelRadius;
				ctx.fillStyle = 'rgba(255,255,255,0.4)';
				ctx.fillText(label, labelX, labelY);
			}
		});
	}

	function drawNeedle(ctx: CanvasRenderingContext2D, level: number) {
		// Convert normalized level (0-1) to dB range (-20 to +3)
		const db = level * 23 - 20;
		const angle = dbToAngle(db);

		// Draw needle with gradient
		const needleGradient = ctx.createLinearGradient(
			CENTER_X,
			CENTER_Y,
			CENTER_X + Math.cos(angle) * (NEEDLE_LENGTH - PADDING),
			CENTER_Y - Math.sin(angle) * (NEEDLE_LENGTH - PADDING)
		);
		needleGradient.addColorStop(0, 'rgba(255,255,255,0.95)');
		needleGradient.addColorStop(1, 'rgba(255,255,255,0.8)');

		ctx.beginPath();
		ctx.strokeStyle = needleGradient;
		ctx.lineWidth = 1.5;
		ctx.moveTo(CENTER_X, CENTER_Y);
		ctx.lineTo(
			CENTER_X + Math.cos(angle) * (NEEDLE_LENGTH - PADDING),
			CENTER_Y - Math.sin(angle) * (NEEDLE_LENGTH - PADDING)
		);
		ctx.stroke();

		// Draw pivot point with subtle metallic effect
		const pivotGradient = ctx.createRadialGradient(CENTER_X, CENTER_Y, 0, CENTER_X, CENTER_Y, 2.5);
		pivotGradient.addColorStop(0, 'rgba(255,255,255,0.95)');
		pivotGradient.addColorStop(0.3, 'rgba(255,255,255,0.8)');
		pivotGradient.addColorStop(1, 'rgba(255,255,255,0.2)');

		ctx.beginPath();
		ctx.fillStyle = pivotGradient;
		ctx.arc(CENTER_X, CENTER_Y, 2.5, 0, Math.PI * 2);
		ctx.fill();
	}

	// Helper function to adjust color brightness
	function adjustColor(color: string, amount: number): string {
		const hex = color.replace('#', '');
		const num = parseInt(hex, 16);
		const r = Math.min(255, Math.max(0, (num >> 16) + amount));
		const g = Math.min(255, Math.max(0, ((num >> 8) & 0x00ff) + amount));
		const b = Math.min(255, Math.max(0, (num & 0x0000ff) + amount));
		return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
	}

	function updateLevels() {
		if (!analyserNode) return;

		const bufferLength = analyserNode.frequencyBinCount;

		if (!dataArray || dataArray.length !== bufferLength) {
			dataArray = new Float32Array(bufferLength);
		}

		analyserNode.getFloatTimeDomainData(dataArray);

		// Find peak values
		let peakLeft = 0;
		let peakRight = 0;

		// Since we're getting interleaved stereo data, process accordingly
		for (let i = 0; i < bufferLength; i++) {
			const value = Math.abs(dataArray[i]);
			if (i % 2 === 0) {
				peakLeft = Math.max(peakLeft, value);
			} else {
				peakRight = Math.max(peakRight, value);
			}
		}

		// Convert to dBFS (0 dBFS = 1.0 amplitude)
		const dbLeft = peakLeft > 0 ? 20 * Math.log10(peakLeft) : -Infinity;
		const dbRight = peakRight > 0 ? 20 * Math.log10(peakRight) : -Infinity;

		// Average both channels and normalize to VU meter range (-40 to +3 dB)
		const dbAvg = Math.max(-40, Math.min(3, (dbLeft + dbRight) / 2));
		const normalizedLevel = (dbAvg + 40) / 43; // -40dB -> 0, +3dB -> 1

		// Apply VU meter ballistics (much slower than peak meters)
		const attackRate = 1 - Math.exp(-1000 / (attackTime * 3) / 60);
		const releaseRate = 1 - Math.exp(-1000 / (releaseTime * 3) / 60);

		currentLevel =
			currentLevel +
			(normalizedLevel > currentLevel ? attackRate : releaseRate) *
				(normalizedLevel - currentLevel);

		draw();
		animationFrame = requestAnimationFrame(updateLevels);
	}

	function draw() {
		if (!ctx) return;

		const width = canvas.width;
		const height = canvas.height;

		// Clear canvas
		ctx.fillStyle = '#1a1a1a';
		ctx.fillRect(0, 0, width, height);

		// Draw scale arc and markings
		drawArc(ctx);

		// Draw needle with current level
		drawNeedle(ctx, currentLevel);

		// Apply dimming if paused
		if (dimOnPause && !isPlaying) {
			ctx.fillStyle = 'rgba(0,0,0,0.5)';
			ctx.fillRect(0, 0, width, height);
		}
	}

	$effect(() => {
		if (isPlaying && analyserNode && !isRunning) {
			isRunning = true;
			updateLevels();
		} else if (!isPlaying && isRunning) {
			isRunning = false;
			if (animationFrame) {
				cancelAnimationFrame(animationFrame);
			}
		}
	});

	function stopUpdates() {
		isRunning = false;
		if (animationFrame) {
			cancelAnimationFrame(animationFrame);
		}
	}

	import { onMount } from 'svelte';

	onMount(() => {
		ctx = canvas.getContext('2d');
		if (!ctx) return;

		// Set up canvas with dimensions for half-circle plus padding
		canvas.width = 64;
		canvas.height = 52; // Just enough for half circle + padding

		// Enable image smoothing for better anti-aliasing
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';

		// Initial draw
		draw();

		return () => {
			stopUpdates();
		};
	});
</script>

<div
	class="inline-block rounded-md border border-border bg-card shadow-[0_-1px_0_1px_rgba(255,255,255,0.1)_inset]"
>
	<canvas bind:this={canvas} width="64" height="64" class="h-full w-full"></canvas>
</div>
