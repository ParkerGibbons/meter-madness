<script lang="ts">
	import { onMount } from 'svelte';

	let {
		audioBuffer,
		currentTime,
		clipLevel = -3,
		warnLevel = -12,
		dbMin = -48,
		colors = {
			safe: '#10b981',
			warning: '#f59e0b',
			clip: '#ef4444'
		},
		backgroundColor = '#1a1b1e',
		labelColor = '#94a3b8',
		visualStyle = 'classic',
		renderAlgorithm = 'rms',
		zoom = 1,
		lineWidth = 1,
		fillOpacity = 0.5,
		unplayedOpacity = 0.4,
		attackTime = 10,
		releaseTime = 100,
		peakHold = 1000,
		clipIndicatorDuration = 3000
	} = $props<{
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
	}>();

	let waveformCanvas: HTMLCanvasElement;
	let canvasCtx: CanvasRenderingContext2D | null = null;
	let resizeObserver: ResizeObserver;
	let scrollContainer: HTMLDivElement;
	let isManuallyScrolling = $state(false);
	let scrollPosition = $state(0);
	let autoScroll = $state(true);
	let lastAutoScrollTime = $state(0);
	let calculatedZoom = $state(1);

	const DB_MAX = 0;

	function amplitudeToDB(amplitude: number): number {
		// Use proper dBFS calculation (0 dBFS = 1.0 amplitude)
		// Note: We need to handle -Infinity case to match our scale
		// For audio samples, we need to double the amplitude to account for peak-to-peak values
		const adjustedAmplitude = amplitude * 2;
		const db = adjustedAmplitude > 0 ? 20 * Math.log10(adjustedAmplitude) : dbMin;
		return Math.max(db, dbMin); // Clamp to minimum dB
	}

	// Calculate zoom to fit entire waveform
	function calculateZoomToFit() {
		if (!audioBuffer || !scrollContainer) return 1;
		const containerWidth = scrollContainer.clientWidth - 30; // Account for scale margin
		const samplesPerPixel = audioBuffer.length / containerWidth;
		// Set zoom to exactly fit the waveform in the container
		return 1;
	}

	$effect(() => {
		if (audioBuffer && scrollContainer) {
			calculatedZoom = calculateZoomToFit();
			zoom = calculatedZoom;
		}
	});

	$effect(() => {
		if (!autoScroll || !audioBuffer || !scrollContainer) return;

		const now = Date.now();
		// Don't auto-scroll if user is manually scrolling or if we just auto-scrolled
		if (isManuallyScrolling || now - lastAutoScrollTime < 100) return;

		const totalWidth = scrollContainer.scrollWidth;
		const viewWidth = scrollContainer.clientWidth;

		// Calculate playback position in zoomed coordinates
		const playbackPosition = (currentTime / audioBuffer.duration) * (totalWidth - 30) + 30;
		const currentCenter = scrollPosition + viewWidth / 2;

		// Calculate how far the playback position is from center
		const distanceFromCenter = Math.abs(playbackPosition - currentCenter);
		const threshold = viewWidth * 0.2; // Start scrolling when more than 20% away from center

		if (distanceFromCenter > threshold) {
			// Calculate target scroll position to center the playback
			const targetScroll = Math.max(
				0,
				Math.min(playbackPosition - viewWidth / 2, totalWidth - viewWidth)
			);

			// Only scroll if we're significantly off from the target
			if (Math.abs(targetScroll - scrollPosition) > viewWidth * 0.1) {
				// Smooth scroll to target
				const currentScroll = scrollContainer.scrollLeft;
				const distance = targetScroll - currentScroll;
				const smoothScroll = currentScroll + distance * 0.1; // Smooth factor

				scrollContainer.scrollLeft = smoothScroll;
				scrollPosition = smoothScroll;
				lastAutoScrollTime = now;
			}
		}
	});

	function handleScroll(event: Event) {
		const target = event.target as HTMLDivElement;
		scrollPosition = target.scrollLeft;

		// Only set manual scrolling if it wasn't triggered by auto-scroll
		if (Date.now() - lastAutoScrollTime > 150) {
			isManuallyScrolling = true;
			// Reset manual scrolling flag after a delay
			setTimeout(() => {
				isManuallyScrolling = false;
			}, 1000);
		}
	}

	// Update scroll position when zoom changes
	$effect(() => {
		if (zoom && scrollContainer) {
			const currentCenter = scrollPosition + scrollContainer.clientWidth / 2;
			const relativeCenter = currentCenter / (scrollContainer.scrollWidth || 1);

			setupCanvas();

			// After canvas setup, maintain the center point
			const newWidth = scrollContainer.scrollWidth;
			const newCenter = relativeCenter * newWidth;
			const newScrollPos = newCenter - scrollContainer.clientWidth / 2;

			scrollContainer.scrollLeft = newScrollPos;
			scrollPosition = newScrollPos;
		}
	});

	function drawScale() {
		const context = canvasCtx;
		if (!context || !waveformCanvas) return;

		const width = waveformCanvas.width;
		const height = waveformCanvas.height;
		const scaleWidth = 30;

		// Draw scale background
		context.fillStyle = 'rgba(0,0,0,0.3)';
		context.fillRect(0, 0, scaleWidth, height);

		// Draw dB scale with standard markings
		const dbMarks = [
			{ db: 6, label: '+6' },
			{ db: 3, label: '+3' },
			{ db: 0, label: '0' },
			{ db: -3, label: '-3' },
			{ db: -6, label: '-6' },
			{ db: -12, label: '-12' },
			{ db: -18, label: '-18' },
			{ db: -24, label: '-24' },
			{ db: -36, label: '-36' },
			{ db: -48, label: '-48' },
			{ db: -60, label: '-60' },
			{ db: -72, label: '-72' },
			{ db: -84, label: '-84' },
			{ db: -90, label: '-90' }
		];

		context.textAlign = 'right';
		context.textBaseline = 'middle';
		context.font = '10px system-ui';

		// Draw level lines first
		const clipY = dbToY(clipLevel);
		const warnY = dbToY(warnLevel);

		// Draw warning and clip level lines
		context.fillStyle = `${colors.clip}33`;
		context.fillRect(scaleWidth, clipY, width - scaleWidth, 1);
		context.fillStyle = `${colors.warning}33`;
		context.fillRect(scaleWidth, warnY, width - scaleWidth, 1);

		// Draw scale markings
		dbMarks.forEach(({ db, label }) => {
			if (db >= dbMin) {
				const y = dbToY(db);
				context.fillStyle =
					db >= clipLevel ? colors.clip : db >= warnLevel ? colors.warning : labelColor;
				context.fillText(label, scaleWidth - 4, y);
				context.fillStyle = 'rgba(255,255,255,0.1)';
				context.fillRect(scaleWidth, y, width - scaleWidth, 1);
			}
		});
	}

	function dbToY(db: number): number {
		if (!waveformCanvas) return 0;
		const height = waveformCanvas.height / (window.devicePixelRatio || 1);
		const topMargin = 5;
		const bottomMargin = 5;
		const usableHeight = height - topMargin - bottomMargin;

		// Clamp db to range
		db = Math.max(dbMin, Math.min(DB_MAX, db));

		// Convert dB to normalized position (0-1)
		const normalizedDb = (DB_MAX - db) / (DB_MAX - dbMin);
		return topMargin + normalizedDb * usableHeight;
	}

	function setupCanvas() {
		if (!waveformCanvas || !scrollContainer || !audioBuffer) return;
		const dpr = window.devicePixelRatio || 1;
		const rect = scrollContainer.getBoundingClientRect();

		// Calculate width to fit audio duration at current zoom
		const baseWidth = rect.width - 30;
		const totalWidth = Math.max(baseWidth, baseWidth * zoom);

		// Set physical size - use full container height
		waveformCanvas.width = (totalWidth + 30) * dpr;
		waveformCanvas.height = rect.height * dpr;

		// Set display size - ensure canvas matches container exactly
		waveformCanvas.style.width = `${totalWidth + 30}px`;
		waveformCanvas.style.height = '100%';

		canvasCtx = waveformCanvas.getContext('2d', { alpha: false });
		if (!canvasCtx) return;

		// Scale context
		canvasCtx.scale(dpr, dpr);
		drawWaveform();
	}

	onMount(() => {
		setupCanvas();
		resizeObserver = new ResizeObserver(() => {
			setupCanvas();
		});
		resizeObserver.observe(waveformCanvas);

		return () => {
			resizeObserver.disconnect();
		};
	});

	$effect(() => {
		if (audioBuffer) {
			drawWaveform();
		}
	});

	$effect(() => {
		if (currentTime >= 0) {
			drawWaveform();
		}
	});

	function drawWaveform() {
		if (!canvasCtx || !waveformCanvas || !audioBuffer) return;

		const dpr = window.devicePixelRatio || 1;
		const width = waveformCanvas.width / dpr;
		const height = waveformCanvas.height / dpr;
		const data = audioBuffer.getChannelData(0);

		// Calculate drawing dimensions
		const drawingStart = 30;
		const drawingWidth = width - drawingStart;
		const samplesPerPixel = Math.floor(data.length / (drawingWidth * zoom));

		// Clear canvas
		canvasCtx.fillStyle = backgroundColor;
		canvasCtx.fillRect(0, 0, width, height);

		// Draw dB scale
		drawScale();

		// Calculate visible region
		const visibleStart = Math.floor(scrollPosition);
		const visibleWidth = scrollContainer?.clientWidth || width;

		// Calculate playback position in zoomed coordinates
		const playbackX = Math.floor(
			drawingStart + (currentTime / audioBuffer.duration) * (drawingWidth * zoom)
		);

		// Create gradients for different level ranges
		const playedGradient = canvasCtx.createLinearGradient(0, 0, 0, height);
		const unplayedGradient = canvasCtx.createLinearGradient(0, 0, 0, height);

		// Add color stops based on dB levels
		const clipY = dbToY(clipLevel);
		const warnY = dbToY(warnLevel);

		// For played gradient
		playedGradient.addColorStop(0, colors.clip);
		playedGradient.addColorStop(clipY / height, colors.clip);
		playedGradient.addColorStop(clipY / height, colors.warning);
		playedGradient.addColorStop(warnY / height, colors.warning);
		playedGradient.addColorStop(warnY / height, colors.safe);
		playedGradient.addColorStop(1, colors.safe);

		// For unplayed gradient (dimmed)
		const dimOpacity = Math.floor(unplayedOpacity * 255)
			.toString(16)
			.padStart(2, '0');
		unplayedGradient.addColorStop(0, `${colors.clip}${dimOpacity}`);
		unplayedGradient.addColorStop(clipY / height, `${colors.clip}${dimOpacity}`);
		unplayedGradient.addColorStop(clipY / height, `${colors.warning}${dimOpacity}`);
		unplayedGradient.addColorStop(warnY / height, `${colors.warning}${dimOpacity}`);
		unplayedGradient.addColorStop(warnY / height, `${colors.safe}${dimOpacity}`);
		unplayedGradient.addColorStop(1, `${colors.safe}${dimOpacity}`);

		// Calculate points with pixel-perfect alignment
		type Point = [number, number];
		const points: Point[] = [];

		for (let i = 0; i < drawingWidth; i++) {
			const x = Math.floor(drawingStart + i);
			if (x < drawingStart || x >= width) continue;

			const dataIndex = Math.floor((i / drawingWidth) * data.length);
			const samplesPerPoint = Math.max(1, samplesPerPixel);
			const start = dataIndex;
			const end = Math.min(dataIndex + samplesPerPoint, data.length);
			let value = 0;

			// Calculate amplitude based on selected algorithm
			switch (renderAlgorithm) {
				case 'rms': {
					let sum = 0;
					for (let j = start; j < end; j++) {
						const sample = data[j];
						sum += sample * sample;
					}
					value = Math.sqrt(sum / (end - start));
					break;
				}
				case 'average': {
					let sum = 0;
					for (let j = start; j < end; j++) {
						sum += Math.abs(data[j]);
					}
					value = sum / (end - start);
					break;
				}
				case 'peak':
				default: {
					let min = 1.0;
					let max = -1.0;
					for (let j = start; j < end; j++) {
						const sample = data[j];
						if (sample < min) min = sample;
						if (sample > max) max = sample;
					}
					value = Math.max(Math.abs(min), Math.abs(max));
					break;
				}
			}

			// Convert to dB and map to Y coordinate
			const db = amplitudeToDB(value);
			const y = dbToY(db);
			points.push([x + 0.5, y]);
		}

		// Draw based on selected style
		canvasCtx.save();
		canvasCtx.lineWidth = lineWidth;

		switch (visualStyle) {
			case 'minimal': {
				// Simple line
				canvasCtx.beginPath();
				points.forEach(([x, y], i) => {
					if (i === 0) canvasCtx?.moveTo(x, y);
					else canvasCtx?.lineTo(x, y);
				});
				canvasCtx.strokeStyle = unplayedGradient;
				canvasCtx.stroke();

				// Draw played section on top
				canvasCtx.beginPath();
				points.forEach(([x, y], i) => {
					if (x > playbackX) return;
					if (i === 0 || points[i - 1][0] > playbackX) canvasCtx?.moveTo(x, y);
					else canvasCtx?.lineTo(x, y);
				});
				canvasCtx.strokeStyle = playedGradient;
				canvasCtx.stroke();
				break;
			}
			case 'blocks': {
				// Block style with pixel-perfect alignment
				const blockWidth = Math.max(1, Math.floor(lineWidth * 1.5));
				points.forEach(([x, y]) => {
					canvasCtx!.fillStyle = x <= playbackX ? playedGradient : unplayedGradient;
					const drawX = Math.floor(x - blockWidth / 2);
					const drawWidth = Math.ceil(blockWidth);
					const drawHeight = Math.ceil(height - y);
					canvasCtx!.fillRect(drawX, y, drawWidth, drawHeight);
				});
				break;
			}
			case 'points': {
				// Dot style
				const radius = Math.max(1, Math.floor(lineWidth));
				points.forEach(([x, y]) => {
					canvasCtx!.beginPath();
					canvasCtx!.arc(x, y, radius, 0, Math.PI * 2);
					canvasCtx!.fillStyle = x <= playbackX ? playedGradient : unplayedGradient;
					canvasCtx!.fill();
				});
				break;
			}
			case 'classic':
			default: {
				// Draw unplayed section first
				canvasCtx.beginPath();
				let lastX = points[0][0];
				let lastY = points[0][1];
				points.forEach(([x, y], i) => {
					if (x <= playbackX) return;
					if (i === 0 || points[i - 1][0] <= playbackX) {
						// If this is the first point after playback, interpolate Y
						if (i > 0 && points[i - 1][0] <= playbackX) {
							const prevPoint = points[i - 1];
							const t = (playbackX - prevPoint[0]) / (x - prevPoint[0]);
							const interpolatedY = prevPoint[1] + t * (y - prevPoint[1]);
							canvasCtx!.moveTo(playbackX, interpolatedY);
						} else {
							canvasCtx!.moveTo(x, y);
						}
					} else {
						canvasCtx!.lineTo(x, y);
					}
					lastX = x;
					lastY = y;
				});
				if (fillOpacity > 0 && lastX > playbackX) {
					canvasCtx.lineTo(lastX, height);
					canvasCtx.lineTo(playbackX, height);
					canvasCtx.closePath();
					canvasCtx.fillStyle = unplayedGradient;
					canvasCtx.globalAlpha = fillOpacity;
					canvasCtx.fill();
					canvasCtx.globalAlpha = 1;
				}
				canvasCtx.strokeStyle = unplayedGradient;
				canvasCtx.stroke();

				// Draw played section on top
				canvasCtx.beginPath();
				lastX = points[0][0];
				lastY = points[0][1];
				points.forEach(([x, y], i) => {
					if (x > playbackX) return;
					if (i === 0) {
						canvasCtx!.moveTo(x, y);
					} else {
						canvasCtx!.lineTo(x, y);
					}
					lastX = x;
					lastY = y;
				});
				if (fillOpacity > 0 && lastX <= playbackX) {
					canvasCtx.lineTo(lastX, height);
					canvasCtx.lineTo(points[0][0], height);
					canvasCtx.closePath();
					canvasCtx.fillStyle = playedGradient;
					canvasCtx.globalAlpha = fillOpacity;
					canvasCtx.fill();
					canvasCtx.globalAlpha = 1;
				}
				canvasCtx.strokeStyle = playedGradient;
				canvasCtx.stroke();
				break;
			}
		}
		canvasCtx.restore();

		// Draw playback position with pixel-perfect alignment
		canvasCtx.save();
		canvasCtx.strokeStyle = '#DA702C';
		canvasCtx.lineWidth = 2;
		canvasCtx.beginPath();
		canvasCtx.moveTo(playbackX + 0.5, 0);
		canvasCtx.lineTo(playbackX + 0.5, height);
		canvasCtx.stroke();
		canvasCtx.restore();
	}

	function adjustColorOpacity(color: string, opacity: number): string {
		const hex = color.replace('#', '');
		const r = parseInt(hex.substr(0, 2), 16);
		const g = parseInt(hex.substr(2, 2), 16);
		const b = parseInt(hex.substr(4, 2), 16);
		return `rgba(${r}, ${g}, ${b}, ${opacity})`;
	}
</script>

<div class="flex flex-col gap-2">
	<div
		bind:this={scrollContainer}
		class="h-24 w-full overflow-x-auto rounded-xl border border-primary/10 bg-black/90"
		on:scroll={handleScroll}
	>
		<canvas bind:this={waveformCanvas} class="h-full"></canvas>
	</div>
</div>
