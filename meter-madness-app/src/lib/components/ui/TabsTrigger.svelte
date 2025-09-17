<script lang="ts">
	import { cn } from '$lib/utils';

	let {
		class: className = '',
		value,
		active = false,
		children,
		...rest
	} = $props<{
		class?: string;
		value: string;
		active?: boolean;
		children: any;
		[key: string]: any;
	}>();
</script>

<button
	class={cn(
		'inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
		active ? 'bg-background text-foreground shadow-sm' : 'hover:bg-background/50',
		className
	)}
	{...rest}
>
	{@render children()}
</button>
