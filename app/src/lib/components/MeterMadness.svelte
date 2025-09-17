<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { browser } from '$app/environment';
	import AudioMeter from './AudioMeter.svelte';
	import ProMeter from './ProMeter.svelte';
	import RetroMeter from './RetroMeter.svelte';
	import LEDMeter from './LEDMeter.svelte';
	import Oscilloscope from './Oscilloscope.svelte';
	import type { AudioSample, MeterSettings } from '$lib/audio-types';

	let audioContext = $state<AudioContext | null>(null);
	let analyser = $state<AnalyserNode | null>(null);
	let leftAnalyser = $state<AnalyserNode | null>(null);
	let rightAnalyser = $state<AnalyserNode | null>(null);
	let audioBuffer: AudioBuffer | null = null;
	let audioElement: HTMLAudioElement | null = null;
	let source: MediaElementAudioSourceNode | null = null;
	let gainNode: GainNode | null = null;
	let fileInput: HTMLInputElement;

	// State
	let isPlaying = $state(false);
	let currentTime = $state(0);
	let hasError = $state(false);
	let errorMessage = $state('');
	let selectedSample = $state('');
	let audioSamples: AudioSample[] = $state([
		{
			name: 'Amplitude Test',
			path: '/audio-samples/amplitude-test.wav',
			description: '1kHz sine wave sweep for calibration'
		},
		{
			name: 'Classical Mix',
			path: '/audio-samples/classical-mix.wav',
			description: 'Orchestral passage with wide dynamic range'
		},
		{
			name: 'THX Deep Note',
			path: '/audio-samples/THX-mix.wav',
			description: 'Famous crescendo with extreme dynamic range'
		},
		{
			name: 'The Social Network',
			path: '/audio-samples/the-social-network-trimmed.wav',
			description: 'Hand Covers Bruise - Reznor & Ross'
		},
		{
			name: 'John Wick',
			path: '/audio-samples/john-wick-trimmed.wav',
			description: 'Think - Le Castle Vania'
		}
	]);

	// Meter settings
	let meterSettings: MeterSettings = $state({
		clipLevel: -3,
		warnLevel: -12,
		dbMin: -48,
		colors: {
			safe: '#10b981',
			warning: '#f59e0b',
			clip: '#ef4444'
		},
		attackTime: 10,
		releaseTime: 100
	});

	async function initializeAudio() {
		try {
			if (!browser) return;

			audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();

			// Create analyser nodes
			analyser = audioContext.createAnalyser();
			analyser.fftSize = 256;
			analyser.smoothingTimeConstant = 0.8;

			leftAnalyser = audioContext.createAnalyser();
			leftAnalyser.fftSize = 256;
			leftAnalyser.smoothingTimeConstant = 0.8;

			rightAnalyser = audioContext.createAnalyser();
			rightAnalyser.fftSize = 256;
			rightAnalyser.smoothingTimeConstant = 0.8;

			// Create gain node
			gainNode = audioContext.createGain();
			gainNode.gain.value = 1.0;

			// Connect nodes
			analyser.connect(gainNode);
			gainNode.connect(audioContext.destination);

			console.log('Audio initialized successfully');
		} catch (error) {
			console.error('Error initializing audio:', error);
			hasError = true;
			errorMessage = error instanceof Error ? error.message : 'Failed to initialize audio';
		}
	}

	async function loadSample(samplePath: string) {
		try {
			if (!audioContext || !analyser) {
				await initializeAudio();
				if (!audioContext || !analyser) return;
			}

			// Resume audio context if suspended
			if (audioContext.state === 'suspended') {
				await audioContext.resume();
			}

			// Clean up previous audio
			if (source) {
				source.disconnect();
			}
			if (audioElement) {
				audioElement.pause();
				audioElement.remove();
			}

			// Create audio element
			audioElement = document.createElement('audio');
			audioElement.src = samplePath;
			audioElement.controls = true;
			audioElement.style.width = '100%';
			audioElement.style.marginBottom = '16px';
			audioElement.addEventListener('timeupdate', () => {
				currentTime = audioElement?.currentTime || 0;
			});
			audioElement.addEventListener('play', () => (isPlaying = true));
			audioElement.addEventListener('pause', () => (isPlaying = false));

			// Insert audio element into container
			const container = document.getElementById('audio-container');
			if (container) {
				container.innerHTML = '';
				container.appendChild(audioElement);
			}

			// Create media element source
			source = audioContext.createMediaElementSource(audioElement);

			// Create channel splitter for stereo analysis
			const splitter = audioContext.createChannelSplitter(2);
			source.connect(splitter);

			// Connect to analysers
			splitter.connect(leftAnalyser, 0);
			splitter.connect(rightAnalyser, 1);
			source.connect(analyser);

			selectedSample = samplePath;

			console.log('Sample loaded:', samplePath);
		} catch (error) {
			console.error('Error loading sample:', error);
			hasError = true;
			errorMessage = error instanceof Error ? error.message : 'Failed to load sample';
		}
	}

	async function loadFile(file: File) {
		try {
			if (!audioContext || !analyser) {
				await initializeAudio();
				if (!audioContext || !analyser) return;
			}

			// Resume audio context if suspended
			if (audioContext.state === 'suspended') {
				await audioContext.resume();
			}

			// Clean up previous audio
			if (source) {
				source.disconnect();
			}
			if (audioElement) {
				audioElement.pause();
				audioElement.remove();
			}

			// Create object URL for file
			const objectURL = URL.createObjectURL(file);

			// Create audio element
			audioElement = document.createElement('audio');
			audioElement.src = objectURL;
			audioElement.controls = true;
			audioElement.style.width = '100%';
			audioElement.style.marginBottom = '16px';
			audioElement.addEventListener('timeupdate', () => {
				currentTime = audioElement?.currentTime || 0;
			});
			audioElement.addEventListener('play', () => (isPlaying = true));
			audioElement.addEventListener('pause', () => (isPlaying = false));

			// Insert audio element into container
			const container = document.getElementById('audio-container');
			if (container) {
				container.innerHTML = '';
				container.appendChild(audioElement);
			}

			// Create media element source
			source = audioContext.createMediaElementSource(audioElement);

			// Create channel splitter for stereo analysis
			const splitter = audioContext.createChannelSplitter(2);
			source.connect(splitter);

			// Connect to analysers
			splitter.connect(leftAnalyser, 0);
			splitter.connect(rightAnalyser, 1);
			source.connect(analyser);

			selectedSample = file.name;

			console.log('File loaded:', file.name);
		} catch (error) {
			console.error('Error loading file:', error);
			hasError = true;
			errorMessage = error instanceof Error ? error.message : 'Failed to load file';
		}
	}

	function handleFileChange(event: Event) {
		const target = event.target as HTMLInputElement;
		const file = target.files?.[0];
		if (file) {
			loadFile(file);
		}
	}

	function cleanup() {
		if (source) {
			source.disconnect();
			source = null;
		}
		if (audioElement) {
			audioElement.pause();
			audioElement.remove();
			audioElement = null;
		}
		if (audioContext) {
			audioContext.close();
			audioContext = null;
		}
		analyser = null;
		gainNode = null;
		isPlaying = false;
		currentTime = 0;
	}

	onMount(() => {
		initializeAudio();
	});

	onDestroy(() => {
		cleanup();
	});
