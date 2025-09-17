<script lang="ts">
	import { onDestroy } from 'svelte';
	import Oscilloscope from './Oscilloscope.svelte';
	import InteractiveWaveform from './InteractiveWaveform.svelte';
	import RetroMeter from './meters/RetroMeter.svelte';
	import MiniMeterVertical from './meters/MiniMeterVertical.svelte';
	import MiniMeterHorizontal from './meters/MiniMeterHorizontal.svelte';
	import ProMeter from './meters/ProMeter.svelte';
	import TestMeter from './meters/TestMeter.svelte';
	import { browser } from '$app/environment';
	import { Button } from '$lib/components/ui/Button.svelte';

	let audioContext: AudioContext | null = null;
	let analyser = $state<AnalyserNode | null>(null);
	let leftAnalyser = $state<AnalyserNode | null>(null);
	let rightAnalyser = $state<AnalyserNode | null>(null);
	let meterNode: GainNode | null = null;
	let audioBuffer = $state<AudioBuffer | null>(null);
	let currentTime = $state(0);
	let audioElement: HTMLAudioElement;
	let fileInput: HTMLInputElement;
	let sourceNode: MediaElementAudioSourceNode | null = null;
	let splitterNode: ChannelSplitterNode | null = null;
	let mergerNode: ChannelMergerNode | null = null;
	let monoMixerNode: GainNode | null = null;
	let selectedTab = $state('overview');
	let isControlsOpen = $state(false);
	let previewControlsOpen = $state(false);
	let remountKey = $state(0);
	let isHydrated = $state(false);

	// Preview settings (for waveform/scope)
	let previewDbMin = $state(-42);
	let previewDbSteps = $state(8);
	let previewSmoothing = $state(0.5);

	// Waveform settings
	let waveformStyle = $state<'classic' | 'minimal' | 'blocks' | 'points'>(
		'classic'
	);
	let waveformAlgorithm = $state<'peak' | 'rms' | 'average'>('rms');
	let waveformZoom = $state(1);
	let waveformLineWidth = $state(1);
	let waveformFillOpacity = $state(0.5);
	let waveformUnplayedOpacity = $state(0.4);

	// Oscilloscope settings
	let scopeResolution = $state(1);
	let scopeLineWidth = $state(0);
	let scopeGridOpacity = $state(0.2);
	let scopeVisualStyle = $state<'classic' | 'dots' | 'bars' | 'vector'>(
		'classic'
	);
	let scopeRenderAlgorithm = $state<'raw' | 'interpolated' | 'fft'>('raw');
	let scopePersistence = $state(0.5);
	let scopeVerticalOffset = $state(0);
	let scopeColorMode = $state<'amplitude' | 'vertical'>('vertical');

	// Color palette presets
	const colorPalettes = {
		default: {
			name: 'Default',
			bg: '#1a1b1e',
			labels: '#94a3b8',
			normal: '#46A758',
			warning: '#FFC53D',
			clip: '#E54D2E',
		},
		retro: {
			name: 'Retro RGB',
			bg: '#000000',
			labels: '#ffffff',
			normal: '#0000ff',
			warning: '#00ff00',
			clip: '#ff0000',
		},
		letterboxd: {
			name: 'Letterboxd',
			bg: '#14181c',
			labels: '#9ab',
			normal: '#00e054',
			warning: '#ff8000',
			clip: '#40bcf4',
		},
		neon: {
			name: 'Neon',
			bg: '#0a0a0f',
			labels: '#e0e0ff',
			normal: '#4deeea',
			warning: '#f000ff',
			clip: '#ff2281',
		},
		pastel: {
			name: 'Pastel',
			bg: '#2d2d3d',
			labels: '#e2e2f0',
			normal: '#a6d8d4',
			warning: '#efb6c2',
			clip: '#e88b8b',
		},
		synthwave: {
			name: 'Synthwave',
			bg: '#1a1021',
			labels: '#e2e2f0',
			normal: '#4b7cf5',
			warning: '#f953c6',
			clip: '#ff1177',
		},
		grayscale: {
			name: 'Grayscale',
			bg: '#1a1a1a',
			labels: '#cccccc',
			normal: '#808080',
			warning: '#a6a6a6',
			clip: '#ffffff',
		},
	};

	function applyColorPalette(palette: keyof typeof colorPalettes) {
		const colors = colorPalettes[palette];
		// Update meter colors
		meterColors = {
			safe: colors.normal,
			warning: colors.warning,
			clip: colors.clip,
		};
		// Update background and label colors in CSS custom properties
		document.documentElement.style.setProperty(
			'--meter-bg-color',
			colors.bg
		);
		document.documentElement.style.setProperty(
			'--meter-label-color',
			colors.labels
		);
	}

	// Meter settings
	let meterClipLevel = $state(-3);
	let meterWarnLevel = $state(-12);
	let meterDbMin = $state(-48);
	let attackTime = $state(10);
	let releaseTime = $state(100);
	let peakHold = $state(1000);
	let peakIndicatorDuration = $state(3000);
	let dimOnPause = $state(false);
	let meterColors = $state({
		safe: '#46A758',
		warning: '#FFC53D',
		clip: '#E54D2E',
	});
	let smoothingType = $state<'linear' | 'exponential'>('exponential');
	let smoothingAmount = $state(0.5);

	// Pass isPlaying state from Playback component
	let isPlaying = $state(false);

	let selectedSource = $state<'upload' | 'samples'>('upload');
	let selectedSample = $state<string>('');

	const audioSamples = [
		{
			name: 'Amplitude Test',
			path: '/audio-samples/amplitude-test.wav',
			description: '1kHz sine wave sweep for calibration (-20dB to 0dB)',
		},
		{
			name: 'Classical Mix',
			path: '/audio-samples/classical-mix.wav',
			description: 'Orchestral passage with wide dynamic range',
		},
		{
			name: 'THX Deep Note',
			path: '/audio-samples/THX-mix.wav',
			description: 'Famous crescendo with extreme dynamic range',
		},
		{
			name: 'The Social Network',
			path: '/audio-samples/the-social-network-trimmed.wav',
			description: 'Hand Covers Bruise - Reznor & Ross (subtle dynamics)',
		},
		{
			name: 'John Wick',
			path: '/audio-samples/john-wick-trimmed.wav',
			description: 'Think - Le Castle Vania (aggressive transients)',
		},
	];

	async function loadSample(samplePath: string) {
		hasError = false;
		errorMessage = '';
		selectedSample = samplePath;

		if (!browser) {
			hasError = true;
			errorMessage = 'Audio features are only available in the browser';
			return;
		}

		cleanup();

		try {
			if (!audioContext || audioContext.state === 'closed') {
				audioContext = new AudioContext();
			} else if (audioContext.state === 'suspended') {
				await audioContext.resume();
			}

			// Create audio element for playback
			audioElement = new Audio();
			audioElement.controls = true;
			audioElement.className = 'w-full';
			audioElement.addEventListener(
				'timeupdate',
				() => (currentTime = audioElement.currentTime)
			);
			audioElement.addEventListener('play', () => (isPlaying = true));
			audioElement.addEventListener('pause', () => (isPlaying = false));
			audioElement.addEventListener('ended', () => (isPlaying = false));

			// Fetch and decode the sample file
			const response = await fetch(samplePath);
			const arrayBuffer = await response.arrayBuffer();
			audioBuffer = await audioContext.decodeAudioData(
				arrayBuffer.slice(0)
			);

			// Set up audio element source
			audioElement.src = samplePath;

			await new Promise((resolve) => {
				audioElement.onloadedmetadata = resolve;
			});

			// Set up Web Audio nodes
			sourceNode = audioContext.createMediaElementSource(audioElement);

			// Create stereo channel splitter and merger
			splitterNode = audioContext.createChannelSplitter(2);
			mergerNode = audioContext.createChannelMerger(2);

			// Create separate analyzers for left and right channels
			leftAnalyser = audioContext.createAnalyser();
			rightAnalyser = audioContext.createAnalyser();

			// Create mono mix analyzer for backwards compatibility
			analyser = audioContext.createAnalyser();
			monoMixerNode = audioContext.createGain();
			monoMixerNode.gain.value = 1.0; // No attenuation for proper metering

			// Configure analyzers
			[leftAnalyser, rightAnalyser, analyser].forEach((node) => {
				node.fftSize = 2048;
				node.smoothingTimeConstant = previewSmoothing;
			});

			meterNode = audioContext.createGain();
			meterNode.gain.value = 1.0;

			// Connect audio graph:
			// 1. Stereo path: source -> splitter -> [leftAnalyser, rightAnalyser] -> merger -> output
			// 2. Mono path: source -> monoMixer -> analyser -> output
			sourceNode.connect(splitterNode);

			// Connect stereo path
			splitterNode.connect(leftAnalyser, 0);
			splitterNode.connect(rightAnalyser, 1);
			leftAnalyser.connect(mergerNode, 0, 0);
			rightAnalyser.connect(mergerNode, 0, 1);
			mergerNode.connect(meterNode);

			// Connect mono path (mix of both channels)
			sourceNode.connect(monoMixerNode);
			monoMixerNode.connect(analyser);
			analyser.connect(meterNode);

			// Final output
			meterNode.connect(audioContext.destination);

			remountKey++;

			console.log('Audio routing complete:', {
				sourceConnected: true,
				splitterConnected: true,
				leftAnalyserConnected: true,
				rightAnalyserConnected: true,
				monoAnalyserConnected: true,
				mergerConnected: true,
				meterConnected: true,
				fftSize: leftAnalyser.fftSize,
				smoothing: leftAnalyser.smoothingTimeConstant,
			});

			// Add audio element to DOM
			const container = document.getElementById('audio-container');
			if (container) {
				container.innerHTML = '';
				container.appendChild(audioElement);
			}

			console.log('Audio setup complete:', {
				audioBuffer: {
					duration: audioBuffer.duration,
					numberOfChannels: audioBuffer.numberOfChannels,
					sampleRate: audioBuffer.sampleRate,
					length: audioBuffer.length,
				},
				currentTime,
				isPlaying,
			});
		} catch (error) {
			console.error('Error setting up audio:', error);
			hasError = true;
			errorMessage =
				error instanceof Error
					? error.message
					: 'An unknown error occurred';
			cleanup();
		}
	}

	$effect(() => {
		if (leftAnalyser) {
			leftAnalyser.smoothingTimeConstant = previewSmoothing;
		}
	});

	function cleanup() {
		if (sourceNode) {
			sourceNode.disconnect();
			sourceNode = null;
		}
		if (leftAnalyser) {
			leftAnalyser.disconnect();
		}
		if (rightAnalyser) {
			rightAnalyser.disconnect();
		}
		if (analyser) {
			analyser.disconnect();
		}
		if (splitterNode) {
			splitterNode.disconnect();
		}
		if (mergerNode) {
			mergerNode.disconnect();
		}
		if (monoMixerNode) {
			monoMixerNode.disconnect();
		}
		if (meterNode) {
			meterNode.disconnect();
		}
		if (audioElement) {
			audioElement.pause();
			audioElement.remove();
		}
		if (audioContext) {
			audioContext.close();
		}
	}

	// Ensure hydration is complete before showing interactive elements
	$effect(() => {
		if (browser) {
			isHydrated = true;
		}
	});

	// Error boundary for audio setup
	let hasError = $state(false);
	let errorMessage = $state('');

	async function handleFileUpload(event: Event) {
		hasError = false;
		errorMessage = '';

		if (!browser) {
			hasError = true;
			errorMessage = 'Audio features are only available in the browser';
			return;
		}

		const input = event.target as HTMLInputElement;
		const file = input.files?.[0];

		if (!file) return;

		cleanup();

		try {
			if (!audioContext || audioContext.state === 'closed') {
				audioContext = new AudioContext();
			} else if (audioContext.state === 'suspended') {
				await audioContext.resume();
			}

			// Create audio element for playback
			audioElement = new Audio();
			audioElement.controls = true;
			audioElement.className = 'w-full';
			audioElement.addEventListener(
				'timeupdate',
				() => (currentTime = audioElement.currentTime)
			);
			audioElement.addEventListener('play', () => (isPlaying = true));
			audioElement.addEventListener('pause', () => (isPlaying = false));
			audioElement.addEventListener('ended', () => (isPlaying = false));

			// Decode audio data for both playback and metering
			const arrayBuffer = await file.arrayBuffer();
			audioBuffer = await audioContext.decodeAudioData(
				arrayBuffer.slice(0)
			);

			// Set up audio element source
			const url = URL.createObjectURL(file);
			audioElement.src = url;

			await new Promise((resolve) => {
				audioElement.onloadedmetadata = resolve;
			});

			// Set up Web Audio nodes
			sourceNode = audioContext.createMediaElementSource(audioElement);

			// Create stereo channel splitter and merger
			splitterNode = audioContext.createChannelSplitter(2);
			mergerNode = audioContext.createChannelMerger(2);

			// Create separate analyzers for left and right channels
			leftAnalyser = audioContext.createAnalyser();
			rightAnalyser = audioContext.createAnalyser();

			// Create mono mix analyzer for backwards compatibility
			analyser = audioContext.createAnalyser();
			monoMixerNode = audioContext.createGain();
			monoMixerNode.gain.value = 1.0; // No attenuation for proper metering

			// Configure analyzers
			[leftAnalyser, rightAnalyser, analyser].forEach((node) => {
				node.fftSize = 2048;
				node.smoothingTimeConstant = previewSmoothing;
			});

			meterNode = audioContext.createGain();
			meterNode.gain.value = 1.0;

			// Connect audio graph:
			// 1. Stereo path: source -> splitter -> [leftAnalyser, rightAnalyser] -> merger -> output
			// 2. Mono path: source -> monoMixer -> analyser -> output
			sourceNode.connect(splitterNode);

			// Connect stereo path
			splitterNode.connect(leftAnalyser, 0);
			splitterNode.connect(rightAnalyser, 1);
			leftAnalyser.connect(mergerNode, 0, 0);
			rightAnalyser.connect(mergerNode, 0, 1);
			mergerNode.connect(meterNode);

			// Connect mono path (mix of both channels)
			sourceNode.connect(monoMixerNode);
			monoMixerNode.connect(analyser);
			analyser.connect(meterNode);

			// Final output
			meterNode.connect(audioContext.destination);

			remountKey++;

			console.log('Audio routing complete:', {
				sourceConnected: true,
				splitterConnected: true,
				leftAnalyserConnected: true,
				rightAnalyserConnected: true,
				monoAnalyserConnected: true,
				mergerConnected: true,
				meterConnected: true,
				fftSize: leftAnalyser.fftSize,
				smoothing: leftAnalyser.smoothingTimeConstant,
			});

			// Add audio element to DOM
			const container = document.getElementById('audio-container');
			if (container) {
				container.innerHTML = '';
				container.appendChild(audioElement);
			}

			console.log('Audio setup complete:', {
				audioBuffer: {
					duration: audioBuffer.duration,
					numberOfChannels: audioBuffer.numberOfChannels,
					sampleRate: audioBuffer.sampleRate,
					length: audioBuffer.length,
				},
				currentTime,
				isPlaying,
			});
		} catch (error) {
			console.error('Error setting up audio:', error);
			hasError = true;
			errorMessage =
				error instanceof Error
					? error.message
					: 'An unknown error occurred';
			cleanup();
		}
	}

	onDestroy(cleanup);
