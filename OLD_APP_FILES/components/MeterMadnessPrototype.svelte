<!--
  🚀 Project Evolution Notice:
  
  This component was the original prototype for Meter Madness.
  The project has evolved into a standalone package with improved features and architecture.
  
  Check out the latest version:
  - Demo: https://svelte-audio-meter-suite.vercel.app
  - Repo: https://github.com/sequencefilm/svelte-audio-meter-suite
-->

<script lang="ts">
	import { onDestroy } from 'svelte';
	import Oscilloscope from './Oscilloscope.svelte';
	import InteractiveWaveform from './InteractiveWaveform.svelte';
	import * as Collapsible from '$lib/components/ui/collapsible';
	import { ChevronDown, Info } from 'lucide-svelte';
	import RetroMeter from './meters/RetroMeter.svelte';
	import MiniMeterVertical from './meters/MiniMeterVertical.svelte';
	import MiniMeterHorizontal from './meters/MiniMeterHorizontal.svelte';
	import ProMeter from './meters/ProMeter.svelte';
	import TestMeter from './meters/TestMeter.svelte';
	import * as Resizable from '$lib/components/ui/resizable';
	import { browser } from '$app/environment';
	import { Button } from '$lib/components/ui/button';
	import * as Tabs from '$lib/components/ui/tabs';
	import { cn } from '$lib/utils';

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
	let waveformStyle = $state<'classic' | 'minimal' | 'blocks' | 'points'>('classic');
	let waveformAlgorithm = $state<'peak' | 'rms' | 'average'>('rms');
	let waveformZoom = $state(1);
	let waveformLineWidth = $state(1);
	let waveformFillOpacity = $state(0.5);
	let waveformUnplayedOpacity = $state(0.4);

	// Oscilloscope settings
	let scopeResolution = $state(1);
	let scopeLineWidth = $state(0);
	let scopeGridOpacity = $state(0.2);
	let scopeVisualStyle = $state<'classic' | 'dots' | 'bars' | 'vector'>('classic');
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
			clip: '#E54D2E'
		},
		retro: {
			name: 'Retro RGB',
			bg: '#000000',
			labels: '#ffffff',
			normal: '#0000ff',
			warning: '#00ff00',
			clip: '#ff0000'
		},
		letterboxd: {
			name: 'Letterboxd',
			bg: '#14181c',
			labels: '#9ab',
			normal: '#00e054',
			warning: '#ff8000',
			clip: '#40bcf4'
		},
		neon: {
			name: 'Neon',
			bg: '#0a0a0f',
			labels: '#e0e0ff',
			normal: '#4deeea',
			warning: '#f000ff',
			clip: '#ff2281'
		},
		pastel: {
			name: 'Pastel',
			bg: '#2d2d3d',
			labels: '#e2e2f0',
			normal: '#a6d8d4',
			warning: '#efb6c2',
			clip: '#e88b8b'
		},
		synthwave: {
			name: 'Synthwave',
			bg: '#1a1021',
			labels: '#e2e2f0',
			normal: '#4b7cf5',
			warning: '#f953c6',
			clip: '#ff1177'
		},
		grayscale: {
			name: 'Grayscale',
			bg: '#1a1a1a',
			labels: '#cccccc',
			normal: '#808080',
			warning: '#a6a6a6',
			clip: '#ffffff'
		}
	};

	function applyColorPalette(palette: keyof typeof colorPalettes) {
		const colors = colorPalettes[palette];
		// Update meter colors
		meterColors = {
			safe: colors.normal,
			warning: colors.warning,
			clip: colors.clip
		};
		// Update background and label colors in CSS custom properties
		document.documentElement.style.setProperty('--meter-bg-color', colors.bg);
		document.documentElement.style.setProperty('--meter-label-color', colors.labels);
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
		clip: '#E54D2E'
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
			description: '1kHz sine wave sweep for calibration (-20dB to 0dB)'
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
			description: 'Hand Covers Bruise - Reznor & Ross (subtle dynamics)'
		},
		{
			name: 'John Wick',
			path: '/audio-samples/john-wick-trimmed.wav',
			description: 'Think - Le Castle Vania (aggressive transients)'
		}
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
			audioElement.addEventListener('timeupdate', () => (currentTime = audioElement.currentTime));
			audioElement.addEventListener('play', () => (isPlaying = true));
			audioElement.addEventListener('pause', () => (isPlaying = false));
			audioElement.addEventListener('ended', () => (isPlaying = false));

			// Fetch and decode the sample file
			const response = await fetch(samplePath);
			const arrayBuffer = await response.arrayBuffer();
			audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));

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
				smoothing: leftAnalyser.smoothingTimeConstant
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
					length: audioBuffer.length
				},
				currentTime,
				isPlaying
			});
		} catch (error) {
			console.error('Error setting up audio:', error);
			hasError = true;
			errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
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
			audioElement.addEventListener('timeupdate', () => (currentTime = audioElement.currentTime));
			audioElement.addEventListener('play', () => (isPlaying = true));
			audioElement.addEventListener('pause', () => (isPlaying = false));
			audioElement.addEventListener('ended', () => (isPlaying = false));

			// Decode audio data for both playback and metering
			const arrayBuffer = await file.arrayBuffer();
			audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));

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
				smoothing: leftAnalyser.smoothingTimeConstant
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
					length: audioBuffer.length
				},
				currentTime,
				isPlaying
			});
		} catch (error) {
			console.error('Error setting up audio:', error);
			hasError = true;
			errorMessage = error instanceof Error ? error.message : 'An unknown error occurred';
			cleanup();
		}
	}

	onDestroy(cleanup);
