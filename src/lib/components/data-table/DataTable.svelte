<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		children,
		header,
		pagination,
		footer,
		class: className = '',
		containerClass = ''
	}: {
		children?: Snippet;
		header?: Snippet;
		pagination?: Snippet;
		footer?: Snippet;
		class?: string;
		containerClass?: string;
	} = $props();
</script>

<div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs {containerClass}">
	<div class="data-table-scroll overflow-x-auto">
		<table class="w-full border-collapse text-left {className}">
			{#if header}
				{@render header()}
			{/if}
			{#if children}
				{@render children()}
			{/if}
		</table>
	</div>
	{#if pagination}
		{@render pagination()}
	{/if}
	{#if footer}
		{@render footer()}
	{/if}
</div>
