<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		label = 'Filter',
		type = 'submit',
		children,
		class: className = ''
	}: {
		label?: string;
		type?: 'submit' | 'button';
		children?: Snippet;
		class?: string;
	} = $props();
</script>

<button
	{type}
	style="color: #ffffff !important;"
	class="shrink-0 cursor-pointer rounded-lg bg-[#007a6c] px-4 py-2 text-xs font-semibold !text-white text-white shadow-xs transition-colors hover:bg-[#00685c] {className}"
>
	{#if children}
		{@render children()}
	{:else}
		<span class="!text-white text-white" style="color: #ffffff !important;">{label}</span>
	{/if}
</button>
