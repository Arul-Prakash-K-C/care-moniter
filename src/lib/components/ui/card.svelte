<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		as = 'section',
		padded = true,
		class: className = '',
		children
	}: {
		as?: 'section' | 'div' | 'article';
		/** Standard inner padding; turn off for cards that contain full-bleed tables. */
		padded?: boolean;
		class?: string;
		children?: Snippet;
	} = $props();
</script>

<svelte:element
	this={as}
	class="rounded-xl border border-[#d3dcde] bg-white shadow-xs {padded
		? 'p-4 sm:p-6'
		: ''} {className}"
>
	{#if children}{@render children()}{/if}
</svelte:element>