</script>

<div class="flex flex-col gap-4 bg-background p-4 text-foreground">
	<div class="rounded-lg border border-[hsl(var(--ui-600))] bg-[hsl(var(--ui-100))] p-4">
		<div class="flex items-center gap-4">
			<div class="flex-1">
				<h3 class="mb-1 font-medium">🚀 Project Evolution</h3>
				<p class="text-sm text-muted-foreground">
					This prototype has evolved into a standalone package!
				</p>
			</div>
			<div class="flex gap-2">
				<Button
					href="https://svelte-audio-meter-suite.vercel.app"
					variant="outline"
					target="_blank"
					rel="noopener noreferrer"
				>
					View Demo
				</Button>
				<Button
					href="https://github.com/sequencefilm/svelte-audio-meter-suite"
					target="_blank"
					rel="noopener noreferrer"
				>
					GitHub
				</Button>
			</div>
		</div>
	</div>

	{#if hasError}
		<div class="rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-destructive">
			<h4 class="font-medium">Error</h4>
			<p class="text-sm">{errorMessage}</p>
		</div>
	{/if}

	<!-- How this works -->
	<Collapsible.Root>
		<div class="rounded-lg border border-border bg-card">
			<Collapsible.Trigger
				class="flex w-full items-center justify-between p-4 font-medium transition-colors hover:bg-muted"
			>
				<div class="flex items-center gap-2">
					<Info class="h-4 w-4 text-muted-foreground" />
					<h3 class="text-lg font-semibold">How this works</h3>
				</div>
				<ChevronDown
					class="ui-expanded:rotate-180 h-4 w-4 text-muted-foreground transition-transform"
				/>
			</Collapsible.Trigger>
			<Collapsible.Content>
				<div class="border-t border-border">
					{#if isHydrated}
						<div class="prose prose-sm max-w-none p-4 dark:prose-invert">
							<div class="tabs">
								<div class="tab-list flex border-b border-[hsl(var(--ui-600))]">
									{#each ['overview', 'meters', 'technical', 'customization'] as tab}
										<button
											class="border-b-2 px-4 py-2 text-sm font-medium transition-colors"
											class:border-primary={selectedTab === tab}
											class:border-transparent={selectedTab !== tab}
											class:text-primary={selectedTab === tab}
											class:text-muted-foreground={selectedTab !== tab}
											onclick={() => (selectedTab = tab)}
										>
											{tab[0].toUpperCase() + tab.slice(1)}
										</button>
									{/each}
								</div>

								<div class="tab-content p-4">
									{#if selectedTab === 'overview'}
										<div class="space-y-4">
											<h4 class="font-medium">Audio Visualization Suite</h4>
											<p>
												Meter Madness is a comprehensive audio visualization toolkit that brings
												professional-grade metering to the web browser. Built with the Web Audio API
												and modern web technologies, it offers a variety of meter styles and
												visualization tools optimized for video post-production workflows.
											</p>
											<h5 class="mt-4 font-medium">Key Features</h5>
											<ul class="list-disc space-y-2 pl-4">
												<li>Real-time audio analysis with precise dBFS metering</li>
												<li>Multiple visualization styles: VU meters, waveforms, oscilloscope</li>
												<li>Professional color schemes and customizable themes</li>
												<li>Configurable ballistics and display options</li>
												<li>Stereo and mono monitoring capabilities</li>
											</ul>
										</div>
									{:else if selectedTab === 'meters'}
										<div class="space-y-4">
											<h4 class="font-medium">Available Meter Types</h4>
											<div class="grid gap-4">
												<div>
													<h5 class="font-medium">Interactive Waveform</h5>
													<p>
														Dynamic waveform display with multiple visualization styles (classic,
														minimal, blocks, points) and real-time level monitoring.
													</p>
												</div>
												<div>
													<h5 class="font-medium">Oscilloscope</h5>
													<p>
														Real-time signal visualization with multiple modes (classic, dots, bars,
														vector) and advanced features like persistence and FFT analysis.
													</p>
												</div>
												<div>
													<h5 class="font-medium">Pro Meters</h5>
													<p>
														Professional-grade stereo meters with peak hold, clip indicators, and
														industry-standard ballistics.
													</p>
												</div>
												<div>
													<h5 class="font-medium">Style Tests</h5>
													<p>
														Various meter styles including LED, gradient, and classic VU displays
														with customizable appearances.
													</p>
												</div>
												<div>
													<h5 class="font-medium">Mini Meters</h5>
													<p>
														Compact horizontal and vertical meters perfect for timeline integration
														and space-constrained interfaces.
													</p>
												</div>
												<div>
													<h5 class="font-medium">Retro VU</h5>
													<p>
														Vintage-style analog VU meter with realistic needle movement and classic
														aesthetics.
													</p>
												</div>
											</div>
										</div>
									{:else if selectedTab === 'technical'}
										<div class="space-y-4">
											<h4 class="font-medium">Technical Implementation</h4>
											<div class="grid gap-4">
												<div>
													<h5 class="font-medium">Audio Processing</h5>
													<ul class="list-disc space-y-2 pl-4">
														<li>Web Audio API with AnalyserNode for real-time analysis</li>
														<li>Stereo channel splitting and mono summing</li>
														<li>FFT-based frequency analysis (2048-point FFT)</li>
														<li>True peak detection and RMS level calculation</li>
													</ul>
												</div>
												<div>
													<h5 class="font-medium">Performance Optimization</h5>
													<ul class="list-disc space-y-2 pl-4">
														<li>Canvas-based rendering with device pixel ratio scaling</li>
														<li>Efficient requestAnimationFrame loop</li>
														<li>Optimized array operations for real-time analysis</li>
														<li>Memory-efficient audio buffer management</li>
													</ul>
												</div>
												<div>
													<h5 class="font-medium">State Management</h5>
													<ul class="list-disc space-y-2 pl-4">
														<li>Svelte 5 runes for reactive state ($state, $derived)</li>
														<li>Proper cleanup of audio resources</li>
														<li>Automatic audio context management</li>
														<li>Efficient event handling and updates</li>
													</ul>
												</div>
											</div>
										</div>
									{:else if selectedTab === 'customization'}
										<div class="space-y-4">
											<h4 class="font-medium">Customization Options</h4>
											<div class="grid gap-4">
												<div>
													<h5 class="font-medium">Visual Themes</h5>
													<ul class="list-disc space-y-2 pl-4">
														<li>
															6 built-in color palettes: Default, Retro, Neon, Pastel, Synthwave,
															Grayscale
														</li>
														<li>Customizable colors for normal, warning, and clip states</li>
														<li>Adjustable background and label colors</li>
														<li>Theme-aware dark/light mode support</li>
													</ul>
												</div>
												<div>
													<h5 class="font-medium">Meter Settings</h5>
													<ul class="list-disc space-y-2 pl-4">
														<li>
															Adjustable clip (-12dB to 0dB) and warning levels (-24dB to -3dB)
														</li>
														<li>Configurable minimum display level (-90dB to -30dB)</li>
														<li>Attack (1-500ms) and release (1-500ms) times</li>
														<li>Peak hold duration (0-5000ms)</li>
														<li>Clip indicator persistence (500-5000ms)</li>
													</ul>
												</div>
												<div>
													<h5 class="font-medium">Display Options</h5>
													<ul class="list-disc space-y-2 pl-4">
														<li>Multiple visualization algorithms (peak, RMS, average)</li>
														<li>Adjustable resolution and line width</li>
														<li>Configurable grid and persistence settings</li>
														<li>Linear or exponential smoothing</li>
													</ul>
												</div>
											</div>
										</div>
									{/if}
								</div>
							</div>
						</div>
					{:else}
						<div class="p-4">
							<div class="h-32 animate-pulse rounded bg-muted/50"></div>
						</div>
					{/if}
				</div>
			</Collapsible.Content>
		</div>
	</Collapsible.Root>

	<!-- Target Levels -->
	<Collapsible.Root>
		<div class="rounded-lg border border-border bg-card">
			<Collapsible.Trigger
				class="flex w-full items-center justify-between p-4 font-medium transition-colors hover:bg-muted"
			>
				<div class="flex items-center gap-2">
					<Info class="h-4 w-4 text-muted-foreground" />
					<h3 class="text-lg font-semibold">Target Levels Guide</h3>
				</div>
				<ChevronDown
					class="ui-expanded:rotate-180 h-4 w-4 text-muted-foreground transition-transform"
				/>
			</Collapsible.Trigger>
			<Collapsible.Content>
				<div class="border-t border-[hsl(var(--ui-600))]">
					<div class="prose prose-sm max-w-none p-4 dark:prose-invert">
						<div class="grid gap-6 md:grid-cols-2">
							<!-- Left Column: Element Levels -->
							<div class="space-y-6">
								<div>
									<h4 class="font-medium">Dialogue</h4>
									<ul class="list-disc space-y-1 pl-4">
										<li>Normal speech: -12 to -18 dBFS</li>
										<li>Peak levels: Should not exceed -6 dBFS</li>
										<li>Use as primary reference point for mix</li>
									</ul>
								</div>

								<div>
									<h4 class="font-medium">Sound Effects</h4>
									<ul class="list-disc space-y-1 pl-4">
										<li>Ambient/Background: -18 to -24 dBFS</li>
										<li>Impact/Foreground: Up to -6 dBFS</li>
										<li>Never exceed 0 dBFS (avoid clipping)</li>
									</ul>
								</div>

								<div>
									<h4 class="font-medium">Music</h4>
									<ul class="list-disc space-y-1 pl-4">
										<li>Background/Underscore: -18 to -24 dBFS</li>
										<li>Main/Featured: -12 to -18 dBFS</li>
										<li>Maintain 6-12 dB headroom below dialogue</li>
									</ul>
								</div>
							</div>

							<!-- Right Column: Key Principles -->
							<div class="space-y-6">
								<div>
									<h4 class="font-medium">Key Level Principles</h4>
									<ul class="list-disc space-y-2 pl-4">
										<li>Use normal dialogue as your primary reference point</li>
										<li>Mix all other elements relative to dialogue levels</li>
										<li>Dynamic content can peak higher, but never allow clipping</li>
										<li>Keep background elements 6-12 dB below primary content</li>
										<li>Maintain peaks below -3 dBFS to prevent distortion</li>
									</ul>
								</div>

								<div>
									<h4 class="font-medium">Quick Tips</h4>
									<ul class="list-disc space-y-2 pl-4">
										<li>Watch the meters during loud passages to catch potential issues</li>
										<li>Use peak indicators to monitor transient spikes</li>
										<li>Pay attention to sustained levels for overall mix balance</li>
										<li>Consider using limiters to prevent accidental peaks</li>
									</ul>
								</div>
							</div>
						</div>
					</div>
				</div>
			</Collapsible.Content>
		</div>
	</Collapsible.Root>

	<!-- Main Content Area -->
	<div class="space-y-4">
		<!-- Audio Preview Card -->
		<div class="rounded-lg border border-border bg-card p-4">
			<div class="flex flex-col gap-4">
				<!-- Top Row: Upload/Playback + Settings Toggle -->
				<Tabs.Root
					value={selectedSource}
					onValueChange={(value) => (selectedSource = value as 'upload' | 'samples')}
				>
					<div class="flex flex-col gap-4">
						<!-- Top Bar with Tabs and Settings -->
						<div class="flex items-center justify-between">
							<Tabs.List class="border-[hsl(var(--ui-600))]">
								<Tabs.Trigger
									value="upload"
									class="text-muted-foreground data-[state=active]:text-foreground"
									>Upload File</Tabs.Trigger
								>
								<Tabs.Trigger
									value="samples"
									class="text-muted-foreground data-[state=active]:text-foreground"
									>Sample Library</Tabs.Trigger
								>
							</Tabs.List>

							<Button
								variant="outline"
								size="sm"
								onclick={() => (previewControlsOpen = !previewControlsOpen)}
								class="border-border hover:bg-[hsl(var(--ui-150))]"
							>
								Global Settings
							</Button>
						</div>

						<!-- Audio Controls - Always Visible -->
						<div id="audio-container" class="w-full">
							<!-- Audio element will be inserted here -->
						</div>

						<!-- Tab Content -->
						<Tabs.Content value="upload" class="space-y-4">
							<div class="flex items-center gap-4">
								<Button variant="default" onclick={() => fileInput.click()}>Choose File</Button>
								<input
									type="file"
									accept="audio/*"
									bind:this={fileInput}
									onchange={handleFileUpload}
									class="hidden"
								/>
							</div>
						</Tabs.Content>

						<Tabs.Content value="samples" class="space-y-4">
							<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
								{#each audioSamples as sample}
									<Button
										variant="outline"
										class={cn(
											'flex h-auto flex-col items-start justify-start gap-2 text-wrap border-border p-4 text-left hover:bg-muted',
											selectedSample === sample.path && 'ring-2 ring-border'
										)}
										onclick={() => loadSample(sample.path)}
									>
										<div class="font-medium">{sample.name}</div>
										<div class="text-xs text-border">{sample.description}</div>
									</Button>
								{/each}
							</div>
						</Tabs.Content>
					</div>
				</Tabs.Root>

				<!-- Global Settings Panel -->
				<Collapsible.Root open={previewControlsOpen}>
					<Collapsible.Content>
						<div class="rounded-lg border border-border bg-[hsl(var(--ui-100))] p-4">
							<h4 class="mb-4 text-sm font-medium text-muted-foreground">Global Settings</h4>
							<div class="grid gap-6 sm:grid-cols-2">
								<!-- Levels -->
								<div class="space-y-4">
									<h5 class="text-xs font-medium text-muted-foreground">Level Settings</h5>
									<div class="grid gap-3">
										<div class="grid grid-cols-[1fr,auto] items-center gap-2">
											<div class="space-y-1">
												<label for="clipLevel" class="text-xs font-medium text-muted-foreground"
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
											<div class="w-12 text-right text-xs text-muted-foreground">
												{meterClipLevel}dB
											</div>
										</div>

										<div class="grid grid-cols-[1fr,auto] items-center gap-2">
											<div class="space-y-1">
												<label for="warnLevel" class="text-xs font-medium text-muted-foreground"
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
											<div class="w-12 text-right text-xs text-muted-foreground">
												{meterWarnLevel}dB
											</div>
										</div>

										<div class="grid grid-cols-[1fr,auto] items-center gap-2">
											<div class="space-y-1">
												<label for="minLevel" class="text-xs font-medium text-muted-foreground"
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
											<div class="w-12 text-right text-xs text-muted-foreground">
												{meterDbMin}dB
											</div>
										</div>
									</div>
								</div>

								<!-- Color Scheme -->
								<div class="space-y-4">
									<h5 class="text-xs font-medium text-muted-foreground">Color Scheme</h5>
									<div class="grid gap-2">
										{#each Object.entries(colorPalettes) as [key, palette]}
											<button
												class="flex items-center gap-2 rounded-md border border-[hsl(var(--ui-600))/40] p-2 transition-colors hover:bg-[hsl(var(--ui-150))]"
												onclick={() => applyColorPalette(key as keyof typeof colorPalettes)}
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
												<span class="text-xs">{palette.name}</span>
											</button>
										{/each}
									</div>
								</div>
							</div>
						</div>
					</Collapsible.Content>
				</Collapsible.Root>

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
							backgroundColor={getComputedStyle(document.documentElement).getPropertyValue(
								'--meter-bg-color'
							) || '#1a1b1e'}
							labelColor={getComputedStyle(document.documentElement).getPropertyValue(
								'--meter-label-color'
							) || '#94a3b8'}
							visualStyle={waveformStyle}
							renderAlgorithm={waveformAlgorithm}
							zoom={waveformZoom}
							lineWidth={waveformLineWidth}
							fillOpacity={waveformFillOpacity}
							unplayedOpacity={waveformUnplayedOpacity}
						/>

						<!-- Waveform Controls -->
						<Collapsible.Root>
							<Collapsible.Trigger
								class="flex w-full items-center justify-between rounded-lg border border-[hsl(var(--ui-600))/60] bg-[hsl(var(--ui-100))] px-4 py-2 text-xs font-medium transition-colors hover:bg-[hsl(var(--ui-150))]"
							>
								<span>Waveform Controls</span>
								<ChevronDown
									class="ui-expanded:rotate-180 h-3 w-3 text-muted-foreground transition-transform"
								/>
							</Collapsible.Trigger>
							<Collapsible.Content>
								<div
									class="mt-1 rounded-lg border border-[hsl(var(--ui-600))/60] bg-[hsl(var(--ui-100))] p-4"
								>
									<div class="grid gap-4 sm:grid-cols-2">
										<div class="space-y-2">
											<label for="waveformStyle" class="text-xs font-medium text-muted-foreground"
												>Style</label
											>
											<select
												id="waveformStyle"
												bind:value={waveformStyle}
												class="w-full rounded border border-[hsl(var(--ui-600))/40] bg-[hsl(var(--ui-50))] p-1 text-foreground focus:border-[hsl(var(--ui-600))] focus:outline-none"
											>
												<option value="classic">Classic</option>
												<option value="minimal">Minimal</option>
												<option value="blocks">Blocks</option>
												<option value="points">Points</option>
											</select>
										</div>
										<div class="space-y-2">
											<label
												for="waveformAlgorithm"
												class="text-xs font-medium text-muted-foreground">Algorithm</label
											>
											<select
												id="waveformAlgorithm"
												bind:value={waveformAlgorithm}
												class="w-full rounded border border-[hsl(var(--ui-600))/40] bg-[hsl(var(--ui-50))] p-1 text-foreground focus:border-[hsl(var(--ui-600))] focus:outline-none"
											>
												<option value="peak">Peak</option>
												<option value="rms">RMS</option>
												<option value="average">Average</option>
											</select>
										</div>
										<div class="space-y-2">
											<label for="lineWidth" class="text-xs font-medium text-muted-foreground"
												>Line Width</label
											>
											<input
												id="lineWidth"
												type="range"
												bind:value={waveformLineWidth}
												min="0.5"
												max="3"
												step="0.5"
												class="w-full"
											/>
										</div>
										<div class="space-y-2">
											<label for="fillOpacity" class="text-xs font-medium text-muted-foreground"
												>Fill Opacity</label
											>
											<input
												id="fillOpacity"
												type="range"
												bind:value={waveformFillOpacity}
												min="0"
												max="1"
												step="0.1"
												class="w-full"
											/>
										</div>
										<div class="space-y-2">
											<label for="unplayedOpacity" class="text-xs font-medium text-muted-foreground"
												>Unplayed Opacity</label
											>
											<input
												id="unplayedOpacity"
												type="range"
												bind:value={waveformUnplayedOpacity}
												min="0"
												max="1"
												step="0.1"
												class="w-full"
											/>
										</div>
										<div class="space-y-2">
											<label for="zoom" class="text-xs font-medium text-muted-foreground"
												>Zoom</label
											>
											<input
												id="zoom"
												type="range"
												bind:value={waveformZoom}
												min="0.5"
												max="5"
												step="0.5"
												class="w-full"
											/>
										</div>
									</div>
								</div>
							</Collapsible.Content>
						</Collapsible.Root>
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
								backgroundColor={getComputedStyle(document.documentElement).getPropertyValue(
									'--meter-bg-color'
								) || '#1a1b1e'}
								labelColor={getComputedStyle(document.documentElement).getPropertyValue(
									'--meter-label-color'
								) || '#94a3b8'}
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

						<!-- Oscilloscope Controls -->
						<Collapsible.Root>
							<Collapsible.Trigger
								class="flex w-full items-center justify-between rounded-lg border border-border bg-[hsl(var(--ui-100))] px-4 py-2 text-xs font-medium transition-colors hover:bg-[hsl(var(--ui-150))]"
							>
								<span>Oscilloscope Controls</span>
								<ChevronDown
									class="ui-expanded:rotate-180 h-3 w-3 text-muted-foreground transition-transform"
								/>
							</Collapsible.Trigger>
							<Collapsible.Content>
								<div class="mt-1 rounded-lg border border-border bg-[hsl(var(--ui-100))] p-4">
									<div class="grid gap-4 sm:grid-cols-2">
										<div class="space-y-2">
											<label for="scopeStyle" class="text-xs font-medium text-muted-foreground"
												>Style</label
											>
											<select
												id="scopeStyle"
												bind:value={scopeVisualStyle}
												class="w-full rounded border border-border bg-[hsl(var(--ui-50))] p-1 text-foreground"
											>
												<option value="classic">Classic</option>
												<option value="dots">Dots</option>
												<option value="bars">Bars</option>
												<option value="vector">Vector</option>
											</select>
										</div>
										<div class="space-y-2">
											<label for="scopeAlgorithm" class="text-xs font-medium text-muted-foreground"
												>Algorithm</label
											>
											<select
												id="scopeAlgorithm"
												bind:value={scopeRenderAlgorithm}
												class="w-full rounded border border-border bg-[hsl(var(--ui-50))] p-1 text-foreground"
											>
												<option value="raw">Raw</option>
												<option value="interpolated">Interpolated</option>
												<option value="fft">FFT</option>
											</select>
										</div>
										<div class="space-y-2">
											<label for="scopeResolution" class="text-xs font-medium text-muted-foreground"
												>Resolution</label
											>
											<input
												id="scopeResolution"
												type="range"
												bind:value={scopeResolution}
												min="0.25"
												max="2"
												step="0.25"
												class="w-full"
											/>
										</div>
										<div class="space-y-2">
											<label for="scopeLineWidth" class="text-xs font-medium text-muted-foreground"
												>Line Width</label
											>
											<input
												id="scopeLineWidth"
												type="range"
												bind:value={scopeLineWidth}
												min="0"
												max="3"
												step="0.5"
												class="w-full"
											/>
										</div>
										<div class="space-y-2">
											<label
												for="scopeGridOpacity"
												class="text-xs font-medium text-muted-foreground">Grid Opacity</label
											>
											<input
												id="scopeGridOpacity"
												type="range"
												bind:value={scopeGridOpacity}
												min="0"
												max="1"
												step="0.1"
												class="w-full"
											/>
										</div>
										<div class="space-y-2">
											<label
												for="scopePersistence"
												class="text-xs font-medium text-muted-foreground">Persistence</label
											>
											<input
												id="scopePersistence"
												type="range"
												bind:value={scopePersistence}
												min="0"
												max="1"
												step="0.1"
												class="w-full"
											/>
										</div>
										<div class="space-y-2">
											<label
												for="scopeVerticalOffset"
												class="text-xs font-medium text-muted-foreground">Vertical Offset</label
											>
											<input
												id="scopeVerticalOffset"
												type="range"
												bind:value={scopeVerticalOffset}
												min="0"
												max="1"
												step="0.1"
												class="w-full"
											/>
										</div>
										<div class="space-y-2">
											<label for="scopeColorMode" class="text-xs font-medium text-muted-foreground"
												>Color Mode</label
											>
											<select
												id="scopeColorMode"
												bind:value={scopeColorMode}
												class="w-full rounded border border-border bg-[hsl(var(--ui-50))] p-1 text-foreground"
											>
												<option value="amplitude">Amplitude</option>
												<option value="vertical">Vertical</option>
											</select>
										</div>
									</div>
								</div>
							</Collapsible.Content>
						</Collapsible.Root>
					</div>
				{/if}

				<!-- Pro/Style Meters Row with Mini Meters -->
				<div class="flex gap-4">
					<!-- Style Tests (2/3) -->
					<div class="flex-[2]">
						<h4 class="mb-2 text-sm font-medium text-muted-foreground">Style Tests</h4>
						<div
							class="h-[400px] w-full rounded-lg border border-[hsl(var(--ui-600))] bg-[hsl(var(--ui-100))] shadow-[0_-1px_0_1px_rgba(255,255,255,0.05)_inset]"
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
						<h4 class="mb-2 text-sm font-medium text-muted-foreground">Pro Meters</h4>
						<div
							class="h-[400px] rounded-lg border border-[hsl(var(--ui-600))] bg-[hsl(var(--ui-100))] shadow-[0_-1px_0_1px_rgba(255,255,255,0.05)_inset]"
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
							<h4 class="mb-2 text-xs font-medium text-muted-foreground">Vertical Mini</h4>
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
							<h4 class="mb-2 text-xs font-medium text-muted-foreground">Horizontal Mini</h4>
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
							<h4 class="mb-2 text-xs font-medium text-muted-foreground">Retro VU</h4>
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
									clip: meterColors.clip
								}}
								clipLevel={meterClipLevel}
								warnLevel={meterWarnLevel}
							/>
						</div>
					</div>
				</div>
			</div>
		</div>

		<!-- Bottom Controls -->
		<Collapsible.Root open={isControlsOpen}>
			<div class="rounded-lg border border-border bg-card">
				<div class="space-y-4 p-4">
					<!-- Two Column Layout -->
					<div class="grid grid-cols-2 gap-8">
						<!-- Left Column: Timing -->
						<div class="space-y-6">
							<!-- Timing Controls -->
							<div class="space-y-3">
								<h4 class="text-sm font-medium text-muted-foreground">Timing</h4>
								<div class="grid gap-3">
									<div class="grid grid-cols-[1fr,auto] items-center gap-2">
										<div class="space-y-1">
											<label class="text-xs font-medium text-muted-foreground" for="attackTime"
												>Attack</label
											>
											<input
												type="range"
												bind:value={attackTime}
												min="1"
												max="500"
												step="1"
												class="w-full"
											/>
										</div>
										<div class="w-12 text-right text-xs text-muted-foreground">
											{attackTime}ms
										</div>
									</div>

									<div class="grid grid-cols-[1fr,auto] items-center gap-2">
										<div class="space-y-1">
											<label class="text-xs font-medium text-muted-foreground" for="releaseTime"
												>Release</label
											>
											<input
												type="range"
												bind:value={releaseTime}
												min="1"
												max="500"
												step="1"
												class="w-full"
											/>
										</div>
										<div class="w-12 text-right text-xs text-muted-foreground">
											{releaseTime}ms
										</div>
									</div>

									<div class="grid grid-cols-[1fr,auto] items-center gap-2">
										<div class="space-y-1">
											<label class="text-xs font-medium text-muted-foreground" for="peakHold"
												>Peak Hold</label
											>
											<input
												type="range"
												bind:value={peakHold}
												min="0"
												max="5000"
												step="100"
												class="w-full"
											/>
										</div>
										<div class="w-12 text-right text-xs text-muted-foreground">{peakHold}ms</div>
									</div>

									<div class="grid grid-cols-[1fr,auto] items-center gap-2">
										<div class="space-y-1">
											<label
												class="text-xs font-medium text-muted-foreground"
												for="peakIndicatorDuration">Clip Indicator</label
											>
											<input
												type="range"
												bind:value={peakIndicatorDuration}
												min="500"
												max="5000"
												step="100"
												class="w-full"
											/>
										</div>
										<div class="w-12 text-right text-xs text-muted-foreground">
											{peakIndicatorDuration}ms
										</div>
									</div>
								</div>
							</div>
						</div>

						<!-- Right Column: Animation -->
						<div class="space-y-6">
							<!-- Animation -->
							<div class="space-y-3">
								<h4 class="text-sm font-medium">Animation</h4>
								<div class="grid gap-3">
									<div class="space-y-1">
										<label class="text-xs font-medium text-muted-foreground" for="smoothingType"
											>Smoothing Type</label
										>
										<select
											bind:value={smoothingType}
											class="w-full rounded border border-[hsl(var(--ui-600))] bg-[hsl(var(--ui-50))] p-1 text-foreground focus:border-[hsl(var(--ui-600))] focus:outline-none"
										>
											<option value="linear">Linear</option>
											<option value="exponential">Exponential</option>
										</select>
									</div>

									<div class="grid grid-cols-[1fr,auto] items-center gap-2">
										<div class="space-y-1">
											<label class="text-xs font-medium text-muted-foreground" for="smoothingAmount"
												>Smoothing Amount</label
											>
											<input
												type="range"
												bind:value={smoothingAmount}
												min="0"
												max="1"
												step="0.1"
												class="w-full"
											/>
										</div>
										<div class="w-12 text-right text-xs text-muted-foreground">
											{smoothingAmount}
										</div>
									</div>

									<label class="flex items-center gap-2">
										<input type="checkbox" bind:checked={dimOnPause} />
										<span class="text-xs">Dim on Pause</span>
									</label>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</Collapsible.Root>
	</div>
</div>
