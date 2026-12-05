<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ChevronRight } from '@lucide/svelte';

	let {
		href = undefined,
		label = 'View Details',
		onclick = undefined,
		children,
		class: className = ''
	}: {
		href?: string;
		label?: string;
		onclick?: (e: MouseEvent) => void;
		children?: Snippet;
		class?: string;
	} = $props();
</script>

{#if href}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- computed same-app URL (pagination, query string or current page). -->
	<a
		{href}
		class="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 no-underline transition-all group-hover:translate-x-0.5 hover:text-teal-800 {className}"
	>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{#if children}
			{@render children()}
		{:else}
			<span>{label}</span>
			<ChevronRight size={14} class="opacity-70 group-hover:opacity-100" />
		{/if}
	</a>
{:else}
	<button
		type="button"
		{onclick}
		class="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-teal-700 transition-all group-hover:translate-x-0.5 hover:text-teal-800 {className}"
	>
		{#if children}
			{@render children()}
		{:else}
			<span>{label}</span>
			<ChevronRight size={14} class="opacity-70 group-hover:opacity-100" />
		{/if}
	</button>
{/if}
