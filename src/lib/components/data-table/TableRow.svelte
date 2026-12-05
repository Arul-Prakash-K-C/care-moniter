<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		children,
		class: className = '',
		hover = true,
		onclick = undefined,
		...rest
	}: {
		children?: Snippet;
		class?: string;
		hover?: boolean;
		onclick?: (e: MouseEvent) => void;
	} & HTMLAttributes<HTMLTableRowElement> = $props();
</script>

<tr
	{onclick}
	class="divide-y divide-slate-100 {hover
		? 'group transition-colors hover:bg-teal-50/40'
		: ''} {className}"
	{...rest}
>
	{#if children}
		{@render children()}
	{/if}
</tr>
