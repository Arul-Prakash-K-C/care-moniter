<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLFormAttributes } from 'svelte/elements';

	let {
		children,
		class: className = '',
		method = 'GET',
		action = undefined,
		onsubmit = undefined,
		onchange = undefined,
		...rest
	}: {
		children?: Snippet;
		class?: string;
		method?: 'GET' | 'POST' | 'get' | 'post' | 'dialog' | 'DIALOG' | null;
		action?: string;
		onsubmit?: (e: SubmitEvent) => void;
		onchange?: (e: Event) => void;
	} & HTMLFormAttributes = $props();
</script>

<form
	{method}
	{action}
	{onsubmit}
	{onchange}
	class="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs lg:flex-nowrap {className}"
	{...rest}
>
	{#if children}
		{@render children()}
	{/if}
</form>
