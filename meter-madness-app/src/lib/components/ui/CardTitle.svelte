<script lang="ts">
	import { cn } from '$lib/utils';

	let { class: className = '', children, ...rest } = $props<{
		class?: string;
		children: any;
		[key: string]: any;
	}>();
</script>

<h3 class={cn('text-2xl font-semibold leading-none tracking-tight', className)} {...rest}>
	{@render children()}
</h3>