</script>

<div class="flex flex-col gap-4 bg-background p-4 text-foreground">
	{#if hasError}
		<div
			class="rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-destructive"
		>
			<h4 class="font-medium">Error</h4>
			<p class="text-sm">{errorMessage}</p>
		</div>
	{/if}

	<!-- Main Content Area -->
	<div class="space-y-4">
		<!-- Audio Preview Card -->
		<div class="rounded-lg border border-border bg-card p-4">
			<div class="flex flex-col gap-4">
				<!-- Top Row: Upload/Playback + Settings Toggle -->
				<div class="flex flex-col gap-4">
					<!-- Top Bar with Tabs and Settings -->
					<div class="flex items-center justify-between">
						<div class="flex gap-2">
							<Button
								variant={selectedSource === 'upload'
									? 'default'
									: 'outline'}
								onclick={() => (selectedSource = 'upload')}
							>
								Upload File
							</Button>
							<Button
								variant={selectedSource === 'samples'
									? 'default'
									: 'outline'}
								onclick={() => (selectedSource = 'samples')}
							>
								Sample Library
							</Button>
						</div>

						<Button
							variant="outline"
							size="sm"
							onclick={() =>
								(previewControlsOpen = !previewControlsOpen)}
						>
							Global Settings
						</Button>
					</div>

					<!-- Audio Controls - Always Visible -->
					<div
						id="audio-container"
						class="w-full"
					>
						<!-- Audio element will be inserted here -->
					</div>

					<!-- Tab Content -->
					{#if selectedSource === 'upload'}
						<div class="flex items-center gap-4">
							<Button
								variant="default"
								onclick={() => fileInput.click()}
								>Choose File</Button
							>
							<input
								type="file"
								accept="audio/*"
								bind:this={fileInput}
								onchange={handleFileUpload}
								class="hidden"
							/>
						</div>
					{:else if selectedSource === 'samples'}
						<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
							{#each audioSamples as sample}
								<Button
									variant="outline"
									class="flex h-auto flex-col items-start justify-start gap-2 text-wrap p-4 text-left {selectedSample ===
									sample.path
										? 'ring-2'
										: ''}"
									onclick={() => loadSample(sample.path)}
								>
									<div class="font-medium">{sample.name}</div>
									<div class="text-xs text-muted-foreground">
										{sample.description}
									</div>
								</Button>
							{/each}
						</div>
					{/if}
				</div>

				<!-- Global Settings Panel -->
				{#if previewControlsOpen}
					<div
						class="rounded-lg border border-border bg-muted/50 p-4"
					>
						<h4
							class="mb-4 text-sm font-medium text-muted-foreground"
						>
							Global Settings
						</h4>
						<div class="grid gap-6 sm:grid-cols-2">
							<!-- Levels -->
							<div class="space-y-4">
								<h5
									class="text-xs font-medium text-muted-foreground"
								>
									Level Settings
								</h5>
								<div class="grid gap-3">
									<div
										class="grid grid-cols-[1fr,auto] items-center gap-2"
									>
										<div class="space-y-1">
											<label
												for="clipLevel"
												class="text-xs font-medium text-muted-foreground"
												>Clip Level</label
											>
											<input
												id="clipLevel"
												type="range"
												bind:value={meterClipLevel}
												min="-12"
												max="0"
												step="1"
												class="w-full"
											/>
										</div>
										<div
											class="w-12 text-right text-xs text-muted-foreground"
										>
											{meterClipLevel}dB
										</div>
									</div>

									<div
										class="grid grid-cols-[1fr,auto] items-center gap-2"
									>
										<div class="space-y-1">
											<label
												for="warnLevel"
												class="text-xs font-medium text-muted-foreground"
												>Warning Level</label
											>
											<input
												id="warnLevel"
												type="range"
												bind:value={meterWarnLevel}
												min="-24"
												max="-3"
												step="1"
												class="w-full"
											/>
										</div>
										<div
											class="w-12 text-right text-xs text-muted-foreground"
										>
											{meterWarnLevel}dB
										</div>
									</div>

									<div
										class="grid grid-cols-[1fr,auto] items-center gap-2"
									>
										<div class="space-y-1">
											<label
												for="minLevel"
												class="text-xs font-medium text-muted-foreground"
												>Minimum Level</label
											>
											<input
												id="minLevel"
												type="range"
												bind:value={meterDbMin}
												min="-90"
												max="-30"
												step="6"
												class="w-full"
											/>
										</div>
										<div
											class="w-12 text-right text-xs text-muted-foreground"
										>
											{meterDbMin}dB
										</div>
									</div>
								</div>
							</div>

							<!-- Color Scheme -->
							<div class="space-y-4">
								<h5
									class="text-xs font-medium text-muted-foreground"
								>
									Color Scheme
								</h5>
								<div class="grid gap-2">
									{#each Object.entries(colorPalettes) as [key, palette]}
										<button
											class="flex items-center gap-2 rounded-md border p-2 transition-colors hover:bg-muted/50"
											onclick={() =>
												applyColorPalette(
													key as keyof typeof colorPalettes
												)}
										>
											<div class="flex gap-1">
												<div
													class="h-4 w-4 rounded-sm"
													style:background-color={palette.normal}
												></div>
												<div
													class="h-4 w-4 rounded-sm"
													style:background-color={palette.warning}
												></div>
												<div
													class="h-4 w-4 rounded-sm"
													style:background-color={palette.clip}
												></div>
											</div>
											<span class="text-xs"
												>{palette.name}</span
											>
										</button>
									{/each}
								</div>
							</div>
						</div>
					</div>
				{/if}

				<!-- Waveform Section -->
				<div class="space-y-2">
					{#if !audioBuffer}
						<div
							class="flex h-24 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"
						>
							<span>Upload a file to go mad for meters 🎵</span>
						</div>
					{:else}
						<InteractiveWaveform
							{audioBuffer}
							{currentTime}
							clipLevel={meterClipLevel}
							warnLevel={meterWarnLevel}
							dbMin={meterDbMin}
							colors={meterColors}
							backgroundColor={getComputedStyle(
								document.documentElement
							).getPropertyValue('--meter-bg-color') || '#1a1b1e'}
							labelColor={getComputedStyle(
								document.documentElement
							).getPropertyValue('--meter-label-color') ||
								'#94a3b8'}
							visualStyle={waveformStyle}
							renderAlgorithm={waveformAlgorithm}
							zoom={waveformZoom}
							lineWidth={waveformLineWidth}
							fillOpacity={waveformFillOpacity}
							unplayedOpacity={waveformUnplayedOpacity}
						/>
					{/if}
				</div>

				<!-- Oscilloscope Section -->
				{#if audioBuffer}
					<div class="space-y-2">
						{#key remountKey}
							<Oscilloscope
								analyserNode={analyser}
								clipLevel={meterClipLevel}
								warnLevel={meterWarnLevel}
								colors={meterColors}
								dbMin={meterDbMin}
								backgroundColor={getComputedStyle(
									document.documentElement
								).getPropertyValue('--meter-bg-color') ||
									'#1a1b1e'}
								labelColor={getComputedStyle(
									document.documentElement
								).getPropertyValue('--meter-label-color') ||
									'#94a3b8'}
								resolution={scopeResolution}
								lineWidth={scopeLineWidth}
								gridOpacity={scopeGridOpacity}
								visualStyle={scopeVisualStyle}
								renderAlgorithm={scopeRenderAlgorithm}
								persistence={scopePersistence}
								verticalOffset={scopeVerticalOffset}
								colorMode={scopeColorMode}
							/>
						{/key}
					</div>
				{/if}

				<!-- Pro/Style Meters Row with Mini Meters -->
				<div class="flex gap-4">
					<!-- Style Tests (2/3) -->
					<div class="flex-[2]">
						<h4
							class="mb-2 text-sm font-medium text-muted-foreground"
						>
							Style Tests
						</h4>
						<div
							class="h-[400px] w-full rounded-lg border border-border bg-muted/50 shadow-[0_-1px_0_1px_rgba(255,255,255,0.05)_inset]"
						>
							<TestMeter
								analyserNode={analyser}
								{isPlaying}
								colors={meterColors}
								clipLevel={meterClipLevel}
								warnLevel={meterWarnLevel}
								{attackTime}
								{releaseTime}
								{peakHold}
								{peakIndicatorDuration}
							/>
						</div>
					</div>

					<!-- Pro Meters (1/3) -->
					<div class="flex-1">
						<h4
							class="mb-2 text-sm font-medium text-muted-foreground"
						>
							Pro Meters
						</h4>
						<div
							class="h-[400px] rounded-lg border border-border bg-muted/50 shadow-[0_-1px_0_1px_rgba(255,255,255,0.05)_inset]"
						>
							<ProMeter
								{leftAnalyser}
								{rightAnalyser}
								{isPlaying}
								colors={meterColors}
								clipLevel={meterClipLevel}
								warnLevel={meterWarnLevel}
								{attackTime}
								{releaseTime}
								{peakHold}
								{peakIndicatorDuration}
							/>
						</div>
					</div>

					<!-- Mini Meters Column -->
					<div class="w-32 space-y-4">
						<div class="flex flex-col items-center">
							<h4
								class="mb-2 text-xs font-medium text-muted-foreground"
							>
								Vertical Mini
							</h4>
							<MiniMeterVertical
								{leftAnalyser}
								{rightAnalyser}
								{isPlaying}
								colors={meterColors}
								warningThreshold={meterWarnLevel}
								clipThreshold={meterClipLevel}
							/>
						</div>

						<div class="flex flex-col items-center">
							<h4
								class="mb-2 text-xs font-medium text-muted-foreground"
							>
								Horizontal Mini
							</h4>
							<MiniMeterHorizontal
								{leftAnalyser}
								{rightAnalyser}
								{isPlaying}
								colors={meterColors}
								warningThreshold={meterWarnLevel}
								clipThreshold={meterClipLevel}
							/>
						</div>

						<div class="flex flex-col items-center">
							<h4
								class="mb-2 text-xs font-medium text-muted-foreground"
							>
								Retro VU
							</h4>
							<RetroMeter
								{audioBuffer}
								{currentTime}
								{attackTime}
								{releaseTime}
								{dimOnPause}
								{isPlaying}
								analyserNode={analyser}
								colors={{
									needle: '#ffffff',
									scale: '#666666',
									warning: meterColors.warning,
									clip: meterColors.clip,
								}}
								clipLevel={meterClipLevel}
								warnLevel={meterWarnLevel}
							/>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</div>
