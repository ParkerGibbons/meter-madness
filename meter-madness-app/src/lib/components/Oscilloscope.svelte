<script lang="ts">
	import { onMount } from 'svelte';

	let {
		analyserNode = null,
		leftAnalyser = null,
		rightAnalyser = null,
		colors = {
			safe: '#10b981',
			warning: '#f59e0b',
			clip: '#ef4444'
		},
		clipLevel = 0,
		warnLevel = -12,
		dbMin = -60,
		backgroundColor = '#1a1b1e',
		labelColor = '#94a3b8',
		resolution = 1,
		lineWidth = 1,
		gridOpacity = 0.2,
		visualStyle = 'classic',
		renderAlgorithm = 'raw',
		persistence = 0.5,
		verticalOffset = 0,
		colorMode = 'vertical'
	} = $props<{
		analyserNode?: AnalyserNode | null;
		leftAnalyser?: AnalyserNode | null;
		rightAnalyser?: AnalyserNode | null;
		colors?: {
			safe: string;
			warning: string;
			clip: string;
		};
		clipLevel?: number;
		warnLevel?: number;
		dbMin?: number;
		backgroundColor?: string;
		labelColor?: string;
		resolution?: number;
		lineWidth?: number;
		gridOpacity?: number;
		visualStyle?: 'classic' | 'dots' | 'bars' | 'vector';
		renderAlgorithm?: 'raw' | 'interpolated' | 'fft';
		persistence?: number;
		verticalOffset?: number;
		colorMode?: 'amplitude' | 'vertical';
	}>();

	let oscilloscopeCanvas: HTMLCanvasElement;
	let canvasCtx: CanvasRenderingContext2D | null = null;
	let animationFrame: number;
	let isRunning = false;
	let resizeObserver: ResizeObserver;
	let lastFrames: Float32Array[] = [];
	const MAX_PERSISTENCE_FRAMES = 8;
	const DB_MAX = 0;
	const dbSteps = 12;

	function amplitudeToDB(amplitude: number): number {
		return 20 * Math.log10(Math.abs(amplitude));
	}

	function drawDBScale() {
		if (!canvasCtx || !oscilloscopeCanvas) return;
		const width = oscilloscopeCanvas.width;
		const height = oscilloscopeCanvas.height;
		const displayHeight = height / 1.2;

		// Draw dB markings
		canvasCtx.save();
		canvasCtx.fillStyle = labelColor;
		canvasCtx.font = '10px system-ui';
		canvasCtx.textAlign = 'right';

		// Draw warning/clip indicators
		canvasCtx.fillStyle = colors.clip;
		canvasCtx.fillText(
			'clip',
			18,
			displayHeight - (displayHeight * (clipLevel - dbMin)) / (DB_MAX - dbMin) + 4
		);
		canvasCtx.fillStyle = colors.warning;
		canvasCtx.fillText(
			'warn',
			18,
			displayHeight - (displayHeight * (warnLevel - dbMin)) / (DB_MAX - dbMin) + 4
		);

		// Draw regular dB scale
		canvasCtx.fillStyle = labelColor;
		for (let i = 0; i <= dbSteps; i++) {
			const db = dbMin + (i * (DB_MAX - dbMin)) / dbSteps;
			const y = displayHeight - (displayHeight * (db - dbMin)) / (DB_MAX - dbMin);

			// Skip if too close to warning/clip indicators
			if (Math.abs(db - clipLevel) < 5 || Math.abs(db - warnLevel) < 5) continue;

			// Draw tick mark
			canvasCtx.fillRect(20, y, 4, 1);

			// Draw label
			canvasCtx.fillText(`${Math.round(db)}`, 18, y + 4);
		}
		canvasCtx.restore();
	}

	function setupCanvas() {
		if (!oscilloscopeCanvas) return;
		const dpr = window.devicePixelRatio || 1;
		const rect = oscilloscopeCanvas.getBoundingClientRect();

		oscilloscopeCanvas.width = rect.width * dpr;
		oscilloscopeCanvas.height = rect.height * dpr;

		canvasCtx = oscilloscopeCanvas.getContext('2d')!;
		canvasCtx.scale(dpr, dpr);

		initOscilloscope();
		drawBackground();
	}

	onMount(() => {
		setupCanvas();

		// Setup resize observer
		resizeObserver = new ResizeObserver(() => {
			setupCanvas();
		});
		resizeObserver.observe(oscilloscopeCanvas);

		return () => {
			stop();
			if (resizeObserver) {
				resizeObserver.disconnect();
			}
		};
	});

	function initOscilloscope() {
		if (!canvasCtx) return;
		canvasCtx.fillStyle = backgroundColor;

		canvasCtx.lineWidth = lineWidth;
	}

	function drawBackground() {
		if (!canvasCtx || !oscilloscopeCanvas) return;
		const width = oscilloscopeCanvas.width;
		const height = oscilloscopeCanvas.height;
		const displayHeight = height;

		const center = displayHeight / 2;
		const amplitudeScale = displayHeight * 0.45;
		const maxAllowedOffset = (displayHeight - amplitudeScale) / 2;
		const normalizedOffset = verticalOffset * 2 - 1;
		const offsetY = normalizedOffset * maxAllowedOffset;
		const centerLine = center + offsetY;

		// Fill background
		canvasCtx.fillStyle = backgroundColor;
		canvasCtx.fillRect(0, 0, width, displayHeight);

		// Draw grid
		if (gridOpacity > 0) {
			canvasCtx.save();
			canvasCtx.strokeStyle = `rgba(${hexToRgb(labelColor)}, ${gridOpacity})`;
			canvasCtx.lineWidth = 1;
			canvasCtx.beginPath();

			// Vertical grid lines
			for (let x = 0; x < width; x += 50) {
				canvasCtx.moveTo(x, 0);
				canvasCtx.lineTo(x, displayHeight);
			}

			// Horizontal grid lines
			for (let y = 0; y < displayHeight; y += 20) {
				canvasCtx.moveTo(0, y);
				canvasCtx.lineTo(width, y);
			}

			canvasCtx.stroke();
			canvasCtx.restore();
		}

		// Draw center line at the offset position (no need to clamp, it's already bounded)
		canvasCtx.save();
		canvasCtx.strokeStyle = `rgba(${hexToRgb(labelColor)}, ${Math.min(1, gridOpacity + 0.3)})`;
		canvasCtx.beginPath();
		canvasCtx.moveTo(0, centerLine);
		canvasCtx.lineTo(width, centerLine);
		canvasCtx.stroke();
		canvasCtx.restore();
	}

	function hexToRgb(hex: string): string {
		const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
		return result
			? `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`
			: '102, 102, 102';
	}

	function draw() {
		if (!analyserNode || !isRunning || !canvasCtx || !oscilloscopeCanvas) return;

		// Request next frame first to ensure smooth animation
		animationFrame = requestAnimationFrame(draw);

		const width = oscilloscopeCanvas.width;
		const height = oscilloscopeCanvas.height;
		const displayHeight = height;
		const bufferLength = analyserNode.frequencyBinCount;
		const dataArray = new Float32Array(bufferLength);

		analyserNode.getFloatTimeDomainData(dataArray);

		// Store frame for persistence effect
		if (persistence > 0) {
			lastFrames.push(dataArray);
			if (lastFrames.length > MAX_PERSISTENCE_FRAMES) {
				lastFrames.shift();
			}
		} else {
			lastFrames = [];
		}

		drawBackground();

		const drawingWidth = width;
		const sliceWidth = drawingWidth / bufferLength;
		let x = 0; // Start at the left edge

		// Draw persistence frames with decreasing opacity
		if (persistence > 0 && lastFrames.length > 1) {
			lastFrames.slice(0, -1).forEach((frame, idx) => {
				const opacity = ((idx + 1) / lastFrames.length) * persistence;
				drawFrame(frame, opacity);
			});
		}

		// Draw current frame
		drawFrame(dataArray, 1);

		function drawFrame(data: Float32Array, opacity: number) {
			if (!canvasCtx) return;

			canvasCtx.save();
			canvasCtx.globalAlpha = opacity;

			let processedData: number[] = [];

			switch (renderAlgorithm) {
				case 'interpolated': {
					processedData = interpolateData(Array.from(data));
					break;
				}
				case 'fft': {
					const fftData = new Float32Array(analyserNode!.frequencyBinCount);
					analyserNode!.getFloatFrequencyData(fftData);
					processedData = Array.from(fftData).map((v) => (v + 140) / 140);
					break;
				}
				case 'raw':
				default: {
					processedData = Array.from(data);
				}
			}

			// Calculate points based on resolution
			const basePoints = 512;
			const pointCount = Math.max(32, Math.floor(basePoints * resolution));
			const pointSpacing = drawingWidth / pointCount;
			const dataStep = Math.max(1, Math.floor(processedData.length / pointCount));

			// Calculate center and scaling
			const center = displayHeight / 2;

			// First calculate the amplitude scale we want to use
			const maxAmplitude = 1.0; // Audio data is normalized to [-1, 1]
			const amplitudeScale = displayHeight * 0.45; // Use 90% of total height

			// Calculate offset to ensure signal stays centered in display
			const maxAllowedOffset = (displayHeight - amplitudeScale) / 2; // Room to move while keeping signal in view
			const normalizedOffset = verticalOffset * 2 - 1; // Convert 0-1 to -1 to 1
			const offsetY = normalizedOffset * maxAllowedOffset;

			// Update y-position calculation helper with strict bounds
			const calculateY = (v: number) => {
				const scaledY = v * amplitudeScale;
				const targetY = center + offsetY - scaledY;
				return Math.max(0, Math.min(displayHeight, targetY));
			};

			// Create gradient for vertical color mode
			const gradient = canvasCtx.createLinearGradient(0, 0, 0, height);
			gradient.addColorStop(0, colors.clip);
			gradient.addColorStop(0.2, colors.clip);
			gradient.addColorStop(0.3, colors.warning);
			gradient.addColorStop(0.4, colors.safe);
			gradient.addColorStop(0.6, colors.safe);
			gradient.addColorStop(0.7, colors.warning);
			gradient.addColorStop(0.8, colors.clip);
			gradient.addColorStop(1, colors.clip);

			// Determine color based on mode
			let strokeStyle: string | CanvasGradient = colors.safe;
			if (colorMode === 'amplitude') {
				const maxAmplitude = Math.max(...processedData.map(Math.abs));
				const signalDB = amplitudeToDB(maxAmplitude);
				if (signalDB > clipLevel) {
					strokeStyle = colors.clip;
				} else if (signalDB > warnLevel) {
					strokeStyle = colors.warning;
				}
			} else {
				strokeStyle = gradient;
			}

			switch (visualStyle) {
				case 'dots': {
					for (let i = 0; i < pointCount; i++) {
						const dataIndex = Math.min(Math.floor(i * dataStep), processedData.length - 1);
						const v = processedData[dataIndex];
						const y = calculateY(v);

						if (colorMode === 'vertical') {
							const deviation = Math.abs(v);
							const deviationDB = amplitudeToDB(deviation);
							if (deviationDB > clipLevel) {
								canvasCtx.fillStyle = colors.clip;
							} else if (deviationDB > warnLevel) {
								canvasCtx.fillStyle = colors.warning;
							} else {
								canvasCtx.fillStyle = colors.safe;
							}
						} else {
							canvasCtx.fillStyle = strokeStyle;
						}

						canvasCtx.beginPath();
						canvasCtx.arc(x + i * pointSpacing, y, lineWidth, 0, Math.PI * 2);
						canvasCtx.fill();
					}
					break;
				}
				case 'bars': {
					for (let i = 0; i < pointCount; i++) {
						const dataIndex = Math.floor((i / pointCount) * processedData.length);
						const v = processedData[dataIndex];

						// Calculate bar dimensions
						const barWidth = Math.max(1, Math.floor(lineWidth * 1.5));
						const barHeight = Math.abs(v * amplitudeScale);
						const centerY = center + offsetY;
						const barY = v >= 0 ? centerY - barHeight : centerY;

						if (colorMode === 'vertical') {
							const deviation = Math.abs(v);
							const deviationDB = amplitudeToDB(deviation);
							if (deviationDB > clipLevel) {
								canvasCtx.fillStyle = colors.clip;
							} else if (deviationDB > warnLevel) {
								canvasCtx.fillStyle = colors.warning;
							} else {
								canvasCtx.fillStyle = colors.safe;
							}
						} else {
							canvasCtx.fillStyle = strokeStyle;
						}

						const clampedY = Math.max(0, Math.min(displayHeight - barHeight, barY));
						const clampedHeight = Math.min(barHeight, displayHeight - clampedY);

						canvasCtx.fillRect(
							x + i * pointSpacing - barWidth / 2,
							clampedY,
							barWidth,
							clampedHeight
						);
					}
					break;
				}
				case 'vector':
				case 'classic':
				default: {
					if (colorMode === 'vertical') {
						// For vector/classic mode with vertical coloring
						for (let i = 0; i < pointCount - 1; i++) {
							const dataIndex = Math.floor((i / pointCount) * processedData.length);
							const nextDataIndex = Math.floor(((i + 1) / pointCount) * processedData.length);
							const v = processedData[dataIndex];
							const nextV = processedData[nextDataIndex];
							const x1 = x + i * pointSpacing;
							const x2 = x + (i + 1) * pointSpacing;
							const y1 = calculateY(v);
							const y2 = calculateY(nextV);

							const avgDeviation = Math.abs((v + nextV) / 2);
							const deviationDB = amplitudeToDB(avgDeviation);
							if (deviationDB > clipLevel) {
								canvasCtx.strokeStyle = colors.clip;
							} else if (deviationDB > warnLevel) {
								canvasCtx.strokeStyle = colors.warning;
							} else {
								canvasCtx.strokeStyle = colors.safe;
							}

							canvasCtx.beginPath();
							canvasCtx.moveTo(x1, y1);
							canvasCtx.lineTo(x2, y2);

							if (visualStyle === 'vector') {
								const intensity = Math.min(
									1,
									Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2)) / 10
								);
								canvasCtx.globalAlpha = opacity * intensity;
							}

							canvasCtx.stroke();
						}
					} else {
						canvasCtx.strokeStyle = strokeStyle;
						canvasCtx.lineWidth = lineWidth;
						canvasCtx.beginPath();

						for (let i = 0; i < pointCount; i++) {
							const dataIndex = Math.floor((i / pointCount) * processedData.length);
							const v = processedData[dataIndex];
							const y = calculateY(v);

							if (i === 0) {
								canvasCtx.moveTo(x + i * pointSpacing, y);
							} else {
								canvasCtx.lineTo(x + i * pointSpacing, y);
							}
						}
						canvasCtx.stroke();
					}
					break;
				}
			}

			canvasCtx.restore();
		}
	}

	function interpolateData(data: number[]): number[] {
		const result: number[] = [];
		for (let i = 0; i < data.length - 1; i++) {
			const p0 = data[Math.max(0, i - 1)];
			const p1 = data[i];
			const p2 = data[i + 1];
			const p3 = data[Math.min(data.length - 1, i + 2)];

			// Catmull-Rom spline interpolation
			for (let t = 0; t < 1; t += 0.5) {
				const t2 = t * t;
				const t3 = t2 * t;

				result.push(
					0.5 *
						(2 * p1 +
							(-p0 + p2) * t +
							(2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
							(-p0 + 3 * p1 - 3 * p2 + p3) * t3)
				);
			}
		}
		return result;
	}

	function start() {
		if (isRunning) return;
		isRunning = true;
		draw();
	}

	function stop() {
		isRunning = false;
		if (animationFrame) {
			cancelAnimationFrame(animationFrame);
			animationFrame = 0;
		}
	}

	function startUpdates() {
		if (!isRunning) {
			start();
		}
	}

	function stopUpdates() {
		stop();
	}

	$effect(() => {
		// Always stop previous animation
		stop();
		lastFrames = [];

		if (analyserNode) {
			start();
		} else {
			drawBackground();
		}
	});

	// Use either stereo or mono analyzers
	$effect(() => {
		const activeAnalyser = analyserNode || leftAnalyser;
		if (activeAnalyser) {
			startUpdates();
		} else {
			stopUpdates();
		}
	});
</script>

<div class="flex flex-col gap-2">
	<div class="border-primary/10 h-24 w-full overflow-x-auto rounded-xl border bg-black/90">
		<canvas bind:this={oscilloscopeCanvas} class="h-full w-full"></canvas>
	</div>
</div>
