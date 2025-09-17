<script lang="ts">
	import { cn } from '$lib/utils';

	let { class: className = '', children, ...rest } = $props<{
		class?: string;
		children: any;
		[key: string]: any;
	}>();
</script>

<div class={cn('mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', className)} {...rest}>
	{@render children()}
</div>
