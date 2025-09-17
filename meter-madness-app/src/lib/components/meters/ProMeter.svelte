<script lang="ts">
	import { onMount } from 'svelte';

	let {
		leftAnalyser,
		rightAnalyser,
		isPlaying = true,
		colors = {
			safe: '#10b981',
			warning: '#f59e0b',
			clip: '#ef4444'
		},
		clipLevel = -3,
		warnLevel = -12,
		attackTime = 15,
		releaseTime = 250,
		peakHold = 1000,
		peakIndicatorDuration = 2000
	} = $props<{
		leftAnalyser: AnalyserNode | null;
		rightAnalyser: AnalyserNode | null;
		isPlaying?: boolean;
		colors?: {
			safe: string;
			warning: string;
			clip: string;
		};
		clipLevel?: number;
		warnLevel?: number;
		attackTime?: number;
		releaseTime?: number;
		peakHold?: number;
		peakIndicatorDuration?: number;
	}>();

	// Canvas setup
	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null = null;
	let width = 0;
	let height = 0;
	let dpr = 1;

	// Meter state using Svelte 5 runes
	let leftLevel = $state(0);
	let rightLevel = $state(0);
	let leftPeakLevel = $state(-60);
	let rightPeakLevel = $state(-60);
	let leftPeakTime = $state(0);
	let rightPeakTime = $state(0);
	let leftClipTime = $state(0);
	let rightClipTime = $state(0);
	let animationFrame: number;
	let leftDataArray: Float32Array;
	let rightDataArray: Float32Array;

	// Constants for professional metering
	const TOP_MARGIN = 35;
	const BOTTOM_MARGIN = 10;
	const SIDE_MARGIN = 30;
	const METER_GAP = 20;
	const DB_MIN = -60;
	const DB_MAX = 3;

	// Scale markings for professional metering
	const DB_MARKS = [
		{ db: DB_MAX, label: '+3' },
		{ db: 0, label: '0' },
		{ db: -3, label: '-3' },
		{ db: -6, label: '-6' },
		{ db: -9, label: '-9' },
		{ db: -12, label: '-12' },
		{ db: -15, label: '-15' },
		{ db: -18, label: '-18' },
		{ db: -24, label: '-24' },
		{ db: -30, label: '-30' },
		{ db: -36, label: '-36' },
		{ db: -42, label: '-42' },
		{ db: -48, label: '-48' },
		{ db: -54, label: '-54' },
		{ db: -60, label: '-∞' }
	];

	function dbToY(db: number): number {
		db = Math.max(DB_MIN, Math.min(DB_MAX, db));
		const usableHeight = height - (TOP_MARGIN + BOTTOM_MARGIN);
		const normalizedDb = (DB_MAX - db) / (DB_MAX - DB_MIN);
		return TOP_MARGIN + normalizedDb * usableHeight;
	}

	// Add frame throttling
	let lastFrameTime = 0;
	const FRAME_INTERVAL = 1000 / 30; // Cap at 30fps

	function updateLevels() {
		if (!leftAnalyser || !rightAnalyser) return;

		const now = performance.now();
		if (now - lastFrameTime < FRAME_INTERVAL) {
			animationFrame = requestAnimationFrame(updateLevels);
			return;
		}
		lastFrameTime = now;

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
		let maxSampleLeft = 0;
		for (let i = 0; i < leftDataArray.length; i++) {
			maxSampleLeft = Math.max(maxSampleLeft, Math.abs(leftDataArray[i]));
		}

		// Process right channel
		let maxSampleRight = 0;
		for (let i = 0; i < rightDataArray.length; i++) {
			maxSampleRight = Math.max(maxSampleRight, Math.abs(rightDataArray[i]));
		}

		// Convert to dBFS with proper scaling
		const dbFSLeft = maxSampleLeft > 0 ? 20 * Math.log10(maxSampleLeft) : DB_MIN;
		const dbFSRight = maxSampleRight > 0 ? 20 * Math.log10(maxSampleRight) : DB_MIN;

		// Update levels with ballistics
		const attackCoeff = Math.exp(-1000 / attackTime / 60);
		const releaseCoeff = Math.exp(-1000 / releaseTime / 60);

		// Left channel ballistics
		const targetLevelLeft = Math.pow(10, dbFSLeft / 20);
		const newLeftLevel =
			targetLevelLeft > leftLevel
				? targetLevelLeft * (1 - attackCoeff) + leftLevel * attackCoeff
				: targetLevelLeft * (1 - releaseCoeff) + leftLevel * releaseCoeff;
		leftLevel = newLeftLevel;

		// Right channel ballistics
		const targetLevelRight = Math.pow(10, dbFSRight / 20);
		const newRightLevel =
			targetLevelRight > rightLevel
				? targetLevelRight * (1 - attackCoeff) + rightLevel * attackCoeff
				: targetLevelRight * (1 - releaseCoeff) + rightLevel * releaseCoeff;
		rightLevel = newRightLevel;

		// Update peak levels independently
		if (dbFSLeft > leftPeakLevel) {
			leftPeakLevel = dbFSLeft;
			leftPeakTime = now;
		} else if (now - leftPeakTime > peakHold) {
			leftPeakLevel = Math.max(DB_MIN, leftPeakLevel - 0.5);
		}

		if (dbFSRight > rightPeakLevel) {
			rightPeakLevel = dbFSRight;
			rightPeakTime = now;
		} else if (now - rightPeakTime > peakHold) {
			rightPeakLevel = Math.max(DB_MIN, rightPeakLevel - 0.5);
		}

		// Update clip indicators independently
		if (maxSampleLeft >= Math.pow(10, clipLevel / 20)) {
			leftClipTime = now;
		}
		if (maxSampleRight >= Math.pow(10, clipLevel / 20)) {
			rightClipTime = now;
		}

		draw();
		animationFrame = requestAnimationFrame(updateLevels);
	}

	function drawScale() {
		if (!ctx) return;

		// Draw scale background with a subtle gradient
		const scaleGradient = ctx.createLinearGradient(0, TOP_MARGIN, 0, height - BOTTOM_MARGIN);
		scaleGradient.addColorStop(0, 'rgba(0,0,0,0.15)');
		scaleGradient.addColorStop(1, 'rgba(0,0,0,0.1)');
		ctx.fillStyle = scaleGradient;
		ctx.fillRect(0, TOP_MARGIN, SIDE_MARGIN - 4, height - (TOP_MARGIN + BOTTOM_MARGIN));

		// Batch text rendering with modern styling
		ctx.font = '9px Inter, system-ui';
		ctx.textAlign = 'right';
		ctx.textBaseline = 'middle';

		// Draw all marks in a single pass with refined styling
		for (const { db, label } of DB_MARKS) {
			const y = dbToY(db);

			// Draw text with more subtle opacity based on level
			const textOpacity = db >= clipLevel ? 0.7 : db >= warnLevel ? 0.5 : 0.35;
			ctx.fillStyle = `rgba(255, 255, 255, ${textOpacity})`;
			ctx.fillText(label, SIDE_MARGIN - 10, y);

			// Draw line markers with refined style
			if (db % 6 === 0) {
				// Major lines (every 6dB)
				ctx.fillStyle = 'rgba(255,255,255,0.08)';
				ctx.fillRect(SIDE_MARGIN, y, width - SIDE_MARGIN, 1);
			} else {
				// Minor lines
				ctx.fillStyle = 'rgba(255,255,255,0.04)';
				ctx.fillRect(SIDE_MARGIN, y, width - SIDE_MARGIN, 1);
			}
		}
	}

	// Helper function to mix two colors with a given ratio
	function mixColors(color1: string, color2: string, ratio: number): string {
		const r1 = parseInt(color1.slice(1, 3), 16);
		const g1 = parseInt(color1.slice(3, 5), 16);
		const b1 = parseInt(color1.slice(5, 7), 16);

		const r2 = parseInt(color2.slice(1, 3), 16);
		const g2 = parseInt(color2.slice(3, 5), 16);
		const b2 = parseInt(color2.slice(5, 7), 16);

		const r = Math.round(r1 * (1 - ratio) + r2 * ratio);
		const g = Math.round(g1 * (1 - ratio) + g2 * ratio);
		const b = Math.round(b1 * (1 - ratio) + b2 * ratio);

		return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
	}

	// Helper function for smooth color transitions
	function adjustColorLightness(color: string, amount: number): string {
		const hex = color.replace('#', '');
		const num = parseInt(hex, 16);
		const r = Math.min(255, Math.max(0, (num >> 16) + amount));
		const g = Math.min(255, Math.max(0, ((num >> 8) & 0x00ff) + amount));
		const b = Math.min(255, Math.max(0, (num & 0x0000ff) + amount));
		return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
	}

	function drawMeter(
		x: number,
		level: number,
		peakLevel: number,
		clipTime: number,
		channel: 'L' | 'R'
	) {
		if (!ctx) return;

		const now = performance.now();
		const isClipping = now - clipTime < peakIndicatorDuration;
		const meterWidth = (width - SIDE_MARGIN - METER_GAP) / 2;

		// Calculate dB values
		const currentDb = level > 0 ? 20 * Math.log10(level) : DB_MIN;
		const peakDb = peakLevel;

		// Draw level readouts with refined styling and channel label
		ctx.textAlign = 'left';
		ctx.font = '10px Inter, system-ui';

		// Channel label (L/R)
		ctx.fillStyle = 'rgba(255,255,255,0.7)';
		ctx.fillText(channel, x + 6, 12);

		// Current dB
		ctx.textAlign = 'right';
		ctx.fillStyle = 'rgba(255,255,255,0.5)';
		ctx.fillText(`${Math.round(currentDb)} dB`, x + meterWidth - 6, 12);

		// Peak value
		ctx.fillStyle = isClipping ? colors.clip : 'rgba(255,255,255,0.3)';
		ctx.fillText(`Peak: ${Math.round(peakDb)} dB`, x + meterWidth - 6, 24);

		// Calculate positions
		const levelY = dbToY(currentDb);
		const clipY = dbToY(clipLevel);
		const warnY = dbToY(warnLevel);
		const meterBottom = height - BOTTOM_MARGIN;

		// Create gradient for meter
		const gradient = ctx.createLinearGradient(0, TOP_MARGIN, 0, meterBottom);

		// Safe zone (bottom)
		gradient.addColorStop(1, colors.safe);
		gradient.addColorStop((warnY - TOP_MARGIN) / (meterBottom - TOP_MARGIN) + 0.15, colors.safe);

		// Transition to warning
		gradient.addColorStop(
			(warnY - TOP_MARGIN) / (meterBottom - TOP_MARGIN) + 0.1,
			adjustColorLightness(mixColors(colors.safe, colors.warning, 0.3), 5)
		);
		gradient.addColorStop((warnY - TOP_MARGIN) / (meterBottom - TOP_MARGIN), colors.warning);
		gradient.addColorStop((clipY - TOP_MARGIN) / (meterBottom - TOP_MARGIN) + 0.1, colors.warning);

		// Transition to clip
		gradient.addColorStop(
			(clipY - TOP_MARGIN) / (meterBottom - TOP_MARGIN) + 0.05,
			adjustColorLightness(mixColors(colors.warning, colors.clip, 0.3), 5)
		);
		gradient.addColorStop((clipY - TOP_MARGIN) / (meterBottom - TOP_MARGIN), colors.clip);
		gradient.addColorStop(0, colors.clip);

		// Create stronger dimming gradient overlay
		const dimGradient = ctx.createLinearGradient(0, TOP_MARGIN, 0, meterBottom);
		dimGradient.addColorStop(0, 'rgba(0,0,0,0)');
		dimGradient.addColorStop(0.2, 'rgba(0,0,0,0.2)');
		dimGradient.addColorStop(0.4, 'rgba(0,0,0,0.35)');
		dimGradient.addColorStop(0.7, 'rgba(0,0,0,0.5)');
		dimGradient.addColorStop(1, 'rgba(0,0,0,0.65)');

		// Draw main gradient
		ctx.fillStyle = gradient;
		ctx.fillRect(x, levelY, meterWidth, meterBottom - levelY);

		// Apply dimming overlay
		ctx.fillStyle = dimGradient;
		ctx.fillRect(x, levelY, meterWidth, meterBottom - levelY);

		// Draw peak indicator
		const peakY = dbToY(peakDb);
		ctx.fillStyle = isClipping ? colors.clip : 'rgba(255,255,255,0.9)';
		ctx.fillRect(x, peakY - 1, meterWidth, 2);
	}

	function draw() {
		if (!ctx) return;

		// Clear canvas with darker background
		ctx.fillStyle = '#141414';
		ctx.fillRect(0, 0, width, height);

		// Draw scale
		drawScale();

		// Calculate meter positions
		const meterWidth = (width - SIDE_MARGIN - METER_GAP) / 2;
		const leftX = SIDE_MARGIN;
		const rightX = SIDE_MARGIN + meterWidth + METER_GAP;

		// Draw subtle meter backgrounds
		ctx.fillStyle = 'rgba(255,255,255,0.03)';
		ctx.fillRect(leftX, TOP_MARGIN, meterWidth, height - (TOP_MARGIN + BOTTOM_MARGIN));
		ctx.fillRect(rightX, TOP_MARGIN, meterWidth, height - (TOP_MARGIN + BOTTOM_MARGIN));

		// Draw meters with channel labels
		drawMeter(leftX, leftLevel, leftPeakLevel, leftClipTime, 'L');
		drawMeter(rightX, rightLevel, rightPeakLevel, rightClipTime, 'R');

		// Apply dimming if paused
		if (!isPlaying) {
			ctx.fillStyle = 'rgba(0,0,0,0.5)';
			ctx.fillRect(0, 0, width, height);
		}
	}

	$effect(() => {
		if (isPlaying && leftAnalyser && rightAnalyser) {
			updateLevels();
		} else if (animationFrame) {
			cancelAnimationFrame(animationFrame);
		}
	});

	// Cache frequently used values
	let cachedWidth = 0;
	let cachedHeight = 0;
	let cachedDpr = 1;

	onMount(() => {
		ctx = canvas.getContext('2d', {
			alpha: false,
			desynchronized: true
		});
		if (!ctx) return;

		function setupCanvas() {
			const rect = canvas.getBoundingClientRect();
			const newWidth = rect.width;
			const newHeight = rect.height;
			const newDpr = window.devicePixelRatio || 1;

			// Only resize if dimensions actually changed
			if (newWidth === cachedWidth && newHeight === cachedHeight && newDpr === cachedDpr) return;

			cachedWidth = newWidth;
			cachedHeight = newHeight;
			cachedDpr = newDpr;

			width = newWidth;
			height = newHeight;
			dpr = newDpr;

			canvas.width = width * dpr;
			canvas.height = height * dpr;
			ctx!.scale(dpr, dpr);

			canvas.style.width = `${width}px`;
			canvas.style.height = `${height}px`;

			ctx!.imageSmoothingEnabled = true;
			draw();
		}

		const resizeObserver = new ResizeObserver(setupCanvas);
		resizeObserver.observe(canvas);
		setupCanvas();

		return () => {
			if (animationFrame) cancelAnimationFrame(animationFrame);
			resizeObserver.disconnect();
		};
	});
</script>

<div class="relative h-[400px] w-full">
	<canvas bind:this={canvas} class="absolute inset-0 h-full w-full"></canvas>
</div>
