<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import type { MeterColors } from '$lib/audio-types';

	let {
		analyserNode,
		colors = { safe: '#10b981', warning: '#f59e0b', clip: '#ef4444' },
		backgroundColor = '#000000',
		lineWidth = 1
	} = $props<{
		analyserNode: AnalyserNode | null;
		colors?: MeterColors;
		backgroundColor?: string;
		lineWidth?: number;
	}>();

	let canvas: HTMLCanvasElement;
	let animationFrame: number;
	let timeData = new Uint8Array(256);

	function drawOscilloscope() {
		if (!analyserNode || !canvas) return;

		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const { width, height } = canvas;
		ctx.clearRect(0, 0, width, height);
		ctx.fillStyle = backgroundColor;
		ctx.fillRect(0, 0, width, height);

		// Get time domain data
		analyserNode.getByteTimeDomainData(timeData);

		// Draw waveform
		ctx.strokeStyle = colors.safe;
		ctx.lineWidth = lineWidth;
		ctx.beginPath();

		const sliceWidth = width / timeData.length;
		let x = 0;

		for (let i = 0; i < timeData.length; i++) {
			const v = timeData[i] / 128.0;
			const y = (v * height) / 2 + height / 2;

			if (i === 0) {
				ctx.moveTo(x, y);
			} else {
				ctx.lineTo(x, y);
			}

			x += sliceWidth;
		}

		ctx.stroke();

		animationFrame = requestAnimationFrame(drawOscilloscope);
	}

	onMount(() => {
		if (analyserNode) {
			drawOscilloscope();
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
			drawOscilloscope();
		}
	});
</script>

<div class="oscilloscope">
	<canvas bind:this={canvas} class="w-full h-full"></canvas>
</div>

<style>
	.oscilloscope {
		width: 100%;
		height: 100%;
		background-color: #000000;
		border-radius: 8px;
		border: 1px solid #374151;
	}
</style>
