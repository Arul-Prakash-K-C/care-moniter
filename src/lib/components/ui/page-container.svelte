<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		children,
		class: className = ''
	}: {
		children?: Snippet;
		class?: string;
	} = $props();
</script>

<div class="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 md:p-8 {className}">
	{#if children}{@render children()}{/if}
</div>
