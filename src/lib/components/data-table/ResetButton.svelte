<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		href = '',
		label = 'Reset',
		onclick = undefined,
		children,
		class: className = ''
	}: {
		href?: string;
		label?: string;
		onclick?: () => void;
		children?: Snippet;
		class?: string;
	} = $props();
</script>

{#if href}
	<!-- eslint-disable svelte/no-navigation-without-resolve -- computed same-app URL (pagination, query string or current page). -->
	<a
		{href}
		class="inline-flex shrink-0 items-center justify-center rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 no-underline transition-colors hover:bg-slate-200 {className}"
	>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{#if children}
			{@render children()}
		{:else}
			<span>{label}</span>
		{/if}
	</a>
{:else}
	<button
		type="button"
		{onclick}
		class="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200 {className}"
	>
		{#if children}
			{@render children()}
		{:else}
			<span>{label}</span>
		{/if}
	</button>
{/if}