</script>

<div class="meter-madness">
	<div class="container">
		<!-- Header -->
		<div class="header">
			<h1>🎵 Meter Madness</h1>
			<p>Professional audio metering and visualization</p>
		</div>

		<!-- Error Display -->
		{#if hasError}
			<div class="error">
				<h3>Error</h3>
				<p>{errorMessage}</p>
			</div>
		{/if}

		<!-- Audio Controls -->
		<div class="controls">
			<!-- File Upload -->
			<div class="control-section">
				<h2>Load Audio</h2>
				<div class="upload-section">
					<input
						bind:this={fileInput}
						type="file"
						accept="audio/*"
						onchange={handleFileChange}
						class="file-input"
					/>
					<button onclick={() => fileInput.click()} class="upload-btn"> Upload File </button>
				</div>

				<!-- Audio Samples -->
				<div class="samples-grid">
					{#each audioSamples as sample}
						<button
							onclick={() => loadSample(sample.path)}
							class="sample-btn {selectedSample === sample.path ? 'selected' : ''}"
						>
							<div class="sample-name">{sample.name}</div>
							<div class="sample-description">{sample.description}</div>
						</button>
					{/each}
				</div>
			</div>

			<!-- Audio Player -->
			<div id="audio-container" class="audio-container">
				<p>Load an audio file to begin</p>
			</div>
		</div>

		<!-- Visualizations -->
		{#if analyser && leftAnalyser && rightAnalyser}
			<div class="visualizations">
				<!-- Professional Stereo Meter -->
				<div class="viz-section pro-meter-section">
					<h3>Professional Stereo Meter</h3>
					<div class="pro-meter-container">
						<ProMeter
							{leftAnalyser}
							{rightAnalyser}
							colors={meterSettings.colors}
							clipLevel={meterSettings.clipLevel}
							warnLevel={meterSettings.warnLevel}
							attackTime={meterSettings.attackTime}
							releaseTime={meterSettings.releaseTime}
						/>
					</div>
				</div>

				<!-- Meter Collection -->
				<div class="viz-section">
					<h3>Meter Collection</h3>
					<div class="meters-grid">
						<div class="meter-container">
							<h4>Retro VU</h4>
							<RetroMeter
								analyserNode={analyser}
								colors={{
									needle: '#ffffff',
									scale: '#666666',
									warning: meterSettings.colors.warning,
									clip: meterSettings.colors.clip
								}}
								clipLevel={meterSettings.clipLevel}
								warnLevel={meterSettings.warnLevel}
								attackTime={300}
								releaseTime={300}
							/>
						</div>
						<div class="meter-container">
							<h4>LED Vertical</h4>
							<LEDMeter
								analyserNode={analyser}
								colors={meterSettings.colors}
								clipLevel={meterSettings.clipLevel}
								warnLevel={meterSettings.warnLevel}
								attackTime={meterSettings.attackTime}
								releaseTime={meterSettings.releaseTime}
								orientation="vertical"
							/>
						</div>
						<div class="meter-container">
							<h4>LED Horizontal</h4>
							<LEDMeter
								analyserNode={analyser}
								colors={meterSettings.colors}
								clipLevel={meterSettings.clipLevel}
								warnLevel={meterSettings.warnLevel}
								attackTime={meterSettings.attackTime}
								releaseTime={meterSettings.releaseTime}
								orientation="horizontal"
							/>
						</div>
						<div class="meter-container">
							<h4>Basic Meter</h4>
							<AudioMeter
								analyserNode={analyser}
								colors={meterSettings.colors}
								clipLevel={meterSettings.clipLevel}
								warnLevel={meterSettings.warnLevel}
								dbMin={meterSettings.dbMin}
								attackTime={meterSettings.attackTime}
								releaseTime={meterSettings.releaseTime}
								style="circular"
								label="Circular"
							/>
						</div>
					</div>
				</div>

				<!-- Oscilloscope -->
				<div class="viz-section">
					<h3>Oscilloscope</h3>
					<div class="oscilloscope-container">
						<Oscilloscope analyserNode={analyser} colors={meterSettings.colors} />
					</div>
				</div>
			</div>

			<!-- Settings Panel -->
			<div class="settings">
				<h3>Meter Settings</h3>
				<div class="settings-grid">
					<!-- Levels -->
					<div class="settings-section">
						<h4>Levels</h4>
						<div class="setting-item">
							<label for="clipLevel">Clip Level</label>
							<input
								id="clipLevel"
								type="range"
								min="-12"
								max="0"
								step="0.5"
								bind:value={meterSettings.clipLevel}
							/>
							<span>{meterSettings.clipLevel} dB</span>
						</div>
						<div class="setting-item">
							<label for="warnLevel">Warning Level</label>
							<input
								id="warnLevel"
								type="range"
								min="-24"
								max="-6"
								step="0.5"
								bind:value={meterSettings.warnLevel}
							/>
							<span>{meterSettings.warnLevel} dB</span>
						</div>
						<div class="setting-item">
							<label for="minLevel">Min Level</label>
							<input
								id="minLevel"
								type="range"
								min="-72"
								max="-24"
								step="3"
								bind:value={meterSettings.dbMin}
							/>
							<span>{meterSettings.dbMin} dB</span>
						</div>
					</div>

					<!-- Timing -->
					<div class="settings-section">
						<h4>Timing</h4>
						<div class="setting-item">
							<label for="attackTime">Attack Time</label>
							<input
								id="attackTime"
								type="range"
								min="1"
								max="50"
								step="1"
								bind:value={meterSettings.attackTime}
							/>
							<span>{meterSettings.attackTime} ms</span>
						</div>
						<div class="setting-item">
							<label for="releaseTime">Release Time</label>
							<input
								id="releaseTime"
								type="range"
								min="50"
								max="500"
								step="10"
								bind:value={meterSettings.releaseTime}
							/>
							<span>{meterSettings.releaseTime} ms</span>
						</div>
					</div>

					<!-- Colors -->
					<div class="settings-section">
						<h4>Colors</h4>
						<div class="setting-item">
							<label for="safeColor">Safe Level</label>
							<input id="safeColor" type="color" bind:value={meterSettings.colors.safe} />
						</div>
						<div class="setting-item">
							<label for="warningColor">Warning Level</label>
							<input id="warningColor" type="color" bind:value={meterSettings.colors.warning} />
						</div>
						<div class="setting-item">
							<label for="clipColor">Clip Level</label>
							<input id="clipColor" type="color" bind:value={meterSettings.colors.clip} />
						</div>
					</div>
				</div>
			</div>
		{/if}

		<!-- Status Info -->
		<div class="status">
			{#if analyser}
				<p>
					Audio system active • {isPlaying ? 'Playing' : 'Stopped'} • Sample rate: {audioContext?.sampleRate ||
						'N/A'} Hz
				</p>
			{:else}
				<p>Click "Load Audio" to initialize the audio system</p>
			{/if}
		</div>
	</div>
</div>

<style>
	.meter-madness {
		padding: 24px;
		background-color: #111827;
		color: white;
		min-height: 100vh;
		font-family:
			system-ui,
			-apple-system,
			sans-serif;
	}

	.container {
		max-width: 1200px;
		margin: 0 auto;
	}

	.header {
		margin-bottom: 32px;
	}

	.header h1 {
		font-size: 2.5rem;
		font-weight: bold;
		margin-bottom: 8px;
	}

	.header p {
		color: #9ca3af;
	}

	.error {
		margin-bottom: 24px;
		padding: 16px;
		background-color: #7f1d1d;
		border: 1px solid #dc2626;
		border-radius: 8px;
	}

	.error h3 {
		font-weight: 600;
		color: #fca5a5;
		margin-bottom: 4px;
	}

	.error p {
		color: #fecaca;
	}

	.controls {
		margin-bottom: 32px;
	}

	.control-section {
		background-color: #1f2937;
		padding: 24px;
		border-radius: 8px;
		margin-bottom: 24px;
	}

	.control-section h2 {
		font-size: 1.25rem;
		font-weight: 600;
		margin-bottom: 16px;
	}

	.upload-section {
		display: flex;
		gap: 16px;
		margin-bottom: 16px;
	}

	.file-input {
		display: none;
	}

	.upload-btn {
		padding: 8px 16px;
		background-color: #2563eb;
		color: white;
		border: none;
		border-radius: 8px;
		cursor: pointer;
		transition: background-color 0.2s;
	}

	.upload-btn:hover {
		background-color: #1d4ed8;
	}

	.samples-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 12px;
	}

	.sample-btn {
		padding: 16px;
		background-color: #374151;
		color: white;
		border: none;
		border-radius: 8px;
		text-align: left;
		cursor: pointer;
		transition: background-color 0.2s;
	}

	.sample-btn:hover {
		background-color: #4b5563;
	}

	.sample-btn.selected {
		background-color: #2563eb;
		box-shadow: 0 0 0 2px #3b82f6;
	}

	.sample-name {
		font-weight: 500;
		margin-bottom: 4px;
	}

	.sample-description {
		font-size: 0.875rem;
		color: #9ca3af;
	}

	.audio-container {
		background-color: #1f2937;
		padding: 16px;
		border-radius: 8px;
		text-align: center;
		color: #9ca3af;
	}

	.visualizations {
		display: grid;
		grid-template-columns: 1fr;
		gap: 24px;
		margin-bottom: 32px;
	}

	.viz-section {
		background-color: #1f2937;
		padding: 16px;
		border-radius: 8px;
	}

	.viz-section h3 {
		font-size: 1.125rem;
		font-weight: 600;
		margin-bottom: 12px;
	}

	.pro-meter-container {
		height: 300px;
	}

	.oscilloscope-container {
		height: 192px;
	}

	.meters-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 16px;
	}

	.meter-container {
		height: 150px;
	}

	.meter-container h4 {
		font-size: 0.875rem;
		font-weight: 500;
		margin-bottom: 8px;
		color: #9ca3af;
		text-align: center;
	}

	.settings {
		background-color: #1f2937;
		padding: 24px;
		border-radius: 8px;
		margin-bottom: 32px;
	}

	.settings h3 {
		font-size: 1.125rem;
		font-weight: 600;
		margin-bottom: 16px;
	}

	.settings-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 24px;
	}

	.settings-section h4 {
		font-weight: 500;
		margin-bottom: 12px;
	}

	.setting-item {
		margin-bottom: 12px;
	}

	.setting-item label {
		display: block;
		font-size: 0.875rem;
		color: #9ca3af;
		margin-bottom: 4px;
	}

	.setting-item input[type='range'] {
		width: 100%;
		margin-bottom: 4px;
	}

	.setting-item input[type='color'] {
		width: 100%;
		height: 40px;
		border-radius: 4px;
		border: none;
		cursor: pointer;
	}

	.setting-item span {
		font-size: 0.875rem;
		color: #9ca3af;
	}

	.status {
		text-align: center;
		color: #9ca3af;
		font-size: 0.875rem;
	}

	@media (max-width: 768px) {
		.visualizations {
			grid-template-columns: 1fr;
		}

		.samples-grid {
			grid-template-columns: 1fr;
		}

		.settings-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
