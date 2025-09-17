<script lang="ts">
	import { onMount } from 'svelte';

	let {
		analyserNode = null,
		isPlaying = true,
		colors = {
			safe: '#10b981',
			warning: '#f59e0b',
			clip: '#ef4444'
		},
		clipLevel = 0,
		warnLevel = -12,
		attackTime = 15,
		releaseTime = 250,
		peakHold = 1000,
		peakIndicatorDuration = 2000
	} = $props<{
		analyserNode: AnalyserNode | null;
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
	let levels = $state<number[]>([0, 0, 0, 0, 0]); // One level per style
	let peakLevels = $state<number[]>([-60, -60, -60, -60, -60]);
	let peakTimes = $state<number[]>([0, 0, 0, 0, 0]);
	let clipTimes = $state<number[]>([0, 0, 0, 0, 0]);
	let animationFrame: number;
	let dataArray: Float32Array;

	// Add valley tracking to state arrays
	let valleyLevels = $state<number[]>([-60, -60, -60, -60, -60]);

	// Constants for professional metering
	const SCALE_TOP = 0; // dB above 0 dBFS
	const SCALE_BOTTOM = -60; // Lowest displayed dB
	const CLIP_THRESHOLD = 0; // 0 dBFS
	const WARN_THRESHOLD = -12; // Warning level
	const TOP_MARGIN = 35; // Space for readouts
	const BOTTOM_MARGIN = 10;
	const SIDE_MARGIN = 30;
	const METER_GAP = 20;
	const METER_WIDTH = 40;

	// Scale markings for professional metering
	const DB_MARKS = [
		{ db: 3, label: '+3' },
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

	// Meter styles
	const STYLES = [
		{ name: 'Classic', render: drawClassicStyle },
		{ name: 'Gradient', render: drawGradientStyle },
		{ name: 'LED', render: drawLEDStyle },
		{ name: 'Minimal', render: drawMinimalStyle },
		{ name: 'NeonSpectrum', render: drawNeonSpectrumStyle }
	];

	// Frame throttling
	let lastFrameTime = 0;
	const FRAME_INTERVAL = 1000 / 30; // Cap at 30fps

	function dbToY(db: number): number {
		db = Math.max(SCALE_BOTTOM, Math.min(SCALE_TOP, db));
		const usableHeight = height - (TOP_MARGIN + BOTTOM_MARGIN);
		const normalizedDb = (SCALE_TOP - db) / (SCALE_TOP - SCALE_BOTTOM);
		return TOP_MARGIN + normalizedDb * usableHeight;
	}

	function updateLevels() {
		if (!analyserNode) return;

		const now = performance.now();
		const frameTime = now - lastFrameTime;
		if (frameTime < FRAME_INTERVAL) {
			animationFrame = requestAnimationFrame(updateLevels);
			return;
		}
		lastFrameTime = now;

		if (!dataArray) {
			dataArray = new Float32Array(analyserNode.frequencyBinCount);
		}

		analyserNode.getFloatTimeDomainData(dataArray);

		// Find peak and valley samples in buffer
		let maxSample = 0;
		let minSample = 0;
		for (let i = 0; i < dataArray.length; i++) {
			maxSample = Math.max(maxSample, Math.abs(dataArray[i]));
			minSample = Math.min(minSample, dataArray[i]);
		}

		// Convert to dBFS
		const dbFS = maxSample > 0 ? 20 * Math.log10(maxSample) : SCALE_BOTTOM;

		// Keep everything in linear domain until drawing
		const attackCoeff = Math.exp(-1000 / attackTime / 60);
		const releaseCoeff = Math.exp(-1000 / releaseTime / 60);

		// Convert target level to linear for smoother ballistics
		const targetLevel = maxSample;

		// Update levels with ballistics in linear domain
		levels = levels.map((level) =>
			targetLevel > level
				? targetLevel * (1 - attackCoeff) + level * attackCoeff
				: targetLevel * (1 - releaseCoeff) + level * releaseCoeff
		);

		// Update valley levels
		valleyLevels = valleyLevels.map((valley) =>
			Math.abs(minSample) > valley
				? Math.abs(minSample) * (1 - attackCoeff) + valley * attackCoeff
				: Math.abs(minSample) * (1 - releaseCoeff) + valley * releaseCoeff
		);

		// Update peak levels (store in dB domain)
		peakLevels = peakLevels.map((peak, i) => {
			if (dbFS > peak) {
				peakTimes[i] = now;
				return dbFS;
			} else if (now - peakTimes[i] > peakHold) {
				return Math.max(SCALE_BOTTOM, peak - 0.5);
			}
			return peak;
		});

		// Update clip indicators using linear threshold
		if (maxSample >= 1.0) {
			clipTimes = clipTimes.map(() => now);
		}

		draw();
		animationFrame = requestAnimationFrame(updateLevels);
	}

	function drawScale() {
		if (!ctx) return;

		const usableHeight = height - (TOP_MARGIN + BOTTOM_MARGIN);

		// Draw scale background
		ctx.fillStyle = 'rgba(0,0,0,0.3)';
		ctx.fillRect(0, TOP_MARGIN, SIDE_MARGIN - 4, usableHeight);

		// Batch text rendering
		ctx.font = '10px system-ui';
		ctx.textAlign = 'right';
		ctx.textBaseline = 'middle';

		// Draw all marks in a single pass
		for (const { db, label } of DB_MARKS) {
			const y = dbToY(db);
			ctx.fillStyle =
				db >= clipLevel ? colors.clip : db >= warnLevel ? colors.warning : 'rgba(255,255,255,0.7)';
			ctx.fillText(label, SIDE_MARGIN - 6, y);
			ctx.fillStyle = 'rgba(255,255,255,0.15)';
			ctx.fillRect(SIDE_MARGIN, y, width - SIDE_MARGIN, 1);
		}
	}

	function drawClassicStyle(x: number, level: number, peakLevel: number, clipTime: number) {
		if (!ctx) return;

		const now = performance.now();
		const isClipping = now - clipTime < peakIndicatorDuration;
		const currentDb = level > 0 ? 20 * Math.log10(level) : SCALE_BOTTOM;
		const levelY = dbToY(currentDb);
		const clipY = dbToY(clipLevel);
		const warnY = dbToY(warnLevel);
		const meterBottom = height - BOTTOM_MARGIN;

		// Background
		ctx.fillStyle = 'rgba(255,255,255,0.1)';
		ctx.fillRect(x, TOP_MARGIN, METER_WIDTH, height - (TOP_MARGIN + BOTTOM_MARGIN));

		// Safe zone
		ctx.fillStyle = colors.safe;
		ctx.fillRect(x, levelY, METER_WIDTH, meterBottom - levelY);

		// Warning zone
		if (currentDb >= warnLevel) {
			ctx.fillStyle = colors.warning;
			ctx.fillRect(x, Math.max(levelY, clipY), METER_WIDTH, warnY - Math.max(levelY, clipY));
		}

		// Clip zone
		if (currentDb >= clipLevel) {
			ctx.fillStyle = colors.clip;
			ctx.fillRect(x, levelY, METER_WIDTH, clipY - levelY);
		}

		// Peak indicator
		const peakY = dbToY(peakLevel); // peakLevel is already in dB
		ctx.fillStyle = isClipping ? colors.clip : 'white';
		ctx.fillRect(x, peakY - 1, METER_WIDTH, 2);

		// Label
		ctx.fillStyle = 'rgba(255,255,255,0.7)';
		ctx.textAlign = 'center';
		ctx.fillText('Classic', x + METER_WIDTH / 2, TOP_MARGIN - 12);
	}

	function drawGradientStyle(x: number, level: number, peakLevel: number, clipTime: number) {
		if (!ctx) return;

		const now = performance.now();
		const isClipping = now - clipTime < peakIndicatorDuration;
		const currentDb = level > 0 ? 20 * Math.log10(level) : SCALE_BOTTOM;
		const levelY = dbToY(currentDb);
		const clipY = dbToY(clipLevel);
		const warnY = dbToY(warnLevel);
		const meterBottom = height - BOTTOM_MARGIN;

		// Background
		ctx.fillStyle = 'rgba(255,255,255,0.1)';
		ctx.fillRect(x, TOP_MARGIN, METER_WIDTH, height - (TOP_MARGIN + BOTTOM_MARGIN));

		// Calculate gradient stops based on actual dB positions
		const totalHeight = meterBottom - TOP_MARGIN;
		const clipStop = (clipY - TOP_MARGIN) / totalHeight;
		const warnStop = (warnY - TOP_MARGIN) / totalHeight;

		// Create main color gradient from bottom to top
		const gradient = ctx.createLinearGradient(0, TOP_MARGIN, 0, meterBottom);

		// Safe zone (bottom)
		gradient.addColorStop(1, colors.safe);
		gradient.addColorStop(warnStop + 0.15, colors.safe);

		// Transition to warning
		gradient.addColorStop(
			warnStop + 0.1,
			adjustColorLightness(mixColors(colors.safe, colors.warning, 0.3), 5)
		);
		gradient.addColorStop(warnStop, colors.warning);
		gradient.addColorStop(clipStop + 0.1, colors.warning);

		// Transition to clip
		gradient.addColorStop(
			clipStop + 0.05,
			adjustColorLightness(mixColors(colors.warning, colors.clip, 0.3), 5)
		);
		gradient.addColorStop(clipStop, colors.clip);
		gradient.addColorStop(0, colors.clip);

		// Create stronger dimming gradient overlay
		const dimGradient = ctx.createLinearGradient(0, TOP_MARGIN, 0, meterBottom);
		dimGradient.addColorStop(0, 'rgba(0,0,0,0)'); // No dimming at top
		dimGradient.addColorStop(0.2, 'rgba(0,0,0,0.1)'); // Slight dim
		dimGradient.addColorStop(0.4, 'rgba(0,0,0,0.25)'); // Medium dim
		dimGradient.addColorStop(0.7, 'rgba(0,0,0,0.4)'); // Strong dim
		dimGradient.addColorStop(1, 'rgba(0,0,0,0.5)'); // Maximum dim at bottom

		// Draw main gradient
		ctx.fillStyle = gradient;
		ctx.fillRect(x, levelY, METER_WIDTH, meterBottom - levelY);

		// Apply dimming overlay
		ctx.fillStyle = dimGradient;
		ctx.fillRect(x, levelY, METER_WIDTH, meterBottom - levelY);

		// Peak indicator
		const peakY = dbToY(peakLevel);
		ctx.fillStyle = isClipping ? colors.clip : 'white';
		ctx.fillRect(x, peakY - 1, METER_WIDTH, 2);

		// Label
		ctx.fillStyle = 'rgba(255,255,255,0.7)';
		ctx.textAlign = 'center';
		ctx.fillText('Gradient', x + METER_WIDTH / 2, TOP_MARGIN - 12);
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

	function drawLEDStyle(x: number, level: number, peakLevel: number, clipTime: number) {
		if (!ctx) return;

		const now = performance.now();
		const isClipping = now - clipTime < peakIndicatorDuration;
		const currentDb = level > 0 ? 20 * Math.log10(level) : SCALE_BOTTOM;
		const meterBottom = height - BOTTOM_MARGIN;

		// LED segment configuration
		const segmentHeight = 2;
		const gap = 1;
		const totalHeight = height - TOP_MARGIN - BOTTOM_MARGIN;
		const segments = Math.floor(totalHeight / (segmentHeight + gap));
		const dbPerSegment = (SCALE_TOP - SCALE_BOTTOM) / segments;

		// Draw background segments first (dimmed versions of the active colors)
		let currentY = meterBottom;
		let segmentDb = SCALE_BOTTOM;

		while (segmentDb <= SCALE_TOP) {
			const segmentColor =
				segmentDb >= clipLevel
					? colors.clip
					: segmentDb >= warnLevel
						? colors.warning
						: colors.safe;

			// Draw dimmed background segment
			ctx.fillStyle = `${segmentColor}33`; // 20% opacity
			ctx.fillRect(x, currentY - segmentHeight, METER_WIDTH, segmentHeight);

			currentY -= segmentHeight + gap;
			segmentDb += dbPerSegment;
		}

		// Draw active segments
		currentY = meterBottom;
		segmentDb = SCALE_BOTTOM;

		while (segmentDb <= SCALE_TOP && segmentDb <= currentDb) {
			const segmentColor =
				segmentDb >= clipLevel
					? colors.clip
					: segmentDb >= warnLevel
						? colors.warning
						: colors.safe;

			// Draw active segment at full opacity
			ctx.fillStyle = `${segmentColor}ff`;
			ctx.fillRect(x, currentY - segmentHeight, METER_WIDTH, segmentHeight);

			currentY -= segmentHeight + gap;
			segmentDb += dbPerSegment;
		}

		// Peak indicator (white LED segments)
		const peakY = dbToY(peakLevel);
		const peakSegmentY =
			Math.floor((peakY - TOP_MARGIN) / (segmentHeight + gap)) * (segmentHeight + gap) + TOP_MARGIN;
		ctx.fillStyle = isClipping ? colors.clip : '#ffffff';
		ctx.fillRect(x, peakSegmentY, METER_WIDTH, segmentHeight);

		// Label
		ctx.fillStyle = 'rgba(255,255,255,0.7)';
		ctx.textAlign = 'center';
		ctx.fillText('LED', x + METER_WIDTH / 2, TOP_MARGIN - 12);
	}

	function drawMinimalStyle(x: number, level: number, peakLevel: number, clipTime: number) {
		if (!ctx) return;

		const now = performance.now();
		const isClipping = now - clipTime < peakIndicatorDuration;
		const currentDb = level > 0 ? 20 * Math.log10(level) : SCALE_BOTTOM;
		const levelY = dbToY(currentDb);
		const clipY = dbToY(clipLevel);
		const warnY = dbToY(warnLevel);
		const meterBottom = height - BOTTOM_MARGIN;

		// Create subtle background gradient showing level zones
		const bgGradient = ctx.createLinearGradient(0, TOP_MARGIN, 0, meterBottom);
		bgGradient.addColorStop(0, `${colors.clip}11`); // 7% opacity
		bgGradient.addColorStop((clipY - TOP_MARGIN) / (meterBottom - TOP_MARGIN), `${colors.clip}11`);
		bgGradient.addColorStop(
			(clipY - TOP_MARGIN) / (meterBottom - TOP_MARGIN),
			`${colors.warning}11`
		);
		bgGradient.addColorStop(
			(warnY - TOP_MARGIN) / (meterBottom - TOP_MARGIN),
			`${colors.warning}11`
		);
		bgGradient.addColorStop((warnY - TOP_MARGIN) / (meterBottom - TOP_MARGIN), `${colors.safe}11`);
		bgGradient.addColorStop(1, `${colors.safe}11`);

		// Draw background gradient
		ctx.fillStyle = bgGradient;
		ctx.fillRect(x, TOP_MARGIN, METER_WIDTH, meterBottom - TOP_MARGIN);

		// Draw current level line
		const levelColor =
			currentDb >= clipLevel ? colors.clip : currentDb >= warnLevel ? colors.warning : colors.safe;

		// Thin line for current level
		ctx.fillStyle = `${levelColor}cc`; // 80% opacity
		ctx.fillRect(x, levelY - 1, METER_WIDTH, 1);

		// Animated peak indicator with enhanced glow effect
		const peakY = dbToY(peakLevel);
		const peakColor =
			peakLevel >= clipLevel ? colors.clip : peakLevel >= warnLevel ? colors.warning : colors.safe;

		// Draw larger glow effect
		const glowSize = 6;
		const glowGradient = ctx.createLinearGradient(x, peakY - glowSize, x, peakY + glowSize);
		glowGradient.addColorStop(0, `${peakColor}00`);
		glowGradient.addColorStop(0.4, `${peakColor}33`);
		glowGradient.addColorStop(0.5, `${peakColor}66`);
		glowGradient.addColorStop(0.6, `${peakColor}33`);
		glowGradient.addColorStop(1, `${peakColor}00`);

		ctx.fillStyle = glowGradient;
		ctx.fillRect(x - glowSize / 2, peakY - glowSize, METER_WIDTH + glowSize, glowSize * 2);

		// Draw thicker peak line
		ctx.fillStyle = isClipping ? colors.clip : peakColor;
		ctx.fillRect(x, peakY - 2, METER_WIDTH, 3);

		// Label
		ctx.fillStyle = 'rgba(255,255,255,0.7)';
		ctx.textAlign = 'center';
		ctx.fillText('Minimal', x + METER_WIDTH / 2, TOP_MARGIN - 12);
	}

	function drawNeonSpectrumStyle(x: number, level: number, peakLevel: number, clipTime: number) {
		if (!ctx) return;

		const now = performance.now();
		const isClipping = now - clipTime < peakIndicatorDuration;
		const currentDb = level > 0 ? 20 * Math.log10(level) : SCALE_BOTTOM;
		const levelY = dbToY(currentDb);
		const peakY = dbToY(peakLevel);
		const clipY = dbToY(clipLevel);
		const warnY = dbToY(warnLevel);
		const meterBottom = height - BOTTOM_MARGIN;

		// Background with subtle grid effect
		ctx.fillStyle = 'rgba(255,255,255,0.1)';
		ctx.fillRect(x, TOP_MARGIN, METER_WIDTH, height - (TOP_MARGIN + BOTTOM_MARGIN));

		// Draw subtle grid lines
		ctx.strokeStyle = 'rgba(255,255,255,0.05)';
		ctx.lineWidth = 1;
		for (let y = meterBottom; y >= TOP_MARGIN; y -= 20) {
			ctx.beginPath();
			ctx.moveTo(x, y);
			ctx.lineTo(x + METER_WIDTH, y);
			ctx.stroke();
		}

		// Calculate gradient stops based on actual dB positions
		const totalHeight = meterBottom - TOP_MARGIN;
		const clipStop = (clipY - TOP_MARGIN) / totalHeight;
		const warnStop = (warnY - TOP_MARGIN) / totalHeight;

		// Create main color gradient from bottom to top
		const gradient = ctx.createLinearGradient(0, TOP_MARGIN, 0, meterBottom);

		// Safe zone (bottom)
		gradient.addColorStop(1, colors.safe);
		gradient.addColorStop(warnStop + 0.15, colors.safe);

		// Transition to warning
		gradient.addColorStop(
			warnStop + 0.1,
			adjustColorLightness(mixColors(colors.safe, colors.warning, 0.3), 5)
		);
		gradient.addColorStop(warnStop, colors.warning);
		gradient.addColorStop(clipStop + 0.1, colors.warning);

		// Transition to clip
		gradient.addColorStop(
			clipStop + 0.05,
			adjustColorLightness(mixColors(colors.warning, colors.clip, 0.3), 5)
		);
		gradient.addColorStop(clipStop, colors.clip);
		gradient.addColorStop(0, colors.clip);

		// Draw full gradient background at very low opacity
		ctx.fillStyle = gradient;
		ctx.globalAlpha = 0.15; // Very dim background
		ctx.fillRect(x, TOP_MARGIN, METER_WIDTH, meterBottom - TOP_MARGIN);

		// Draw dynamic range area (between peak and current) with higher opacity
		ctx.globalAlpha = 0.6;
		ctx.fillRect(x, peakY, METER_WIDTH, levelY - peakY);

		// Add vertical light beam effect to dynamic range
		const beamGradient = ctx.createLinearGradient(x, 0, x + METER_WIDTH, 0);
		beamGradient.addColorStop(0, 'rgba(255,255,255,0.4)');
		beamGradient.addColorStop(0.5, 'rgba(255,255,255,0)');
		beamGradient.addColorStop(1, 'rgba(255,255,255,0.4)');
		ctx.fillStyle = beamGradient;
		ctx.fillRect(x, peakY, METER_WIDTH, levelY - peakY);

		// Add glow effect to the dynamic range
		ctx.filter = 'blur(4px)';
		const rangeColor =
			currentDb >= clipLevel
				? `${colors.clip}80` // 50% opacity
				: currentDb >= warnLevel
					? `${colors.warning}80`
					: `${colors.safe}80`;

		ctx.fillStyle = rangeColor;
		ctx.fillRect(x - 2, peakY - 2, METER_WIDTH + 4, levelY - peakY + 4);
		ctx.filter = 'none';

		// Draw current level indicator (bright line)
		ctx.globalAlpha = 1;
		const levelColor =
			currentDb >= clipLevel ? colors.clip : currentDb >= warnLevel ? colors.warning : colors.safe;

		ctx.fillStyle = levelColor;
		ctx.fillRect(x, levelY - 1, METER_WIDTH, 2);

		// Draw peak boundary with glow
		const peakColor =
			peakLevel >= clipLevel ? colors.clip : peakLevel >= warnLevel ? colors.warning : colors.safe;

		// Peak glow
		ctx.filter = 'blur(2px)';
		ctx.fillStyle = `${peakColor}80`; // 50% opacity
		ctx.fillRect(x - 1, peakY - 3, METER_WIDTH + 2, 6);
		ctx.filter = 'none';

		// Peak line
		ctx.fillStyle = isClipping ? colors.clip : peakColor;
		ctx.fillRect(x, peakY - 1, METER_WIDTH, 2);

		// Reset global alpha
		ctx.globalAlpha = 1;

		// Label
		ctx.fillStyle = 'rgba(255,255,255,0.7)';
		ctx.textAlign = 'center';
		ctx.fillText('Spectrum', x + METER_WIDTH / 2, TOP_MARGIN - 12);
	}

	function draw() {
		const context = ctx;
		if (!context) return;

		// Clear canvas
		context.fillStyle = '#1a1a1a';
		context.fillRect(0, 0, width, height);

		// Draw scale
		drawScale();

		// Draw all meter styles
		let x = SIDE_MARGIN;
		STYLES.forEach(({ render }, i) => {
			render(x, levels[i], peakLevels[i], clipTimes[i]);
			x += METER_WIDTH + METER_GAP;
		});

		// Apply dimming if paused
		if (!isPlaying) {
			context.fillStyle = 'rgba(0,0,0,0.5)';
			context.fillRect(0, 0, width, height);
		}
	}

	$effect(() => {
		if (isPlaying && analyserNode) {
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
