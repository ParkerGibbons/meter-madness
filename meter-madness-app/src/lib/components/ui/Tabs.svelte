<script lang="ts">
	import { cn } from '$lib/utils';

	let { class: className = '', children, ...rest } = $props<{
		class?: string;
		children: any;
		[key: string]: any;
	}>();
</script>

<div class={cn('w-full', className)} {...rest}>
	{@render children()}
</div>
