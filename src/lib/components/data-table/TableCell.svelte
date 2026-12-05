<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		isHeader = false,
		align = 'left',
		children,
		class: className = '',
		colspan = undefined
	}: {
		isHeader?: boolean;
		align?: 'left' | 'center' | 'right';
		children?: Snippet;
		class?: string;
		colspan?: number;
	} = $props();

	const alignClass = $derived(
		align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
	);
</script>

{#if isHeader}
	<th class="px-6 py-3.5 font-semibold {alignClass} {className}" {colspan}>
		{#if children}
			{@render children()}
		{/if}
	</th>
{:else}
	<td class="px-6 py-4 text-xs text-slate-700 {alignClass} {className}" {colspan}>
		{#if children}
			{@render children()}
		{/if}
	</td>
{/if}
