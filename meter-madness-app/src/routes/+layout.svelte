<script lang="ts">
	import { ModeWatcher } from 'mode-watcher';
	import '../app.css';
	import { browser } from '$app/environment';
</script>

{#if browser}
	<ModeWatcher defaultMode="dark" />
{/if}

<div class="relative min-h-screen bg-background">
	<main class="min-h-screen">
		<!-- Main content area -->
		<div class="flex-1 overflow-visible">
			<slot />
		</div>
	</main>
</div>
